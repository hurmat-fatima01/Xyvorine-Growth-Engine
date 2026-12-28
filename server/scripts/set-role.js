import { connectDatabase, disconnectDatabase } from '../src/config/db.js'
import { USER_ROLES, User } from '../src/models/User.js'

const [email, role = 'admin'] = process.argv.slice(2)

if (!email || !USER_ROLES.includes(role)) {
  console.error(`Usage: npm run set-role -- <email> [${USER_ROLES.join('|')}]`)
  process.exit(1)
}

await connectDatabase()
try {
  const user = await User.findOneAndUpdate(
    { email: email.trim().toLowerCase() },
    { $set: { role } },
    { returnDocument: 'after' },
  )
  if (!user) {
    console.error(`No user found with email ${email}`)
    process.exitCode = 1
  } else {
    console.error(`${user.email} is now ${user.role}`)
  }
} finally {
  await disconnectDatabase()
}
