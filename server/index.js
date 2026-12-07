import { fileURLToPath } from 'node:url'
import express from 'express'

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env
const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY)
const distPath = fileURLToPath(new URL('../dist/', import.meta.url))
const app = express()

app.disable('x-powered-by')

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000')) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date
}

function validCourtId(id) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647
}

function isPublicKey(key) {
  if (key?.startsWith('sb_publishable_')) return true
  try {
    const [, payload] = key.split('.')
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'anon'
  } catch {
    return false
  }
}

function supabaseFetch(path, { authorization, body } = {}) {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY }
  if (authorization) headers.Authorization = authorization
  if (body) headers['Content-Type'] = 'application/json'
  return fetch(new URL(path, SUPABASE_URL), {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  })
}

app.get('/api/availability', async (request, response) => {
  response.set('Cache-Control', 'no-store')
  const { date, courtId } = request.query

  if (!validDate(date)) {
    return response.status(400).json({ message: 'Choose a valid date in YYYY-MM-DD format.' })
  }

  if (courtId !== undefined && (typeof courtId !== 'string' || !/^[1-9]\d*$/.test(courtId) ||
      !validCourtId(Number(courtId)))) {
    return response.status(400).json({ message: 'Choose a valid court.' })
  }

  if (!supabaseConfigured) {
    return response.status(503).json({ message: 'Connect the server to Supabase before checking availability.' })
  }

  try {
    const result = await supabaseFetch('/rest/v1/rpc/pickleball_availability', {
      body: { requested_date: date, requested_court_id: courtId ? Number(courtId) : null },
    })
    if (!result.ok) {
      const error = new Error('Supabase availability request failed')
      error.code = result.status
      throw error
    }
    const rows = await result.json()

    const schedule = courtId ? rows.filter((court) => court.id === Number(courtId)) : rows

    if (courtId && schedule.length === 0) {
      return response.status(404).json({ message: 'That court could not be found.' })
    }

    return response.json({
      courts: rows.map(({ id, name }) => ({ id, name })),
      schedule,
      serverTime: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Availability query failed:', error.code ?? error.name)
    return response.status(503).json({ message: 'Court availability could not be loaded. Try again shortly.' })
  }
})

app.get('/api/auth/config', (_request, response) => {
  response.set('Cache-Control', 'no-store')
  if (!supabaseConfigured || !isPublicKey(SUPABASE_PUBLISHABLE_KEY)) {
    return response.status(503).json({ message: 'Sign-in is unavailable. Try again shortly.' })
  }
  return response.json({ url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY })
})

app.post('/api/holds', express.json({ limit: '2kb' }), async (request, response) => {
  response.set('Cache-Control', 'no-store')
  const authorization = request.get('Authorization')
  const signIn = () => response.status(401).json({ message: 'Sign in to reserve a slot.' })
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return signIn()

  const { courtId, date, time } = request.body ?? {}
  if (!validCourtId(courtId) || !validDate(date) ||
      typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return response.status(400).json({ message: 'Choose a valid court, date, and start time.' })
  }
  if (!supabaseConfigured) {
    return response.status(503).json({ message: 'Reservations are unavailable. Try again shortly.' })
  }

  try {
    const identity = await supabaseFetch('/auth/v1/user', { authorization })
    if (identity.status === 401 || identity.status === 403) return signIn()
    if (!identity.ok) throw new Error(`Auth returned HTTP ${identity.status}`)
    const user = await identity.json()
    if (!user.id) return signIn()

    const result = await supabaseFetch('/rest/v1/rpc/pickleball_hold_slot', {
      authorization,
      body: { requested_court_id: courtId, requested_date: date, requested_time: time },
    })
    if (result.status === 401 || result.status === 403) return signIn()
    if (result.status === 409) {
      return response.status(409).json({ message: 'This slot is no longer available. Choose another time.' })
    }
    if (!result.ok) throw new Error(`Hold RPC returned HTTP ${result.status}`)
    const expiresAt = await result.json()
    if (typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt))) {
      throw new Error('Hold RPC returned an invalid deadline')
    }
    return response.json({ expiresAt, serverTime: new Date().toISOString() })
  } catch (error) {
    console.error('Slot hold failed:', error.message)
    return response.status(503).json({ message: 'The hold could not be confirmed. Try again shortly.' })
  }
})

app.use('/api', (error, _request, response, _next) => {
  const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500
  response.set('Cache-Control', 'no-store').status(status).json({ message: 'The request could not be processed.' })
})

app.use('/api', (_request, response) => {
  response.status(404).json({ message: 'This API route does not exist.' })
})

app.use(express.static(distPath))

app.listen(3001, '127.0.0.1', () => {
  console.log('Pickleball server listening at http://localhost:3001')
})
