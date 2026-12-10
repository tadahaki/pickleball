-- Canonical schema exported from the live PostgreSQL database.
-- Schema only: no customer, booking, payment, or admin account records.
-- Apply with: psql -U postgres -d pickleball -f database/schema.sql

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
--
-- PostgreSQL database dump
--

\restrict bp3FSVgjwhHSLKuKxGFHShFbS8ho3oSkSccxenRXP6mpgUECgcdX9SqhjdpGBx8

-- Dumped from database version 18.4
-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: court_booking; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA court_booking;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_users; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.admin_users (
    user_id bigint NOT NULL,
    full_name character varying(120) NOT NULL,
    email character varying(254) NOT NULL,
    password_hash text NOT NULL,
    role character varying(10) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_users_role_check CHECK (((role)::text = ANY ((ARRAY['owner'::character varying, 'staff'::character varying])::text[])))
);


--
-- Name: admin_users_user_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.admin_users ALTER COLUMN user_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.admin_users_user_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: booking_groups; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.booking_groups (
    booking_group_id bigint NOT NULL,
    customer_name character varying(120) NOT NULL,
    contact_number character varying(30) NOT NULL,
    email character varying(255),
    preferred_court_id bigint,
    total_amount numeric(10,2) NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    special_requests text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_by bigint,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_by_admin bigint,
    reservation_reference character varying(24),
    access_code_hash character(64),
    CONSTRAINT booking_groups_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'confirmed'::character varying, 'declined'::character varying, 'cancelled'::character varying, 'completed'::character varying])::text[]))),
    CONSTRAINT booking_groups_total_amount_check CHECK ((total_amount >= (0)::numeric))
);


