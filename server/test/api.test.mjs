import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { PrismaClient } from '@prisma/client'
import { SignJWT } from 'jose'

const baseUrl = 'http://localhost:3000'
const prisma = new PrismaClient()
const password = 'TestPassword123!'
const emails = [0, 1].map((index) => `test-${randomUUID()}-${index}@example.com`)

async function request(path, { token, body, method = 'GET', rawBody } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  })
  return { status: response.status, data: await response.json() }
}

after(async () => {
  try {
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
  } finally {
    await prisma.$disconnect()
  }
})

test('注册、登录、Todo CRUD、鉴权与用户隔离', async (t) => {
  let token
  let otherToken
  let userId
  let todoId

  await t.test('注册返回 JWT，邮箱大小写归一化，不暴露密码', async () => {
    const result = await request('/auth/register', {
      method: 'POST', body: { email: emails[0].toUpperCase(), password },
    })
    assert.equal(result.status, 201)
    assert.equal(result.data.user.email, emails[0])
    assert.deepEqual(Object.keys(result.data.user).sort(), ['email', 'id'])
    assert.equal(typeof result.data.token, 'string')
    token = result.data.token
    userId = result.data.user.id
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    assert.notEqual(saved.passwordHash, password)
  })

  await t.test('重复邮箱返回 409，非法邮箱与超长 UTF-8 密码返回 400', async () => {
    assert.equal((await request('/auth/register', {
      method: 'POST', body: { email: emails[0], password },
    })).status, 409)
    assert.equal((await request('/auth/register', {
      method: 'POST', body: { email: 'invalid', password },
    })).status, 400)
    assert.equal((await request('/auth/register', {
      method: 'POST', body: { email: emails[1], password: '密'.repeat(25) },
    })).status, 400)
  })

  await t.test('登录成功；错误密码返回 401', async () => {
    const result = await request('/auth/login', {
      method: 'POST', body: { email: emails[0], password },
    })
    assert.equal(result.status, 200)
    token = result.data.token
    assert.equal((await request('/auth/login', {
      method: 'POST', body: { email: emails[0], password: 'WrongPassword!' },
    })).status, 401)
  })

  await t.test('缺少 JWT、伪造 JWT、过期 JWT 均返回 401', async () => {
    assert.equal((await request('/todos')).status, 401)
    assert.equal((await request('/todos', { token: 'invalid.token.value' })).status, 401)
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' }).setSubject(userId)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(process.env.JWT_SECRET))
    assert.equal((await request('/todos', { token: expired })).status, 401)
  })

  await t.test('创建 Todo，修剪标题，读取列表与详情', async () => {
    const dueAt = '2030-01-02T03:04:05.000Z'
    const result = await request('/todos', {
      token, method: 'POST', body: { title: '  测试 Todo  ', dueAt },
    })
    assert.equal(result.status, 201)
    assert.equal(result.data.todo.title, '测试 Todo')
    assert.equal(result.data.todo.completed, false)
    assert.equal(new Date(result.data.todo.dueAt).toISOString(), dueAt)
    todoId = result.data.todo.id
    const list = await request('/todos', { token })
    assert.equal(list.status, 200)
    assert.equal(list.data.todos.length, 1)
    assert.equal(list.data.todos[0].id, todoId)
    assert.equal((await request(`/todos/${todoId}`, { token })).data.todo.id, todoId)
  })

  await t.test('已认证请求中的参数错误保持 400，不被误报为 401', async () => {
    for (const title of ['', '   ', 'a'.repeat(201)]) {
      assert.equal((await request('/todos', {
        token, method: 'POST', body: { title },
      })).status, 400)
    }
    assert.equal((await request('/todos', {
      token, method: 'POST', rawBody: '{',
    })).status, 400)
    for (const body of [{}, { completed: 'yes' }, { title: '' }]) {
      assert.equal((await request(`/todos/${todoId}`, {
        token, method: 'PATCH', body,
      })).status, 400)
    }
  })

  await t.test('另一用户无法列出、读取、修改或删除该 Todo', async () => {
    const account = await request('/auth/register', {
      method: 'POST', body: { email: emails[1], password },
    })
    assert.equal(account.status, 201)
    otherToken = account.data.token
    const list = await request('/todos', { token: otherToken })
    assert.deepEqual(list.data.todos, [])
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      const result = await request(`/todos/${todoId}`, {
        token: otherToken, method,
        ...(method === 'PATCH' ? { body: { title: 'unauthorized edit' } } : {}),
      })
      assert.equal(result.status, 404)
    }
  })

  await t.test('更新标题和完成状态；删除后详情与列表均不再包含该项', async () => {
    const updated = await request(`/todos/${todoId}`, {
      token, method: 'PATCH', body: { title: '已完成的测试', completed: true, dueAt: null },
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.data.todo.title, '已完成的测试')
    assert.equal(updated.data.todo.completed, true)
    assert.equal(updated.data.todo.dueAt, null)
    assert.equal((await request(`/todos/${todoId}`, { token, method: 'DELETE' })).status, 200)
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      assert.equal((await request(`/todos/${todoId}`, {
        token, method, ...(method === 'PATCH' ? { body: { completed: false } } : {}),
      })).status, 404)
    }
    assert.deepEqual((await request('/todos', { token })).data.todos, [])
  })
})
