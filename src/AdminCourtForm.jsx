const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const formatRate = (value) => new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: 'PHP', maximumFractionDigits: 2,
}).format(Number(value))

export default function AdminCourtForm({
  courtForm, setCourtForm, weeklySchedule, setWeeklySchedule,
  busy, feedback, onSubmit,
}) {
  const openDays = weeklySchedule.filter((day) => !day.isClosed).length
  const invalidDays = weeklySchedule.filter((day) => !day.isClosed && (
    !day.openingTime || !day.closingTime || day.openingTime >= day.closingTime
  ))

  function updateCourt(field, value) {
    setCourtForm((previous) => ({ ...previous, [field]: value }))
  }

  function updateDay(index, field, value) {
    setWeeklySchedule((previous) => previous.map((day, i) => (
      i === index ? { ...day, [field]: value } : day
    )))
  }

  function copyMondayHours() {
    setWeeklySchedule((previous) => previous.map((day) => day.isClosed ? day : {
      ...day,
      openingTime: previous[1].openingTime,
      closingTime: previous[1].closingTime,
    }))
  }

  return (
    <section className="admin-panel admin-add-court" aria-labelledby="add-court-title" id="add-court">
      <header className="admin-add-court-heading">
        <span className="admin-add-court-icon" aria-hidden="true">+</span>
        <div>
          <h3 id="add-court-title">Add a court</h3>
          <p>Set up a new space to play, with its own rate and weekly hours.</p>
        </div>
      </header>

      <form onSubmit={onSubmit} aria-busy={busy}>
        <fieldset className="admin-court-fields" disabled={busy}>
          <legend className="visually-hidden">New court setup</legend>
          <div className="admin-court-form-layout">
            <section className="admin-court-details" aria-labelledby="court-details-title">
              <div className="admin-court-section-heading">
                <span aria-hidden="true">01</span>
                <div>
                  <h4 id="court-details-title">Court details</h4>
                  <p>Fields marked * are required.</p>
                </div>
              </div>

              <label className="admin-court-field" htmlFor="new-court-name">
                Court name *
                <input id="new-court-name" required maxLength={80} pattern=".*\S.*"
                  title="Enter a court name, not just spaces."
                  value={courtForm.name} onChange={(event) => updateCourt('name', event.target.value)}
                  placeholder="e.g. Court 3" />
              </label>

              <fieldset className="admin-court-type">
                <legend>Court type *</legend>
                <div className="admin-court-type-options">
                  {['indoor', 'outdoor'].map((type) => (
                    <label key={type} className={courtForm.type === type ? 'selected' : ''}>
                      <input type="radio" name="court-type" value={type}
                        checked={courtForm.type === type} onChange={() => updateCourt('type', type)} />
                      <span>
                        <strong>{type === 'indoor' ? 'Indoor' : 'Outdoor'}</strong>
                        <small>{type === 'indoor' ? 'Inside the facility' : 'In the open air'}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="admin-court-detail-grid">
                <label className="admin-court-field" htmlFor="new-court-surface">
                  <span>Surface <small>(optional)</small></span>
                  <input id="new-court-surface" maxLength={80} value={courtForm.surface}
                    onChange={(event) => updateCourt('surface', event.target.value)} placeholder="e.g. Concrete" />
                </label>
                <label className="admin-court-field" htmlFor="new-court-rate">
                  Hourly rate *
                  <span className="admin-court-rate-input">
                    <span aria-hidden="true">₱</span>
                    <input id="new-court-rate" type="number" required min="0" max="99999999.99" step="0.01"
                      inputMode="decimal" aria-describedby="court-rate-help" value={courtForm.hourlyRate}
                      onChange={(event) => updateCourt('hourlyRate', event.target.value)} placeholder="250.00" />
                  </span>
                  <small id="court-rate-help">Philippine pesos per hour</small>
                </label>
              </div>

              <label className="admin-court-field" htmlFor="new-court-description">
                <span>Description <small>(optional)</small></span>
                <textarea id="new-court-description" rows={4} maxLength={5000} value={courtForm.description}
                  onChange={(event) => updateCourt('description', event.target.value)}
                  placeholder="Add helpful details about the court or its amenities." />
              </label>

              <aside className="admin-court-summary" aria-label="Court summary">
                <span className="admin-eyebrow">AT A GLANCE</span>
                <strong>{courtForm.name.trim() || 'Your new court'}</strong>
                <span>{courtForm.type === 'indoor' ? 'Indoor' : 'Outdoor'}{courtForm.surface.trim() && ` · ${courtForm.surface.trim()}`}</span>
                <div>
                  <strong>{courtForm.hourlyRate === '' ? 'Set a rate' : formatRate(courtForm.hourlyRate)}<small> / hour</small></strong>
                  <span>{openDays} {openDays === 1 ? 'day' : 'days'} open / week</span>
                </div>
              </aside>
            </section>

            <section className="admin-court-hours" aria-labelledby="court-hours-title">
              <div className="admin-court-section-heading">
                <span aria-hidden="true">02</span>
                <div>
                  <h4 id="court-hours-title">Weekly operating hours</h4>
                  <p>All times are Philippine time. Turn off days the court is closed.</p>
                </div>
              </div>
              <div className="admin-court-hours-toolbar">
                <span>Repeat hours across the week</span>
                <button type="button" className="admin-secondary-button" onClick={copyMondayHours}
                  disabled={weeklySchedule[1].isClosed || invalidDays.some((day) => day.dayOfWeek === 1)}>
                  Copy Monday to open days
                </button>
              </div>

              <div className="admin-court-week">
                {DAYS.map((day, index) => {
                  const schedule = weeklySchedule[index]
                  const invalid = invalidDays.some((entry) => entry.dayOfWeek === index)
                  return (
                    <div className={`admin-court-day${schedule.isClosed ? ' is-closed' : ''}`} key={day}>
                      <label className="admin-court-day-toggle">
                        <input type="checkbox" role="switch" aria-label={`${day} open`}
                          checked={!schedule.isClosed} onChange={(event) => updateDay(index, 'isClosed', !event.target.checked)} />
                        <span className="admin-court-switch" aria-hidden="true" />
                        <strong>{day}</strong>
                      </label>
                      {schedule.isClosed ? <span className="admin-court-closed">Closed all day</span> : (
                        <div className="admin-court-time-range">
                          <label>
                            <span>Opens</span>
                            <input type="time" required aria-label={`${day} opening time`} value={schedule.openingTime}
                              onChange={(event) => updateDay(index, 'openingTime', event.target.value)} />
                          </label>
                          <span className="admin-court-time-separator" aria-hidden="true">–</span>
                          <label>
                            <span>Closes</span>
                            <input type="time" required aria-label={`${day} closing time`} value={schedule.closingTime}
                              aria-invalid={invalid || undefined} aria-describedby={invalid ? `court-hours-error-${index}` : undefined}
                              onChange={(event) => updateDay(index, 'closingTime', event.target.value)} />
                          </label>
                        </div>
                      )}
                      {invalid && <p className="admin-court-hours-error" id={`court-hours-error-${index}`}>
                        Set a closing time later than the opening time.
                      </p>}
                    </div>
                  )
                })}
              </div>
              <p className="admin-court-hours-note">Hours repeat every week. Use maintenance scheduling for temporary closures.</p>
            </section>
          </div>

          <footer className="admin-court-form-footer">
            <div>
              {feedback ? (
                <p className={`admin-court-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>
              ) : (
                <p>{openDays ? 'Review the details and hours, then add your court.' : 'All days are closed. This court will have no bookable hours.'}</p>
              )}
              {invalidDays.length > 0 && <p className="admin-court-feedback error" role="status">Check the highlighted operating hours before continuing.</p>}
            </div>
            <button className="admin-primary-button" type="submit" disabled={busy || invalidDays.length > 0}>
              <span aria-hidden="true">{busy ? '…' : '+'}</span> {busy ? 'Adding court…' : 'Add court'}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  )
}
