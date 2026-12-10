import { useCallback, useEffect, useState } from 'react'
import './AdminDashboard.css'

const TOKEN_KEY = 'pickleball_admin_token'

async function apiRequest(url, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(url, { ...options, headers })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.')
  return data
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await apiRequest('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      sessionStorage.setItem(TOKEN_KEY, data.token)
      onLogin(data.token, data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="admin-login-wrap">
      <form className="admin-login-card" onSubmit={submit}>
        <a className="admin-brand" href="/">Pickleball <span>Management</span></a>
        <p className="admin-eyebrow">OWNER & STAFF PORTAL</p>
        <h1>Welcome back</h1>
        <p className="admin-muted">Sign in to manage court operations and payment settings.</p>
        {error && <div className="admin-alert error" role="alert">{error}</div>}
        <label>Email address
          <input type="email" autoComplete="username" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>Password
          <input type="password" autoComplete="current-password" required value={password}
            onChange={(event) => setPassword(event.target.value)} />
        </label>
        <button className="admin-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <a className="admin-back-link" href="/">← Back to customer booking</a>
      </form>
    </main>
  )
}

export default function AdminDashboard() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(token))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [qrUrl, setQrUrl] = useState('/api/payment-settings/gcash-qr/image')
  const [qrAvailable, setQrAvailable] = useState(false)
  const [qrFile, setQrFile] = useState(null)
  const [qrBusy, setQrBusy] = useState(false)
  const [staff, setStaff] = useState([])
  const [staffBusy, setStaffBusy] = useState(false)
  const [staffForm, setStaffForm] = useState({ fullName: '', email: '', password: '' })
  const [payments, setPayments] = useState([])
  const [paymentsBusy, setPaymentsBusy] = useState(false)
  const [paymentActionId, setPaymentActionId] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
    setUser(null)
  }, [])

  const loadQr = useCallback(async () => {
    try {
      const data = await apiRequest('/api/payment-settings/gcash-qr')
      setQrAvailable(Boolean(data.available))
      setQrUrl(data.available ? `${data.imageUrl}?v=${Date.now()}` : '')
    } catch (err) {
      setError(err.message)
    }
  }, [])

  const loadStaff = useCallback(async (activeToken) => {
    if (user?.role !== 'owner') return
    setStaffBusy(true)
    try {
      const data = await apiRequest('/api/admin/staff', { token: activeToken || token })
      setStaff(data.staff)
    } catch (err) {
      setError(err.message)
    } finally {
      setStaffBusy(false)
    }
  }, [token, user?.role])

  const loadPayments = useCallback(async (activeToken) => {
    setPaymentsBusy(true)
    try {
      const data = await apiRequest('/api/admin/payments?status=pending_verification', {
        token: activeToken || token,
      })
      setPayments(data.payments || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setPaymentsBusy(false)
    }
  }, [token])

  useEffect(() => {
    let cancelled = false
    if (!token) {
      setLoading(false)
      return
    }
    apiRequest('/api/admin/auth/me', { token })
      .then((data) => {
        if (!cancelled) {
          setUser(data.user)
          setError('')
        }
      })
      .catch(() => {
        if (!cancelled) logout()
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [token, logout])

  useEffect(() => {
    loadQr()
  }, [loadQr])

  useEffect(() => {
    if (user?.role === 'owner') loadStaff(token)
  }, [user, token, loadStaff])

  useEffect(() => {
    if (user?.role === 'owner' || user?.role === 'staff') loadPayments(token)
  }, [user, token, loadPayments])

  useEffect(() => () => {
    if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url)
  }, [receiptPreview])

  async function viewReceipt(payment) {
    setError('')
    try {
      const response = await fetch(payment.receiptUrl, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message || 'The payment receipt could not be opened.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      setReceiptPreview({ paymentId: payment.id, url })
    } catch (err) {
      setError(err.message)
    }
  }

  function closeReceiptPreview() {
    setReceiptPreview(null)
  }

  async function reviewPayment(payment, decision) {
    const actionLabel = decision === 'approve' ? 'approve this payment and confirm the booking' : 'reject this payment and decline the booking'
    if (!window.confirm(`Are you sure you want to ${actionLabel}?`)) return
    setPaymentActionId(payment.id)
    setError('')
    setNotice('')
    try {
      const data = await apiRequest(`/api/admin/payments/${payment.id}/review`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setNotice(data.message)
      if (receiptPreview?.paymentId === payment.id) closeReceiptPreview()
      await loadPayments(token)
    } catch (err) {
      setError(err.message)
      await loadPayments(token)
    } finally {
      setPaymentActionId(null)
    }
  }

  async function uploadQr(event) {
    event.preventDefault()
    if (!qrFile) return
    setQrBusy(true)
    setError('')
    setNotice('')
    try {
      if (!['image/png', 'image/jpeg'].includes(qrFile.type)) {
        throw new Error('Choose a PNG or JPG image.')
      }
      if (qrFile.size > 5 * 1024 * 1024) throw new Error('QR image must be 5 MB or smaller.')
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(new Error('The selected image could not be read.'))
        reader.readAsDataURL(qrFile)
      })
      const data = await apiRequest('/api/admin/payment-settings/gcash-qr', {
        token, method: 'PUT', body: JSON.stringify({ image }),
      })
      setNotice(data.message)
      setQrFile(null)
      event.target.reset()
      await loadQr()
    } catch (err) {
      setError(err.message)
    } finally {
      setQrBusy(false)
    }
  }

  async function createStaff(event) {
    event.preventDefault()
    setStaffBusy(true)
    setError('')
    setNotice('')
    try {
      const data = await apiRequest('/api/admin/staff', {
        token, method: 'POST', body: JSON.stringify(staffForm),
      })
      setNotice(data.message)
      setStaffForm({ fullName: '', email: '', password: '' })
      await loadStaff(token)
    } catch (err) {
      setError(err.message)
    } finally {
      setStaffBusy(false)
    }
  }

  async function changeStaffStatus(member) {
    setError('')
    setNotice('')
    try {
      const data = await apiRequest(`/api/admin/staff/${member.id}/status`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({ isActive: !member.isActive }),
      })
      setNotice(data.message)
      await loadStaff(token)
    } catch (err) {
      setError(err.message)
    }
  }

  if (loading) return <div className="admin-loading">Loading management portal…</div>
  if (!token || !user) return <Login onLogin={(nextToken, nextUser) => {
    setToken(nextToken)
    setUser(nextUser)
  }} />

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <a className="admin-brand" href="/">Pickleball <span>Management</span></a>
        <div className="admin-user">
          <div><strong>{user.fullName}</strong><small>{user.role}</small></div>
          <button className="admin-outline" onClick={logout}>Sign out</button>
        </div>
      </header>

      <main className="admin-main">
        <div className="admin-heading">
          <div>
            <p className="admin-eyebrow">MANAGEMENT PORTAL</p>
            <h1>Dashboard</h1>
            <p className="admin-muted">Manage payment instructions and staff access.</p>
          </div>
          <a className="admin-outline admin-customer-link" href="/">View customer site ↗</a>
        </div>

        {error && <div className="admin-alert error" role="alert">{error}</div>}
        {notice && <div className="admin-alert success" role="status">{notice}</div>}

        <section className="admin-panel">
          <div className="admin-panel-title">
            <div><p className="admin-eyebrow">PAYMENT REVIEW</p><h2>Pending payments</h2></div>
            <div className="admin-payment-heading-actions">
              <span className="admin-count">{payments.length} awaiting review</span>
              <button className="admin-outline" onClick={() => loadPayments(token)} disabled={paymentsBusy}>
                {paymentsBusy ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>
          <p className="admin-muted">Review the GCash receipt before confirming the associated court booking. Owner and Staff can review payments.</p>

          {paymentsBusy && payments.length === 0 ? (
            <p className="admin-empty">Loading pending payments…</p>
          ) : payments.length === 0 ? (
            <p className="admin-empty">There are no pending payments to review.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-payments-table">
                <thead><tr>
                  <th>Booking</th><th>Customer</th><th>Court & schedule</th>
                  <th>Amount</th><th>Payment</th><th>Actions</th>
                </tr></thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <strong>#{payment.bookingGroupId}</strong>
                        <small>{new Date(payment.submittedAt).toLocaleString()}</small>
                      </td>
                      <td>
                        <strong>{payment.customerName}</strong>
                        <small>{payment.contactNumber}</small>
                        {payment.email && <small>{payment.email}</small>}
                      </td>
                      <td>
                        <strong>{payment.courtName}</strong>
                        {payment.slots.map((slot) => (
                          <small key={slot.bookingId}>
                            {new Date(slot.startAt).toLocaleString([], {
                              month: 'short', day: 'numeric', year: 'numeric',
                              hour: 'numeric', minute: '2-digit',
                            })}
                            {' – '}
                            {new Date(slot.endAt).toLocaleTimeString([], {
                              hour: 'numeric', minute: '2-digit',
                            })}
                          </small>
                        ))}
                      </td>
                      <td><strong>₱{payment.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong></td>
                      <td>
                        <strong>{payment.paymentMethod}</strong>
                        <small>Ref: {payment.referenceNumber || 'Not provided'}</small>
                        <button className="admin-text-button admin-receipt-button"
                          onClick={() => viewReceipt(payment)}>View receipt</button>
                      </td>
                      <td>
                        <div className="admin-payment-actions">
                          <button className="admin-approve-button"
                            disabled={paymentActionId === payment.id}
                            onClick={() => reviewPayment(payment, 'approve')}>
                            {paymentActionId === payment.id ? 'Saving…' : 'Approve'}
                          </button>
                          <button className="admin-reject-button"
                            disabled={paymentActionId === payment.id}
                            onClick={() => reviewPayment(payment, 'reject')}>Reject</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {receiptPreview && (
          <div className="admin-receipt-overlay" role="dialog" aria-modal="true"
            aria-label="Payment receipt preview" onClick={closeReceiptPreview}>
            <div className="admin-receipt-dialog" onClick={(event) => event.stopPropagation()}>
              <div className="admin-panel-title">
                <h2>Payment receipt #{receiptPreview.paymentId}</h2>
                <button className="admin-outline" onClick={closeReceiptPreview}>Close</button>
              </div>
              <img src={receiptPreview.url} alt={`Receipt for payment ${receiptPreview.paymentId}`} />
            </div>
          </div>
        )}

        <section className="admin-panel">
          <div className="admin-panel-title">
            <div><p className="admin-eyebrow">PAYMENT SETTINGS</p><h2>GCash QR code</h2></div>
            <span className={`admin-status ${qrAvailable ? 'active' : 'missing'}`}>
              {qrAvailable ? 'QR uploaded' : 'Not configured'}
            </span>
          </div>
          <p className="admin-muted">Customers will see the latest image here during checkout.</p>
          <div className="admin-qr-layout">
            <div className="admin-qr-preview">
              {qrAvailable
                ? <img src={qrUrl} alt="Current GCash payment QR code" />
                : <div className="admin-qr-empty">No GCash QR code uploaded</div>}
            </div>
            <form className="admin-upload-form" onSubmit={uploadQr}>
              <label htmlFor="gcash-qr-file">Choose a new QR image</label>
              <input id="gcash-qr-file" type="file" accept="image/png,image/jpeg"
                onChange={(event) => setQrFile(event.target.files?.[0] || null)} />
              <small>PNG or JPG · Maximum 5 MB</small>
              <button className="admin-primary" disabled={!qrFile || qrBusy}>
                {qrBusy ? 'Uploading…' : qrAvailable ? 'Replace QR code' : 'Upload QR code'}
              </button>
            </form>
          </div>
        </section>

        {user.role === 'owner' && (
          <section className="admin-panel">
            <div className="admin-panel-title">
              <div><p className="admin-eyebrow">ACCESS CONTROL</p><h2>Staff accounts</h2></div>
              <span className="admin-count">{staff.length} account{staff.length === 1 ? '' : 's'}</span>
            </div>
            <form className="admin-staff-form" onSubmit={createStaff}>
              <label>Full name
                <input required minLength="2" maxLength="120" value={staffForm.fullName}
                  onChange={(event) => setStaffForm({ ...staffForm, fullName: event.target.value })} />
              </label>
              <label>Email address
                <input type="email" required value={staffForm.email}
                  onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })} />
              </label>
              <label>Temporary password
                <input type="password" required minLength="12" value={staffForm.password}
                  onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })} />
                <small>At least 12 characters. Share it securely with the staff member.</small>
              </label>
              <button className="admin-primary" disabled={staffBusy}>Create staff account</button>
            </form>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Access</th></tr></thead>
                <tbody>
                  {staffBusy && staff.length === 0
                    ? <tr><td colSpan="4">Loading staff…</td></tr>
                    : staff.length === 0
                      ? <tr><td colSpan="4">No staff accounts yet.</td></tr>
                      : staff.map((member) => (
                        <tr key={member.id}>
                          <td>{member.fullName}</td>
                          <td>{member.email}</td>
                          <td><span className={`admin-status ${member.isActive ? 'active' : 'missing'}`}>
                            {member.isActive ? 'Active' : 'Inactive'}
                          </span></td>
                          <td><button className="admin-text-button"
                            onClick={() => changeStaffStatus(member)}>
                            {member.isActive ? 'Deactivate' : 'Activate'}
                          </button></td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
      <footer className="admin-footer">Pickleball Court Management · Authorized personnel only</footer>
    </div>
  )
}
