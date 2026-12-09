import { useCallback, useEffect, useRef, useState } from 'react'
import CourtCheckout from './CourtCheckout.jsx'
import SlotReservation from './SlotReservation.jsx'
import LandingPage from './LandingPage.jsx'

const firstSampleDate = '2026-11-10'
const weekdays = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })
const monthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const venueDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' })
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', trailingZeroDisplay: 'stripIfInteger' })

function asDate(date) {
  return new Date(`${date}T00:00:00Z`)
}

function moveDate(date, days) {
  const value = asDate(date)
  value.setUTCDate(value.getUTCDate() + days)
  const result = value.toISOString().slice(0, 10)
  return /^[0-9]{4}-\d\d-\d\d$/.test(result) && !result.startsWith('0000') ? result : null
}

function timeLabel(time) {
  return clock.format(new Date(`2000-01-01T${time}:00Z`))
}

function slotTimeRange(time) {
  const start = new Date(`2000-01-01T${time}:00Z`)
  const end = new Date(+start + 60 * 60 * 1000)
  return start.getUTCDate() === end.getUTCDate()
    ? clock.formatRange(start, end)
    : `${clock.format(start)} – ${clock.format(end)}`
}

function useAvailability(date, courtId) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  const url = `/api/availability?${new URLSearchParams(courtId ? { date, courtId } : { date })}`

  useEffect(() => {
    const controller = new AbortController()
    let timer

    function refreshOnReturn() {
      if (document.visibilityState === 'visible') retry()
    }
    document.addEventListener('visibilitychange', refreshOnReturn)

    async function load() {
      let refreshDelay = 20_000
      try {
        const response = await fetch(url, { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.message)
        if (controller.signal.aborted) return
        setResult({ url, data })
        const serverTime = Date.parse(data.serverTime)
        for (const court of data.schedule) {
          for (const slot of court.slots) {
            if (slot.heldUntil) {
              const remaining = Date.parse(slot.heldUntil) - serverTime
              refreshDelay = Math.min(refreshDelay, Math.max(250, remaining + 100))
            }
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof TypeError || error instanceof SyntaxError
            ? 'Could not reach the availability server. Check that Express is running and try again.'
            : error.message
          setResult((previous) => previous?.url === url && previous.data ? previous : { url, error: message })
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, refreshDelay)
      }
    }

    load()
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshOnReturn)
    }
  }, [url, attempt, retry])

  return {
    result: result?.url === url ? result : null,
    retry,
  }
}

function DateStrip({ date, today, dateInput, weekStart, onDateChange, onWeekChange }) {
  const dates = Array.from({ length: 7 }, (_, index) => moveDate(weekStart, index)).filter(Boolean)
  const firstMonth = monthYear.format(asDate(dates[0]))
  const lastMonth = monthYear.format(asDate(dates.at(-1)))

  return (
    <div className="calendar" id="calendar">
      <div className="calendar-bar">
        <h3>{firstMonth === lastMonth ? firstMonth : `${firstMonth} – ${lastMonth}`}</h3>
        <label className="visually-hidden" htmlFor="jump-date">Jump to date</label>
        <input
          className="form-control date-input"
          id="jump-date"
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          ref={dateInput}
          value={date}
          onChange={(event) => {
            if (event.target.value && event.target.validity.valid) {
              onDateChange(event.target.value, true)
            }
          }}
        />
      </div>
      <div className="date-strip">
        <button className="btn week-arrow week-arrow-previous" type="button" aria-label="Previous week"
          disabled={!moveDate(weekStart, -7)} onClick={() => onWeekChange(-7)}>‹</button>
        <div className="date-cards" role="group" aria-label="Dates in view">
          {dates.map((day) => {
            const value = asDate(day)
            return (
              <button className="btn date-card" type="button" key={day} aria-pressed={day === date}
                aria-label={longDate.format(value)} aria-current={day === today ? 'date' : undefined}
                onClick={() => onDateChange(day)}>
                <span className="date-weekday">{weekdays.format(value)}</span>
                <span className="date-number">{value.getUTCDate()}</span>
                {day === today && <span className="date-today">Today</span>}
              </button>
            )
          })}
        </div>
        <button className="btn week-arrow week-arrow-next" type="button" aria-label="Next week"
          disabled={!moveDate(date, 7)} onClick={() => onWeekChange(7)}>›</button>
      </div>
    </div>
  )
}

