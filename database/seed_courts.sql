-- Sample court configuration for local development; edit for your venue.
-- Rates are PHP per hour. Hours use the venue's local time.
-- Run after schema.sql. Safe to rerun: existing courts and schedules are preserved.
-- Apply with: psql -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/seed_courts.sql

BEGIN;

INSERT INTO court_booking.courts
    (court_name, court_type, surface, hourly_rate, description, is_active)
VALUES
    ('Court 1', 'indoor', 'Indoor', 300.00, 'Sample indoor pickleball court.', true),
    ('Court 2', 'indoor', 'Indoor', 300.00, 'Sample indoor pickleball court.', true),
    ('Court 3', 'outdoor', 'Outdoor', 250.00, 'Sample outdoor pickleball court.', true),
    ('Court 4', 'outdoor', 'Outdoor', 250.00, 'Sample outdoor pickleball court.', true)
ON CONFLICT (court_name) DO NOTHING;

-- PostgreSQL day numbering: 0 = Sunday through 6 = Saturday.
-- Look up generated court IDs by name instead of assuming IDs start at 1.
INSERT INTO court_booking.court_schedules
    (court_id, day_of_week, opening_time, closing_time, is_closed)
SELECT
    c.court_id,
    d.day_of_week,
    TIME '06:00',
    TIME '22:00',
    false
FROM court_booking.courts AS c
CROSS JOIN generate_series(0, 6) AS d(day_of_week)
WHERE c.court_name IN ('Court 1', 'Court 2', 'Court 3', 'Court 4')
ON CONFLICT (court_id, day_of_week) DO NOTHING;

COMMIT;
