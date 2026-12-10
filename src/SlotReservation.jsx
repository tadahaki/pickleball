
import { useEffect, useRef } from 'react'

export default function SlotReservation({
  selection,
  surface,
  date,
  dateLabel,
  timeRanges,
  totalHours,
  price,
  slotsAvailable,
  onReserve,
  onDismiss,
}) {
  const dialog = useRef(null)
  const title = useRef(null)

  useEffect(() => {
    const modal = dialog.current
    const previousOverflow = document.body.style.overflow
    const trigger = document.activeElement

    modal.showModal()
    title.current?.focus({ preventScroll: true })
    document.body.style.overflow = 'hidden'

    return () => {
      modal.close()
      document.body.style.overflow = previousOverflow
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="selection-modal"
      aria-labelledby="selected-slot-title"
      onCancel={(event) => {
        event.preventDefault()
        onDismiss()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom
        ) onDismiss()
      }}
    >
      <div className="selection-modal-header">
        <h2 id="selected-slot-title" ref={title} tabIndex={-1}>Your selection</h2>
        <button
          className="btn selection-close"
          type="button"
          aria-label="Close selection"
          onClick={onDismiss}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div className="slot-preview">
        <div className="selection-court">
          <div className="selection-court-details">
            <strong>{selection.courtName}</strong>
            <p>{surface || 'Outdoor'}</p>
          </div>
        </div>

        <div className="selection-time">
          <time dateTime={date}>{dateLabel}</time>

          {timeRanges.map((range) => (
            <p key={range}>{range}</p>
          ))}

          <p>
            {totalHours} {totalHours === 1 ? 'hour' : 'hours'} selected
          </p>
        </div>

        <div className="selection-price">
          <strong className="slot-price">{price}</strong>
          <p>Total for {totalHours} {totalHours === 1 ? 'hour' : 'hours'}</p>
        </div>

        <div className="reservation-actions">
          <button
            className="btn reservation-button"
            type="button"
            onClick={onReserve}
            disabled={!slotsAvailable}
          >
            Reserve selected hours <span aria-hidden="true">→</span>
          </button>

          <button
            className="btn selection-edit"
            type="button"
            onClick={onDismiss}
          >
            Choose more hours
          </button>

          {!slotsAvailable && (
            <p role="status">
              One or more selected slots are no longer available.
              Remove unavailable hours or choose another time.
            </p>
          )}
        </div>
      </div>
    </dialog>
  )
}