--
-- Name: booking_groups_booking_group_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.booking_groups ALTER COLUMN booking_group_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.booking_groups_booking_group_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: bookings; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.bookings (
    booking_id bigint NOT NULL,
    customer_name character varying(120) NOT NULL,
    contact_number character varying(30) NOT NULL,
    email character varying(255),
    preferred_court_id bigint,
    court_id bigint,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    special_requests text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_by bigint,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_group_id bigint,
    reviewed_by_admin bigint,
    CONSTRAINT bookings_confirmed_requires_court CHECK ((((status)::text <> 'confirmed'::text) OR (court_id IS NOT NULL))),
    CONSTRAINT bookings_valid_period CHECK ((end_at > start_at)),
    CONSTRAINT bookings_valid_status CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'confirmed'::character varying, 'declined'::character varying, 'cancelled'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: bookings_booking_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.bookings ALTER COLUMN booking_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.bookings_booking_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: court_maintenance; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.court_maintenance (
    maintenance_id bigint NOT NULL,
    court_id bigint NOT NULL,
    reason character varying(255) NOT NULL,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone NOT NULL,
    status character varying(20) DEFAULT 'scheduled'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_maintenance_status CHECK (((status)::text = ANY ((ARRAY['scheduled'::character varying, 'cancelled'::character varying])::text[]))),
    CONSTRAINT chk_maintenance_time CHECK ((end_at > start_at))
);


--
-- Name: court_maintenance_maintenance_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.court_maintenance ALTER COLUMN maintenance_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.court_maintenance_maintenance_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: court_schedules; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.court_schedules (
    schedule_id bigint NOT NULL,
    court_id bigint NOT NULL,
    day_of_week smallint NOT NULL,
    opening_time time without time zone,
    closing_time time without time zone,
    is_closed boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT schedules_valid_day CHECK (((day_of_week >= 0) AND (day_of_week <= 6))),
    CONSTRAINT schedules_valid_hours CHECK (((is_closed = true) OR ((opening_time IS NOT NULL) AND (closing_time IS NOT NULL) AND (opening_time < closing_time))))
);


--
-- Name: court_schedules_schedule_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.court_schedules ALTER COLUMN schedule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.court_schedules_schedule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: courts; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.courts (
    court_id bigint NOT NULL,
    court_name character varying(80) NOT NULL,
    court_type character varying(30) NOT NULL,
    surface character varying(80),
    hourly_rate numeric(10,2) NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT courts_valid_rate CHECK ((hourly_rate >= (0)::numeric)),
    CONSTRAINT courts_valid_type CHECK (((court_type)::text = ANY ((ARRAY['indoor'::character varying, 'outdoor'::character varying])::text[])))
);


--
-- Name: courts_court_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.courts ALTER COLUMN court_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.courts_court_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notifications; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.notifications (
    notification_id bigint NOT NULL,
    user_id bigint,
    booking_id bigint,
    title character varying(150) NOT NULL,
    message text NOT NULL,
    notification_type character varying(50) NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone
);


--
-- Name: notifications_notification_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.notifications ALTER COLUMN notification_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.notifications_notification_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: payment_settings; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.payment_settings (
    setting_key character varying(60) NOT NULL,
    image_filename character varying(255) NOT NULL,
    mime_type character varying(40) NOT NULL,
    updated_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payments; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.payments (
    payment_id bigint NOT NULL,
    booking_id bigint,
    amount numeric(10,2) NOT NULL,
    payment_method character varying(50) NOT NULL,
    reference_number character varying(150),
    proof_url text,
    status character varying(30) DEFAULT 'pending_verification'::character varying NOT NULL,
    verified_by bigint,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_group_id bigint,
    reviewed_by_admin bigint,
    reviewed_at timestamp with time zone,
    CONSTRAINT payments_booking_reference_check CHECK ((((booking_id IS NOT NULL) AND (booking_group_id IS NULL)) OR ((booking_id IS NULL) AND (booking_group_id IS NOT NULL)))),
    CONSTRAINT payments_valid_amount CHECK ((amount >= (0)::numeric)),
    CONSTRAINT payments_valid_status CHECK (((status)::text = ANY ((ARRAY['pending_verification'::character varying, 'verified'::character varying, 'rejected'::character varying, 'refunded'::character varying])::text[])))
);


--
-- Name: payments_payment_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.payments ALTER COLUMN payment_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.payments_payment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reservation_requests; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.reservation_requests (
    request_id bigint NOT NULL,
    booking_group_id bigint NOT NULL,
    request_type character varying(20) NOT NULL,
    proposed_start_at timestamp with time zone,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    customer_note text,
    admin_note text,
    reviewed_by_admin bigint,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservation_request_proposed_time_check CHECK (((((request_type)::text = 'schedule_change'::text) AND (proposed_start_at IS NOT NULL)) OR (((request_type)::text = 'cancellation'::text) AND (proposed_start_at IS NULL)))),
    CONSTRAINT reservation_requests_request_type_check CHECK (((request_type)::text = ANY ((ARRAY['schedule_change'::character varying, 'cancellation'::character varying])::text[]))),
    CONSTRAINT reservation_requests_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'declined'::character varying])::text[])))
);


--
-- Name: reservation_requests_request_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

CREATE SEQUENCE court_booking.reservation_requests_request_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reservation_requests_request_id_seq; Type: SEQUENCE OWNED BY; Schema: court_booking; Owner: -
--

ALTER SEQUENCE court_booking.reservation_requests_request_id_seq OWNED BY court_booking.reservation_requests.request_id;


--
-- Name: roles; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.roles (
    role_id integer NOT NULL,
    role_name character varying(30) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT roles_valid_name CHECK (((role_name)::text = ANY ((ARRAY['owner'::character varying, 'staff'::character varying])::text[])))
);


