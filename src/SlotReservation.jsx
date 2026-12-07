import { AuthClient } from '@supabase/auth-js'
import { useEffect, useRef, useState } from 'react'

const philippineTime = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

let authClient

async function getAuth() {
  if (!authClient) {
    authClient = (async () => {
      const response = await fetch('/api/auth/config')
      if (!response.ok) throw new Error('Sign-in is unavailable. Try again shortly.')
      const { url, publishableKey } = await response.json()
      const authUrl = new URL('/auth/v1', url)
      return new AuthClient({
        url: authUrl.href,
        headers: { apikey: publishableKey },
        storageKey: `sb-${authUrl.hostname.split('.')[0]}-auth-token`,
        detectSessionInUrl: false,
      })
    })().catch((error) => {
      authClient = undefined
      throw error
    })
  }
  return authClient
}

export default function SlotReservation({ selection, surface, date, dateLabel, timeRange, price, slot, refresh }) {
  const [step, setStep] = useState('preview')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [hold, setHold] = useState(null)
  const emailInput = useRef(null)
  const confirmButton = useRef(null)

  useEffect(() => {
    if (step === 'sign-in') emailInput.current?.focus()
    if (step === 'confirm') confirmButton.current?.focus()
  }, [step])

  useEffect(() => {
    if (!hold) return
    const timer = setTimeout(() => {
      setHold(null)
      setMessage('Your hold expired.')
      refresh()
    }, Math.max(0, hold.deadline - performance.now()))
    return () => clearTimeout(timer)
  }, [hold, refresh])

  async function review() {
    setPending(true)
    setMessage('')
    try {
      const auth = await getAuth()
      const { data } = await auth.getSession()
      setStep(data.session ? 'confirm' : 'sign-in')
    } catch {
      setMessage('Sign-in is unavailable. Try again shortly.')
    } finally {
      setPending(false)
    }
  }

  async function signIn(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setPending(true)
    setMessage('')
    try {
      const auth = await getAuth()
      const { data, error } = await auth.signInWithPassword({
        email: fields.get('email').trim(),
        password: fields.get('password'),
      })
      if (error || !data.session) {
        setMessage('Could not sign in. Check your email and password and try again.')
        return
      }
      setStep('confirm')
    } catch {
      setMessage('Sign-in is unavailable. Try again shortly.')
    } finally {
      setPending(false)
    }
  }

  async function confirm() {
    setPending(true)
    setMessage('')
    try {
      const auth = await getAuth()
      const { data: { session } } = await auth.getSession()
      if (!session) {
        setStep('sign-in')
        return
      }
      const response = await fetch('/api/holds', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ courtId: selection.courtId, date, time: selection.time }),
      })
      const data = await response.json()
      if (response.status === 401) setStep('sign-in')
      if (response.status === 409) {
        setStep('preview')
        refresh()
      }
      if (!response.ok) {
        setMessage(data.message)
        return
      }
      setHold({
        expiresAt: data.expiresAt,
        deadline: performance.now() + Date.parse(data.expiresAt) - Date.parse(data.serverTime),
      })
      setStep('preview')
      refresh()
    } catch {
      setMessage('The hold could not be confirmed. Try again shortly.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="slot-preview" aria-labelledby="selected-slot-title">
      <div className="selection-court">
        <h2 id="selected-slot-title">Your selection</h2>
        <div className="selection-court-details">
          <strong>{selection.courtName}</strong>
          <p>{surface}</p>
        </div>
      </div>
      <div className="selection-time">
        <time dateTime={date}>{dateLabel}</time>
        <p>{timeRange} · 1 hour</p>
      </div>
      <div className="selection-price">
        <strong className="slot-price">{price}</strong>
        <p>per session</p>
      </div>
      <div className={`reservation-actions${step === 'sign-in' ? ' reservation-actions-expanded' : ''}`}>
        {hold && (
          <p role="status">
            Slot held until <time dateTime={hold.expiresAt}>{philippineTime.format(new Date(hold.expiresAt))}</time> Philippine time.
          </p>
        )}
        {step === 'preview' && !hold && (
          <button className="btn reservation-button" type="button" onClick={review} disabled={pending || !slot?.available}>
            Reserve this court <span aria-hidden="true">→</span>
          </button>
        )}
        {step === 'sign-in' && (
          <form className="reservation-form" onSubmit={signIn} aria-label="Sign in to reserve">
            <p>Sign in to reserve this slot.</p>
            <div className="reservation-fields">
              <label>Email address
                <input className="form-control" type="email" name="email" autoComplete="username" ref={emailInput} required />
              </label>
              <label>Password
                <input className="form-control" type="password" name="password" autoComplete="current-password" required />
              </label>
            </div>
            <button className="btn reservation-button" type="submit" disabled={pending}>
              {pending ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
        {step === 'confirm' && (
          <button className="btn reservation-button" type="button" onClick={confirm} ref={confirmButton} disabled={pending}>
            {pending ? 'Confirming…' : 'Confirm 10-minute hold'}
          </button>
        )}
        {message && <p role={message === 'Your hold expired.' ? 'status' : 'alert'}>{message}</p>}
        {!hold && step === 'preview' && slot && !slot.available && !message && (
          <p role="status">This slot is no longer available. Choose another time.</p>
        )}
      </div>
    </section>
  )
}
