import express from 'express'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile, unlink, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import pool from './config/db.js'

const router = express.Router()
const qrDirectory = fileURLToPath(new URL('./uploads/payment-qr/', import.meta.url))
const receiptDirectory = fileURLToPath(new URL('./uploads/receipts/', import.meta.url))
const MAX_QR_BYTES = 5 * 1024 * 1024

function jwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set in .env and contain at least 32 characters.')
  }
  return secret
}

function safeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function createToken(user) {
  return jwt.sign(
    { sub: String(user.user_id), role: user.role, email: user.email },
    jwtSecret(),
    { expiresIn: '8h', issuer: 'pickleball-court-system', audience: 'pickleball-admin' }
  )
}

function requireAuth(request, response, next) {
  const header = request.get('authorization') || ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match) {
    return response.status(401).json({ message: 'Please log in to continue.' })
  }

  try {
    request.admin = jwt.verify(match[1], jwtSecret(), {
      issuer: 'pickleball-court-system',
      audience: 'pickleball-admin',
    })
    next()
  } catch {
    return response.status(401).json({ message: 'Your session has expired. Please log in again.' })
  }
}

function requireOwner(request, response, next) {
  if (request.admin?.role !== 'owner') {
    return response.status(403).json({ message: 'Only the owner can manage staff accounts.' })
  }
  next()
}

async function activeUser(request, response, next) {
  try {
    const result = await pool.query(
      `SELECT user_id, email, full_name, role, is_active
       FROM court_booking.admin_users
       WHERE user_id = $1`,
      [Number(request.admin.sub)]
    )
    const user = result.rows[0]
    if (!user || !user.is_active) {
      return response.status(401).json({ message: 'This account is inactive. Contact the owner.' })
    }
    request.adminUser = user
    next()
  } catch (error) {
    console.error('Admin account verification failed:', error.message)
    response.status(503).json({ message: 'Account verification is temporarily unavailable.' })
  }
}

