import courtPhoto from './assets/pickleball-court.webp'
import './landing.css'

function ArrowIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12" /></svg>
}

function Stat({ value, label }) {
  return <div className="landing-stat"><strong>{value}</strong><span>{label}</span></div>
}

export default function LandingPage({ schedule, error, dateLabel, timeRange, previewTime, price, onRetry }) {
  const slots = schedule?.flatMap((court) => court.slots.filter((slot) => slot.time === previewTime))
  const available = slots?.filter((slot) => slot.available).length
  const booked = slots?.filter((slot) => !slot.available && !slot.heldUntil && !slot.underMaintenance).length
  const held = slots?.filter((slot) => !slot.available && slot.heldUntil && !slot.underMaintenance).length
  const maintenance = slots?.filter((slot) => slot.underMaintenance).length
  const indoor = schedule?.filter((court) => court.surface === 'Indoor').length
  const headline = error ? 'Your next game awaits.' : !schedule ? 'Find your next game.'
    : available ? `${available} ${available === 1 ? 'court' : 'courts'} open.` : 'Find your court.'

  return (
    <section className="landing" aria-labelledby="landing-title">
      <div className="landing-copy">
        <p className="landing-eyebrow">Court availability · {dateLabel}</p>
        <h1 id="landing-title">{headline}<br />Ready to play?</h1>
        <p className="landing-description">Choose your time. Reserve your court. Make it yours.</p>

        <div className="landing-availability" aria-label="Court availability summary">
          <div className="landing-availability-top">
            <span>{dateLabel}{timeRange && <> · {timeRange}</>}</span>
            <a className="landing-button" href="#schedule">View all slots <ArrowIcon /></a>
          </div>
          {error ? (
            <div className="landing-error" role="status">Availability is temporarily unavailable. <button type="button" onClick={onRetry}>Try again</button></div>
          ) : (
            <div className="landing-stats" aria-live="polite">
              <Stat value={available ?? '—'} label="Available" />
              <Stat value={booked ?? '—'} label="Booked" />
              {held > 0 ? <Stat value={held} label="Held" /> : <Stat value="1 hr" label="Session" />}
              <Stat value={price ? `${price}+` : '—'} label="From / hr" />
            </div>
          )}
          {!error && maintenance > 0 && (
            <p className="landing-maintenance-note" role="status">
              {maintenance} {maintenance === 1 ? 'court is' : 'courts are'} under maintenance for this time.
            </p>
          )}
        </div>
      </div>

      <aside className="landing-feature" aria-label="Explore the courts">
        <div className="landing-stats landing-venue-stats">
          <Stat value={schedule?.length ?? '—'} label="Courts" />
          <Stat value={indoor ?? '—'} label="Indoor" />
          <Stat value={price ? `${price}+` : '—'} label="From / hr" />
        </div>
        <div className="landing-session-card">
          <img src={courtPhoto} alt="Pickleball paddle and ball beside a court net at sunset" width="1484" height="1060" />
          <div className="landing-session-details">
            <div><p>1 hr · Your court, your game</p><h2>One court. All yours.</h2></div>
            {price && <strong>{price}<small>from / hr</small></strong>}
          </div>
          <a className="landing-button landing-book" href="#schedule">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 5h2l3 12h12l2-9H6M9 20h.01M19 20h.01" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Book a court
          </a>
        </div>
      </aside>

      <p className="landing-signoff">Pick a Time. Book a Court.<br />Make It Yours.</p>
    </section>
  )
}
