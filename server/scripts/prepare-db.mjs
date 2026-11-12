import 'dotenv/config'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const url = process.env.DATABASE_URL
if (!url?.startsWith('file:')) throw new Error('DATABASE_URL 必须是 SQLite file: 路径')

const databasePath = resolve('prisma', url.slice(5))
mkdirSync(dirname(databasePath), { recursive: true })
// 当前 Windows Prisma 引擎在文件不存在时无法初始化；追加模式仅创建文件，不清空已有数据。
closeSync(openSync(databasePath, 'a'))
