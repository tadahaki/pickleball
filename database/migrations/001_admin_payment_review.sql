-- Admin payment review metadata.
-- Keep legacy users-based verified_by/reviewed_by columns intact; admin identities
-- belong to court_booking.admin_users and must not be written into users foreign keys.

BEGIN;

ALTER TABLE court_booking.payments
    ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE court_booking.booking_groups
    ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;

ALTER TABLE court_booking.bookings
    ADD COLUMN IF NOT EXISTS reviewed_by_admin BIGINT
        REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_review_queue
    ON court_booking.payments (status, created_at)
    WHERE booking_group_id IS NOT NULL;

COMMIT;