export async function initializeAdminSystem() {
  jwtSecret()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS court_booking.admin_users (
      user_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(254) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'staff')),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS court_booking.payment_settings (
      setting_key VARCHAR(60) PRIMARY KEY,
      image_filename VARCHAR(255) NOT NULL,
      mime_type VARCHAR(40) NOT NULL,
      updated_by BIGINT REFERENCES court_booking.admin_users(user_id),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Admin accounts are deliberately separate from customer/application users.
    -- These columns record admin review without misusing legacy users foreign keys.
    ALTER TABLE court_booking.payments
      ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

    ALTER TABLE court_booking.booking_groups
      ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;

    ALTER TABLE court_booking.bookings
      ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_payments_review_queue
      ON court_booking.payments (status, created_at)
      WHERE booking_group_id IS NOT NULL;
  `)

  const ownerEmail = safeEmail(process.env.OWNER_EMAIL)
  const ownerPassword = process.env.OWNER_PASSWORD
  const ownerName = (process.env.OWNER_NAME || 'System Owner').trim()

  if (!ownerEmail || !validEmail(ownerEmail)) {
    throw new Error('Set a valid OWNER_EMAIL in .env before starting the server.')
  }
  if (typeof ownerPassword !== 'string' || ownerPassword.length < 12) {
    throw new Error('Set OWNER_PASSWORD in .env to a password with at least 12 characters.')
  }
  if (ownerName.length < 2 || ownerName.length > 120) {
    throw new Error('OWNER_NAME must contain 2 to 120 characters.')
  }

  const ownerCount = await pool.query(
    `SELECT COUNT(*)::int AS count FROM court_booking.admin_users WHERE role = 'owner'`
  )

  if (ownerCount.rows[0].count === 0) {
    const existingEmail = await pool.query(
      `SELECT user_id FROM court_booking.admin_users WHERE email = $1`,
      [ownerEmail]
    )
    if (existingEmail.rows.length) {
      throw new Error('OWNER_EMAIL is already assigned to a non-owner account. Choose another email.')
    }

    const hash = await bcrypt.hash(ownerPassword, 12)
    await pool.query(
      `INSERT INTO court_booking.admin_users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'owner')`,
      [ownerName, ownerEmail, hash]
    )
    console.log(`Initial owner account created for ${ownerEmail}.`)
  } else {
    console.log('Owner account already exists; initial owner was not recreated.')
  }
}


// Owner and Staff can view pending group payments and their booking details.
router.get('/admin/payments', requireAuth, activeUser, async (request, response) => {
  const status = typeof request.query.status === 'string'
    ? request.query.status
    : 'pending_verification'
  const allowedStatuses = new Set(['pending_verification', 'verified', 'rejected', 'refunded'])
  if (!allowedStatuses.has(status)) {
    return response.status(400).json({ message: 'Invalid payment status filter.' })
  }

  try {
    const result = await pool.query(
      `SELECT
         p.payment_id,
         p.amount,
         p.payment_method,
         p.reference_number,
         p.status AS payment_status,
         p.created_at AS submitted_at,
         bg.booking_group_id,
         bg.customer_name,
         bg.contact_number,
         bg.email,
         bg.total_amount,
         bg.status AS booking_status,
         bg.requested_at,
         c.court_name,
         COALESCE(
           json_agg(
             json_build_object(
               'bookingId', b.booking_id,
               'startAt', b.start_at,
               'endAt', b.end_at
             ) ORDER BY b.start_at
           ) FILTER (WHERE b.booking_id IS NOT NULL),
           '[]'::json
         ) AS slots
       FROM court_booking.payments p
       JOIN court_booking.booking_groups bg
         ON bg.booking_group_id = p.booking_group_id
       LEFT JOIN court_booking.bookings b
         ON b.booking_group_id = bg.booking_group_id
       LEFT JOIN court_booking.courts c
         ON c.court_id = bg.preferred_court_id
       WHERE p.status = $1
         AND p.booking_group_id IS NOT NULL
       GROUP BY p.payment_id, bg.booking_group_id, c.court_name
       ORDER BY p.created_at ASC`,
      [status]
    )

    response.set('Cache-Control', 'no-store').json({
      payments: result.rows.map((row) => ({
        id: Number(row.payment_id),
        amount: Number(row.amount),
        paymentMethod: row.payment_method,
        referenceNumber: row.reference_number,
        status: row.payment_status,
        submittedAt: row.submitted_at,
        bookingGroupId: Number(row.booking_group_id),
        customerName: row.customer_name,
        contactNumber: row.contact_number,
        email: row.email,
        totalAmount: Number(row.total_amount),
        bookingStatus: row.booking_status,
        requestedAt: row.requested_at,
        courtName: row.court_name || 'Court not assigned',
        slots: row.slots,
        receiptUrl: `/api/admin/payments/${row.payment_id}/receipt`,
      })),
    })
  } catch (error) {
    console.error('Admin payment list failed:', error.message)
    response.status(503).json({ message: 'Pending payments could not be loaded.' })
  }
})

// Receipt files are private and can only be retrieved by authenticated admins.
router.get('/admin/payments/:id/receipt', requireAuth, activeUser, async (request, response) => {
  const id = request.params.id
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return response.status(400).json({ message: 'Invalid payment record.' })
  }

  try {
    const result = await pool.query(
      `SELECT proof_url FROM court_booking.payments
       WHERE payment_id = $1 AND booking_group_id IS NOT NULL`,
      [Number(id)]
    )
    if (!result.rows.length || !result.rows[0].proof_url) {
      return response.status(404).json({ message: 'Payment receipt not found.' })
    }

    const storedPath = result.rows[0].proof_url
    if (!storedPath.startsWith('uploads/receipts/')) {
      return response.status(404).json({ message: 'Payment receipt path is invalid.' })
    }

    const filename = path.basename(storedPath)
    const filePath = path.resolve(receiptDirectory, filename)
    if (!filename || !filePath.startsWith(`${path.resolve(receiptDirectory)}${path.sep}`)) {
      return response.status(404).json({ message: 'Payment receipt not found.' })
    }

    await stat(filePath)
    response.set('Cache-Control', 'no-store')
    response.set('X-Content-Type-Options', 'nosniff')
    return response.sendFile(filePath)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return response.status(404).json({ message: 'The receipt file is missing from server storage.' })
    }
    console.error('Admin receipt lookup failed:', error.message)
    return response.status(503).json({ message: 'Payment receipt is temporarily unavailable.' })
  }
})

// Approve or reject a payment and update its booking group atomically.
router.patch('/admin/payments/:id/review', requireAuth, activeUser, async (request, response) => {
  const id = request.params.id
  const decision = request.body?.decision
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return response.status(400).json({ message: 'Invalid payment record.' })
  }
  if (!['approve', 'reject'].includes(decision)) {
    return response.status(400).json({ message: 'Choose approve or reject.' })
  }

  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true

    const paymentResult = await client.query(
      `SELECT
         p.payment_id, p.status AS payment_status, p.booking_group_id,
         bg.status AS booking_status, bg.preferred_court_id
       FROM court_booking.payments p
       JOIN court_booking.booking_groups bg
         ON bg.booking_group_id = p.booking_group_id
       WHERE p.payment_id = $1
       FOR UPDATE OF p, bg`,
      [Number(id)]
    )

    if (!paymentResult.rows.length) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return response.status(404).json({ message: 'Payment record not found.' })
    }

    const payment = paymentResult.rows[0]
    if (payment.payment_status !== 'pending_verification' || payment.booking_status !== 'pending') {
      await client.query('ROLLBACK')
      transactionStarted = false
      return response.status(409).json({ message: 'This payment or booking has already been reviewed.' })
    }

    const adminId = Number(request.adminUser.user_id)
    const groupId = Number(payment.booking_group_id)

    if (decision === 'approve') {
      if (!payment.preferred_court_id) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return response.status(409).json({ message: 'The booking has no requested court to assign.' })
      }

      const courtResult = await client.query(
        `SELECT court_id FROM court_booking.courts
         WHERE court_id = $1 AND is_active = TRUE`,
        [payment.preferred_court_id]
      )
      if (!courtResult.rowCount) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return response.status(409).json({ message: 'The requested court is unavailable.' })
      }

      await client.query(
        `UPDATE court_booking.payments
         SET status = 'verified',
             reviewed_by_admin = $2,
             reviewed_at = NOW(),
             verified_at = NOW(),
             updated_at = NOW()
         WHERE payment_id = $1`,
        [Number(id), adminId]
      )
      await client.query(
        `UPDATE court_booking.booking_groups
         SET status = 'confirmed',
             reviewed_by_admin = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE booking_group_id = $1`,
        [groupId, adminId]
      )
      const bookingsResult = await client.query(
        `UPDATE court_booking.bookings
         SET court_id = $2,
             status = 'confirmed',
             reviewed_by_admin = $3,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE booking_group_id = $1 AND status = 'pending'`,
        [groupId, payment.preferred_court_id, adminId]
      )
      if (!bookingsResult.rowCount) {
        throw new Error('No pending booking slots were found for this booking group.')
      }
    } else {
      await client.query(
        `UPDATE court_booking.payments
         SET status = 'rejected',
             reviewed_by_admin = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE payment_id = $1`,
        [Number(id), adminId]
      )
      await client.query(
        `UPDATE court_booking.booking_groups
         SET status = 'declined',
             reviewed_by_admin = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE booking_group_id = $1`,
        [groupId, adminId]
      )
      const bookingsResult = await client.query(
        `UPDATE court_booking.bookings
         SET status = 'declined',
             reviewed_by_admin = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE booking_group_id = $1 AND status = 'pending'`,
        [groupId, adminId]
      )
      if (!bookingsResult.rowCount) {
        throw new Error('No pending booking slots were found for this booking group.')
      }
    }

    await client.query('COMMIT')
    transactionStarted = false
    return response.json({
      message: decision === 'approve'
        ? 'Payment verified and booking confirmed.'
        : 'Payment rejected and booking declined.',
      paymentId: Number(id),
      status: decision === 'approve' ? 'verified' : 'rejected',
    })
  } catch (error) {
    if (transactionStarted) await client.query('ROLLBACK').catch(() => {})
    if (error.code === '23P01') {
      return response.status(409).json({
        message: 'This time slot overlaps an existing confirmed booking. The payment was not approved.',
      })
    }
    if (error.message === 'No pending booking slots were found for this booking group.') {
      return response.status(409).json({ message: error.message })
    }
    console.error('Admin payment review failed:', error.message)
    return response.status(503).json({ message: 'The payment could not be reviewed. Please try again.' })
  } finally {
    client.release()
  }
})

// Public customer endpoint: reveals only whether a QR exists and its image URL.
router.get('/payment-settings/gcash-qr', async (_request, response) => {
  response.set('Cache-Control', 'no-store')
  try {
    const result = await pool.query(
      `SELECT updated_at FROM court_booking.payment_settings
       WHERE setting_key = 'gcash_qr'`
    )
    if (!result.rows.length) {
      return response.json({ available: false, imageUrl: null, updatedAt: null })
    }
    return response.json({
      available: true,
      imageUrl: '/api/payment-settings/gcash-qr/image',
      updatedAt: result.rows[0].updated_at,
    })
  } catch (error) {
    console.error('GCash QR lookup failed:', error.message)
    return response.status(503).json({ message: 'The payment QR code is temporarily unavailable.' })
  }
})

// Public image endpoint; uploaded files are not exposed as a static directory.
router.get('/payment-settings/gcash-qr/image', async (_request, response) => {
  response.set('Cache-Control', 'no-store')
  try {
    const result = await pool.query(
      `SELECT image_filename, mime_type FROM court_booking.payment_settings
       WHERE setting_key = 'gcash_qr'`
    )
    if (!result.rows.length) {
      return response.status(404).json({ message: 'The GCash QR code has not been uploaded yet.' })
    }

    const filename = result.rows[0].image_filename
    const filePath = path.resolve(qrDirectory, filename)
    if (!filePath.startsWith(`${path.resolve(qrDirectory)}${path.sep}`)) {
      return response.status(404).json({ message: 'The payment QR image could not be found.' })
    }

    await stat(filePath)
    response.type(result.rows[0].mime_type)
    response.set('X-Content-Type-Options', 'nosniff')
    return response.sendFile(filePath)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return response.status(404).json({ message: 'The payment QR image file is missing. Please upload it again.' })
    }
    console.error('GCash QR image failed:', error.message)
    return response.status(503).json({ message: 'The payment QR image is temporarily unavailable.' })
  }
})

router.post('/admin/auth/login', async (request, response) => {
  response.set('Cache-Control', 'no-store')
  const email = safeEmail(request.body?.email)
  const password = request.body?.password

  if (!validEmail(email) || typeof password !== 'string' || password.length > 200) {
    return response.status(400).json({ message: 'Enter a valid email and password.' })
  }

  try {
    const result = await pool.query(
      `SELECT user_id, full_name, email, password_hash, role, is_active
       FROM court_booking.admin_users WHERE email = $1`,
      [email]
    )
    const user = result.rows[0]
    const matches = user ? await bcrypt.compare(password, user.password_hash) : false

    if (!user || !matches || !user.is_active) {
      return response.status(401).json({ message: 'Incorrect email or password.' })
    }

    const token = createToken(user)
    return response.json({
      token,
      user: {
        id: Number(user.user_id),
        fullName: user.full_name,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    console.error('Admin login failed:', error.message)
    return response.status(503).json({ message: 'Login is temporarily unavailable.' })
  }
})

router.get('/admin/auth/me', requireAuth, activeUser, (request, response) => {
  const user = request.adminUser
  response.set('Cache-Control', 'no-store').json({
    user: {
      id: Number(user.user_id),
      fullName: user.full_name,
      email: user.email,
      role: user.role,
    },
  })
})

router.get('/admin/staff', requireAuth, activeUser, requireOwner, async (_request, response) => {
  try {
    const result = await pool.query(
      `SELECT user_id, full_name, email, role, is_active, created_at
       FROM court_booking.admin_users
       WHERE role = 'staff'
       ORDER BY created_at DESC`
    )
    response.json({
      staff: result.rows.map((row) => ({
        id: Number(row.user_id),
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        isActive: row.is_active,
        createdAt: row.created_at,
      })),
    })
  } catch (error) {
    console.error('Staff list failed:', error.message)
    response.status(503).json({ message: 'Staff accounts could not be loaded.' })
  }
})

router.post('/admin/staff', requireAuth, activeUser, requireOwner, async (request, response) => {
  const fullName = typeof request.body?.fullName === 'string' ? request.body.fullName.trim() : ''
  const email = safeEmail(request.body?.email)
  const password = request.body?.password

  if (fullName.length < 2 || fullName.length > 120) {
    return response.status(400).json({ message: 'Staff name must contain 2 to 120 characters.' })
  }
  if (!validEmail(email)) {
    return response.status(400).json({ message: 'Enter a valid staff email address.' })
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 200) {
    return response.status(400).json({ message: 'Staff password must contain at least 12 characters.' })
  }

  try {
    const hash = await bcrypt.hash(password, 12)
    const result = await pool.query(
      `INSERT INTO court_booking.admin_users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'staff')
       RETURNING user_id, full_name, email, role, is_active, created_at`,
      [fullName, email, hash]
    )
    const row = result.rows[0]
    return response.status(201).json({
      message: 'Staff account created.',
      staff: {
        id: Number(row.user_id),
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        isActive: row.is_active,
        createdAt: row.created_at,
      },
    })
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({ message: 'An account with that email already exists.' })
    }
    console.error('Staff creation failed:', error.message)
    return response.status(503).json({ message: 'Staff account could not be created.' })
  }
})

router.patch('/admin/staff/:id/status', requireAuth, activeUser, requireOwner, async (request, response) => {
  const id = request.params.id
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return response.status(400).json({ message: 'Invalid staff account.' })
  }
  if (typeof request.body?.isActive !== 'boolean') {
    return response.status(400).json({ message: 'Choose whether the staff account should be active.' })
  }

  try {
    const result = await pool.query(
      `UPDATE court_booking.admin_users
       SET is_active = $1, updated_at = NOW()
       WHERE user_id = $2 AND role = 'staff'
       RETURNING user_id`,
      [request.body.isActive, Number(id)]
    )
    if (!result.rowCount) {
      return response.status(404).json({ message: 'Staff account not found.' })
    }
    response.json({ message: request.body.isActive ? 'Staff account activated.' : 'Staff account deactivated.' })
  } catch (error) {
    console.error('Staff status update failed:', error.message)
    response.status(503).json({ message: 'Staff account could not be updated.' })
  }
})

router.put('/admin/payment-settings/gcash-qr', requireAuth, activeUser, async (request, response) => {
  const dataUrl = request.body?.image
  if (typeof dataUrl !== 'string') {
    return response.status(400).json({ message: 'Select a QR code image to upload.' })
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+=*)$/)
  if (!match) {
    return response.status(400).json({ message: 'QR code must be a JPG or PNG image.' })
  }

  const mimeType = match[1]
  const buffer = Buffer.from(match[2], 'base64')
  if (!buffer.length || buffer.length > MAX_QR_BYTES) {
    return response.status(400).json({ message: 'QR image must be 5 MB or smaller.' })
  }

  const isPng = mimeType === 'image/png' &&
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isJpeg = mimeType === 'image/jpeg' &&
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff

  if (!isPng && !isJpeg) {
    return response.status(400).json({ message: 'The uploaded file is not a valid JPG or PNG image.' })
  }

  const filename = `${randomUUID()}${isPng ? '.png' : '.jpg'}`
  const targetPath = path.join(qrDirectory, filename)
  let fileWritten = false

  try {
    await mkdir(qrDirectory, { recursive: true })
    await writeFile(targetPath, buffer, { flag: 'wx' })
    fileWritten = true

    const oldResult = await pool.query(
      `SELECT image_filename FROM court_booking.payment_settings
       WHERE setting_key = 'gcash_qr'`
    )
    await pool.query(
      `INSERT INTO court_booking.payment_settings
         (setting_key, image_filename, mime_type, updated_by, updated_at)
       VALUES ('gcash_qr', $1, $2, $3, NOW())
       ON CONFLICT (setting_key) DO UPDATE SET
         image_filename = EXCLUDED.image_filename,
         mime_type = EXCLUDED.mime_type,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [filename, mimeType, Number(request.admin.sub)]
    )

    const oldFilename = oldResult.rows[0]?.image_filename
    if (oldFilename && oldFilename !== filename) {
      await unlink(path.join(qrDirectory, path.basename(oldFilename))).catch(() => {})
    }

    return response.json({
      message: 'GCash QR code updated successfully.',
      imageUrl: '/api/payment-settings/gcash-qr/image',
      updatedAt: new Date().toISOString(),
    })
  } catch (error) {
    if (fileWritten) await unlink(targetPath).catch(() => {})
    console.error('GCash QR upload failed:', error.message)
    return response.status(503).json({ message: 'The GCash QR code could not be saved.' })
  }
})

