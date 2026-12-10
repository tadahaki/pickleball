import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('customers can distinguish maintenance from bookings', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { Schedule } = await vite.ssrLoadModule('/src/App.jsx')
    const { default: LandingPage } = await vite.ssrLoadModule('/src/LandingPage.jsx')
    const slots = [
      { time: '09:00', available: false, underMaintenance: true },
      { time: '10:00', available: false, underMaintenance: false },
      { time: '11:00', available: true, underMaintenance: false },
    ]
    const court = { id: 1, name: 'Test court', surface: 'Indoor', hourlyRateCents: 10000, slots }
    const html = renderToStaticMarkup(createElement(Schedule, { courts: [court], onSelect() {} }))
    assert.match(html, /slot-maintenance[^>]*disabled=""[^>]*aria-label="[^"]*Under maintenance"/)
    assert.match(html, /class="slot-status">Booked/)
    assert.match(html, /class="slot-status">Available/)
    const landing = renderToStaticMarkup(createElement(LandingPage, {
      schedule: [court], previewTime: '09:00', dateLabel: 'Today',
    }))
    assert.match(landing, /<strong>0<\/strong><span>Booked<\/span>/)
    assert.match(landing, /1 court is under maintenance for this time/)
  } finally { await vite.close() }
})

test('admin records expose completion and extension only while scheduled', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { default: Record } = await vite.ssrLoadModule('/src/AdminMaintenanceRecord.jsx')
    const record = {
      id: 1, courtName: 'Test court', reason: 'Cleaning', status: 'scheduled',
      startAt: '2099-01-01T00:00:00Z', endAt: '2099-01-01T02:00:00Z',
    }
    const scheduled = renderToStaticMarkup(createElement(Record, { record }))
    assert.match(scheduled, /Mark completed/)
    assert.match(scheduled, /Extend maintenance/)
    const completed = renderToStaticMarkup(createElement(Record, {
      record: { ...record, status: 'completed', completedAt: '2099-01-01T01:00:00Z' },
    }))
    assert.doesNotMatch(completed, /Mark completed|Extend maintenance|Cancel maintenance/)
    assert.match(completed, /Completed:/)
    const ended = renderToStaticMarkup(createElement(Record, {
      record: { ...record, startAt: '2020-01-01T00:00:00Z', endAt: '2020-01-01T02:00:00Z' },
    }))
    assert.match(ended, />Ended</)
    assert.match(ended, /Mark completed/)
  } finally { await vite.close() }
})

