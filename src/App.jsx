import { useEffect, useRef, useState } from 'react'

const firstSampleDate = '2026-11-10'
const weekdays = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })
const monthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' })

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

function useAvailability(date, courtId) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const url = `/api/availability?${new URLSearchParams(courtId ? { date, courtId } : { date })}`

  useEffect(() => {
    const controller = new AbortController()
    setResult(null)

    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.message)
        if (!controller.signal.aborted) setResult({ url, attempt, data })
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof TypeError || error instanceof SyntaxError
            ? 'Could not reach the availability server. Check that Express is running and try again.'
            : error.message
          setResult({ url, attempt, error: message })
        }
      }
    }

    load()
    return () => controller.abort()
  }, [url, attempt])

  return {
    result: result?.url === url && result.attempt === attempt ? result : null,
    retry: () => setAttempt((value) => value + 1),
  }
}

function DateStrip({ date, dateInput, weekStart, onDateChange, onWeekChange }) {
  const dates = Array.from({ length: 7 }, (_, index) => moveDate(weekStart, index)).filter(Boolean)
  const firstMonth = monthYear.format(asDate(dates[0]))
  const lastMonth = monthYear.format(asDate(dates.at(-1)))
  const today = new Date()
  const todayYear = today.getFullYear()
  const todayMonth = String(today.getMonth() + 1).padStart(2, '0')
  const todayDay = String(today.getDate()).padStart(2, '0')
  const todayDate = `${todayYear}-${todayMonth}-${todayDay}`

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
                aria-label={longDate.format(value)} aria-current={day === todayDate ? 'date' : undefined}
                onClick={() => onDateChange(day)}>
                <span className="date-weekday">{weekdays.format(value)}</span>
                <span className="date-number">{value.getUTCDate()}</span>
                {day === todayDate && <span className="date-today">Today</span>}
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
              <p>{court.surface} · {dollars.format(court.hourlyRateCents / 100)} / hr</p>
            </div>
            {court.slots.length === 0 && <p className="court-empty">No time slots listed.</p>}
            {times.map((time) => {
              const slot = slotsByTime.get(time)
              if (!slot) return <span className="slot-missing" key={time} aria-hidden="true">—</span>

              const selected = selection?.courtId === court.id && selection.time === time
              const status = slot.available ? 'Available' : 'Booked'
              return (
                <button type="button" className="btn slot-button" key={time} disabled={!slot.available}
                  aria-pressed={slot.available ? selected : undefined}
                  aria-label={`${court.name}, ${timeLabel(time)}, ${status}`}
                  onClick={() => onSelect({ courtId: court.id, courtName: court.name, time })}>
                  <span className="slot-time">{timeLabel(time)}</span>
                  <span className="slot-status">{selected ? 'Selected' : status}</span>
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
  const [date, setDate] = useState(firstSampleDate)
  const [weekStart, setWeekStart] = useState(firstSampleDate)
  const [courtId, setCourtId] = useState('')
  const [courtOptions, setCourtOptions] = useState([])
  const [selection, setSelection] = useState(null)
  const dateInput = useRef(null)
  const { result, retry } = useAvailability(date, courtId)
  const schedule = result?.data?.schedule
  const selectedDate = asDate(date)

  useEffect(() => {
    if (result?.data) setCourtOptions(result.data.courts)
  }, [result])

  function changeDate(value, startNewWeek = false) {
    if (value !== date) setSelection(null)
    if (startNewWeek) setWeekStart(value)
    setDate(value)
  }

  function changeWeek(days) {
    changeDate(moveDate(date, days))
    setWeekStart(moveDate(weekStart, days))
  }

  function openCalendar() {
    const input = dateInput.current
    input.focus()
    input.showPicker?.()
  }

  const openCourts = schedule?.filter((court) => court.slots.some((slot) => slot.available)).length
  let summary = 'Checking court availability…'
  if (result?.error) summary = 'Schedule unavailable'
  if (schedule) {
    summary = schedule.length > 1 ? `${openCourts} of ${schedule.length} courts open`
      : openCourts ? '1 court has open times' : 'No open times'
  }

  return (
    <div className="site-shell" id="top">
      <header className="site-header d-flex align-items-center justify-content-between">
        <a className="wordmark" href="#top">Pickleball</a>
        <nav className="site-nav d-flex align-items-center" aria-label="Main navigation">
          <a href="#top">Home</a>
          <a href="#schedule" aria-current="page">Courts</a>
        </nav>
        <button className="btn header-action" type="button" onClick={openCalendar}>
          Book <span aria-hidden="true">↗</span>
        </button>
      </header>

      <main className="main-content">
        <section className="hero" aria-labelledby="page-title">
          <div>
            <h1 id="page-title">Find your court. Make your next game.</h1>
            <p>Check the schedule, choose an open time, and get out on the court.</p>
          </div>
          <aside className="availability-summary" aria-label="Availability summary">
            <strong>{summary}</strong>
            <span>{shortDate.format(selectedDate)} · 1-hour sessions</span>
          </aside>
        </section>

        <section className="schedule-panel" aria-labelledby="schedule-title" id="schedule">
          <div className="schedule-toolbar">
            <h2 id="schedule-title">Find an available time</h2>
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

          <DateStrip date={date} dateInput={dateInput} weekStart={weekStart}
            onDateChange={changeDate} onWeekChange={changeWeek} />

          <div className="schedule-meta">
            <div>
              <h3>{longDate.format(selectedDate)}</h3>
              <p>All times are local</p>
            </div>
            <ul className="schedule-legend list-unstyled d-flex" aria-label="Time slot statuses">
              <li><span className="status-dot status-available" />Available</li>
              <li><span className="status-dot status-selected" />Selected</li>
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

          <div className="preview-region" aria-live="polite" aria-atomic="true">
            {selection && (
              <div className="slot-preview">
                <h3>Slot preview</h3>
                <p>{selection.courtName} · {longDate.format(selectedDate)}, {selectedDate.getUTCFullYear()} · {timeLabel(selection.time)}</p>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer">Choose any available slot to preview it.</footer>
    </div>
  )
}
