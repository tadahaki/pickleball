import { useState } from 'react'
import { maintenanceDate, maintenanceDateLabel } from './AdminMaintenanceForm.jsx'

export default function AdminMaintenanceRecord({ record, onAction }) {
  const [editing, setEditing] = useState(false)
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = record.id ?? record.maintenance_id
  const startAt = record.startAt ?? record.start_at
  const endAt = record.endAt ?? record.end_at
  const completedAt = record.completedAt ?? record.completed_at
  const newEnd = maintenanceDate(`${endDate}T${endTime}`)
  const validEnd = Number.isFinite(+newEnd) && newEnd > new Date(endAt) && +newEnd > Date.now()
  const status = record.status === 'scheduled'
    ? new Date(endAt) <= new Date() ? 'Ended' : new Date(startAt) <= new Date() ? 'In progress' : 'Scheduled'
    : record.status === 'completed' ? 'Completed' : 'Cancelled'

  async function act(action, body) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onAction(id, action, body)
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function beginExtension() {
    // ISO-like local values for the separate date and time inputs, always UTC+8.
    const localEnd = new Date(new Date(endAt).getTime() + 8 * 60 * 60 * 1000).toISOString()
    setEndDate(localEnd.slice(0, 10))
    setEndTime(localEnd.slice(11, 16))
    setError('')
    setEditing(true)
  }

  return (
    <article className="admin-maintenance-item" aria-busy={busy}>
      <div>
        <strong>{record.courtName ?? record.court_name ?? 'Court'}</strong>
        <p>{record.reason}</p>
        <small>Scheduled: {maintenanceDateLabel(startAt)} – {maintenanceDateLabel(endAt)}</small>
        <span className={`admin-status-pill ${record.status}`}>{status}</span>
        {completedAt && <small>Completed: {maintenanceDateLabel(completedAt)}</small>}
        {record.status === 'scheduled' && (
          <small>The block ends automatically at the scheduled end. Mark completed to finish early, or extend it if work needs more time.</small>
        )}
      </div>
      <div className="admin-maintenance-controls">
        {record.status === 'scheduled' && (
          <>
            <div className="admin-maintenance-actions">
              <button className="admin-primary-button" type="button" disabled={busy}
                onClick={() => act('complete')}>Mark completed</button>
              <button className="admin-secondary-button" type="button" disabled={busy || editing}
                onClick={beginExtension}>Extend maintenance</button>
              <button className="admin-secondary-button" type="button" disabled={busy}
                onClick={() => act('cancel')}>Cancel maintenance</button>
            </div>
            {editing && (
              <form className="admin-maintenance-extension" onSubmit={(event) => {
                event.preventDefault()
                if (validEnd) act('extend', { endAt: newEnd.toISOString() })
              }}>
                <fieldset disabled={busy}>
                  <legend>New end (Philippine time)</legend>
                  <label className="admin-court-field" htmlFor={`extend-date-${id}`}>
                    Date
                    <input id={`extend-date-${id}`} type="date" required value={endDate}
                      onChange={(event) => setEndDate(event.target.value)} />
                  </label>
                  <label className="admin-court-field" htmlFor={`extend-time-${id}`}>
                    Time
                    <input id={`extend-time-${id}`} type="time" required value={endTime}
                      onChange={(event) => setEndTime(event.target.value)} />
                  </label>
                  <small>Choose an end later than the current end and in the future.</small>
                  <div className="admin-maintenance-actions">
                    <button className="admin-primary-button" type="submit" disabled={busy || !validEnd}>Save extension</button>
                    <button className="admin-secondary-button" type="button" onClick={() => setEditing(false)}>Close</button>
                  </div>
                </fieldset>
              </form>
            )}
          </>
        )}
        {error && <p className="admin-court-feedback error" role="alert">{error}</p>}
      </div>
    </article>
  )
}