// Opt in with RUN_DATABASE_TESTS=1 after applying migrations. All fixture writes
// stay in one transaction and are rolled back; explicit IDs avoid advancing sequences.
test('maintenance API lifecycle against PostgreSQL', { skip: process.env.RUN_DATABASE_TESTS !== '1' }, async (t) => {
  const { default: express } = await import('express')
  const { default: jwt } = await import('jsonwebtoken')
  const { default: pool } = await import('../server/config/db.js')
  const { default: router } = await import('../server/admin.js')
  const originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'maintenance-test-secret-for-local-requests-only'
  const originalQuery = pool.query
  const originalConnect = pool.connect
  const client = await pool.connect()
  let server
  try {
    await client.query('BEGIN')
    const fixtureId = 8_000_000_000_000 + Math.floor(Math.random() * 1_000_000_000)
    await client.query(`INSERT INTO court_booking.admin_users
      (user_id, full_name, email, password_hash, role) OVERRIDING SYSTEM VALUE
      VALUES ($1, 'Maintenance test', $2, 'unused', 'staff')`, [fixtureId, `maintenance-${fixtureId}@example.invalid`])
    await client.query(`INSERT INTO court_booking.courts
      (court_id, court_name, court_type, hourly_rate) OVERRIDING SYSTEM VALUE
      VALUES ($1, 'Maintenance test', 'indoor', 100)`, [fixtureId])

    pool.query = (...args) => client.query(...args)
    pool.connect = async () => ({
      query: (sql, values) => client.query(
        sql === 'BEGIN' ? 'SAVEPOINT maintenance_action'
          : sql === 'COMMIT' ? 'RELEASE SAVEPOINT maintenance_action'
            : sql === 'ROLLBACK' ? 'ROLLBACK TO SAVEPOINT maintenance_action' : sql, values),
      release() {},
    })
    const app = express()
    app.use(express.json())
    app.use('/api', router)
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const token = jwt.sign({ sub: String(fixtureId), role: 'staff' }, process.env.JWT_SECRET, {
      issuer: 'pickleball-court-system', audience: 'pickleball-admin', expiresIn: '5m',
    })
    const request = async (id, action, body, authenticated = true) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/maintenance/${id}/${action}`, {
        method: 'PATCH', headers: {
          'Content-Type': 'application/json', ...(authenticated ? { Authorization: `Bearer ${token}` } : {}),
        }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, data: await response.json() }
    }
    const at = hours => new Date(Date.now() + hours * 3600000).toISOString()
    let nextId = fixtureId
    const makeRecord = async (start, end, status = 'scheduled') => {
      const id = ++nextId
      await client.query(`INSERT INTO court_booking.court_maintenance
        (maintenance_id, court_id, reason, start_at, end_at, status) OVERRIDING SYSTEM VALUE
        VALUES ($1, $2, 'Test closure', $3, $4, $5)`, [id, fixtureId, start, end, status])
      return id
    }
    const readRecord = async id => (await client.query(
      'SELECT * FROM court_booking.court_maintenance WHERE maintenance_id = $1', [id])).rows[0]

    await t.test('requires authentication and valid IDs', async () => {
      assert.equal((await request(1, 'complete', undefined, false)).status, 401)
      assert.equal((await request('invalid', 'complete')).status, 400)
      assert.equal((await request(0, 'extend', { endAt: at(10) })).status, 400)
    })
    await t.test('completes early, preserves planned dates, and releases the block', async () => {
      const start = at(-1), end = at(3)
      const id = await makeRecord(start, end)
      assert.equal((await request(id, 'complete')).status, 200)
      const record = await readRecord(id)
      assert.equal(record.status, 'completed')
      assert.ok(record.completed_at)
      assert.equal(record.start_at.toISOString(), start)
      assert.equal(record.end_at.toISOString(), end)
      const blocked = await client.query(`SELECT 1 FROM court_booking.court_maintenance
        WHERE maintenance_id = $1 AND status = 'scheduled' AND start_at < $3 AND end_at > $2`, [id, at(0), at(1)])
      assert.equal(blocked.rows.length, 0)
      assert.equal((await request(id, 'complete')).status, 409)
      assert.equal((await request(id, 'extend', { endAt: at(5) })).status, 409)
    })
    await t.test('can record completion before the start or after the scheduled end', async () => {
      for (const [start, end] of [[at(4), at(6)], [at(-3), at(-2)]]) {
        const id = await makeRecord(start, end)
        assert.equal((await request(id, 'complete')).status, 200)
      }
    })
    await t.test('extends into a later date and rejects invalid or earlier ends', async () => {
      const end = at(3), later = at(30)
      const id = await makeRecord(at(1), end)
      for (const value of ['invalid', end, at(2), at(-1)]) {
        assert.equal((await request(id, 'extend', { endAt: value })).status, 400)
      }
      assert.equal((await request(id, 'extend', {})).status, 400)
      assert.equal((await request(id, 'extend', { endAt: later })).status, 200)
      assert.equal((await readRecord(id)).end_at.toISOString(), later)
    })
    await t.test('extension rejects confirmed bookings and leaves the end unchanged', async () => {
      const end = at(32)
      const id = await makeRecord(at(31), end)
      await client.query(`INSERT INTO court_booking.bookings
        (booking_id, customer_name, contact_number, court_id, start_at, end_at, status) OVERRIDING SYSTEM VALUE
        VALUES ($1, 'Maintenance test', 'unused', $2, $3, $4, 'confirmed')`, [fixtureId, fixtureId, at(33), at(34)])
      assert.equal((await request(id, 'extend', { endAt: at(35) })).status, 409)
      assert.equal((await readRecord(id)).end_at.toISOString(), end)
    })
    await t.test('cancelled records cannot be completed or extended', async () => {
      const id = await makeRecord(at(40), at(41))
      assert.equal((await request(id, 'cancel')).status, 200)
      assert.equal((await request(id, 'complete')).status, 409)
      assert.equal((await request(id, 'extend', { endAt: at(42) })).status, 409)
    })
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    pool.query = originalQuery
    pool.connect = originalConnect
    await client.query('ROLLBACK')
    client.release()
    await pool.end()
    if (originalSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = originalSecret
  }
})
