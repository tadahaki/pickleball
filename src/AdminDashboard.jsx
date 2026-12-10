
import { useCallback, useEffect, useMemo, useState } from 'react'
import './AdminDashboard.css'

const TOKEN_KEY = 'pickleball_admin_token'

const money = (value) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 2,
  }).format(Number(value || 0))

const dateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-PH', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
}

const dateOnly = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
}

const timeRange = (start, end) => {
  if (!start || !end) return 'Schedule unavailable'
  const options = { hour: 'numeric', minute: '2-digit' }
  return `${new Date(start).toLocaleTimeString('en-PH', options)} – ${new Date(end).toLocaleTimeString('en-PH', options)}`
}

async function apiRequest(path, token, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`)
  }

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
      const data = await apiRequest('/api/admin/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      onLogin(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="admin-login-page">
      <form className="admin-login-card" onSubmit={submit}>
        <div className="admin-brand-mark">P</div>
        <p className="admin-eyebrow">PICKLEBALL COURT MANAGEMENT</p>
        <h1>Admin Portal</h1>
        <p className="admin-muted">Sign in to manage your facility.</p>

        {error && <div className="admin-alert error">{error}</div>}

        <label htmlFor="admin-email">Email address</label>
        <input
          id="admin-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="admin@example.com"
          required
        />

        <label htmlFor="admin-password">Password</label>
        <input
          id="admin-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          required
        />

        <button className="admin-primary-button full-width" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}

function StatCard({ label, value, detail, icon }) {
  return (
    <article className="admin-stat-card">
      <div className="admin-stat-top">
        <span>{label}</span>
        <span className="admin-stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  )
}

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="admin-section-heading">
      <div>
        {eyebrow && <p className="admin-eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {description && <p className="admin-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

function EmptyState({ children }) {
  return <div className="admin-empty-state">{children}</div>
}

export default function AdminDashboard() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activePage, setActivePage] = useState('Overview')
  const [theme, setTheme] = useState(
    () => localStorage.getItem('pickleball_admin_theme') || 'light',
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [dashboard, setDashboard] = useState(null)
  const [customers, setCustomers] = useState([])
  const [reports, setReports] = useState(null)
 const [payments, setPayments] = useState([])
  const [rescheduleRequests, setRescheduleRequests] = useState([])
  const [rescheduleNotes, setRescheduleNotes] = useState({})
  const [rescheduleActionId, setRescheduleActionId] = useState(null)
  const [courts, setCourts] = useState([])
  const [reservations, setReservations] = useState([])
  const [courtSchedules, setCourtSchedules] = useState([])
  const [maintenanceRecords, setMaintenanceRecords] = useState([])

  const [courtForm, setCourtForm] = useState({
    name: '',
    type: 'indoor',
    surface: '',
    hourlyRate: '',
    description: '',
  })

  const [weeklySchedule, setWeeklySchedule] = useState(
    Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      isClosed: false,
      openingTime: '08:00',
      closingTime: '22:00',
    })),
  )

  const [maintenanceForm, setMaintenanceForm] = useState({
    courtId: '',
    reason: '',
    startAt: '',
    endAt: '',
  })

  const [courtFormBusy, setCourtFormBusy] = useState(false)
  const [maintenanceBusy, setMaintenanceBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [paymentActionId, setPaymentActionId] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)

  const [qrUrl, setQrUrl] = useState('')
  const [qrFile, setQrFile] = useState(null)
  const [qrBusy, setQrBusy] = useState(false)

  const [staff, setStaff] = useState([])
  const [staffBusy, setStaffBusy] = useState(false)
  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    password: '',
    contactNumber: '',
  })

  const [showAdminTools, setShowAdminTools] = useState(false)

  const navItems = [
    { label: 'Overview', icon: '◫' },
    { label: 'Reservations', icon: '▦' },
    { label: 'Reschedule Requests', icon: '↻' },
    { label: 'Courts', icon: '▤' },
    { label: 'Customers', icon: '♙' },
    { label: 'Payments', icon: '₱' },
    { label: 'Reports', icon: '▥' },
  ]

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setUser(null)
    setDashboard(null)
    setCustomers([])
    setReports(null)
    setPayments([])
    setRescheduleRequests([])
    setRescheduleNotes({})
    setCourts([])
    setReservations([])
  }, [])

  const loadDashboard = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/dashboard', activeToken)
    setDashboard(data)
    setCourts(data.courts || [])
    setReservations(data.upcomingReservations || [])
  }, [])
  const loadCourtManagement = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/courts', activeToken)
    setCourtSchedules(data.courts || [])
  }, [])

  const loadMaintenance = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/maintenance', activeToken)
    setMaintenanceRecords(data.maintenance || [])
  }, [])

  const addCourt = async (event) => {
    event.preventDefault()
    setCourtFormBusy(true)
    setError('')
    setNotice('')

    try {
      const data = await apiRequest('/api/admin/courts', token, {
        method: 'POST',
        body: JSON.stringify({
          ...courtForm,
          hourlyRate: Number(courtForm.hourlyRate),
          schedules: weeklySchedule,
        }),
      })

      await Promise.all([
        loadDashboard(token),
        loadCourtManagement(token),
      ])

      setCourtForm({
        name: '',
        type: 'indoor',
        surface: '',
        hourlyRate: '',
        description: '',
      })

      setNotice(data.message || 'Court added successfully.')
    } catch (err) {
      setError(err.message)
    } finally {
      setCourtFormBusy(false)
    }
  }

  const addMaintenance = async (event) => {
    event.preventDefault()
    setMaintenanceBusy(true)
    setError('')
    setNotice('')

    try {
      const data = await apiRequest('/api/admin/maintenance', token, {
        method: 'POST',
        body: JSON.stringify({
          ...maintenanceForm,
          courtId: Number(maintenanceForm.courtId),
          startAt: new Date(maintenanceForm.startAt).toISOString(),
          endAt: new Date(maintenanceForm.endAt).toISOString(),
        }),
      })

      await loadMaintenance(token)

      setMaintenanceForm({
        courtId: '',
        reason: '',
        startAt: '',
        endAt: '',
      })

      setNotice(data.message || 'Maintenance scheduled successfully.')
    } catch (err) {
      setError(err.message)
    } finally {
      setMaintenanceBusy(false)
    }
  }

  const cancelMaintenance = async (maintenanceId) => {
    setError('')
    setNotice('')

    try {
      const data = await apiRequest(
        `/api/admin/maintenance/${maintenanceId}/cancel`,
        token,
        { method: 'PATCH' },
      )

      await loadMaintenance(token)
      setNotice(data.message || 'Maintenance cancelled.')
    } catch (err) {
      setError(err.message)
    }
  }

  const loadCustomers = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/customers-paid', activeToken)
    setCustomers(data.customers || [])
  }, [])

  const loadReports = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/reports', activeToken)
    setReports(data)
  }, [])

  const loadPayments = useCallback(async (activeToken) => {
    const data = await apiRequest(
      '/api/admin/payments?status=pending_verification',
      activeToken,
    )
    setPayments(data.payments || [])
  }, [])
  const loadRescheduleRequests = useCallback(async (activeToken) => {
    const data = await apiRequest(
      '/api/admin/reschedule-requests',
      activeToken,
    )
    setRescheduleRequests(data.requests || [])
  }, [])
  const loadQr = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/payment-settings/gcash-qr', activeToken)
    setQrUrl(data.imageUrl || '')
  }, [])

  const loadStaff = useCallback(async (activeToken) => {
    const data = await apiRequest('/api/admin/staff', activeToken)
    setStaff(data.staff || [])
  }, [])
const reviewRescheduleRequest = useCallback(async (requestId, decision) => {
  setRescheduleActionId(requestId)
  setError('')
  setNotice('')

  try {
    const adminNote = rescheduleNotes[requestId] || ''

    const data = await apiRequest(
      `/api/admin/reschedule-requests/${requestId}/review`,
      token,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          decision,
          adminNote,
        }),
      },
    )

    await Promise.all([
      loadRescheduleRequests(token),
      loadDashboard(token),
    ])

    setNotice(data.message || 'Reschedule request reviewed successfully.')

    setRescheduleNotes((previous) => {
      const updated = { ...previous }
      delete updated[requestId]
      return updated
    })
  } catch (err) {
    setError(err.message)
  } finally {
    setRescheduleActionId(null)
  }
}, [token, rescheduleNotes, loadRescheduleRequests, loadDashboard])
  const refreshAll = useCallback(async (activeToken) => {
    setBusy(true)
    setError('')
    try {
      await Promise.all([
        loadDashboard(activeToken),
        loadCourtManagement(activeToken),
        loadMaintenance(activeToken),
        loadCustomers(activeToken),
        loadReports(activeToken),
        loadPayments(activeToken),
        loadQr(activeToken),
        loadRescheduleRequests(activeToken),
      ])
      if (user?.role === 'owner') {
        await loadStaff(activeToken)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }, [
    loadDashboard,
    loadCourtManagement,
    loadMaintenance,
    loadCustomers,
    loadReports,
    loadPayments,
    loadQr,
    loadStaff,
    loadRescheduleRequests,
    user?.role,
  ])
  
  useEffect(() => {
    localStorage.setItem('pickleball_admin_theme', theme)
  }, [theme])

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }

    let cancelled = false

    async function verifySession() {
      try {
        const data = await apiRequest('/api/admin/auth/me', token)
        if (cancelled) return
        setUser(data.user)
        setLoading(false)
      } catch {
        if (!cancelled) {
          logout()
          setLoading(false)
        }
      }
    }

    verifySession()
    return () => {
      cancelled = true
    }
  }, [token, logout])

  useEffect(() => {
    if (!token || !user) return
    refreshAll(token)
  }, [token, user, refreshAll])

  function handleLogin(data) {
    const nextToken = data.token
    sessionStorage.setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
    setUser(data.user)
    setNotice('Welcome back.')
  }

  async function reviewPayment(payment, decision) {
    const action = decision === 'approve' ? 'approve' : 'reject'
    const confirmed = window.confirm(
      `Are you sure you want to ${action} this payment?`,
    )
    if (!confirmed) return

    setPaymentActionId(payment.id)
    setError('')
    setNotice('')

    try {
      await apiRequest(`/api/admin/payments/${payment.id}/review`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setNotice(`Payment ${action}d successfully.`)
      await Promise.all([loadPayments(token), loadDashboard(token), loadCustomers(token), loadReports(token)])
    } catch (err) {
      setError(err.message)
    } finally {
      setPaymentActionId(null)
    }
  }

  async function viewReceipt(payment) {
    try {
      const response = await fetch(
        `/api/admin/payments/${payment.id}/receipt`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message || 'Unable to open receipt.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      setReceiptPreview((previous) => {
        if (previous?.url) URL.revokeObjectURL(previous.url)
        return { url, name: payment.customerName || 'Payment receipt' }
      })
    } catch (err) {
      setError(err.message)
    }
  }

  async function uploadQr(event) {
    event.preventDefault()
    if (!qrFile) {
      setError('Choose a QR image first.')
      return
    }
    if (!['image/png', 'image/jpeg'].includes(qrFile.type)) {
      setError('Only PNG and JPG images are supported.')
      return
    }
    if (qrFile.size > 5 * 1024 * 1024) {
      setError('The QR image must be 5 MB or smaller.')
      return
    }

    setQrBusy(true)
    setError('')
    setNotice('')

    try {
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(qrFile)
      })

      const data = await apiRequest('/api/admin/payment-settings/gcash-qr', token, {
        method: 'PUT',
        body: JSON.stringify({ image }),
      })
      setQrUrl(data.imageUrl || '')
      setQrFile(null)
      setNotice('GCash QR code updated.')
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
      await apiRequest('/api/admin/staff', token, {
        method: 'POST',
        body: JSON.stringify(staffForm),
      })
      setStaffForm({
        fullName: '',
        email: '',
        password: '',
        contactNumber: '',
      })
      await loadStaff(token)
      setNotice('Staff account created.')
    } catch (err) {
      setError(err.message)
    } finally {
      setStaffBusy(false)
    }
  }

  async function changeStaffStatus(member) {
    try {
      await apiRequest(`/api/admin/staff/${member.id}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !member.isActive }),
      })
      await loadStaff(token)
      setNotice(`Staff account ${member.isActive ? 'deactivated' : 'activated'}.`)
    } catch (err) {
      setError(err.message)
    }
  }

  const summary = dashboard?.summary || {}
  const weeklyRevenue = dashboard?.weeklyRevenue || []

  const chartMax = Math.max(
    1,
    ...weeklyRevenue.map((item) => Number(item.revenue || 0)),
  )

  const reportRevenueMax = Math.max(
    1,
    ...(reports?.dailyRevenue || []).map((item) => Number(item.revenue || 0)),
  )

  const pendingAmount = useMemo(
    () => payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    [payments],
  )

  if (loading) {
    return <div className="admin-loading-screen">Loading admin portal…</div>
  }

  if (!token || !user) {
    return <Login onLogin={handleLogin} />
  }

  return (
    <div className={`admin-app theme-${theme}`}>
      <aside className="admin-sidebar">
        <div className="admin-sidebar-brand">
          <div className="admin-brand-mark small">P</div>
          <div>
            <strong>COURTLY</strong>
            <span>ADMIN PORTAL</span>
          </div>
        </div>

        <div className="admin-nav-label">WORKSPACE</div>
        <nav className="admin-sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.label}
              className={`admin-nav-item ${activePage === item.label ? 'active' : ''}`}
              onClick={() => setActivePage(item.label)}
            >
              <span className="admin-nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.label === 'Payments' && payments.length > 0 && (
                <span className="admin-nav-count">{payments.length}</span>
              )}
              {item.label === 'Reschedule Requests' && rescheduleRequests.length > 0 && (
                <span className="admin-nav-count">{rescheduleRequests.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-theme-label">APPEARANCE</div>
          <div className="admin-theme-switch">
            <button
              className={theme === 'light' ? 'selected' : ''}
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
            >
              <span>☀</span> Light
            </button>
            <button
              className={theme === 'dark' ? 'selected' : ''}
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
            >
              <span>☾</span> Dark
            </button>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb">
            <span>Workspace</span><span>/</span><strong>{activePage}</strong>
          </div>
          <div className="admin-topbar-right">
            <span className="admin-live-dot" />
            <span className="admin-role">{user.role || 'Admin'}</span>
            <span className="admin-user-avatar">
              {(user.fullName || user.name || 'A').charAt(0).toUpperCase()}
            </span>
            <button className="admin-signout-button" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>

        <div className="admin-page-content">
          {(error || notice) && (
            <div className={`admin-alert ${error ? 'error' : 'success'}`}>
              <span>{error || notice}</span>
              <button onClick={() => { setError(''); setNotice('') }}>×</button>
            </div>
          )}

          {activePage === 'Overview' && (
            <>
              <SectionHeading
                eyebrow="YOUR FACILITY AT A GLANCE"
                title="Dashboard overview"
                description="Monitor revenue, reservations, court activity, and payments."
                action={
                  <button
                    className="admin-secondary-button"
                    onClick={() => refreshAll(token)}
                    disabled={busy}
                  >
                    ↻ {busy ? 'Refreshing…' : 'Refresh'}
                  </button>
                }
              />

              <div className="admin-stats-grid">
                <StatCard
                  label="Revenue today"
                  value={money(summary.revenueToday)}
                  detail="Verified payments today"
                  icon="₱"
                />
                <StatCard
                  label="Reservations today"
                  value={summary.reservationsToday ?? 0}
                  detail="Confirmed booking groups"
                  icon="▦"
                />
                <StatCard
                  label="Peak occupancy"
                  value={`${Number(summary.peakOccupancy || 0).toFixed(0)}%`}
                  detail="Highest hourly court usage"
                  icon="◷"
                />
                <StatCard
                  label="Pending payments"
                  value={summary.pendingPayments ?? payments.length}
                  detail={`${money(pendingAmount)} awaiting review`}
                  icon="◉"
                />
              </div>

              <div className="admin-overview-grid">
                <section className="admin-panel admin-revenue-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <h3>Revenue overview</h3>
                      <p>Verified payments · Last 7 days</p>
                    </div>
                    <span className="admin-panel-tag">7 DAYS</span>
                  </div>

                  <div className="admin-bar-chart">
                    {weeklyRevenue.map((item) => {
                      const height = Math.max(
                        3,
                        (Number(item.revenue || 0) / chartMax) * 100,
                      )
                      return (
                        <div className="admin-chart-column" key={String(item.date)}>
                          <div className="admin-chart-value">
                            {Number(item.revenue || 0) > 0
                              ? money(item.revenue)
                              : ''}
                          </div>
                          <div className="admin-chart-track">
                            <div
                              className="admin-chart-bar"
                              style={{ height: `${height}%` }}
                              title={money(item.revenue)}
                            />
                          </div>
                          <span>{new Date(`${String(item.date).slice(0, 10)}T12:00:00`).toLocaleDateString('en-PH', { weekday: 'short' })}</span>
                        </div>
                      )
                    })}
                    {weeklyRevenue.length === 0 && (
                      <EmptyState>No revenue records are available yet.</EmptyState>
                    )}
                  </div>
                </section>

                <section className="admin-panel admin-attention-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <h3>Needs attention</h3>
                      <p>Items requiring review</p>
                    </div>
                    <span className="admin-attention-icon">!</span>
                  </div>
                  <div className="admin-attention-row">
                    <div>
                      <strong>Pending payments</strong>
                      <span>Waiting for verification</span>
                    </div>
                    <strong>{payments.length}</strong>
                  </div>
                  <div className="admin-attention-row">
                    <div>
                      <strong>Amount to review</strong>
                      <span>Submitted payment total</span>
                    </div>
                    <strong>{money(pendingAmount)}</strong>
                  </div>
                  <button
                    className="admin-text-button"
                    onClick={() => setActivePage('Payments')}
                  >
                    Review payments →
                  </button>
                </section>
              </div>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h3>Live court status</h3>
                    <p>Current court availability</p>
                  </div>
                  <button className="admin-text-button" onClick={() => setActivePage('Courts')}>
                    View courts →
                  </button>
                </div>
                <div className="admin-courts-grid">
                  {courts.map((court) => (
                    <article className="admin-court-card" key={court.id}>
                      <div className="admin-court-card-top">
                        <span className="admin-court-symbol">▤</span>
                        <span className={`admin-status-pill ${court.status}`}>
                          {String(court.status || 'unknown').replace('_', ' ')}
                        </span>
                      </div>
                      <strong>{court.name}</strong>
                      <span>{court.type || 'Court'}</span>
                      <small>{money(court.hourlyRate)} / hour</small>
                      {court.currentCustomer && (
                        <small>In use by {court.currentCustomer}</small>
                      )}
                      {court.currentBookingEndsAt && (
                        <small>Ends {dateTime(court.currentBookingEndsAt)}</small>
                      )}
                    </article>
                  ))}
                  {courts.length === 0 && <EmptyState>No active courts found.</EmptyState>}
                </div>
              </section>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h3>Upcoming reservations</h3>
                    <p>Next confirmed bookings</p>
                  </div>
                  <button className="admin-text-button" onClick={() => setActivePage('Reservations')}>
                    All reservations →
                  </button>
                </div>
                <ReservationsTable reservations={reservations.slice(0, 6)} />
              </section>
            </>
          )}

          {activePage === 'Reservations' && (
            <>
              <SectionHeading
                eyebrow="BOOKING MANAGEMENT"
                title="Reservations"
                description="Review upcoming confirmed court bookings and schedules."
                action={
                  <button className="admin-secondary-button" onClick={() => loadDashboard(token)}>
                    ↻ Refresh
                  </button>
                }
              />
              <section className="admin-panel">
                <ReservationsTable reservations={reservations} />
              </section>
            </>
          )}

          {activePage === 'Courts' && (
            <>
              <SectionHeading
                eyebrow="FACILITY MANAGEMENT"
                title="Courts"
                description="Current status and hourly rates of active courts."
                action={
                  <button className="admin-secondary-button" onClick={() => loadDashboard(token)}>
                    ↻ Refresh
                  </button>
                }
              />
              <div className="admin-courts-grid large">
                {courts.map((court) => (
                  <article className="admin-court-card" key={court.id}>
                    <div className="admin-court-card-top">
                      <span className="admin-court-symbol">▤</span>
                      <span className={`admin-status-pill ${court.status}`}>
                        {String(court.status || 'unknown').replace('_', ' ')}
                      </span>
                    </div>
                    <strong>{court.name}</strong>
                    <span>{court.type || 'Court'}</span>
                    <small>Rate: {money(court.hourlyRate)} / hour</small>
                    {court.currentCustomer && <small>Customer: {court.currentCustomer}</small>}
                    {court.currentBookingEndsAt && <small>Ends: {dateTime(court.currentBookingEndsAt)}</small>}
                  </article>
                ))}
                {courts.length === 0 && <EmptyState>No active courts found.</EmptyState>}
              </div>
            </>
          )}

          {activePage === 'Courts' && (
            <>
              <SectionHeading
                eyebrow="FACILITY MANAGEMENT"
                title="Courts"
                description="Add courts, manage operating hours, and schedule maintenance."
                action={
                  <button
                    className="admin-secondary-button"
                    onClick={() => {
                      loadDashboard(token)
                      loadCourtManagement(token)
                      loadMaintenance(token)
                    }}
                  >
                    ↻ Refresh
                  </button>
                }
              />

              <h3>Current Courts</h3>
              <div className="admin-courts-grid large">
                {courts.map((court) => (
                  <article className="admin-court-card" key={court.id}>
                    <div className="admin-court-card-top">
                      <span className="admin-court-symbol">▤</span>
                      <span className={`admin-status-pill ${court.status}`}>
                        {String(court.status || 'unknown').replace('_', ' ')}
                      </span>
                    </div>
                    <strong>{court.name}</strong>
                    <span>{court.type || 'Court'}</span>
                    <small>Rate: {money(court.hourlyRate)} / hour</small>
                    {court.currentCustomer && (
                      <small>Customer: {court.currentCustomer}</small>
                    )}
                    {court.currentBookingEndsAt && (
                      <small>Ends: {dateTime(court.currentBookingEndsAt)}</small>
                    )}
                  </article>
                ))}
                {courts.length === 0 && (
                  <EmptyState>No active courts found.</EmptyState>
                )}
              </div>

              <div className="admin-management-section">
                <h3>Add a Court</h3>
                <form onSubmit={addCourt} className="admin-management-form">
                  <div className="admin-form-grid">
                    <label>
                      Court Name
                      <input
                        required
                        value={courtForm.name}
                        onChange={(e) =>
                          setCourtForm({ ...courtForm, name: e.target.value })
                        }
                        placeholder="e.g. Court 2"
                      />
                    </label>

                    <label>
                      Court Type
                      <select
                        value={courtForm.type}
                        onChange={(e) =>
                          setCourtForm({ ...courtForm, type: e.target.value })
                        }
                      >
                        <option value="indoor">Indoor</option>
                        <option value="outdoor">Outdoor</option>
                      </select>
                    </label>

                    <label>
                      Surface
                      <input
                        value={courtForm.surface}
                        onChange={(e) =>
                          setCourtForm({ ...courtForm, surface: e.target.value })
                        }
                        placeholder="e.g. Concrete"
                      />
                    </label>

                    <label>
                      Hourly Rate (₱)
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={courtForm.hourlyRate}
                        onChange={(e) =>
                          setCourtForm({ ...courtForm, hourlyRate: e.target.value })
                        }
                        placeholder="250"
                      />
                    </label>
                  </div>

                  <label>
                    Description
                    <textarea
                      value={courtForm.description}
                      onChange={(e) =>
                        setCourtForm({ ...courtForm, description: e.target.value })
                      }
                      placeholder="Optional court description"
                    />
                  </label>

                  <h4>Weekly Operating Schedule</h4>
                  {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
                    (day, index) => (
                      <div className="admin-schedule-row" key={day}>
                        <strong>{day}</strong>
                        <label>
                          <input
                            type="checkbox"
                            checked={weeklySchedule[index].isClosed}
                            onChange={(e) =>
                              setWeeklySchedule((previous) =>
                                previous.map((item, i) =>
                                  i === index
                                    ? { ...item, isClosed: e.target.checked }
                                    : item,
                                ),
                              )
                            }
                          />
                          Closed
                        </label>

                        {!weeklySchedule[index].isClosed && (
                          <>
                            <input
                              aria-label={`${day} opening time`}
                              type="time"
                              required
                              value={weeklySchedule[index].openingTime}
                              onChange={(e) =>
                                setWeeklySchedule((previous) =>
                                  previous.map((item, i) =>
                                    i === index
                                      ? { ...item, openingTime: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                            />
                            <span>to</span>
                            <input
                              aria-label={`${day} closing time`}
                              type="time"
                              required
                              value={weeklySchedule[index].closingTime}
                              onChange={(e) =>
                                setWeeklySchedule((previous) =>
                                  previous.map((item, i) =>
                                    i === index
                                      ? { ...item, closingTime: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    ),
                  )}

                  <button
                    className="admin-primary-button"
                    type="submit"
                    disabled={courtFormBusy}
                  >
                    {courtFormBusy ? 'Adding Court...' : 'Add Court'}
                  </button>
                </form>
              </div>

              <div className="admin-management-section">
                <h3>Schedule Court Maintenance</h3>
                <form onSubmit={addMaintenance} className="admin-management-form">
                  <label>
                    Select Court
                    <select
                      required
                      value={maintenanceForm.courtId}
                      onChange={(e) =>
                        setMaintenanceForm({
                          ...maintenanceForm,
                          courtId: e.target.value,
                        })
                      }
                    >
                      <option value="">Choose a court</option>
                      {courtSchedules.map((court) => (
                        <option
                          key={court.court_id ?? court.id}
                          value={court.court_id ?? court.id}
                        >
                          {court.court_name ?? court.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Reason
                    <input
                      required
                      maxLength={255}
                      value={maintenanceForm.reason}
                      onChange={(e) =>
                        setMaintenanceForm({
                          ...maintenanceForm,
                          reason: e.target.value,
                        })
                      }
                      placeholder="e.g. Court resurfacing"
                    />
                  </label>

                  <div className="admin-form-grid">
                    <label>
                      Start
                      <input
                        required
                        type="datetime-local"
                        value={maintenanceForm.startAt}
                        onChange={(e) =>
                          setMaintenanceForm({
                            ...maintenanceForm,
                            startAt: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      End
                      <input
                        required
                        type="datetime-local"
                        value={maintenanceForm.endAt}
                        onChange={(e) =>
                          setMaintenanceForm({
                            ...maintenanceForm,
                            endAt: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  <button
                    className="admin-primary-button"
                    type="submit"
                    disabled={maintenanceBusy || courtSchedules.length === 0}
                  >
                    {maintenanceBusy ? 'Scheduling...' : 'Schedule Maintenance'}
                  </button>
                </form>
              </div>

              <div className="admin-management-section">
                <h3>Maintenance Records</h3>
                {maintenanceRecords.length === 0 ? (
                  <EmptyState>No maintenance records found.</EmptyState>
                ) : (
                  <div className="admin-maintenance-list">
                    {maintenanceRecords.map((record) => (
                      <article
                        className="admin-maintenance-item"
                        key={record.id ?? record.maintenance_id}
                      >
                        <div>
                          <strong>
                            {record.courtName ?? record.court_name ?? 'Court'}
                          </strong>
                          <p>{record.reason}</p>
                          <small>
                            {dateTime(record.startAt ?? record.start_at)} –{' '}
                            {dateTime(record.endAt ?? record.end_at)}
                          </small>
                          <small>Status: {record.status}</small>
                        </div>

                        {record.status === 'scheduled' && (
                          <button
                            className="admin-secondary-button"
                            type="button"
                            onClick={() =>
                              cancelMaintenance(record.id ?? record.maintenance_id)
                            }
                          >
                            Cancel
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activePage === 'Customers' && (
            <>
              <SectionHeading
                eyebrow="CUSTOMER RECORDS"
                title="Customers"
                description="Customers with verified payments and their booking schedules."
                action={
                  <button className="admin-secondary-button" onClick={() => loadCustomers(token)}>
                    ↻ Refresh
                  </button>
                }
              />
              <div className="admin-stats-grid two">
                <StatCard label="Paid booking records" value={customers.length} detail="Verified payment entries" icon="♙" />
                <StatCard
                  label="Verified amount"
                  value={money(customers.reduce((sum, item) => sum + Number(item.amount || 0), 0))}
                  detail="Across the displayed records"
                  icon="₱"
                />
              </div>
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h3>Customers who paid</h3>
                    <p>Verified payment and corresponding booking schedule</p>
                  </div>
                  <span className="admin-panel-tag">{customers.length} RECORDS</span>
                </div>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Contact</th>
                        <th>Court</th>
                        <th>Schedule</th>
                        <th>Amount paid</th>
                        <th>Payment date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((customer, index) => (
                        <tr key={`${customer.paymentId}-${customer.bookingId || index}`}>
                          <td>
                            <strong>{customer.customerName}</strong>
                            {customer.email && <small>{customer.email}</small>}
                          </td>
                          <td>{customer.contactNumber || '—'}</td>
                          <td>{customer.courtName}</td>
                          <td>
                            <strong>{dateOnly(customer.startAt)}</strong>
                            <small>{timeRange(customer.startAt, customer.endAt)}</small>
                          </td>
                          <td className="admin-money-cell">{money(customer.amount)}</td>
                          <td>{dateTime(customer.verifiedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {customers.length === 0 && (
                    <EmptyState>No verified customer payments found.</EmptyState>
                  )}
                </div>
              </section>
            </>
          )}

          {activePage === 'Payments' && (
            <>
              <SectionHeading
                eyebrow="PAYMENT MANAGEMENT"
                title="Payments"
                description="Verify submitted payment receipts and manage payment settings."
                action={
                  <button className="admin-secondary-button" onClick={() => loadPayments(token)}>
                    ↻ Refresh
                  </button>
                }
              />
              <div className="admin-stats-grid two">
                <StatCard label="Awaiting verification" value={payments.length} detail="Pending payment submissions" icon="◉" />
                <StatCard label="Pending amount" value={money(pendingAmount)} detail="Total awaiting review" icon="₱" />
              </div>
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h3>Pending payment verification</h3>
                    <p>Check the receipt before approving a payment.</p>
                  </div>
                </div>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Reference</th>
                        <th>Amount</th>
                        <th>Submitted</th>
                        <th>Receipt</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((payment) => (
                        <tr key={payment.id}>
                          <td>
                            <strong>{payment.customerName || 'Customer'}</strong>
                            <small>{payment.contactNumber || ''}</small>
                          </td>
                          <td>{payment.referenceNumber || '—'}</td>
                          <td className="admin-money-cell">{money(payment.amount)}</td>
                          <td>{dateTime(payment.createdAt)}</td>
                          <td>
                            <button className="admin-text-button" onClick={() => viewReceipt(payment)}>
                              View receipt
                            </button>
                          </td>
                          <td>
                            <div className="admin-table-actions">
                              <button
                                className="admin-approve-button"
                                disabled={paymentActionId === payment.id}
                                onClick={() => reviewPayment(payment, 'approve')}
                              >
                                Approve
                              </button>
                              <button
                                className="admin-reject-button"
                                disabled={paymentActionId === payment.id}
                                onClick={() => reviewPayment(payment, 'reject')}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {payments.length === 0 && (
                    <EmptyState>There are no payments waiting for verification.</EmptyState>
                  )}
                </div>
              </section>

              <section className="admin-panel admin-tools-panel">
                <button
                  className="admin-tools-toggle"
                  onClick={() => setShowAdminTools((value) => !value)}
                >
                  <span>
                    <strong>Payment and account tools</strong>
                    <small>GCash QR configuration and staff account management</small>
                  </span>
                  <span>{showAdminTools ? '−' : '+'}</span>
                </button>

                {showAdminTools && (
                  <div className="admin-tools-content">
                    <div className="admin-tool-block">
                      <h3>GCash QR code</h3>
                      <p className="admin-muted">Upload the QR image customers use to pay.</p>
                      {qrUrl ? (
                        <img className="admin-qr-preview" src={qrUrl} alt="Current GCash QR code" />
                      ) : (
                        <EmptyState>No GCash QR image is configured.</EmptyState>
                      )}
                      <form className="admin-inline-form" onSubmit={uploadQr}>
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          onChange={(event) => setQrFile(event.target.files?.[0] || null)}
                        />
                        <button className="admin-primary-button" disabled={qrBusy}>
                          {qrBusy ? 'Uploading…' : 'Upload QR'}
                        </button>
                      </form>
                    </div>

                    {user.role === 'owner' && (
                      <div className="admin-tool-block">
                        <h3>Staff accounts</h3>
                        <form className="admin-staff-form" onSubmit={createStaff}>
                          <input
                            placeholder="Full name"
                            value={staffForm.fullName}
                            onChange={(event) => setStaffForm({ ...staffForm, fullName: event.target.value })}
                            required
                          />
                          <input
                            type="email"
                            placeholder="Email address"
                            value={staffForm.email}
                            onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })}
                            required
                          />
                          <input
                            type="password"
                            placeholder="Temporary password"
                            value={staffForm.password}
                            onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })}
                            required
                          />
                          <input
                            placeholder="Contact number"
                            value={staffForm.contactNumber}
                            onChange={(event) => setStaffForm({ ...staffForm, contactNumber: event.target.value })}
                          />
                          <button className="admin-primary-button" disabled={staffBusy}>
                            {staffBusy ? 'Creating…' : 'Create staff account'}
                          </button>
                        </form>

                        <div className="admin-staff-list">
                          {staff.map((member) => (
                            <div className="admin-staff-row" key={member.id}>
                              <div>
                                <strong>{member.fullName}</strong>
                                <small>{member.email}</small>
                              </div>
                              <span className={`admin-status-pill ${member.isActive ? 'available' : 'closed'}`}>
                                {member.isActive ? 'Active' : 'Inactive'}
                              </span>
                              <button
                                className="admin-text-button"
                                onClick={() => changeStaffStatus(member)}
                              >
                                {member.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
{activePage === 'Reschedule Requests' && (
  <>
    <SectionHeading
      eyebrow="CUSTOMER REQUEST MANAGEMENT"
      title="Reschedule Requests"
      description="Review customer requests to move their existing reservation schedules."
      action={
        <button
          className="admin-secondary-button"
          onClick={() => loadRescheduleRequests(token)}
          disabled={rescheduleActionId !== null}
        >
          ↻ Refresh
        </button>
      }
    />

    <div className="admin-stats-grid">
      <StatCard
        label="Pending requests"
        value={rescheduleRequests.length}
        detail="Awaiting admin review"
        icon="↻"
      />
    </div>

    {rescheduleRequests.length === 0 ? (
      <section className="admin-panel">
        <div className="admin-empty-state">
          <h3>No pending reschedule requests</h3>
          <p>New customer requests will appear here.</p>
        </div>
      </section>
    ) : (
      <div className="admin-card-list">
        {rescheduleRequests.map((request) => (
          <section className="admin-panel" key={request.requestId}>
            <div className="admin-panel-heading">
              <div>
                <h3>{request.customerName}</h3>
                <p>
                  Reservation: {request.reservationReference || `#${request.bookingGroupId}`}
                </p>
              </div>

              <span className="admin-status-pill pending">
                Pending review
              </span>
            </div>

            <div className="admin-detail-grid">
              <div>
                <small>Contact number</small>
                <strong>{request.contactNumber || '—'}</strong>
              </div>

              <div>
                <small>Email</small>
                <strong>{request.email || '—'}</strong>
              </div>

              <div>
                <small>Court</small>
                <strong>{request.courtName}</strong>
              </div>

              <div>
                <small>Requested on</small>
                <strong>{dateTime(request.createdAt)}</strong>
              </div>
            </div>

            <div className="admin-panel-heading">
              <div>
                <h3>Current reservation schedule</h3>
                <p>All booking slots in this reservation</p>
              </div>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Current schedule</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {(request.bookings || []).map((booking) => (
                    <tr key={booking.bookingId}>
                      <td>
                        {dateTime(booking.startAt)}
                        {' – '}
                        {timeRange(booking.startAt, booking.endAt)}
                      </td>
                      <td>
                        <span className={`admin-status-pill ${booking.status}`}>
                          {booking.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="admin-panel-heading">
              <div>
                <h3>Proposed new schedule</h3>
                <p>The customer wants to move the reservation to:</p>
              </div>
            </div>

            <div className="admin-detail-grid">
              <div>
                <small>Requested start</small>
                <strong>{dateTime(request.proposedStartAt)}</strong>
              </div>
            </div>

            <div className="admin-note-section">
              <small>Customer's reason</small>
              <p>{request.customerNote || 'No reason provided.'}</p>
            </div>

            <div className="admin-note-section">
              <label htmlFor={`reschedule-note-${request.requestId}`}>
                Admin note (optional)
              </label>

              <textarea
                id={`reschedule-note-${request.requestId}`}
                rows="3"
                maxLength={1000}
                placeholder="Add a note for this decision..."
                value={rescheduleNotes[request.requestId] || ''}
                onChange={(event) =>
                  setRescheduleNotes((previous) => ({
                    ...previous,
                    [request.requestId]: event.target.value,
                  }))
                }
              />
            </div>

            <div className="admin-action-row">
              <button
                className="admin-approve-button"
                disabled={rescheduleActionId !== null}
                onClick={() =>
                  reviewRescheduleRequest(request.requestId, 'approve')
                }
              >
                {rescheduleActionId === request.requestId
                  ? 'Processing...'
                  : 'Approve Reschedule'}
              </button>

              <button
                className="admin-secondary-button"
                disabled={rescheduleActionId !== null}
                onClick={() =>
                  reviewRescheduleRequest(request.requestId, 'decline')
                }
              >
                Decline Request
              </button>
            </div>
          </section>
        ))}
      </div>
    )}
  </>
)}
          {activePage === 'Reports' && (
            <>
              <SectionHeading
                eyebrow="BUSINESS ANALYTICS"
                title="Reports"
                description="Revenue, reservation, and payment summaries for the last 30 days."
                action={
                  <button className="admin-secondary-button" onClick={() => loadReports(token)}>
                    ↻ Refresh
                  </button>
                }
              />

              <div className="admin-stats-grid">
                <StatCard label="Revenue (30 days)" value={money(reports?.payments?.totalRevenue)} detail="Verified payment records" icon="₱" />
                <StatCard label="Reservations" value={reports?.reservations?.total ?? 0} detail="Booking groups created" icon="▦" />
                <StatCard label="Confirmed" value={reports?.reservations?.confirmed ?? 0} detail="Confirmed booking groups" icon="✓" />
                <StatCard label="Verified payments" value={reports?.payments?.verified ?? 0} detail="Payment records verified" icon="◉" />
              </div>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h3>Daily revenue</h3>
                    <p>Verified payments over the last 30 days</p>
                  </div>
                  <span className="admin-panel-tag">30 DAYS</span>
                </div>
                <div className="admin-report-chart">
                  {(reports?.dailyRevenue || []).map((item) => (
                    <div className="admin-report-bar-column" key={String(item.date)} title={`${dateOnly(item.date)}: ${money(item.revenue)}`}>
                      <div className="admin-report-bar-track">
                        <div
                          className="admin-report-bar"
                          style={{
                            height: `${Math.max(2, (Number(item.revenue || 0) / reportRevenueMax) * 100)}%`,
                          }}
                        />
                      </div>
                      <small>{new Date(`${String(item.date).slice(0, 10)}T12:00:00`).getDate()}</small>
                    </div>
                  ))}
                  {!reports?.dailyRevenue?.length && (
                    <EmptyState>Revenue report data is not available.</EmptyState>
                  )}
                </div>
              </section>

              <div className="admin-overview-grid">
                <section className="admin-panel">
                  <h3>Reservation status</h3>
                  <ReportMetric label="Confirmed" value={reports?.reservations?.confirmed} />
                  <ReportMetric label="Pending" value={reports?.reservations?.pending} />
                  <ReportMetric label="Declined" value={reports?.reservations?.declined} />
                  <ReportMetric label="Cancelled" value={reports?.reservations?.cancelled} />
                </section>
                <section className="admin-panel">
                  <h3>Payment status</h3>
                  <ReportMetric label="Verified" value={reports?.payments?.verified} />
                  <ReportMetric label="Pending verification" value={reports?.payments?.pending} />
                  <ReportMetric label="Rejected" value={reports?.payments?.rejected} />
                  <ReportMetric label="Total verified revenue" value={money(reports?.payments?.totalRevenue)} />
                </section>
              </div>
            </>
          )}

          <footer className="admin-footer">
            Pickleball Court Management System <span>•</span> Admin Portal
          </footer>
        </div>
      </main>

      {receiptPreview && (
        <div className="admin-modal-backdrop" onClick={() => {
          URL.revokeObjectURL(receiptPreview.url)
          setReceiptPreview(null)
        }}>
          <div className="admin-receipt-modal" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-heading">
              <div>
                <h3>Payment receipt</h3>
                <p>{receiptPreview.name}</p>
              </div>
              <button
                className="admin-modal-close"
                onClick={() => {
                  URL.revokeObjectURL(receiptPreview.url)
                  setReceiptPreview(null)
                }}
              >
                ×
              </button>
            </div>
            {receiptPreview.url.match(/\.pdf($|\?)/i) ? (
              <iframe title="Payment receipt" src={receiptPreview.url} />
            ) : (
              <img src={receiptPreview.url} alt="Payment receipt" />
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ReservationsTable({ reservations }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Court</th>
            <th>Date</th>
            <th>Time</th>
            <th>Amount</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {reservations.map((item) => (
            <tr key={item.bookingId}>
              <td><strong>{item.customerName || 'Customer'}</strong></td>
              <td>{item.courtName || 'Court not assigned'}</td>
              <td>{dateOnly(item.startAt)}</td>
              <td>{timeRange(item.startAt, item.endAt)}</td>
              <td className="admin-money-cell">{money(item.totalAmount)}</td>
              <td><span className="admin-status-pill confirmed">Confirmed</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {reservations.length === 0 && (
        <EmptyState>No upcoming confirmed reservations.</EmptyState>
      )}
    </div>
  )
}

function ReportMetric({ label, value }) {
  return (
    <div className="admin-report-metric">
      <span>{label}</span>
      <strong>{value ?? 0}</strong>
    </div>
  )
}
