
import { useState } from 'react'

const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
})

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'full',
  timeZone: 'Asia/Manila',
})

const timeFormatter = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Manila',
})

function formatDate(value) {
  if (!value) return 'Not available'

  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : dateFormatter.format(date)
}

function formatTime(value) {
  if (!value) return 'Not available'

  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : timeFormatter.format(date)
}

function formatStatus(value) {
  if (!value) return 'Unknown'

  return value
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export default function MyReservations() {
  const [reference, setReference] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [reservation, setReservation] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rescheduleStart, setRescheduleStart] = useState('')
  const [rescheduleNote, setRescheduleNote] = useState('')
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false)
  const [rescheduleMessage, setRescheduleMessage] = useState('')
  const [rescheduleError, setRescheduleError] = useState('')
  async function searchReservation(event) {
    event.preventDefault()

    if (loading) return

    setLoading(true)
    setError('')
    setReservation(null)

    try {
      const response = await fetch('/api/reservations/lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reference: reference.trim().toUpperCase(),
          accessCode: accessCode.trim(),
        }),
      })

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          result.message || 'Reservation not found. Check your credentials.'
        )
      }

      if (!result.reservation) {
        throw new Error('The server did not return reservation details.')
      }

      setReservation(result.reservation)
    } catch (requestError) {
      setError(
        requestError.message ||
          'Unable to connect to the reservation server.'
      )
    } finally {
      setLoading(false)
    }
  }
