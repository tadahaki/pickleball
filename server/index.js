
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import express from 'express'
import pool from './config/db.js'
import adminRouter, { initializeAdminSystem } from './admin.js'

const app = express()

const PORT = Number(process.env.PORT || 3001)
const HOST = '127.0.0.1'
const distPath = fileURLToPath(new URL('../dist/', import.meta.url))
const receiptDirectory = fileURLToPath(new URL('./uploads/receipts/', import.meta.url))

app.disable('x-powered-by')

// A 10 MB image expands slightly when encoded as base64 JSON.
app.use(express.json({ limit: '14mb' }))

function validDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000')
  ) {
    return false
  }

  const parsed = new Date(`${value}T00:00:00Z`)

  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  )
}

function validCourtId(value) {
  return (
    (typeof value === 'string' || typeof value === 'number') &&
    /^[1-9]\d*$/.test(String(value)) &&
    Number.isSafeInteger(Number(value))
  )
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function timeToMinutes(value) {
  const [hours, minutes] = String(value).slice(0, 5).split(':').map(Number)
  return hours * 60 + minutes
}

function formatTime(minutes) {
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

function slotTimestamp(date, minutes) {
  const actualDate = minutes >= 1440 ? addDays(date, 1) : date
  const actualMinutes = minutes >= 1440 ? minutes - 1440 : minutes

  return `${actualDate}T${formatTime(actualMinutes)}:00+08:00`
}

// GET /api/availability?date=YYYY-MM-DD&courtId=1
app.get('/api/availability', async (request, response) => {
  response.set('Cache-Control', 'no-store')

  const { date, courtId } = request.query

  if (!validDate(date)) {
    return response.status(400).json({
      message: 'Choose a valid date in YYYY-MM-DD format.',
    })
  }

  if (courtId !== undefined && !validCourtId(courtId)) {
    return response.status(400).json({
      message: 'Choose a valid court.',
    })
  }

  try {
    const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay()

    const courtResult = await pool.query(
      `
        SELECT
          c.court_id AS id,
          c.court_name AS name,
          c.surface,
          c.hourly_rate,
          s.opening_time::text AS opening_time,
          s.closing_time::text AS closing_time,
          s.is_closed
        FROM court_booking.courts c
        LEFT JOIN court_booking.court_schedules s
          ON s.court_id = c.court_id
          AND s.day_of_week = $1
        WHERE c.is_active = TRUE
          AND ($2::bigint IS NULL OR c.court_id = $2)
        ORDER BY c.court_id
      `,
      [dayOfWeek, courtId ? Number(courtId) : null],
    )

    if (courtId && courtResult.rows.length === 0) {
      return response.status(404).json({
        message: 'That court could not be found.',
      })
    }

    const dayStart = new Date(`${date}T00:00:00+08:00`)
    const nextDate = addDays(date, 1)
    const dayEnd = new Date(`${nextDate}T00:00:00+08:00`)

    // Only confirmed bookings block availability.
    const bookingResult = await pool.query(
      `
        SELECT court_id, start_at, end_at
        FROM court_booking.bookings
        WHERE status = 'confirmed'
          AND court_id IS NOT NULL
          AND start_at < $2
          AND end_at > $1
      `,
      [dayStart.toISOString(), dayEnd.toISOString()],
    )

    const bookingsByCourt = new Map()

    for (const booking of bookingResult.rows) {
      const id = Number(booking.court_id)

      if (!bookingsByCourt.has(id)) {
        bookingsByCourt.set(id, [])
      }

      bookingsByCourt.get(id).push({
        start: new Date(booking.start_at).getTime(),
        end: new Date(booking.end_at).getTime(),
      })
    }

    const courts = courtResult.rows.map((court) => ({
      id: Number(court.id),
      name: court.name,
    }))

    const schedule = courtResult.rows.map((court) => {
      const slots = []
      const opening = court.opening_time
      const closing = court.closing_time

      if (
        !court.is_closed &&
        opening &&
        closing &&
        timeToMinutes(closing) > timeToMinutes(opening)
      ) {
        const openingMinutes = timeToMinutes(opening)
        const closingMinutes = timeToMinutes(closing)
        const bookings = bookingsByCourt.get(Number(court.id)) || []

        for (
          let startMinutes = openingMinutes;
          startMinutes + 60 <= closingMinutes;
          startMinutes += 60
        ) {
          const endMinutes = startMinutes + 60
          const startAt = slotTimestamp(date, startMinutes)
          const endAt = slotTimestamp(date, endMinutes)

          const startMs = new Date(startAt).getTime()
          const endMs = new Date(endAt).getTime()

          const isBooked = bookings.some(
            (booking) =>
              booking.start < endMs &&
              booking.end > startMs
          )

          slots.push({
            time: formatTime(startMinutes),
            available: !isBooked,
          })
        }
      }

      return {
        id: Number(court.id),
        name: court.name,
        surface: court.surface,
        hourlyRateCents: Math.round(Number(court.hourly_rate) * 100),
        slots,
      }
    })

    return response.json({
      courts,
      schedule,
      serverTime: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Availability query failed:', error.message)

    return response.status(503).json({
      message: 'Court availability could not be loaded. Try again shortly.',
    })
  }
})

// POST /api/bookings
// Guest customers can request multiple hours without creating an account.
app.post('/api/bookings', async (request, response) => {
  response.set('Cache-Control', 'no-store')

  const {
    courtId,
    date,
    times,
    customerName,
    contactNumber,
    email,
    specialRequests,
  } = request.body ?? {}

  const cleanName =
    typeof customerName === 'string' ? customerName.trim() : ''

  const cleanContact =
    typeof contactNumber === 'string' ? contactNumber.trim() : ''

  const cleanEmail =
    typeof email === 'string' ? email.trim() : ''

  const cleanRequests =
    typeof specialRequests === 'string' ? specialRequests.trim() : ''

  if (!validCourtId(courtId)) {
    return response.status(400).json({
      message: 'Please select a valid court.',
    })
  }

  if (!validDate(date)) {
    return response.status(400).json({
      message: 'Please select a valid booking date.',
    })
  }

  if (
    !Array.isArray(times) ||
    times.length < 1 ||
    times.length > 8
  ) {
    return response.status(400).json({
      message: 'Select between 1 and 8 booking hours.',
    })
  }

  const validTimes = times.every(
    (time) =>
      typeof time === 'string' &&
      /^(?:[01]\d|2[0-3]):00$/.test(time)
  )

  if (!validTimes || new Set(times).size !== times.length) {
    return response.status(400).json({
      message: 'One or more selected booking times are invalid or duplicated.',
    })
  }

  if (cleanName.length < 2 || cleanName.length > 120) {
    return response.status(400).json({
      message: 'Enter your name (2 to 120 characters).',
    })
  }

  if (
    cleanContact.length < 7 ||
    cleanContact.length > 30 ||
    !/^[0-9+\-() ]+$/.test(cleanContact)
  ) {
    return response.status(400).json({
      message: 'Enter a valid contact number.',
    })
  }

  if (
    cleanEmail.length > 254 ||
    (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
  ) {
    return response.status(400).json({
      message: 'Enter a valid email address.',
    })
  }

  if (cleanRequests.length > 1000) {
    return response.status(400).json({
      message: 'Special requests must be 1,000 characters or fewer.',
    })
  }

  // Sort the times so requests are stored consistently.
  const selectedTimes = [...times].sort(
    (a, b) => timeToMinutes(a) - timeToMinutes(b)
  )

  const selectedSlots = selectedTimes.map((time) => {
    const startMinutes = timeToMinutes(time)
    const endMinutes = startMinutes + 60

    return {
      time,
      startAt: slotTimestamp(date, startMinutes),
      endAt: slotTimestamp(date, endMinutes),
      startMinutes,
      endMinutes,
    }
  })

  const client = await pool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay()

    // Verify the selected court, its schedule, and its actual hourly rate.
    const scheduleResult = await client.query(
      `
        SELECT
          c.court_id,
          c.court_name,
          c.hourly_rate,
          s.opening_time,
          s.closing_time,
          s.is_closed
        FROM court_booking.courts c
        JOIN court_booking.court_schedules s
          ON s.court_id = c.court_id
        WHERE c.court_id = $1
          AND c.is_active = TRUE
          AND s.day_of_week = $2
        FOR SHARE OF c, s
      `,
      [Number(courtId), dayOfWeek],
    )

    if (scheduleResult.rows.length === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(400).json({
        message: 'The selected court is not available on that date.',
      })
    }

    const court = scheduleResult.rows[0]

    if (
      court.is_closed ||
      !court.opening_time ||
      !court.closing_time
    ) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(400).json({
        message: 'The selected court is closed on that date.',
      })
    }

    const openingMinutes = timeToMinutes(court.opening_time)
    const closingMinutes = timeToMinutes(court.closing_time)

    // Validate every selected interval independently.
    for (const slot of selectedSlots) {
      if (
        slot.startMinutes < openingMinutes ||
        slot.endMinutes > closingMinutes
      ) {
        await client.query('ROLLBACK')
        transactionStarted = false

        return response.status(400).json({
          message: `The selected time ${slot.time} is outside the court operating hours.`,
        })
      }

      const conflictResult = await client.query(
        `
          SELECT EXISTS (
            SELECT 1
            FROM court_booking.bookings
            WHERE status = 'confirmed'
              AND court_id = $1
              AND start_at < $3
              AND end_at > $2
          ) AS is_conflicting,
          ($2::timestamptz > NOW()) AS is_future
        `,
        [Number(courtId), slot.startAt, slot.endAt],
      )

      if (!conflictResult.rows[0].is_future) {
        await client.query('ROLLBACK')
        transactionStarted = false

        return response.status(400).json({
          message: `The selected time ${slot.time} is in the past. Please choose another time.`,
        })
      }

      if (conflictResult.rows[0].is_conflicting) {
        await client.query('ROLLBACK')
        transactionStarted = false

        return response.status(409).json({
          message: `The selected time ${slot.time} has already been booked. Please review your selection.`,
        })
      }
    }

    // The database, not the browser, determines the final price.
    const hourlyRate = Number(court.hourly_rate)
    const totalAmount = Number(
      (hourlyRate * selectedSlots.length).toFixed(2)
    )

    // Create one parent request for all selected hours.
    const groupResult = await client.query(
      `
        INSERT INTO court_booking.booking_groups (
          customer_name,
          contact_number,
          email,
          preferred_court_id,
          total_amount,
          status,
          special_requests
        )
        VALUES ($1, $2, $3, $4, $5, 'pending', $6)
        RETURNING
          booking_group_id,
          customer_name,
          preferred_court_id,
          total_amount,
          status,
          requested_at
      `,
      [
        cleanName,
        cleanContact,
        cleanEmail || null,
        Number(courtId),
        totalAmount,
        cleanRequests || null,
      ],
    )

    const group = groupResult.rows[0]
    const bookingRows = []

    // Create one booking interval for each selected hour.
    for (const slot of selectedSlots) {
      const bookingResult = await client.query(
        `
          INSERT INTO court_booking.bookings (
            booking_group_id,
            customer_name,
            contact_number,
            email,
            preferred_court_id,
            court_id,
            start_at,
            end_at,
            status,
            special_requests,
            requested_at
          )
          VALUES (
            $1, $2, $3, $4, $5, NULL,
            $6, $7, 'pending', $8, $9
          )
          RETURNING
            booking_id,
            start_at,
            end_at,
            status
        `,
        [
          group.booking_group_id,
          cleanName,
          cleanContact,
          cleanEmail || null,
          Number(courtId),
          slot.startAt,
          slot.endAt,
          cleanRequests || null,
          group.requested_at,
        ],
      )

      bookingRows.push(bookingResult.rows[0])
    }

    await client.query('COMMIT')
    transactionStarted = false

    return response.status(201).json({
      message: 'Your booking request has been submitted.',
      bookingGroup: {
        bookingGroupId: Number(group.booking_group_id),
        customerName: group.customer_name,
        courtId: Number(group.preferred_court_id),
        courtName: court.court_name,
        hourlyRate: hourlyRate,
        totalHours: bookingRows.length,
        totalAmount: Number(group.total_amount),
        status: group.status,
        requestedAt: group.requested_at,
        slots: bookingRows.map((booking) => ({
          bookingId: Number(booking.booking_id),
          startAt: booking.start_at,
          endAt: booking.end_at,
          status: booking.status,
        })),
      },
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }

    console.error('Booking submission failed:', error.message)

    return response.status(500).json({
      message: 'Your booking request could not be submitted. Please try again.',
    })
  } finally {
    client.release()
  }
})

// POST /api/booking-groups/:bookingGroupId/payment
// Stores one GCash receipt and one payment record for the entire booking group.
app.post('/api/booking-groups/:bookingGroupId/payment', async (request, response) => {
  response.set('Cache-Control', 'no-store')

  const rawId = request.params.bookingGroupId
  if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
    return response.status(400).json({ message: 'Invalid booking request number.' })
  }

  const {
    paymentMethod,
    referenceNumber,
    receipt,
  } = request.body ?? {}

  const cleanMethod = typeof paymentMethod === 'string' ? paymentMethod.trim() : ''
  const cleanReference =
    typeof referenceNumber === 'string' ? referenceNumber.trim() : ''

  if (cleanMethod !== 'GCash') {
    return response.status(400).json({ message: 'Choose GCash as the payment method.' })
  }

  if (cleanReference.length > 120) {
    return response.status(400).json({ message: 'The reference number is too long.' })
  }

  if (typeof receipt !== 'string') {
    return response.status(400).json({ message: 'Upload your payment receipt.' })
  }

  const match = receipt.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+=*)$/)
  if (!match) {
    return response.status(400).json({ message: 'Receipt must be a JPG, JPEG, or PNG image.' })
  }

  const mimeType = match[1]
  const imageBuffer = Buffer.from(match[2], 'base64')
  const maxReceiptBytes = 10 * 1024 * 1024

  if (!imageBuffer.length || imageBuffer.length > maxReceiptBytes) {
    return response.status(400).json({ message: 'Receipt image must be 10 MB or smaller.' })
  }

  // Check the actual image signature rather than trusting the browser MIME type.
  const isPng =
    mimeType === 'image/png' &&
    imageBuffer.length >= 8 &&
    imageBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isJpeg =
    mimeType === 'image/jpeg' &&
    imageBuffer.length >= 3 &&
    imageBuffer[0] === 0xff &&
    imageBuffer[1] === 0xd8 &&
    imageBuffer[2] === 0xff

  if (!isPng && !isJpeg) {
    return response.status(400).json({ message: 'The uploaded file is not a valid JPG or PNG image.' })
  }

  const extension = isPng ? '.png' : '.jpg'
  const filename = `${randomUUID()}${extension}`
  const receiptPath = path.join(receiptDirectory, filename)
  const proofUrl = `uploads/receipts/${filename}`

  let receiptWritten = false
  const client = await pool.connect()
  let transactionStarted = false

  try {
    await mkdir(receiptDirectory, { recursive: true })
    await writeFile(receiptPath, imageBuffer, { flag: 'wx' })
    receiptWritten = true

    await client.query('BEGIN')
    transactionStarted = true

    const groupResult = await client.query(
      `
        SELECT booking_group_id, total_amount, status
        FROM court_booking.booking_groups
        WHERE booking_group_id = $1
        FOR UPDATE
      `,
      [Number(rawId)]
    )

    if (groupResult.rows.length === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false
      await unlink(receiptPath).catch(() => {})
      receiptWritten = false
      return response.status(404).json({ message: 'Booking request not found.' })
    }

    const existingPayment = await client.query(
      `
        SELECT payment_id
        FROM court_booking.payments
        WHERE booking_group_id = $1
        LIMIT 1
      `,
      [Number(rawId)]
    )

    if (existingPayment.rows.length > 0) {
      await client.query('ROLLBACK')
      transactionStarted = false
      await unlink(receiptPath).catch(() => {})
      receiptWritten = false
      return response.status(409).json({
        message: 'A payment receipt has already been submitted for this booking request.'
      })
    }

    const group = groupResult.rows[0]
    const paymentResult = await client.query(
      `
        INSERT INTO court_booking.payments (
          booking_group_id,
          amount,
          payment_method,
          reference_number,
          proof_url,
          status
        )
        VALUES ($1, $2, $3, $4, $5, 'pending_verification')
        RETURNING payment_id, booking_group_id, amount, payment_method,
                  reference_number, proof_url, status, created_at
      `,
      [
        Number(rawId),
        group.total_amount,
        cleanMethod,
        cleanReference || null,
        proofUrl,
      ]
    )

    await client.query('COMMIT')
    transactionStarted = false

    const payment = paymentResult.rows[0]
    return response.status(201).json({
      message: 'Payment receipt submitted for verification.',
      payment: {
        paymentId: Number(payment.payment_id),
        bookingGroupId: Number(payment.booking_group_id),
        amount: Number(payment.amount),
        paymentMethod: payment.payment_method,
        referenceNumber: payment.reference_number,
        proofUrl: payment.proof_url,
        status: payment.status,
        createdAt: payment.created_at,
      },
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }
    if (receiptWritten) {
      await unlink(receiptPath).catch(() => {})
    }

    if (error.code === '23505') {
      return response.status(409).json({
        message: 'A payment receipt has already been submitted for this booking request.'
      })
    }

    console.error('Payment receipt submission failed:', error.message)
    return response.status(500).json({
      message: 'The payment receipt could not be saved. Please try again.'
    })
  } finally {
    client.release()
  }
})

// Owner and Staff API routes.
// Keep this AFTER the existing API routes and BEFORE the API error handler.
app.use('/api', adminRouter)

// API error handler.
app.use('/api', (error, _request, response, _next) => {
  const status =
    error.status === 413 ? 413 :
    error.status === 400 ? 400 :
    500

  response
    .set('Cache-Control', 'no-store')
    .status(status)
    .json({
      message: 'The request could not be processed.',
    })
})

// Unknown API routes.
app.use('/api', (_request, response) => {
  response.status(404).json({
    message: 'This API route does not exist.',
  })
})

// Serve the built React application at /admin in production.
app.get('/admin', (_request, response) => {
  response.sendFile(path.join(distPath, 'index.html'))
})

// Serve the built React application in production.
app.use(express.static(distPath))

// Initialize admin tables and the initial owner before starting the server.
initializeAdminSystem()
  .then(() => {
    app.listen(PORT, HOST, () => {
      console.log(`Pickleball server listening at http://localhost:${PORT}`)
      console.log(`Owner/staff portal: http://localhost:${PORT}/admin`)
    })
  })
  .catch((error) => {
    console.error('Admin system initialization failed:', error.message)
    process.exit(1)
  })
