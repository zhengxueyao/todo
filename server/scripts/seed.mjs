import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()
try {
  await prisma.user.upsert({
    where: { email: 'demo@example.com' },
    update: {},
    create: {
      email: 'demo@example.com',
      passwordHash: await bcrypt.hash('Todo123456!', 10),
    },
  })
  console.log('本地演示账号已就绪：demo@example.com / Todo123456!')
} finally {
  await prisma.$disconnect()
}
