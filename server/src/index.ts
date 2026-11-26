import "dotenv/config";
import { serve } from "@hono/node-server";
import { Prisma, PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { createMiddleware } from "hono/factory";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";

const prisma = new PrismaClient();
const port = Number(process.env.PORT ?? 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET 必须配置且至少为 32 个字符");
}
const jwtSecret = new TextEncoder().encode(process.env.JWT_SECRET);

type AppEnv = {
  Variables: {
    userId: string;
  };
};

const app = new Hono<AppEnv>();

app.use("/api/*", cors({ origin: "http://localhost:5173" }));

const credentialsSchema = z
  .object({
    email: z.string().trim().email("请输入有效的邮箱地址"),
    password: z.string().min(6, "密码至少需要 6 位字符").max(72, "密码不能超过 72 位字符"),
  })
  .refine((value) => Buffer.byteLength(value.password, "utf8") <= 72, {
    message: "密码的 UTF-8 编码不能超过 72 字节",
    path: ["password"],
  });

const createTodoSchema = z.object({
  title: z.string().trim().min(1, "Todo 标题不能为空").max(200, "Todo 标题不能超过 200 个字符"),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
});

const updateTodoSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Todo 标题不能为空")
      .max(200, "Todo 标题不能超过 200 个字符")
      .optional(),
    completed: z.boolean().optional(),
    dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((value) => value.title !== undefined || value.completed !== undefined || value.dueAt !== undefined, {
    message: "至少提供一个要更新的字段",
  });

function parseBody<T>(schema: z.ZodSchema<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HTTPException(400, { message: result.error.issues[0]?.message ?? "请求参数无效" });
  }
  return result.data;
}

async function createToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(jwtSecret);
}

async function readBody(c: { req: { json: () => Promise<unknown> } }) {
  try {
    return await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "请求体必须是有效的 JSON" });
  }
}

const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";

  if (!token) throw new HTTPException(401, { message: "请先登录" });

  try {
    const { payload } = await jwtVerify(token, jwtSecret, { algorithms: ["HS256"] });
    if (!payload.sub) throw new Error("Token 缺少用户标识");
    c.set("userId", payload.sub);
  } catch {
    throw new HTTPException(401, { message: "登录已过期，请重新登录" });
  }
  await next();
});

app.get("/api/health", (c) => c.json({ ok: true, message: "这是我修改后的后端响应" }));

app.post("/api/auth/register", async (c) => {
  const input = parseBody(credentialsSchema, await readBody(c));
  const email = input.email.toLowerCase();
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(input.password, 10),
    },
    select: { id: true, email: true },
  });

  return c.json({ token: await createToken(user.id), user }, 201);
});

app.post("/api/auth/login", async (c) => {
  const input = parseBody(credentialsSchema, await readBody(c));
  const email = input.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new HTTPException(401, { message: "邮箱或密码错误" });
  }

  return c.json({
    token: await createToken(user.id),
    user: { id: user.id, email: user.email },
  });
});

app.use("/api/todos/*", authMiddleware);

app.get("/api/todos", async (c) => {
  const todos = await prisma.todo.findMany({
    where: { userId: c.get("userId") },
    orderBy: { createdAt: "desc" },
  });
  return c.json({ todos });
});

app.post("/api/todos", async (c) => {
  const input = parseBody(createTodoSchema, await readBody(c));
  const todo = await prisma.todo.create({
    data: {
      title: input.title,
      userId: c.get("userId"),
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
    },
  });
  return c.json({ todo }, 201);
});

app.get("/api/todos/:id", async (c) => {
  const todo = await prisma.todo.findUnique({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!todo) throw new HTTPException(404, { message: "Todo 不存在" });
  return c.json({ todo });
});

app.patch("/api/todos/:id", async (c) => {
  const input = parseBody(updateTodoSchema, await readBody(c));
  const data = {
    ...input,
    ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? new Date(input.dueAt) : null } : {}),
  };
  const todo = await prisma.todo.update({
    where: { id: c.req.param("id"), userId: c.get("userId") },
    data,
  });
  return c.json({ todo });
});

app.delete("/api/todos/:id", async (c) => {
  await prisma.todo.delete({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  return c.json({ success: true as const });
});

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return c.json({ error: "该邮箱已经注册" }, 409);
    if (error.code === "P2025") return c.json({ error: "Todo 不存在" }, 404);
  }

  console.error(error);
  return c.json({ error: "服务器内部错误" }, 500);
});

await prisma.$connect();
const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API server running at http://localhost:${info.port}`);
});

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  server.close();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await prisma.$disconnect();
  server.close();
  process.exit(0);
});
