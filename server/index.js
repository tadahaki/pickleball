import { fileURLToPath } from 'node:url'
import express from 'express'

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env
const availabilityUrl = SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
  ? new URL('/rest/v1/rpc/pickleball_availability', SUPABASE_URL)
  : null
const distPath = fileURLToPath(new URL('../dist/', import.meta.url))
const app = express()

app.disable('x-powered-by')

app.get('/api/availability', async (request, response) => {
  response.set('Cache-Control', 'no-store')
  const { date, courtId } = request.query
  const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00Z`)
    : null

  if (!parsedDate || !Number.isFinite(+parsedDate) || date.startsWith('0000') ||
      parsedDate.toISOString().slice(0, 10) !== date) {
    return response.status(400).json({ message: 'Choose a valid date in YYYY-MM-DD format.' })
  }

  if (courtId !== undefined && (typeof courtId !== 'string' || !/^[1-9]\d*$/.test(courtId) ||
      Number(courtId) > 2147483647)) {
    return response.status(400).json({ message: 'Choose a valid court.' })
  }

  if (!availabilityUrl) {
    return response.status(503).json({ message: 'Connect the server to Supabase before checking availability.' })
  }

  try {
    const result = await fetch(availabilityUrl, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requested_date: date, requested_court_id: courtId ? Number(courtId) : null }),
      signal: AbortSignal.timeout(8000),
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
    })
  } catch (error) {
    console.error('Availability query failed:', error.code ?? error.name)
    return response.status(503).json({ message: 'Court availability could not be loaded. Try again shortly.' })
  }
})

app.use('/api', (_request, response) => {
  response.status(404).json({ message: 'This API route does not exist.' })
})

app.use(express.static(distPath))

app.listen(3001, '127.0.0.1', () => {
  console.log('Pickleball server listening at http://localhost:3001')
})