function Schedule({ courts, selection, onSelect }) {
  const times = [...new Set(courts.flatMap((court) => court.slots.map((slot) => slot.time)))].sort()

  if (times.length === 0) {
    return <p className="schedule-message">No time slots are listed for this date.</p>
  }

  return (
    <div className={`schedule-grid${times.length > 8 ? ' schedule-grid-stacked' : ''}`} style={{ '--slot-count': times.length }}>
      <div className="schedule-row schedule-times" aria-hidden="true">
        <span />
        {times.map((time) => <span key={time}>{timeLabel(time)}</span>)}
      </div>
      {courts.map((court) => {
        const slotsByTime = new Map(court.slots.map((slot) => [slot.time, slot]))
        return (
          <section className="schedule-row court-row" aria-labelledby={`court-${court.id}`} key={court.id}>
            <div className="court-label">
              <h3 id={`court-${court.id}`}>{court.name}</h3>
              <p>{court.surface} · {pesos.format(court.hourlyRateCents / 100)} / hr</p>
            </div>
            {court.slots.length === 0 && <p className="court-empty">No time slots listed.</p>}
            {times.map((time) => {
              const slot = slotsByTime.get(time)
              if (!slot) return <span className="slot-missing" key={time} aria-hidden="true">—</span>

              const selected = slot.available && selection?.courtId === court.id && selection.time === time
              const status = slot.available ? 'Available' : slot.heldUntil ? 'Held' : 'Booked'
              return (
                <button type="button" className={status === 'Held' ? 'btn slot-button slot-held' : 'btn slot-button'}
                  key={time} disabled={!slot.available}
                  aria-pressed={slot.available ? selected : undefined}
                  aria-label={`${court.name}, ${timeLabel(time)}, ${status}`}
                  onClick={() => onSelect({ courtId: court.id, courtName: court.name, surface: court.surface, rate: court.hourlyRateCents, time })}>
                  <span className="slot-time">{timeLabel(time)}</span>
                  <span className="slot-status">{selected ? <><span aria-hidden="true">✓ </span>Selected</> : status}</span>
                </button>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

export default function App() {
  const [page, setPage] = useState(() => ['#schedule', '#calendar'].includes(window.location.hash) ? 'courts' : 'home')
  const [date, setDate] = useState(firstSampleDate)
  const [weekStart, setWeekStart] = useState(firstSampleDate)
  const [courtId, setCourtId] = useState('')
  const [courtOptions, setCourtOptions] = useState([])
  const [selection, setSelection] = useState(null)
  const [checkoutKey, setCheckoutKey] = useState(null)
  const dateInput = useRef(null)
  const scheduleTitle = useRef(null)
  const focusScheduleOnReturn = useRef(false)
  const { result, retry } = useAvailability(date, page === 'home' ? '' : courtId)
  const schedule = result?.data?.schedule
  const selectedDate = asDate(date)
  const today = venueDate.format(new Date())
  const dateLabel = date === today ? `Today, ${monthDay.format(selectedDate)}` : shortDate.format(selectedDate)
  const selectedCourt = schedule?.find((court) => court.id === selection?.courtId)
  const selectedSlot = selectedCourt?.slots.find((slot) => slot.time === selection.time)
  const selectionKey = selection && `${selection.courtId}/${date}/${selection.time}`
  const checkoutOpen = Boolean(selectionKey && checkoutKey === selectionKey)
  const isHome = page === 'home' && !checkoutOpen
  const session = selection && {
    selection,
    surface: selectedCourt?.surface ?? selection.surface,
    date,
    timeRange: slotTimeRange(selection.time),
    price: pesos.format((selectedCourt?.hourlyRateCents ?? selection.rate) / 100),
    slot: selectedSlot,
  }

  useEffect(() => {
    function changePage() {
      setPage(['#schedule', '#calendar', '#reserve'].includes(window.location.hash) ? 'courts' : 'home')
    }
    window.addEventListener('hashchange', changePage)
    return () => window.removeEventListener('hashchange', changePage)
  }, [])

  useEffect(() => {
    if (result?.data) setCourtOptions(result.data.courts)
  }, [result])

  useEffect(() => {
    window.scrollTo(0, 0)
    if (page === 'courts') scheduleTitle.current?.focus({ preventScroll: true })
  }, [page])

  useEffect(() => {
    function restoreView(event) {
      setCheckoutKey(event.state?.courtCheckout ?? null)
    }
    window.addEventListener('popstate', restoreView)
    return () => window.removeEventListener('popstate', restoreView)
  }, [])

  useEffect(() => {
    if (checkoutOpen) focusScheduleOnReturn.current = true
    else if (focusScheduleOnReturn.current) {
      focusScheduleOnReturn.current = false
      if (page === 'courts') scheduleTitle.current?.focus()
    }
  }, [checkoutOpen, page])

  function changeDate(value, startNewWeek = false) {
    if (value !== date) setSelection(null)
    if (startNewWeek) setWeekStart(value)
    setDate(value)
  }

  function changeWeek(days) {
    changeDate(moveDate(date, days))
    setWeekStart(moveDate(weekStart, days))
  }

  function openCheckout() {
    window.history.pushState({ courtCheckout: selectionKey }, '', '#reserve')
    setCheckoutKey(selectionKey)
  }

  function returnToSchedule() {
    window.history.back()
  }

  function followScheduleLink(event) {
    if (checkoutOpen) {
      event.preventDefault()
      const hash = event.currentTarget.hash
      window.history.pushState(null, '', hash)
      setCheckoutKey(null)
      setPage(hash === '#top' ? 'home' : 'courts')
    }
  }

  const previewTime = selection?.time ?? (schedule?.some((court) => court.slots.some((slot) => slot.time === '10:00'))
    ? '10:00' : schedule?.flatMap((court) => court.slots.map((slot) => slot.time)).sort()[0])
  const minimumRate = schedule?.length ? Math.min(...schedule.map((court) => court.hourlyRateCents)) : null

  const openCourts = schedule?.filter((court) => court.slots.some((slot) =>
    slot.available && (!selection || slot.time === selection.time))).length
  const hasHeldSlots = schedule?.some((court) => court.slots.some((slot) => slot.heldUntil))
  const summaryTime = selection ? ` at ${timeLabel(selection.time)}` : ''
  let summary = 'Checking court availability…'
  if (result?.error) summary = 'Schedule unavailable'
  if (schedule) {
    summary = schedule.length > 1 ? `${openCourts} of ${schedule.length} courts open`
      : openCourts ? '1 court has open times' : 'No open times'
  }

  return (
    <div className={`site-shell${isHome ? ' is-home' : ''}`} id="top">
      <header className="site-header d-flex align-items-center justify-content-between">
        <a className="wordmark" href="#top" onClick={followScheduleLink}>Pickleball</a>
        <nav className="site-nav d-flex align-items-center" aria-label="Main navigation">
          <a href="#top" onClick={followScheduleLink} aria-current={isHome ? 'page' : undefined}>Home</a>
          <a href="#schedule" onClick={followScheduleLink} aria-current={!isHome ? 'page' : undefined}>Courts</a>
        </nav>
        <a className="btn header-action" href="#schedule" onClick={followScheduleLink}>
          Book <span aria-hidden="true">↗</span>
        </a>
      </header>

      <main className="main-content">
        {isHome && <LandingPage schedule={schedule} error={result?.error}
          dateLabel={date === today ? 'Today' : monthDay.format(selectedDate)}
          previewTime={previewTime} timeRange={previewTime ? slotTimeRange(previewTime) : null}
          price={minimumRate === null ? null : pesos.format(minimumRate / 100)} onRetry={retry} />}
        {checkoutOpen && (
          <CourtCheckout key={selectionKey} {...session}
            dateLabel={`${longDate.format(selectedDate)}, ${selectedDate.getUTCFullYear()}`}
            refresh={retry} onBack={returnToSchedule} />
        )}
        <div hidden={checkoutOpen || isHome}>
          <section className="hero" aria-labelledby="page-title">
            <div>
              <h1 id="page-title">Find your court. Make your next game.</h1>
              <p>Check the schedule, choose an open time, and get out on the court.</p>
            </div>
            <aside className="availability-summary" aria-label="Availability summary">
              <strong>{summary}</strong>
              <span>{date === today ? 'Today' : dateLabel}{summaryTime} · 1-hour sessions</span>
            </aside>
          </section>

          <section className="schedule-panel" aria-labelledby="schedule-title" id="schedule">
            <div className="schedule-toolbar">
              <h2 id="schedule-title" tabIndex={-1} ref={scheduleTitle}>Find an available time</h2>
              <div className="schedule-controls d-flex align-items-center">
                <label className="visually-hidden" htmlFor="court-filter">Court</label>
                <select className="form-select court-filter" id="court-filter" value={courtId}
                  onChange={(event) => {
                    setCourtId(event.target.value)
                    setSelection(null)
                  }}>
                  <option value="">All courts</option>
                  {courtOptions.map((court) => <option value={court.id} key={court.id}>{court.name}</option>)}
                </select>
                <span className="duration">1 hour</span>
              </div>
            </div>

            <DateStrip date={date} today={today} dateInput={dateInput} weekStart={weekStart}
              onDateChange={changeDate} onWeekChange={changeWeek} />

            <div className="schedule-meta">
              <div>
                <h3>{longDate.format(selectedDate)}</h3>
                <p>All times are Philippine time</p>
              </div>
              <ul className="schedule-legend list-unstyled d-flex" aria-label="Time slot statuses">
                <li><span className="status-dot status-available" />Available</li>
                <li><span className="status-dot status-selected" />Selected</li>
                {hasHeldSlots && <li><span className="status-dot status-held" />Held</li>}
                <li><span className="status-dot" />Booked</li>
              </ul>
            </div>

            {!result && <p className="schedule-message" role="status">Loading time slots…</p>}
            {result?.error && (
              <div className="schedule-message">
                <p role="alert">{result.error}</p>
                <button className="btn retry-button" type="button" onClick={retry}>Try again</button>
              </div>
            )}
            {schedule && <Schedule courts={schedule} selection={selection} onSelect={setSelection} />}
          </section>

          {session && <SlotReservation {...session} dateLabel={dateLabel} onReserve={openCheckout} />}
        </div>
      </main>

      {!checkoutOpen && !isHome && (
        <footer className="site-footer">
          {selection ? 'Choose any available slot to update your selection.' : 'Choose any available slot to preview it.'}
        </footer>
      )}
    </div>
  )
}
