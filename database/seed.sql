-- Minimal, repeatable lookup seed for a fresh local database.
-- Court rows and weekly schedules are venue-specific and should be exported
-- from the current venue database rather than replaced with invented defaults.

BEGIN;

INSERT INTO court_booking.roles (role_name)
VALUES ('owner'), ('staff')
ON CONFLICT (role_name) DO NOTHING;

COMMIT;
