-- Credentials used by booking creation and customer reservation lookup.
-- Existing bookings remain intact and have no lookup credentials assigned.
-- Only a SHA-256 hash of each new booking's access code is stored.

BEGIN;

ALTER TABLE court_booking.booking_groups
    ADD COLUMN IF NOT EXISTS reservation_reference VARCHAR(20),
    ADD COLUMN IF NOT EXISTS access_code_hash VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_groups_reservation_reference
    ON court_booking.booking_groups (reservation_reference);

COMMIT;
