export function maintenanceDate(value) {
  return new Date(`${value}+08:00`)
}

export function maintenanceDateLabel(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Not set'
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
  }).format(date)
}

export default function AdminMaintenanceForm({ courts, form, setForm, busy, feedback, onSubmit }) {
  const activeCourts = courts.filter((court) => (court.isActive ?? court.is_active) !== false)
  const selectedCourt = activeCourts.find((court) => String(court.id ?? court.court_id) === form.courtId)
  const start = maintenanceDate(form.startAt)
  const end = maintenanceDate(form.endAt)
  const hasDates = Number.isFinite(+start) && Number.isFinite(+end)
  const validRange = hasDates && end > start
  const invalidRange = hasDates && !validRange
  const minutes = validRange ? Math.round((end - start) / 60000) : 0
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const remainingMinutes = minutes % 60
  const duration = [
    days && `${days} ${days === 1 ? 'day' : 'days'}`,
    hours && `${hours} ${hours === 1 ? 'hour' : 'hours'}`,
    remainingMinutes && `${remainingMinutes} min`,
  ].filter(Boolean).join(' ')

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  function updateDateTime(field, part, value) {
    setForm((previous) => {
      const [date = '', time = ''] = previous[field].split('T')
      const nextDate = part === 'date' ? value : date
      const nextTime = part === 'time' ? value : time
      return { ...previous, [field]: nextDate || nextTime ? `${nextDate}T${nextTime}` : '' }
    })
  }

  return (
    <section className="admin-panel admin-add-court admin-maintenance" aria-labelledby="maintenance-title">
      <header className="admin-add-court-heading">
        <span className="admin-add-court-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M7 3v4m10-4v4M3 11h18m-13 5h3m4 0h1" />
          </svg>
        </span>
        <div>
          <h3 id="maintenance-title">Schedule court maintenance</h3>
          <p>Plan time for repairs, cleaning, or improvements to your courts.</p>
        </div>
      </header>

      <form onSubmit={(event) => {
        if (!validRange || !selectedCourt || busy) {
          event.preventDefault()
          return
        }
        onSubmit(event)
      }} aria-busy={busy}>
        <fieldset className="admin-court-fields" disabled={busy || activeCourts.length === 0}>
          <legend className="visually-hidden">Maintenance details</legend>
          <div className="admin-maintenance-layout">
            <div className="admin-maintenance-fields">
              <div className="admin-court-section-heading">
                <span aria-hidden="true">01</span>
                <div>
                  <h4>Maintenance details</h4>
                  <p>All fields are required.</p>
                </div>
              </div>
              {activeCourts.length === 0 && (
                <p className="admin-maintenance-empty" role="status">Add an active court above to schedule maintenance.</p>
              )}
              <label className="admin-court-field" htmlFor="maintenance-court">
                Court
                <select id="maintenance-court" required value={form.courtId}
                  onChange={(event) => update('courtId', event.target.value)}>
                  <option value="">Choose a court</option>
                  {activeCourts.map((court) => (
                    <option key={court.id ?? court.court_id} value={court.id ?? court.court_id}>
                      {court.name ?? court.court_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="admin-court-field" htmlFor="maintenance-reason">
                Reason for maintenance
                <textarea id="maintenance-reason" required rows={3} maxLength={255} value={form.reason}
                  onChange={(event) => update('reason', event.target.value)}
                  onInput={(event) => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Enter a reason for maintenance.')}
                  placeholder="e.g. Resurfacing the court and repainting lines"
                  aria-describedby="maintenance-reason-help" />
                <small id="maintenance-reason-help">Briefly describe the work planned. {form.reason.length}/255 characters</small>
              </label>

              <div className="admin-court-section-heading admin-maintenance-time-heading">
                <span aria-hidden="true">02</span>
                <div>
                  <h4>Maintenance window</h4>
                  <p>Choose a start and end in Philippine time (UTC+8).</p>
                </div>
              </div>
              <div className="admin-maintenance-dates">
                {[
                  { field: 'startAt', id: 'start', title: 'Starts' },
                  { field: 'endAt', id: 'end', title: 'Ends' },
                ].map(({ field, id, title }) => {
                  const [date = '', time = ''] = form[field].split('T')
                  return (
                    <fieldset className="admin-maintenance-datetime" key={field}>
                      <legend>{title}</legend>
                      <label className="admin-court-field" htmlFor={`maintenance-${id}-date`}>
                        Date
                        <input id={`maintenance-${id}-date`} type="date" required value={date}
                          aria-label={`${title} date`}
                          min={id === 'end' ? form.startAt.split('T')[0] || undefined : undefined}
                          aria-invalid={id === 'end' && invalidRange || undefined}
                          aria-describedby={id === 'end' && invalidRange ? 'maintenance-range-error' : undefined}
                          onChange={(event) => updateDateTime(field, 'date', event.target.value)} />
                      </label>
                      <label className="admin-court-field" htmlFor={`maintenance-${id}-time`}>
                        Time
                        <input id={`maintenance-${id}-time`} type="time" required value={time}
                          aria-label={`${title} time`}
                          aria-invalid={id === 'end' && invalidRange || undefined}
                          aria-describedby={id === 'end' && invalidRange ? 'maintenance-range-error' : undefined}
                          onChange={(event) => updateDateTime(field, 'time', event.target.value)} />
                      </label>
                    </fieldset>
                  )
                })}
              </div>
              {invalidRange && <p className="admin-maintenance-range-error" id="maintenance-range-error" role="status">
                The end must be later than the start. Choose a later date or time.
              </p>}
            </div>

            <aside className="admin-maintenance-summary" aria-labelledby="maintenance-summary-title">
              <p className="admin-eyebrow">MAINTENANCE SUMMARY</p>
              <h4 id="maintenance-summary-title">{selectedCourt?.name ?? selectedCourt?.court_name ?? 'Choose your court'}</h4>
              <p>{selectedCourt ? 'Review the planned closure before scheduling.' : 'Your selected court and maintenance window will appear here.'}</p>
              <dl className="admin-maintenance-timeline">
                <div><dt>Starts</dt><dd>{Number.isFinite(+start) ? maintenanceDateLabel(start) : 'Select a start date and time'}</dd></div>
                <div><dt>Ends</dt><dd>{Number.isFinite(+end) ? maintenanceDateLabel(end) : 'Select an end date and time'}</dd></div>
              </dl>
              <div className="admin-maintenance-duration">
                <span>Total downtime</span>
                <strong>{validRange ? duration : 'Not set'}</strong>
              </div>
              <p className="admin-maintenance-summary-note">Use this for a temporary closure. Regular weekly operating hours stay the same.</p>
            </aside>
          </div>

          <footer className="admin-court-form-footer">
            <div>
              {feedback ? (
                <p className={`admin-court-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>
              ) : <p>Review the court and dates before scheduling maintenance.</p>}
            </div>
            <button className="admin-primary-button" type="submit"
              disabled={busy || !selectedCourt || !validRange || !form.reason.trim()}>
              <span aria-hidden="true">{busy ? '…' : '+'}</span>
              {busy ? 'Scheduling…' : 'Schedule maintenance'}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  )
}
