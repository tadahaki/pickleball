import { useEffect, useRef, useState } from 'react'
import previewQr from './assets/gcash-preview.png'
import SlotHold from './SlotHold.jsx'
import './checkout.css'

const maxProofSize = 10_000_000

function PaymentProof() {
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')

  function selectProof(files) {
    const file = files[0]
    if (!file) return

    let nextError = ''
    if (files.length > 1) {
      nextError = 'Choose one payment screenshot.'
    } else if (!['image/jpeg', 'image/png'].includes(file.type)) {
      nextError = 'Choose a JPG or PNG image.'
    } else if (file.size === 0 || file.size > maxProofSize) {
      nextError = 'Choose a non-empty image up to 10 MB.'
    }
    setFileName(nextError ? '' : file.name)
    setError(nextError)
  }

  return (
    <div className="checkout-proof">
      <h3>2 <span>Add your payment proof</span></h3>
      <label className="checkout-field" htmlFor="payment-reference">
        GCash reference number
        <input className="form-control" id="payment-reference" type="text" placeholder="Enter the reference number on your receipt" />
      </label>
      <div className="checkout-file">
        <label id="proof-label" htmlFor="payment-proof">Payment proof / screenshot</label>
        <input className="visually-hidden" type="file" id="payment-proof" accept="image/jpeg,image/png"
          aria-labelledby="proof-label" aria-describedby="proof-help" aria-invalid={error ? true : undefined}
          onChange={(event) => {
            selectProof(event.target.files)
            event.target.value = ''
          }} />
        <label className="checkout-upload" htmlFor="payment-proof" aria-hidden="true"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            selectProof(event.dataTransfer.files)
          }}>
          <strong><span>↑</span> Choose payment proof / screenshot</strong>
          <small>Choose a file or drag and drop · JPG or PNG · Up to 10 MB</small>
        </label>
        {fileName && <p className="checkout-file-name" role="status">Selected file: {fileName}</p>}
        {error && <p className="checkout-file-error" role="alert">{error}</p>}
        <p className="checkout-note" id="proof-help">Use a clear receipt showing the amount, recipient, and reference number.</p>
      </div>
    </div>
  )
}

export default function CourtCheckout({ selection, surface, date, dateLabel, timeRange, price, slot, refresh, onBack }) {
  const title = useRef(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className="checkout" id="reserve">
      <header className="checkout-heading">
        <button className="btn checkout-text-button checkout-back" type="button" onClick={onBack}>
          <span aria-hidden="true">←</span> Back
        </button>
        <h1 ref={title} tabIndex={-1}>One step closer to your next game.</h1>
        <p>Add your details and preview how to submit your GCash payment proof.</p>
      </header>

      <div className="checkout-layout">
        <form className="checkout-form" onSubmit={(event) => event.preventDefault()}>
          <section className="checkout-panel checkout-contact" aria-labelledby="checkout-contact-title">
            <h2 id="checkout-contact-title">Your details</h2>
            <div className="checkout-contact-fields">
              <label className="checkout-field" htmlFor="first-name">
                First name
                <input className="form-control" id="first-name" type="text" autoComplete="given-name" placeholder="Enter your first name" />
              </label>
              <label className="checkout-field" htmlFor="last-name">
                Last name
                <input className="form-control" id="last-name" type="text" autoComplete="family-name" placeholder="Enter your last name" />
              </label>
              <label className="checkout-field" htmlFor="checkout-email">
                Email address
                <input className="form-control" id="checkout-email" type="email" autoComplete="email" placeholder="you@example.com" />
              </label>
              <label className="checkout-field" htmlFor="checkout-phone">
                Phone number
                <input className="form-control" id="checkout-phone" type="tel" autoComplete="tel" placeholder="Enter your phone number" />
              </label>
            </div>
          </section>

          <section className="checkout-panel checkout-payment" aria-labelledby="checkout-payment-title">
            <h2 id="checkout-payment-title">Payment details</h2>
            <p>Use GCash and attach your receipt to request a booking once payments are enabled.</p>
            <div className="checkout-method">
              <strong><span aria-hidden="true" />GCash</strong>
              <small>Preview only</small>
            </div>
            <h3>1 <span>Scan the QR code to pay</span></h3>
            <div className="checkout-qr">
              <img src={previewQr} width="232" height="232" alt="Example QR code for the payment preview" />
              <div>
                <p className="checkout-kicker">Pay with GCash</p>
                <h4>Scan. Pay. Save your receipt.</h4>
                <p>In GCash, open Scan QR. Review the recipient and total before paying, then save the successful payment receipt.</p>
                <p className="checkout-note">This sample QR has no payment destination.</p>
              </div>
            </div>
            <PaymentProof />
          </section>
        </form>

        <aside className="checkout-panel checkout-session" aria-labelledby="checkout-session-title">
          <div className="checkout-session-header">
            <div>
              <p className="checkout-kicker">Your session</p>
              <h2 id="checkout-session-title">{selection.courtName}</h2>
              <span className="checkout-surface">{surface}</span>
            </div>
            <button className="btn checkout-text-button" type="button" onClick={onBack} aria-label="Change court or time">Change</button>
          </div>
          <dl className="checkout-session-details">
            <div>
              <dt>Date</dt>
              <dd><time dateTime={date}>{dateLabel}</time></dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{timeRange}<small>1 hour · Philippine time</small></dd>
            </div>
          </dl>
          <dl className="checkout-cost">
            <div className="checkout-cost-line">
              <dt>Court rental · 1 hour</dt>
              <dd>{price}</dd>
            </div>
            <div className="checkout-cost-total">
              <dt>Total</dt>
              <dd>{price}</dd>
            </div>
          </dl>
          <p className="checkout-note">Bookings are confirmed after payment verification.</p>
          <label className="checkout-agreement">
            <input className="form-check-input" type="checkbox" disabled />
            I agree to the booking terms and court rules.
          </label>
          <button className="btn reservation-button checkout-submit" type="button" disabled>
            Submit payment proof <span aria-hidden="true">→</span>
          </button>
          <p className="checkout-note">Payment proof submission is unavailable in this preview.</p>
          <SlotHold selection={selection} date={date} slot={slot} refresh={refresh} />
        </aside>
      </div>
    </div>
  )
}
