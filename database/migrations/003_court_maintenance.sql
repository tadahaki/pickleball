-- Add maintenance support to databases created before it was included in schema.sql.
-- Existing courts, bookings, and payments are preserved. Safe to rerun.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS court_booking.court_maintenance (
    maintenance_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    court_id BIGINT NOT NULL,
    reason VARCHAR(255) NOT NULL,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_maintenance_status CHECK (status IN ('scheduled', 'cancelled')),
    CONSTRAINT chk_maintenance_time CHECK (end_at > start_at),
    CONSTRAINT fk_court_maintenance_court
        FOREIGN KEY (court_id) REFERENCES court_booking.courts(court_id)
);

CREATE INDEX IF NOT EXISTS idx_court_maintenance_court_time
    ON court_booking.court_maintenance
    USING gist (court_id, tstzrange(start_at, end_at, '[)'))
    WHERE status = 'scheduled';

COMMIT;