--
-- Name: roles_role_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.roles ALTER COLUMN role_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.roles_role_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: system_logs; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.system_logs (
    log_id bigint NOT NULL,
    user_id bigint,
    action character varying(120) NOT NULL,
    entity_type character varying(80),
    entity_id bigint,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: system_logs_log_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.system_logs ALTER COLUMN log_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.system_logs_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: users; Type: TABLE; Schema: court_booking; Owner: -
--

CREATE TABLE court_booking.users (
    user_id bigint NOT NULL,
    role_id integer NOT NULL,
    full_name character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    contact_number character varying(30),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users_user_id_seq; Type: SEQUENCE; Schema: court_booking; Owner: -
--

ALTER TABLE court_booking.users ALTER COLUMN user_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME court_booking.users_user_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reservation_requests request_id; Type: DEFAULT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.reservation_requests ALTER COLUMN request_id SET DEFAULT nextval('court_booking.reservation_requests_request_id_seq'::regclass);


--
-- Name: admin_users admin_users_email_key; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.admin_users
    ADD CONSTRAINT admin_users_email_key UNIQUE (email);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (user_id);


--
-- Name: booking_groups booking_groups_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.booking_groups
    ADD CONSTRAINT booking_groups_pkey PRIMARY KEY (booking_group_id);


--
-- Name: bookings bookings_confirmed_no_overlap; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_confirmed_no_overlap EXCLUDE USING gist (court_id WITH =, tstzrange(start_at, end_at, '[)'::text) WITH &&) WHERE ((((status)::text = 'confirmed'::text) AND (court_id IS NOT NULL)));


--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (booking_id);


--
-- Name: court_maintenance court_maintenance_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.court_maintenance
    ADD CONSTRAINT court_maintenance_pkey PRIMARY KEY (maintenance_id);


--
-- Name: court_schedules court_schedules_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.court_schedules
    ADD CONSTRAINT court_schedules_pkey PRIMARY KEY (schedule_id);


--
-- Name: courts courts_court_name_key; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.courts
    ADD CONSTRAINT courts_court_name_key UNIQUE (court_name);


--
-- Name: courts courts_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.courts
    ADD CONSTRAINT courts_pkey PRIMARY KEY (court_id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (notification_id);


--
-- Name: payment_settings payment_settings_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payment_settings
    ADD CONSTRAINT payment_settings_pkey PRIMARY KEY (setting_key);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (payment_id);


--
-- Name: reservation_requests reservation_requests_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.reservation_requests
    ADD CONSTRAINT reservation_requests_pkey PRIMARY KEY (request_id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (role_id);


--
-- Name: roles roles_role_name_key; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.roles
    ADD CONSTRAINT roles_role_name_key UNIQUE (role_name);


--
-- Name: court_schedules schedules_unique_court_day; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.court_schedules
    ADD CONSTRAINT schedules_unique_court_day UNIQUE (court_id, day_of_week);


--
-- Name: system_logs system_logs_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.system_logs
    ADD CONSTRAINT system_logs_pkey PRIMARY KEY (log_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- Name: idx_booking_groups_reservation_reference; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE UNIQUE INDEX idx_booking_groups_reservation_reference ON court_booking.booking_groups USING btree (reservation_reference) WHERE (reservation_reference IS NOT NULL);


--
-- Name: idx_bookings_booking_group; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_bookings_booking_group ON court_booking.bookings USING btree (booking_group_id);


--
-- Name: idx_bookings_contact; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_bookings_contact ON court_booking.bookings USING btree (contact_number);


--
-- Name: idx_bookings_requested_at; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_bookings_requested_at ON court_booking.bookings USING btree (requested_at);


--
-- Name: idx_bookings_start_at; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_bookings_start_at ON court_booking.bookings USING btree (start_at);


--
-- Name: idx_bookings_status; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_bookings_status ON court_booking.bookings USING btree (status);


--
-- Name: idx_court_maintenance_court_time; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_court_maintenance_court_time ON court_booking.court_maintenance USING gist (court_id, tstzrange(start_at, end_at, '[)'::text)) WHERE ((status)::text = 'scheduled'::text);


--
-- Name: idx_notifications_user; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_notifications_user ON court_booking.notifications USING btree (user_id);


--
-- Name: idx_payments_booking; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_payments_booking ON court_booking.payments USING btree (booking_id);


--
-- Name: idx_payments_booking_group_unique; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE UNIQUE INDEX idx_payments_booking_group_unique ON court_booking.payments USING btree (booking_group_id) WHERE (booking_group_id IS NOT NULL);


--
-- Name: idx_payments_review_queue; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_payments_review_queue ON court_booking.payments USING btree (status, created_at) WHERE (booking_group_id IS NOT NULL);


--
-- Name: idx_payments_status; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_payments_status ON court_booking.payments USING btree (status);


--
-- Name: idx_reservation_requests_one_pending_per_group; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE UNIQUE INDEX idx_reservation_requests_one_pending_per_group ON court_booking.reservation_requests USING btree (booking_group_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: idx_reservation_requests_status; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_reservation_requests_status ON court_booking.reservation_requests USING btree (status, created_at);


--
-- Name: idx_system_logs_user; Type: INDEX; Schema: court_booking; Owner: -
--

CREATE INDEX idx_system_logs_user ON court_booking.system_logs USING btree (user_id);


--
-- Name: booking_groups booking_groups_preferred_court_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.booking_groups
    ADD CONSTRAINT booking_groups_preferred_court_id_fkey FOREIGN KEY (preferred_court_id) REFERENCES court_booking.courts(court_id);


--
-- Name: booking_groups booking_groups_reviewed_by_admin_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.booking_groups
    ADD CONSTRAINT booking_groups_reviewed_by_admin_fkey FOREIGN KEY (reviewed_by_admin) REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;


--
-- Name: booking_groups booking_groups_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.booking_groups
    ADD CONSTRAINT booking_groups_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES court_booking.users(user_id);


--
-- Name: bookings bookings_booking_group_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_booking_group_id_fkey FOREIGN KEY (booking_group_id) REFERENCES court_booking.booking_groups(booking_group_id) ON DELETE CASCADE;


--
-- Name: bookings bookings_court_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_court_id_fkey FOREIGN KEY (court_id) REFERENCES court_booking.courts(court_id);


--
-- Name: bookings bookings_preferred_court_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_preferred_court_id_fkey FOREIGN KEY (preferred_court_id) REFERENCES court_booking.courts(court_id);


--
-- Name: bookings bookings_reviewed_by_admin_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_reviewed_by_admin_fkey FOREIGN KEY (reviewed_by_admin) REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;


--
-- Name: bookings bookings_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.bookings
    ADD CONSTRAINT bookings_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES court_booking.users(user_id) ON DELETE SET NULL;


--
-- Name: court_schedules court_schedules_court_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.court_schedules
    ADD CONSTRAINT court_schedules_court_id_fkey FOREIGN KEY (court_id) REFERENCES court_booking.courts(court_id) ON DELETE CASCADE;


--
-- Name: court_maintenance fk_court_maintenance_court; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.court_maintenance
    ADD CONSTRAINT fk_court_maintenance_court FOREIGN KEY (court_id) REFERENCES court_booking.courts(court_id);


--
-- Name: notifications notifications_booking_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.notifications
    ADD CONSTRAINT notifications_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES court_booking.bookings(booking_id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES court_booking.users(user_id) ON DELETE CASCADE;


--
-- Name: payment_settings payment_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payment_settings
    ADD CONSTRAINT payment_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES court_booking.admin_users(user_id);


--
-- Name: payments payments_booking_group_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payments
    ADD CONSTRAINT payments_booking_group_id_fkey FOREIGN KEY (booking_group_id) REFERENCES court_booking.booking_groups(booking_group_id) ON DELETE CASCADE;


--
-- Name: payments payments_booking_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payments
    ADD CONSTRAINT payments_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES court_booking.bookings(booking_id) ON DELETE CASCADE;


--
-- Name: payments payments_reviewed_by_admin_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payments
    ADD CONSTRAINT payments_reviewed_by_admin_fkey FOREIGN KEY (reviewed_by_admin) REFERENCES court_booking.admin_users(user_id) ON DELETE SET NULL;


--
-- Name: payments payments_verified_by_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.payments
    ADD CONSTRAINT payments_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES court_booking.users(user_id) ON DELETE SET NULL;


--
-- Name: reservation_requests reservation_requests_booking_group_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.reservation_requests
    ADD CONSTRAINT reservation_requests_booking_group_id_fkey FOREIGN KEY (booking_group_id) REFERENCES court_booking.booking_groups(booking_group_id) ON DELETE RESTRICT;


--
-- Name: system_logs system_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.system_logs
    ADD CONSTRAINT system_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES court_booking.users(user_id) ON DELETE SET NULL;


--
-- Name: users users_role_id_fkey; Type: FK CONSTRAINT; Schema: court_booking; Owner: -
--

ALTER TABLE ONLY court_booking.users
    ADD CONSTRAINT users_role_id_fkey FOREIGN KEY (role_id) REFERENCES court_booking.roles(role_id);


--
-- PostgreSQL database dump complete
--

\unrestrict bp3FSVgjwhHSLKuKxGFHShFbS8ho3oSkSccxenRXP6mpgUECgcdX9SqhjdpGBx8


