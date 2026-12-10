
import { useEffect, useRef, useState } from 'react'
import './checkout.css'

const MAX_RECEIPT_SIZE = 10 * 1024 * 1024

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () =>
      reject(new Error('The receipt image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export default function CourtCheckout({
  selection,
  surface,
  date,
  dateLabel,
  timeRanges,
  totalHours,
  price,
  onBack,
}) {
  const title = useRef(null)
  const receiptInput = useRef(null)

  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [booking, setBooking] = useState(null)
  const [reservationAccess, setReservationAccess] = useState(null)
  const [copiedCredential, setCopiedCredential] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [referenceNumber, setReferenceNumber] = useState('')
  const [payment, setPayment] = useState(null)
  const [qrUnavailable, setQrUnavailable] = useState(false)
  const [gcashQr, setGcashQr] = useState(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadGcashQr() {
      try {
        const response = await fetch('/api/payment-settings/gcash-qr')

        if (!response.ok) {
          throw new Error('Unable to load GCash QR.')
        }

        const data = await response.json()

        if (!cancelled) {
          setGcashQr(data.imageUrl || null)
          setQrUnavailable(!data.imageUrl)
        }
      } catch (error) {
        if (!cancelled) {
          setGcashQr(null)
          setQrUnavailable(true)
          console.error('GCash QR loading failed:', error)
        }
      }
    }

    loadGcashQr()

    return () => {
      cancelled = true
    }
  }, [])

  async function copyCredential(value, field) {
    if (!value) return

    try {
      await navigator.clipboard.writeText(value)
      setCopiedCredential(field)
    } catch {
      setError(
        'Unable to copy automatically. Please select and copy the credential.'
      )
    }
  }

  function ReservationAccessPanel() {
    return (
      <section className="checkout-panel reservation-access">
        <h3>Your reservation access</h3>

        <p>
          Save these credentials. You will need both to view your reservation
          and submit schedule-change or cancellation requests.
        </p>

        {reservationAccess ? (
          <>
            <div className="reservation-credential">
              <label>Reservation reference</label>

              <div className="reservation-credential-value">
                <strong>{reservationAccess.reference}</strong>

                <button
                  type="button"
                  className="btn checkout-text-button"
                  onClick={() =>
                    copyCredential(
                      reservationAccess.reference,
                      'reference'
                    )
                  }
                >
                  {copiedCredential === 'reference' ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="reservation-credential">
              <label>Private access code</label>

              <div className="reservation-credential-value">
                <strong>{reservationAccess.accessCode}</strong>

                <button
                  type="button"
                  className="btn checkout-text-button"
                  onClick={() =>
                    copyCredential(
                      reservationAccess.accessCode,
                      'accessCode'
                    )
                  }
                >
                  {copiedCredential === 'accessCode' ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <p className="checkout-file-error">
            Reservation credentials were not returned. Contact the venue
            before leaving this page.
          </p>
        )}

        <p className="checkout-note">
          Keep your access code private. Anyone with both credentials can
          view and manage your reservation.
        </p>
      </section>
    )
  }

  async function submitBooking(event) {
    event.preventDefault()

    if (submitting || booking) return

    setError('')
    setSubmitting(true)

    const formData = new FormData(event.currentTarget)

    const customerName = [
      formData.get('firstName'),
      formData.get('lastName'),
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' ')

    const payload = {
      courtId: selection.courtId,
      date,
      times: selection.times,
      customerName,
      contactNumber: String(
        formData.get('contactNumber') || ''
      ).trim(),
      email: String(formData.get('email') || '').trim(),
      specialRequests: String(
        formData.get('specialRequests') || ''
      ).trim(),
    }

    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          result.message || 'The booking request could not be submitted.'
        )
      }

      if (!result.bookingGroup) {
        throw new Error(
          'The server response did not contain the booking group details.'
        )
      }

      setBooking(result.bookingGroup)
      setReservationAccess(result.reservationAccess || null)
      setError('')
    } catch (requestError) {
      setError(
        requestError.message ||
          'Unable to connect to the booking server. Please try again.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  function handleReceiptChange(event) {
    const file = event.target.files?.[0] || null
    setError('')

    if (!file) {
      setReceipt(null)
      return
    }

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setReceipt(null)
      event.target.value = ''
      setError('Upload a JPG, JPEG, or PNG image.')
      return
    }

    if (file.size > MAX_RECEIPT_SIZE) {
      setReceipt(null)
      event.target.value = ''
      setError('The receipt image must be 10 MB or smaller.')
      return
    }

    setReceipt(file)
  }

  async function submitPayment(event) {
    event.preventDefault()

    if (!booking || !receipt || uploading || payment) return

    setError('')
    setUploading(true)

    try {
      const receiptData = await fileToDataUrl(receipt)

      const response = await fetch(
        `/api/booking-groups/${booking.bookingGroupId}/payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentMethod: 'GCash',
            referenceNumber: referenceNumber.trim(),
            receipt: receiptData,
          }),
        }
      )

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          result.message || 'The payment receipt could not be submitted.'
        )
      }

      setPayment(result.payment || { status: 'pending_verification' })
      setError('')
    } catch (requestError) {
      setError(
        requestError.message ||
          'Unable to upload the receipt. Please try again.'
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="checkout" id="reserve">
      <header className="checkout-heading">
        <button
          className="btn checkout-text-button checkout-back"
          type="button"
          onClick={onBack}
        >
          <span aria-hidden="true">←</span> Back
        </button>

        <h1 ref={title} tabIndex={-1}>
          One step closer to your next game.
        </h1>

        <p>
          {booking
            ? 'Complete your GCash payment and upload the receipt.'
            : 'Add your details to submit a court booking request.'}
        </p>
      </header>

      {payment ? (
        <section
          className="checkout-panel checkout-confirmation"
          aria-live="polite"
        >
          <h2>Payment receipt submitted</h2>

          <p>
            Your receipt has been saved and is waiting for staff verification.
            Your court booking is not confirmed yet.
          </p>

          <ReservationAccessPanel />

          <dl className="checkout-session-details">
            <div>
              <dt>Booking request</dt>
              <dd>#{booking.bookingGroupId}</dd>
            </div>

            <div>
              <dt>Payment status</dt>
              <dd>Pending Verification</dd>
            </div>

            <div>
              <dt>Amount submitted</dt>
              <dd>{price}</dd>
            </div>
          </dl>

          <p className="checkout-note">
            Keep your GCash transaction record until the venue confirms your
            payment.
          </p>

          <button
            className="btn reservation-button"
            type="button"
            onClick={onBack}
          >
            Back to court schedule
          </button>
        </section>
      ) : booking ? (
        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={submitPayment}>
            <section
              className="checkout-panel checkout-payment"
              aria-labelledby="checkout-payment-title"
            >
              <h2 id="checkout-payment-title">Pay using GCash</h2>

              <p>
                Scan the venue's official QR code and pay the exact total shown.
              </p>

              <div className="checkout-method">
                <strong>
                  <span aria-hidden="true" /> GCash
                </strong>
                <small>Manual verification</small>
              </div>

              <div className="checkout-qr">
                {qrUnavailable || !gcashQr ? (
                  <div className="checkout-qr-placeholder" role="status">
                    <strong>Venue QR code not configured</strong>
                    <p>
                      The owner must upload the official GCash QR code through
                      the admin dashboard.
                    </p>
                  </div>
                ) : (
                  <img
                    src={gcashQr}
                    alt="Venue GCash payment QR code"
                    onError={() => setQrUnavailable(true)}
                  />
                )}

                <div>
                  <p className="checkout-kicker">Amount to pay</p>
                  <h4>{price}</h4>

                  <p>
                    Enter this exact amount in GCash. Use your booking request
                    number as a note if the app allows it.
                  </p>

                  <p className="checkout-note">
                    Booking request #{booking.bookingGroupId}
                  </p>
                </div>
              </div>

              <div className="checkout-proof">
                <h3>Upload your payment receipt</h3>

                <p className="checkout-note">
                  After paying, upload a clear screenshot or photo of the
                  successful GCash transaction.
                </p>

                <label className="checkout-file" htmlFor="payment-receipt">
                  <span className="checkout-upload">
                    <strong>
                      <span aria-hidden="true">↑</span> Choose receipt image
                    </strong>
                    <small>JPG or PNG · Maximum 10 MB</small>
                  </span>

                  <input
                    ref={receiptInput}
                    id="payment-receipt"
                    name="receipt"
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleReceiptChange}
                    required
                  />
                </label>

                {receipt && (
                  <p className="checkout-file-name" aria-live="polite">
                    Selected: {receipt.name}
                  </p>
                )}

                <label
                  className="checkout-field checkout-reference-field"
                  htmlFor="payment-reference"
                >
                  GCash reference number (optional)

                  <input
                    className="form-control"
                    id="payment-reference"
                    type="text"
                    value={referenceNumber}
                    onChange={(event) =>
                      setReferenceNumber(event.target.value)
                    }
                    maxLength={120}
                    placeholder="Enter transaction reference number"
                  />
                </label>
              </div>
            </section>

            {error && (
              <p className="checkout-file-error" role="alert">
                {error}
              </p>
            )}

            <button
              className="btn reservation-button checkout-submit"
              type="submit"
              disabled={uploading || !receipt || qrUnavailable}
            >
              {uploading
                ? 'Uploading receipt...'
                : 'Submit payment receipt'}
              <span aria-hidden="true"> →</span>
            </button>
          </form>

          <aside
            className="checkout-panel checkout-session"
            aria-labelledby="checkout-session-title"
          >
            <ReservationAccessPanel />

            <div className="checkout-session-header">
              <div>
                <p className="checkout-kicker">Your booking request</p>

                <h2 id="checkout-session-title">
                  {booking.courtName || selection.courtName}
                </h2>

                <span className="checkout-surface">
                  {surface || 'Outdoor'}
                </span>
              </div>
            </div>

            <dl className="checkout-session-details">
              <div>
                <dt>Request number</dt>
                <dd>#{booking.bookingGroupId}</dd>
              </div>

              <div>
                <dt>Date</dt>
                <dd>
                  <time dateTime={date}>{dateLabel}</time>
                </dd>
              </div>

              <div>
                <dt>Selected times</dt>
                <dd>
                  {timeRanges.map((range) => (
                    <span key={range} style={{ display: 'block' }}>
                      {range}
                    </span>
                  ))}

                  <small>
                    {totalHours} {totalHours === 1 ? 'hour' : 'hours'} ·
                    Philippine time
                  </small>
                </dd>
              </div>
            </dl>

            <dl className="checkout-cost">
              <div className="checkout-cost-line">
                <dt>
                  Court rental · {totalHours}{' '}
                  {totalHours === 1 ? 'hour' : 'hours'}
                </dt>
                <dd>{price}</dd>
              </div>

              <div className="checkout-cost-total">
                <dt>Total to pay</dt>
                <dd>{price}</dd>
              </div>
            </dl>

            <p className="checkout-note">
              Booking request created. It will remain pending until staff
              verifies your payment and confirms the reservation.
            </p>

            <button
              className="btn checkout-text-button"
              type="button"
              onClick={onBack}
            >
              Cancel and return to schedule
            </button>
          </aside>
        </div>
      ) : (
        <div className="checkout-layout">
          <form
            id="booking-request-form"
            className="checkout-form"
            onSubmit={submitBooking}
          >
            <section
              className="checkout-panel checkout-contact"
              aria-labelledby="checkout-contact-title"
            >
              <h2 id="checkout-contact-title">Your details</h2>

              <div className="checkout-contact-fields">
                <label className="checkout-field" htmlFor="first-name">
                  First name

                  <input
                    className="form-control"
                    id="first-name"
                    name="firstName"
                    type="text"
                    autoComplete="given-name"
                    placeholder="Enter your first name"
                    minLength={1}
                    maxLength={60}
                    required
                  />
                </label>

                <label className="checkout-field" htmlFor="last-name">
                  Last name

                  <input
                    className="form-control"
                    id="last-name"
                    name="lastName"
                    type="text"
                    autoComplete="family-name"
                    placeholder="Enter your last name"
                    maxLength={60}
                  />
                </label>

                <label className="checkout-field" htmlFor="checkout-email">
                  Email address (optional)

                  <input
                    className="form-control"
                    id="checkout-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    maxLength={254}
                  />
                </label>

                <label className="checkout-field" htmlFor="checkout-phone">
                  Phone number

                  <input
                    className="form-control"
                    id="checkout-phone"
                    name="contactNumber"
                    type="tel"
                    autoComplete="tel"
                    placeholder="Enter your phone number"
                    minLength={7}
                    maxLength={30}
                    required
                  />
                </label>

                <label
                  className="checkout-field"
                  htmlFor="special-requests"
                >
                  Special requests (optional)

                  <textarea
                    className="form-control"
                    id="special-requests"
                    name="specialRequests"
                    rows="3"
                    maxLength={1000}
                    placeholder="Add any requests for the staff"
                  />
                </label>
              </div>
            </section>
          </form>

          <aside
            className="checkout-panel checkout-session"
            aria-labelledby="checkout-session-title"
          >
            <div className="checkout-session-header">
              <div>
                <p className="checkout-kicker">Your session</p>

                <h2 id="checkout-session-title">
                  {selection.courtName}
                </h2>

                <span className="checkout-surface">
                  {surface || 'Outdoor'}
                </span>
              </div>

              <button
                className="btn checkout-text-button"
                type="button"
                onClick={onBack}
                aria-label="Change court or time"
              >
                Change
              </button>
            </div>

            <dl className="checkout-session-details">
              <div>
                <dt>Date</dt>
                <dd>
                  <time dateTime={date}>{dateLabel}</time>
                </dd>
              </div>

              <div>
                <dt>Selected times</dt>
                <dd>
                  {timeRanges.map((range) => (
                    <span key={range} style={{ display: 'block' }}>
                      {range}
                    </span>
                  ))}

                  <small>
                    {totalHours} {totalHours === 1 ? 'hour' : 'hours'} ·
                    Philippine time
                  </small>
                </dd>
              </div>
            </dl>

            <dl className="checkout-cost">
              <div className="checkout-cost-line">
                <dt>
                  Court rental · {totalHours}{' '}
                  {totalHours === 1 ? 'hour' : 'hours'}
                </dt>
                <dd>{price}</dd>
              </div>

              <div className="checkout-cost-total">
                <dt>Total</dt>
                <dd>{price}</dd>
              </div>
            </dl>

            <p className="checkout-note">
              Submit your booking details first. You will then receive the QR
              payment instructions and upload your receipt.
            </p>

            {error && (
              <p className="checkout-file-error" role="alert">
                {error}
              </p>
            )}

            <button
              className="btn reservation-button checkout-submit"
              type="submit"
              form="booking-request-form"
              disabled={submitting}
            >
              {submitting ? 'Submitting request...' : 'Continue to payment'}
              <span aria-hidden="true"> →</span>
            </button>

            <p className="checkout-note">
              No customer account is required.
            </p>
          </aside>
        </div>
      )}
    </div>
  )
}