// Dashboard data for authenticated owner and staff accounts.
router.get('/admin/dashboard', requireAuth, activeUser, async (_request, response) => {
  try {
    const [summaryResult, revenueResult, courtsResult, upcomingResult] = await Promise.all([
      pool.query(`
        SELECT
          COALESCE((
            SELECT SUM(amount)
            FROM court_booking.payments
            WHERE status = 'verified'
              AND verified_at IS NOT NULL
              AND (verified_at AT TIME ZONE 'Asia/Manila')::date =
                  (NOW() AT TIME ZONE 'Asia/Manila')::date
          ), 0) AS revenue_today,

          (
            SELECT COUNT(DISTINCT booking_group_id)
            FROM court_booking.bookings
            WHERE status = 'confirmed'
              AND (start_at AT TIME ZONE 'Asia/Manila')::date =
                  (NOW() AT TIME ZONE 'Asia/Manila')::date
          ) AS reservations_today,

          (
            SELECT COUNT(*)
            FROM court_booking.payments
            WHERE status = 'pending_verification'
              AND booking_group_id IS NOT NULL
          ) AS pending_payments,

          COALESCE((
            SELECT ROUND(
              100.0 * MAX(hourly_occupancy.occupied) /
              NULLIF((SELECT COUNT(*) FROM court_booking.courts WHERE is_active = TRUE), 0)
            )
            FROM (
              SELECT
                hour_slot.hour_start,
                COUNT(DISTINCT b.court_id)::numeric AS occupied
              FROM generate_series(
                date_trunc('day', NOW() AT TIME ZONE 'Asia/Manila'),
                date_trunc('day', NOW() AT TIME ZONE 'Asia/Manila') + INTERVAL '23 hours',
                INTERVAL '1 hour'
              ) AS hour_slot(hour_start)
              LEFT JOIN court_booking.bookings b
                ON b.status = 'confirmed'
                AND b.court_id IS NOT NULL
                AND b.start_at < (
                  (hour_slot.hour_start + INTERVAL '1 hour')
                  AT TIME ZONE 'Asia/Manila'
                )
                AND b.end_at > (
                  hour_slot.hour_start AT TIME ZONE 'Asia/Manila'
                )
              GROUP BY hour_slot.hour_start
            ) AS hourly_occupancy
          ), 0) AS peak_occupancy
      `),

      pool.query(`
        SELECT
          dates.day::date AS date,
          COALESCE(SUM(p.amount), 0) AS revenue
        FROM generate_series(
          (NOW() AT TIME ZONE 'Asia/Manila')::date - 6,
          (NOW() AT TIME ZONE 'Asia/Manila')::date,
          INTERVAL '1 day'
        ) AS dates(day)
        LEFT JOIN court_booking.payments p
          ON p.status = 'verified'
          AND p.verified_at IS NOT NULL
          AND (p.verified_at AT TIME ZONE 'Asia/Manila')::date = dates.day::date
        GROUP BY dates.day
        ORDER BY dates.day
      `),

      pool.query(`
        SELECT
          c.court_id,
          c.court_name,
          c.court_type,
          c.hourly_rate,
          CASE
            WHEN s.schedule_id IS NULL OR s.is_closed THEN 'closed'
            WHEN current_booking.booking_id IS NOT NULL THEN 'in_use'
            ELSE 'available'
          END AS live_status,
          current_booking.customer_name,
          current_booking.end_at
        FROM court_booking.courts c
        LEFT JOIN court_booking.court_schedules s
          ON s.court_id = c.court_id
          AND s.day_of_week =
            EXTRACT(DOW FROM NOW() AT TIME ZONE 'Asia/Manila')::smallint
        LEFT JOIN LATERAL (
          SELECT b.booking_id, b.customer_name, b.end_at
          FROM court_booking.bookings b
          WHERE b.court_id = c.court_id
            AND b.status = 'confirmed'
            AND b.start_at <= NOW()
            AND b.end_at > NOW()
          ORDER BY b.start_at
          LIMIT 1
        ) current_booking ON TRUE
        WHERE c.is_active = TRUE
        ORDER BY c.court_id
      `),

      pool.query(`
        SELECT
          b.booking_id,
          b.booking_group_id,
          b.customer_name,
          b.start_at,
          b.end_at,
          c.court_name,
          bg.total_amount,
          bg.status AS group_status
        FROM court_booking.bookings b
        LEFT JOIN court_booking.courts c
          ON c.court_id = b.court_id
        LEFT JOIN court_booking.booking_groups bg
          ON bg.booking_group_id = b.booking_group_id
        WHERE b.status = 'confirmed'
          AND b.start_at >= NOW()
        ORDER BY b.start_at
        LIMIT 8
      `),
    ])

    const summary = summaryResult.rows[0]

    response.set('Cache-Control', 'no-store').json({
      summary: {
        revenueToday: Number(summary.revenue_today),
        reservationsToday: Number(summary.reservations_today),
        peakOccupancy: Number(summary.peak_occupancy),
        pendingPayments: Number(summary.pending_payments),
      },
      weeklyRevenue: revenueResult.rows.map((row) => ({
        date: row.date,
        revenue: Number(row.revenue),
      })),
      courts: courtsResult.rows.map((row) => ({
        id: Number(row.court_id),
        name: row.court_name,
        type: row.court_type,
        hourlyRate: Number(row.hourly_rate),
        status: row.live_status,
        currentCustomer: row.customer_name || null,
        currentBookingEndsAt: row.end_at || null,
      })),
      upcomingReservations: upcomingResult.rows.map((row) => ({
        bookingId: Number(row.booking_id),
        bookingGroupId: Number(row.booking_group_id),
        customerName: row.customer_name,
        courtName: row.court_name || 'Court not assigned',
        startAt: row.start_at,
        endAt: row.end_at,
        totalAmount: Number(row.total_amount || 0),
      })),
    })
  } catch (error) {
    console.error('Admin dashboard data failed:', error.message)
    response.status(503).json({
      message: 'Dashboard information could not be loaded.',
    })
  }
})
// Customers with verified payments and their booking schedules.
router.get('/admin/customers-paid', requireAuth, activeUser, async (_request, response) => {
  try {
    const result = await pool.query(`
      SELECT
        p.payment_id,
        p.amount,
        p.payment_method,
        p.reference_number,
        p.verified_at,
        COALESCE(bg.customer_name, b.customer_name) AS customer_name,
        COALESCE(bg.contact_number, b.contact_number) AS contact_number,
        COALESCE(bg.email, b.email) AS email,
        b.booking_id,
        b.start_at,
        b.end_at,
        c.court_name
      FROM court_booking.payments p
      LEFT JOIN court_booking.booking_groups bg
        ON bg.booking_group_id = p.booking_group_id
      LEFT JOIN court_booking.bookings b
        ON (
          (p.booking_group_id IS NOT NULL
            AND b.booking_group_id = p.booking_group_id)
          OR
          (p.booking_id IS NOT NULL
            AND b.booking_id = p.booking_id)
        )
      LEFT JOIN court_booking.courts c
        ON c.court_id = b.court_id
      WHERE p.status = 'verified'
      ORDER BY p.verified_at DESC NULLS LAST, b.start_at DESC
      LIMIT 500
    `)

    response.set('Cache-Control', 'no-store').json({
      customers: result.rows.map((row) => ({
        paymentId: Number(row.payment_id),
        customerName: row.customer_name || 'Unknown customer',
        contactNumber: row.contact_number || '',
        email: row.email || '',
        amount: Number(row.amount || 0),
        paymentMethod: row.payment_method || '',
        referenceNumber: row.reference_number || '',
        verifiedAt: row.verified_at,
        bookingId: row.booking_id ? Number(row.booking_id) : null,
        courtName: row.court_name || 'Court not assigned',
        startAt: row.start_at,
        endAt: row.end_at,
      })),
    })
  } catch (error) {
    console.error('Paid customers query failed:', error.message)
    response.status(503).json({
      message: 'Paid customer information could not be loaded.',
    })
  }
})

