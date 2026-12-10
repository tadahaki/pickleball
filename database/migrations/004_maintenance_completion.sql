-- Preserve planned windows and record when maintenance is completed.
BEGIN;

ALTER TABLE court_booking.court_maintenance
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

ALTER TABLE court_booking.court_maintenance
    DROP CONSTRAINT IF EXISTS chk_maintenance_status;
ALTER TABLE court_booking.court_maintenance
    ADD CONSTRAINT chk_maintenance_status
    CHECK (status IN ('scheduled', 'cancelled', 'completed'));

COMMIT;
