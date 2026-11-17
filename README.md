# 全栈 Todo

Vue 3 + Vite + TypeScript 前端，采用 `<script setup lang="ts">`、Pinia 和 Vue Router。
Node.js + Hono 后端提供 JWT 登录、注册和按用户隔离的 Todo CRUD；SQLite 数据库通过 Prisma schema 管理。

## 本地启动

使用 Node.js 22.12+。在项目根目录执行（以下命令适用于 PowerShell）：

```powershell
npm install
Copy-Item server/.env.example server/.env
# 将 server/.env 中的 JWT_SECRET 改成至少 32 字符的随机密钥。
npm run setup
npm run dev
```

当前工作区已安装依赖、初始化数据库并配置 `.env`，再次启动只需 `npm run dev`。

- 前端：http://localhost:5173
- 后端：http://localhost:3000
- 3D 猫咪：http://localhost:5173/cat-world（登录后从 Todo 页右上角进入）
- 健康检查：`GET /api/health`
- 演示账号：`demo@example.com` / `Todo123456!`

`npm run setup` 生成 Prisma Client、同步数据库并创建本地演示账号。SQLite 文件位于
`server/prisma/dev.db`，已加入 `.gitignore`。初始化脚本会先创建空数据库文件，兼容当前 Windows
Prisma 引擎的首次建库行为；重复执行不会清空已有数据或重置演示账号密码。

可在登录页切换到注册，也可使用演示账号。登录后支持添加、修改标题、切换完成状态、删除，
并按全部 / 进行中 / 已完成筛选。JWT 有效期为 7 天，过期后返回登录页。

## curl 验证登录并创建 Todo

PowerShell 中使用 `curl.exe`，避免 `curl` 被解释为 `Invoke-WebRequest`。JSON 通过标准输入传入，
兼容 Windows PowerShell 的引号处理：

```powershell
$token = ('{"email":"demo@example.com","password":"Todo123456!"}' | curl.exe -fsS http://localhost:3000/api/auth/login -H 'Content-Type: application/json' --data-binary '@-' | ConvertFrom-Json).token
'{"title":"My first Todo"}' | curl.exe -fsS http://localhost:3000/api/todos -H 'Content-Type: application/json' -H "Authorization: Bearer $token" --data-binary '@-'
```

macOS / Linux / Git Bash：

```bash
TOKEN=$(curl -fsS http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"demo@example.com","password":"Todo123456!"}' | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).token') && curl -fsS http://localhost:3000/api/todos -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" -d '{"title":"My first Todo"}'
```

注册新账号：

```powershell
'{"email":"you@example.com","password":"YourPassword123!"}' | curl.exe -fsS http://localhost:3000/api/auth/register -H 'Content-Type: application/json' --data-binary '@-'
```

## API

除注册、登录、健康检查外，所有接口均需要 `Authorization: Bearer <token>`。

| 方法 | 路径 | 请求体 | 成功状态 |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | `{ "email": "…", "password": "…" }` | 201 |
| POST | `/api/auth/login` | `{ "email": "…", "password": "…" }` | 200 |
| GET | `/api/todos` | — | 200 |
| GET | `/api/todos/:id` | — | 200 |
| POST | `/api/todos` | `{ "title": "…" }` | 201 |
| PATCH | `/api/todos/:id` | `{ "title": "…", "completed": true }`，至少一个字段 | 200 |
| DELETE | `/api/todos/:id` | — | 200 |

登录和注册返回 `{ token, user: { id, email } }`；列表返回 `{ todos }`；
创建、查询详情、更新返回 `{ todo }`；删除返回 `{ success: true }`。
错误统一返回 `{ error: "…" }`，状态包括 400、401、404、409、500。
其他用户的 Todo 统一返回 404。密码使用 bcrypt 哈希，JWT 仅接受 HS256。

## Three.js 立体小猫

前端使用 Three.js 创建 `/cat-world` 页面。优先尝试免费高精度 GLB，再尝试带骨骼的公共 CDN 猫模型；
加载期间及网络失败时显示平滑 Q 版毛绒布偶，保留所有交互。页面可切换云端猫与毛绒布偶，
直接选择站立、踱步、蜷睡，猫咪会呼吸、眨眼、抖耳朵和摆尾。

模型来源、授权、已知 CORS 限制、静态模型动画限制及完整实现方案见
[`client/public/models/README.md`](client/public/models/README.md)。毛绒法线、粗糙度、sheen、
Fresnel 轮廓光、实例化 shell fur 与弹簧动画代码在 `client/src/three/cat.ts`。

页面支持：

- `STAND_IDLE`、`WALK`、`SLEEP_CURLED` 三个姿势状态，随机每 8～15 秒平滑切换；
- OrbitControls 鼠标拖动、滚轮缩放和触摸拖动；
- Raycaster 检测鼠标是否悬停在猫身上，悬停时显示爱心粒子、pointer 光标、轻微缩放和耳朵抖动；
- 触摸点击猫咪时同样会生成爱心粒子；
- “换姿势”按钮和当前状态提示；
- 代码中的所有体验参数集中在 `client/src/views/CatWorldView.vue` 的 `CONFIG` 对象。

## 构建与验证

```powershell
npm run build
# 保持 npm run dev 运行，在另一个终端执行：
npm run test:api
```

`build` 对前后端执行 TypeScript 检查并生成产物。API 测试覆盖注册 / 登录、JWT 拒绝、
完整 CRUD、无效 JSON / 参数、不同用户隔离，并自动清理自己创建的测试账号与 Todo。

单独运行服务：`npm run dev -w server` / `npm run dev -w client`。
后端构建后可通过 `npm run start -w server` 启动；`npm run preview -w client` 可预览前端构建产物。
Vite 开发与预览服务将 `/api` 转发到后端，后端端口配置在 `server/.env`（默认 3000）。
如果修改后端端口，也需同步修改 `client/vite.config.ts` 中的代理目标。

## 目录

```text
client/src/views/          登录 / 注册页、Todo 列表页
client/src/stores/         Pinia 登录会话与 Todo 状态
client/src/router/         页面路由和登录守卫
client/src/api.ts          类型化 HTTP 客户端
server/src/index.ts       Hono API、认证与参数校验
server/prisma/            Prisma schema 与本地 SQLite 文件
server/scripts/           首次建库兼容处理、本地演示账号
server/test/              实际 HTTP 接口回归测试
```
