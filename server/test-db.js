
import pool, { testDatabaseConnection } from './config/db.js'

async function main() {
  try {
    const connected = await testDatabaseConnection()

    if (!connected) {
      process.exitCode = 1
    }
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Database test failed:', error)
  process.exitCode = 1
})
