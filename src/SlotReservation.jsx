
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
}) {
  return (
    <section className="slot-preview" aria-labelledby="selected-slot-title">
      <div className="selection-court">
        <h2 id="selected-slot-title">Your selection</h2>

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

        {!slotsAvailable && (
          <p role="status">
            One or more selected slots are no longer available.
            Remove unavailable hours or choose another time.
          </p>
        )}
      </div>
    </section>
  )
}