// Revenue and reservation reports for the last 30 days.
router.get('/admin/reports', requireAuth, activeUser, async (_request, response) => {
  try {
    const [dailyRevenue, reservationSummary, paymentSummary] = await Promise.all([
      pool.query(`
        SELECT
          dates.day::date AS date,
          COALESCE(SUM(p.amount), 0) AS revenue
        FROM generate_series(
          (NOW() AT TIME ZONE 'Asia/Manila')::date - 29,
          (NOW() AT TIME ZONE 'Asia/Manila')::date,
          INTERVAL '1 day'
        ) AS dates(day)
        LEFT JOIN court_booking.payments p
          ON p.status = 'verified'
          AND p.verified_at IS NOT NULL
          AND (p.verified_at AT TIME ZONE 'Asia/Manila')::date = dates.day::date
        GROUP BY dates.day
        ORDER BY dates.day
      `),

      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'confirmed') AS confirmed,
          COUNT(*) FILTER (WHERE status = 'pending') AS pending,
          COUNT(*) FILTER (WHERE status = 'declined') AS declined,
          COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled,
          COUNT(*) AS total
        FROM court_booking.booking_groups
        WHERE (created_at AT TIME ZONE 'Asia/Manila')::date >=
          (NOW() AT TIME ZONE 'Asia/Manila')::date - 29
      `),

      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'verified') AS verified,
          COUNT(*) FILTER (WHERE status = 'pending_verification') AS pending,
          COUNT(*) FILTER (WHERE status = 'rejected') AS rejected,
          COALESCE(SUM(amount) FILTER (WHERE status = 'verified'), 0) AS total_revenue
        FROM court_booking.payments
        WHERE (created_at AT TIME ZONE 'Asia/Manila')::date >=
          (NOW() AT TIME ZONE 'Asia/Manila')::date - 29
      `),
    ])

    const reservations = reservationSummary.rows[0]
    const payments = paymentSummary.rows[0]

    response.set('Cache-Control', 'no-store').json({
      dailyRevenue: dailyRevenue.rows.map((row) => ({
        date: row.date,
        revenue: Number(row.revenue),
      })),
      reservations: {
        total: Number(reservations.total),
        confirmed: Number(reservations.confirmed),
        pending: Number(reservations.pending),
        declined: Number(reservations.declined),
        cancelled: Number(reservations.cancelled),
      },
      payments: {
        verified: Number(payments.verified),
        pending: Number(payments.pending),
        rejected: Number(payments.rejected),
        totalRevenue: Number(payments.total_revenue),
      },
    })
  } catch (error) {
    console.error('Admin reports query failed:', error.message)
    response.status(503).json({
      message: 'Reports could not be loaded.',
    })
  }
})
export default router
