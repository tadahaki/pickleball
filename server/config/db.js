
import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config()

const { Pool } = pg

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'pickleball',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,

  // Use court_booking as the default PostgreSQL schema.
  options: '-c search_path=court_booking,public',

  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
})

pool.on('connect', () => {
  console.log('PostgreSQL client connected.')
})

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error)
})

export async function testDatabaseConnection() {
  try {
    const result = await pool.query(`
      SELECT
        current_database() AS database,
        current_user AS username,
        current_schema() AS schema,
        NOW() AS server_time
    `)

    const tables = await pool.query(`
      SELECT COUNT(*) AS total_tables
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_type = 'BASE TABLE'
    `)

    console.log('PostgreSQL connection successful.')
    console.log('Database:', result.rows[0].database)
    console.log('User:', result.rows[0].username)
    console.log('Schema:', result.rows[0].schema)
    console.log('Tables:', tables.rows[0].total_tables)

    return true
  } catch (error) {
    console.error('PostgreSQL connection failed:', error.message)
    return false
  }
}

export default pool
