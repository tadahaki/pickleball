export default function SlotReservation({ selection, surface, date, dateLabel, timeRange, price, slot, onReserve }) {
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
      <div className="reservation-actions">
        <button className="btn reservation-button" type="button" onClick={onReserve} disabled={!slot?.available}>
          Reserve this court <span aria-hidden="true">→</span>
        </button>
        {slot && !slot.available && <p role="status">This slot is no longer available. Choose another time.</p>}
      </div>
    </section>
  )
}
