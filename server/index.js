
import { fileURLToPath } from 'node:url'
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
} from 'node:crypto'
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

    // Find scheduled maintenance that overlaps the selected date.
    const maintenanceResult = await pool.query(
      `
        SELECT court_id, start_at, end_at
        FROM court_booking.court_maintenance
        WHERE status = 'scheduled'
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

    const maintenanceByCourt = new Map()

    for (const maintenance of maintenanceResult.rows) {
      const id = Number(maintenance.court_id)

      if (!maintenanceByCourt.has(id)) {
        maintenanceByCourt.set(id, [])
      }

      maintenanceByCourt.get(id).push({
        start: new Date(maintenance.start_at).getTime(),
        end: new Date(maintenance.end_at).getTime(),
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
        const maintenance = maintenanceByCourt.get(Number(court.id)) || []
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
          const isUnderMaintenance = maintenance.some(
            (period) =>
              period.start < endMs &&
              period.end > startMs
          )
          slots.push({
            time: formatTime(startMinutes),
            available: !isBooked && !isUnderMaintenance,
            underMaintenance: isUnderMaintenance,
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
          SELECT
            EXISTS (
              SELECT 1
              FROM court_booking.bookings
              WHERE status = 'confirmed'
                AND court_id = $1
                AND start_at < $3
                AND end_at > $2
            ) AS is_conflicting,

            EXISTS (
              SELECT 1
              FROM court_booking.court_maintenance
              WHERE status = 'scheduled'
                AND court_id = $1
                AND start_at < $3
                AND end_at > $2
            ) AS is_maintenance,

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

            if (conflictResult.rows[0].is_maintenance) {
        await client.query('ROLLBACK')
        transactionStarted = false

        return response.status(409).json({
          message: `The selected time ${slot.time} is unavailable due to court maintenance. Please choose another time.`,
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

                // Generate credentials for the entire reservation group.
                // The raw access code is returned once to the customer.
                // Only its SHA-256 hash is stored in PostgreSQL.
                const reservationReference =
                  `RSV-${randomBytes(8).toString('hex').toUpperCase()}`

                const accessCode = randomBytes(16).toString('base64url')

                const accessCodeHash = createHash('sha256')
                  .update(accessCode)
                  .digest('hex')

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
                      special_requests,
                      reservation_reference,
                      access_code_hash
                    )
                    VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8)
                    RETURNING
                      booking_group_id,
                      customer_name,
                      preferred_court_id,
                      total_amount,
                      status,
                      requested_at,
                      reservation_reference
                  `,
                  [
                    cleanName,
                    cleanContact,
                    cleanEmail || null,
                    Number(courtId),
                    totalAmount,
                    cleanRequests || null,
                    reservationReference,
                    accessCodeHash,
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

                  // Display these credentials to the customer immediately.
                  // Do not retrieve or expose the original access code again.
                  reservationAccess: {
                    reference: group.reservation_reference,
                    accessCode,
                  },

                  bookingGroup: {
                    bookingGroupId: Number(group.booking_group_id),
                    customerName: group.customer_name,
                    courtId: Number(group.preferred_court_id),
                    courtName: court.court_name,
                    hourlyRate,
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

// POST /api/reservations/lookup
// Allows customers to retrieve their reservation using their private credentials.
app.post('/api/reservations/lookup', async (request, response) => {
  response.set('Cache-Control', 'no-store')

  const reference =
    typeof request.body?.reference === 'string'
      ? request.body.reference.trim().toUpperCase()
      : ''

  const accessCode =
    typeof request.body?.accessCode === 'string'
      ? request.body.accessCode.trim()
      : ''

  if (!/^RSV-[A-F0-9]{16}$/.test(reference) ||
      !/^[A-Za-z0-9_-]{22}$/.test(accessCode)) {
    return response.status(400).json({
      message: 'Enter a valid reservation reference and access code.',
    })
  }

  try {
    const groupResult = await pool.query(
      `
        SELECT
          booking_group_id,
          customer_name,
          preferred_court_id,
          total_amount,
          status,
          requested_at,
          reservation_reference,
          access_code_hash
        FROM court_booking.booking_groups
        WHERE reservation_reference = $1
        LIMIT 1
      `,
      [reference]
    )

    const group = groupResult.rows[0]

    // Use the same generic response for unknown references and wrong codes.
    if (!group || !group.access_code_hash) {
      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const storedHash = String(group.access_code_hash).trim()
    const suppliedHash = createHash('sha256')
      .update(accessCode)
      .digest('hex')

    if (!/^[a-f0-9]{64}$/i.test(storedHash)) {
      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const storedBuffer = Buffer.from(storedHash, 'hex')
    const suppliedBuffer = Buffer.from(suppliedHash, 'hex')

    if (!timingSafeEqual(storedBuffer, suppliedBuffer)) {
      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const slotsResult = await pool.query(
      `
        SELECT
          b.booking_id,
          b.start_at,
          b.end_at,
          b.status,
          COALESCE(
            b.court_id,
            b.preferred_court_id,
            bg.preferred_court_id
          ) AS court_id,
          c.court_name
        FROM court_booking.bookings b
        JOIN court_booking.booking_groups bg
          ON bg.booking_group_id = b.booking_group_id
        LEFT JOIN court_booking.courts c
          ON c.court_id = COALESCE(
            b.court_id,
            b.preferred_court_id,
            bg.preferred_court_id
          )
        WHERE b.booking_group_id = $1
        ORDER BY b.start_at ASC
      `,
      [group.booking_group_id]
    )

    const paymentResult = await pool.query(
      `
        SELECT
          payment_id,
          amount,
          payment_method,
          reference_number,
          status,
          created_at
        FROM court_booking.payments
        WHERE booking_group_id = $1
        LIMIT 1
      `,
      [group.booking_group_id]
    )

    const payment = paymentResult.rows[0] ?? null

    return response.status(200).json({
      message: 'Reservation retrieved successfully.',
      reservation: {
        reference: group.reservation_reference,
        bookingGroupId: Number(group.booking_group_id),
        customerName: group.customer_name,
        courtId: group.preferred_court_id
          ? Number(group.preferred_court_id)
          : null,
        totalAmount: Number(group.total_amount),
        status: group.status,
        requestedAt: group.requested_at,
        slots: slotsResult.rows.map((slot) => ({
          bookingId: Number(slot.booking_id),
          courtId: slot.court_id ? Number(slot.court_id) : null,
          courtName: slot.court_name,
          startAt: slot.start_at,
          endAt: slot.end_at,
          status: slot.status,
        })),
        payment: payment
          ? {
              paymentId: Number(payment.payment_id),
              amount: Number(payment.amount),
              paymentMethod: payment.payment_method,
              referenceNumber: payment.reference_number,
              status: payment.status,
              createdAt: payment.created_at,
            }
          : null,
      },
    })
  } catch (error) {
    console.error('Reservation lookup failed:', error.message)

    return response.status(500).json({
      message: 'The reservation could not be retrieved. Please try again.',
    })
  }
})
// POST /api/reservations/request-reschedule
// Customers can request a new start time for their entire reservation group.
app.post('/api/reservations/request-reschedule', async (request, response) => {
  response.set('Cache-Control', 'no-store')

  const reference =
    typeof request.body?.reference === 'string'
      ? request.body.reference.trim().toUpperCase()
      : ''

  const accessCode =
    typeof request.body?.accessCode === 'string'
      ? request.body.accessCode.trim()
      : ''

  const proposedStartAt =
    typeof request.body?.proposedStartAt === 'string'
      ? request.body.proposedStartAt.trim()
      : ''

  const customerNote =
    typeof request.body?.customerNote === 'string'
      ? request.body.customerNote.trim()
      : ''

  if (
    !/^RSV-[A-F0-9]{16}$/.test(reference) ||
    !/^[A-Za-z0-9_-]{22}$/.test(accessCode)
  ) {
    return response.status(400).json({
      message: 'Enter a valid reservation reference and access code.',
    })
  }

  // Require an ISO date/time with an explicit timezone.
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(proposedStartAt)
  ) {
    return response.status(400).json({
      message: 'Choose a valid new reservation date and time.',
    })
  }

  const proposedDate = new Date(proposedStartAt)

  if (
    Number.isNaN(proposedDate.getTime()) ||
    proposedDate.getTime() <= Date.now()
  ) {
    return response.status(400).json({
      message: 'The requested new start time must be in the future.',
    })
  }

  if (customerNote.length > 1000) {
    return response.status(400).json({
      message: 'Your note must not exceed 1,000 characters.',
    })
  }

  const client = await pool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true

    const groupResult = await client.query(
      `
        SELECT
          booking_group_id,
          access_code_hash
        FROM court_booking.booking_groups
        WHERE reservation_reference = $1
        FOR UPDATE
      `,
      [reference]
    )

    const group = groupResult.rows[0]

    if (!group || !group.access_code_hash) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const storedHash = String(group.access_code_hash).trim()
    const suppliedHash = createHash('sha256')
      .update(accessCode)
      .digest('hex')

    if (!/^[a-f0-9]{64}$/i.test(storedHash)) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const storedBuffer = Buffer.from(storedHash, 'hex')
    const suppliedBuffer = Buffer.from(suppliedHash, 'hex')

    if (!timingSafeEqual(storedBuffer, suppliedBuffer)) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(401).json({
        message: 'Invalid reservation reference or access code.',
      })
    }

    const bookingsResult = await client.query(
      `
        SELECT booking_id, status, start_at, end_at, court_id
        FROM court_booking.bookings
        WHERE booking_group_id = $1
        ORDER BY start_at ASC
        FOR UPDATE
      `,
      [group.booking_group_id]
    )

    if (bookingsResult.rows.length === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(404).json({
        message: 'No bookings were found for this reservation.',
      })
    }

    const inactiveBooking = bookingsResult.rows.some(
      (booking) => !['pending', 'confirmed'].includes(booking.status)
    )

    if (inactiveBooking) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return response.status(409).json({
        message: 'This reservation cannot be rescheduled because one or more bookings are no longer active.',
      })
    }

    const requestResult = await client.query(
      `
        INSERT INTO court_booking.reservation_requests (
          booking_group_id,
          request_type,
          proposed_start_at,
          status,
          customer_note
        )
        VALUES ($1, 'schedule_change', $2, 'pending', $3)
        RETURNING request_id, proposed_start_at, status, created_at
      `,
      [
        group.booking_group_id,
        proposedDate.toISOString(),
        customerNote || null,
      ]
    )

    await client.query('COMMIT')
    transactionStarted = false

    const savedRequest = requestResult.rows[0]

    return response.status(201).json({
      message: 'Your reschedule request has been submitted for admin review.',
      request: {
        requestId: Number(savedRequest.request_id),
        type: 'schedule_change',
        proposedStartAt: savedRequest.proposed_start_at,
        status: savedRequest.status,
        createdAt: savedRequest.created_at,
      },
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }

    if (error.code === '23505') {
      return response.status(409).json({
        message: 'You already have a pending request for this reservation. Wait for the admin to review it.',
      })
    }

    console.error('Reschedule request failed:', error.message)

    return response.status(500).json({
      message: 'Your reschedule request could not be submitted. Please try again.',
    })
  } finally {
    client.release()
  }
})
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