async function submitRescheduleRequest(event) {
  event.preventDefault()

  if (!reservation || rescheduleSubmitting) return

  setRescheduleSubmitting(true)
  setRescheduleMessage('')
  setRescheduleError('')

  try {
    const proposedDate = new Date(rescheduleStart)

    if (
      !rescheduleStart ||
      Number.isNaN(proposedDate.getTime()) ||
      proposedDate.getTime() <= Date.now()
    ) {
      throw new Error('Please select a valid future date and time.')
    }

    const response = await fetch('/api/reservations/request-reschedule', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reference: reference.trim().toUpperCase(),
        accessCode: accessCode.trim(),
        proposedStartAt: proposedDate.toISOString(),
        customerNote: rescheduleNote.trim(),
      }),
    })

    const result = await response.json().catch(() => ({}))

    if (!response.ok) {
      throw new Error(
        result.message || 'Unable to submit your reschedule request.'
      )
    }

    setRescheduleMessage(
      result.message || 'Your reschedule request was submitted.'
    )
    setRescheduleStart('')
    setRescheduleNote('')
  } catch (requestError) {
    setRescheduleError(
      requestError.message || 'Unable to submit your request.'
    )
  } finally {
    setRescheduleSubmitting(false)
  }
}
  function clearSearch() {
    setReference('')
    setAccessCode('')
    setReservation(null)
    setError('')
    setRescheduleStart('')
    setRescheduleNote('')
    setRescheduleMessage('')
    setRescheduleError('')
  }

  return (
    <section className="my-reservations">
      <header className="my-reservations-heading">
        <p className="checkout-kicker">Customer reservation portal</p>
        <h1>My Reservations</h1>
        <p>
          Enter the reservation reference and private access code you received
          when you booked your court.
        </p>
      </header>

      <div className="my-reservations-layout">
        <form
          className="checkout-panel reservation-lookup-form"
          onSubmit={searchReservation}
        >
          <h2>Find your reservation</h2>

          <label className="checkout-field" htmlFor="reservation-reference">
            Reservation reference

            <input
              className="form-control"
              id="reservation-reference"
              type="text"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="RSV-XXXXXXXXXXXXXXXX"
              autoComplete="off"
              maxLength={24}
              required
            />
          </label>

          <label className="checkout-field" htmlFor="reservation-access-code">
            Private access code

            <input
              className="form-control"
              id="reservation-access-code"
              type="password"
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value)}
              placeholder="Enter your private access code"
              autoComplete="off"
              maxLength={22}
              required
            />
          </label>

          {error && (
            <p className="checkout-file-error" role="alert">
              {error}
            </p>
          )}

          <button
            className="btn reservation-button"
            type="submit"
            disabled={loading || !reference.trim() || !accessCode.trim()}
          >
            {loading ? 'Searching...' : 'Find reservation'}
          </button>

          <p className="checkout-note">
            Keep your access code private. Do not share it with other people.
          </p>
        </form>

        {reservation && (
          <section className="checkout-panel reservation-result" aria-live="polite">
            <div className="reservation-result-heading">
              <div>
                <p className="checkout-kicker">Reservation found</p>
                <h2>{reservation.reference}</h2>
              </div>

              <span className="reservation-status">
                {formatStatus(reservation.status)}
              </span>
            </div>

            <dl className="checkout-session-details">
              <div>
                <dt>Customer</dt>
                <dd>{reservation.customerName || 'Not available'}</dd>
              </div>

              <div>
                <dt>Reservation number</dt>
                <dd>#{reservation.bookingGroupId}</dd>
              </div>

              <div>
                <dt>Total amount</dt>
                <dd>
                  {pesoFormatter.format(
                    Number(reservation.totalAmount || 0)
                  )}
                </dd>
              </div>

              <div>
                <dt>Requested on</dt>
                <dd>{formatDate(reservation.requestedAt)}</dd>
              </div>
            </dl>

            <div className="reservation-slots">
              <h3>Reserved court times</h3>

              {reservation.slots?.length ? (
                reservation.slots.map((slot) => (
                  <article
                    className="reservation-slot"
                    key={slot.bookingId}
                  >
                    <div>
                      <strong>{slot.courtName || 'Court'}</strong>
                      <p>{formatDate(slot.startAt)}</p>
                      <p>
                        {formatTime(slot.startAt)} – {formatTime(slot.endAt)}
                      </p>
                    </div>

                    <span>{formatStatus(slot.status)}</span>
                  </article>
                ))
              ) : (
                <p>No reservation time slots were returned.</p>
              )}
            </div>
            <div className="reservation-reschedule">
              <h3>Request a Schedule Change</h3>

              <p>
                Choose your preferred new starting date and time.
                Your existing reservation will remain unchanged until an admin approves
                your request.
              </p>

              {rescheduleMessage && (
                <p className="reservation-request-success" role="status">
                  {rescheduleMessage}
                </p>
              )}

              {rescheduleError && (
                <p className="checkout-file-error" role="alert">
                  {rescheduleError}
                </p>
              )}

              <form onSubmit={submitRescheduleRequest}>
                <label
                  className="checkout-field"
                  htmlFor="reschedule-start"
                >
                  Preferred new starting date and time

                  <input
                    className="form-control"
                    id="reschedule-start"
                    type="datetime-local"
                    value={rescheduleStart}
                    onChange={(event) => setRescheduleStart(event.target.value)}
                    min={new Date(
                      Date.now() - new Date().getTimezoneOffset() * 60000
                    ).toISOString().slice(0, 16)}
                    required
                  />
                </label>

                <label
                  className="checkout-field"
                  htmlFor="reschedule-note"
                >
                  Reason or additional note (optional)

                  <textarea
                    className="form-control"
                    id="reschedule-note"
                    value={rescheduleNote}
                    onChange={(event) => setRescheduleNote(event.target.value)}
                    placeholder="Tell us why you need to change your schedule."
                    maxLength={1000}
                    rows={3}
                  />
                </label>

                <button
                  className="btn reservation-button"
                  type="submit"
                  disabled={rescheduleSubmitting || !rescheduleStart}
                >
                  {rescheduleSubmitting ? 'Submitting...' : 'Submit Reschedule Request'}
                </button>
              </form>
            </div>
            <div className="reservation-payment">
              <h3>Payment information</h3>

              {reservation.payment ? (
                <dl className="checkout-session-details">
                  <div>
                    <dt>Payment status</dt>
                    <dd>{formatStatus(reservation.payment.status)}</dd>
                  </div>

                  <div>
                    <dt>Payment method</dt>
                    <dd>{reservation.payment.paymentMethod || 'Not available'}</dd>
                  </div>

                  <div>
                    <dt>Amount</dt>
                    <dd>
                      {pesoFormatter.format(
                        Number(reservation.payment.amount || 0)
                      )}
                    </dd>
                  </div>

                  {reservation.payment.referenceNumber && (
                    <div>
                      <dt>GCash reference</dt>
                      <dd>{reservation.payment.referenceNumber}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p>No payment record has been submitted.</p>
              )}
            </div>

            <button
              className="btn checkout-text-button"
              type="button"
              onClick={clearSearch}
            >
              Search another reservation
            </button>
          </section>
        )}
      </div>
    </section>
  )
}
