
# Pickleball Court Booking System — Current PostgreSQL ERD

This ERD reflects the current `court_booking` schema. `users` and
`admin_users` are separate identity tables: application/user actions reference
`users`, while Owner/Staff authentication and admin review use `admin_users`.

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    COURTS ||--o{ COURT_SCHEDULES : has
    COURTS ||--o{ COURT_MAINTENANCE : has
    COURTS ||--o{ BOOKING_GROUPS : preferred_for
    BOOKING_GROUPS ||--o{ BOOKINGS : contains
    COURTS ||--o{ BOOKINGS : assigned_to
    BOOKING_GROUPS ||--o{ PAYMENTS : paid_by
    BOOKINGS ||--o{ PAYMENTS : paid_by
    USERS ||--o{ BOOKING_GROUPS : legacy_reviews
    USERS ||--o{ BOOKINGS : legacy_reviews
    USERS ||--o{ PAYMENTS : legacy_verifications
    USERS ||--o{ NOTIFICATIONS : receives
    BOOKINGS ||--o{ NOTIFICATIONS : generates
    USERS ||--o{ SYSTEM_LOGS : records
    ADMIN_USERS ||--o{ PAYMENT_SETTINGS : updates
    ADMIN_USERS ||--o{ PAYMENTS : reviews
    ADMIN_USERS ||--o{ BOOKING_GROUPS : reviews
    ADMIN_USERS ||--o{ BOOKINGS : reviews

    ADMIN_USERS {
        bigint user_id PK
        varchar full_name
        varchar email UK
        text password_hash
        varchar role
        boolean is_active
    }
    ROLES {
        integer role_id PK
        varchar role_name UK
    }
    USERS {
        bigint user_id PK
        integer role_id FK
        varchar full_name
        varchar email UK
        text password_hash
        varchar contact_number
        boolean is_active
    }
    COURTS {
        bigint court_id PK
        varchar court_name UK
        varchar court_type
        varchar surface
        numeric hourly_rate
        text description
        boolean is_active
    }
    COURT_SCHEDULES {
        bigint schedule_id PK
        bigint court_id FK
        smallint day_of_week
        time opening_time
        time closing_time
        boolean is_closed
    }
    COURT_MAINTENANCE {
        bigint maintenance_id PK
        bigint court_id FK
        varchar reason
        timestamptz start_at
        timestamptz end_at
        varchar status
        timestamptz created_at
    }
    BOOKING_GROUPS {
        bigint booking_group_id PK
        varchar customer_name
        varchar contact_number
        varchar email
        bigint preferred_court_id FK
        numeric total_amount
        varchar status
        bigint reviewed_by_admin FK
    }
    BOOKINGS {
        bigint booking_id PK
        bigint booking_group_id FK
        bigint preferred_court_id FK
        bigint court_id FK
        timestamptz start_at
        timestamptz end_at
        varchar status
        bigint reviewed_by_admin FK
    }
    PAYMENTS {
        bigint payment_id PK
        bigint booking_group_id FK
        bigint booking_id FK
        numeric amount
        varchar payment_method
        varchar reference_number
        text proof_url
        varchar status
        bigint reviewed_by_admin FK
        timestamptz reviewed_at
    }
    PAYMENT_SETTINGS {
        varchar setting_key PK
        varchar image_filename
        varchar mime_type
        bigint updated_by FK
    }
    NOTIFICATIONS {
        bigint notification_id PK
        bigint user_id FK
        bigint booking_id FK
        varchar title
        text message
        boolean is_read
    }
    SYSTEM_LOGS {
        bigint log_id PK
        bigint user_id FK
        varchar action
        varchar entity_type
        bigint entity_id
        jsonb details
    }
```

## Important rules

- `admin_users` is exclusively for Owner and Staff portal accounts.
- `users` remains separate; legacy user-based foreign keys are not populated
  with admin IDs.
- One payment references either one booking or one booking group, not both.
- The customer checkout currently submits one receipt/payment for a booking
  group.
- Admin approval/rejection is recorded in `reviewed_by_admin` and
  `reviewed_at`; the original `verified_by` and user-based `reviewed_by`
  columns remain intact.
- Confirmed bookings cannot overlap on the same court.
- Each court can have multiple weekly schedule records, with one record per
  day of the week.
- Each court can have multiple maintenance records.
- Maintenance records store a reason, start and end timestamps, and a status
  of `scheduled` or `cancelled`.
- Scheduled maintenance makes overlapping court availability unavailable.
