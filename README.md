# Pickleball Court Booking System

React + Vite frontend, Express API, and PostgreSQL 18 database.

The PostgreSQL schema in `database/schema.sql` was exported from the working
`pickleball` database. It contains table definitions, keys, constraints,
indexes, identity sequences, and schema objects only; it does not contain
customer accounts, bookings, payments, or admin credentials.

## Requirements

- Node.js 20.19+ or 22.12+
- PostgreSQL 18 (the source database is PostgreSQL 18.4)
- `psql` command-line tools available in PowerShell

## First-time local setup

### 1. Clone and install

```powershell
git clone YOUR_REPOSITORY_URL
cd pickleball
npm ci
```

### 2. Create a local PostgreSQL database

Create the database once:

```powershell
createdb -U postgres pickleball
```

If `createdb` is not on PATH, use `psql`:

```powershell
psql -U postgres -d postgres
```

Then run:

```sql
CREATE DATABASE pickleball;
\q
```

### 3. Restore the canonical schema

From the project root:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/schema.sql
```

The schema creates `court_booking` and the tables used by the application.
It also installs `btree_gist`, which is required by the confirmed-booking
overlap constraint.

### 4. Apply migrations and seed lookup data

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/001_admin_payment_review.sql

psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/002_reservation_access.sql

psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/003_court_maintenance.sql

psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/004_maintenance_completion.sql

psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/seed.sql
```

The migrations add admin-specific review references and the reservation
reference/access-code hash used by booking creation and customer lookup,
while preserving the existing `users` and `admin_users` account separation.
The seed inserts only
the Owner/Staff role lookup values. It intentionally does not invent venue
courts or schedules.

### 5. Configure local environment variables

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set your own PostgreSQL password, JWT secret, and initial
Owner credentials.

Generate a strong JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use a unique Owner email and a password of at least 12 characters. The server
creates the initial Owner only if no Owner account exists. Changing `.env`
later does not reset an existing Owner password.

Never commit `.env`. Commit `.env.example` only after confirming it contains
placeholders, not real credentials.

### 6. Add venue-specific court configuration

For local development, you can load four sample courts and their daily
06:00–22:00 schedules:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/seed_courts.sql
```

The sample has two indoor courts at PHP 300/hour and two outdoor courts at
PHP 250/hour. Edit the file before importing to match your venue. Rerunning
it adds missing courts and schedules without updating existing values.

The schema backup intentionally contains no table records. To reproduce the
current venue's court names, rates, and weekly schedules without copying
customer data, export only those configuration tables from the source
database:

```powershell
pg_dump -h 127.0.0.1 -p 5432 -U postgres -d pickleball --data-only --column-inserts --no-owner --no-privileges --table=court_booking.courts --table=court_booking.court_schedules -f database/venue_seed.sql
```

Review `database/venue_seed.sql` before committing it. It should contain only
court and schedule configuration. Teammates can then run:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/venue_seed.sql
```

Do not export customer, booking, payment, or admin-user rows into the shared
repository.

### 7. Start the application

```powershell
npm run dev
```

- Customer application: http://localhost:5173/
- Owner/Staff portal: http://localhost:5173/admin
- Express API: http://localhost:3001

For production build:

```powershell
npm run build
npm start
```

Then open http://localhost:3001.

## Updating an existing local database

If your local `pickleball` database already exists and contains bookings or
payments, **do not run `database/schema.sql` again**. The server's startup
initialization applies the admin-review columns idempotently. You can also
apply the migration explicitly:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/001_admin_payment_review.sql
```

This migration adds nullable admin-review columns and an index; it does not
drop tables or delete existing records.

Also apply the reservation-access migration before creating new bookings:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/002_reservation_access.sql
```

It is safe to rerun and preserves existing bookings. Older bookings retain
null lookup credentials; new bookings receive a reference and access-code hash.
This migration is not applied automatically by server startup.

Apply the maintenance migration before loading availability on an older database:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d pickleball -v ON_ERROR_STOP=1 -f database/migrations/003_court_maintenance.sql
```

It creates the `court_booking.court_maintenance` table and its overlap-query
index if missing, preserving existing records. It is safe to rerun, including
after restoring the canonical schema, and is not applied automatically at startup.
Without this table, `/api/availability` returns HTTP 503 and the API logs
`relation "court_booking.court_maintenance" does not exist`.

## Admin portal and payment review

- Owner and Staff accounts are stored in `court_booking.admin_users`.
- Customer/application accounts remain in `court_booking.users`.
- The Owner can create and deactivate Staff accounts.
- Both Owner and Staff can view pending GCash payments, view uploaded receipts,
  and approve or reject payments.
- Approving a payment marks the payment verified and confirms the booking
  group and its pending booking slots in one database transaction.
- Rejecting a payment marks the payment rejected and declines its booking group
  and pending slots in one database transaction.
- A confirmed-booking overlap constraint prevents approval if the requested
  court/time conflicts with an existing confirmed booking.
- Admin review is recorded in admin-specific `reviewed_by_admin` columns.
  Existing user-based `verified_by` and `reviewed_by` foreign keys are retained.

## Uploaded files and backups

Payment receipts and GCash QR images are stored under `server/uploads/`.
That folder is ignored by Git because receipts may contain customer payment
information. Each local environment has its own upload files. A teammate
setting up a fresh copy must upload the venue's GCash QR again.

For a shared live deployment, use shared durable file storage for receipts
and QR images; a local `server/uploads` folder is not shared across computers.

## Updating the database schema

When changing the database structure, create a new numbered SQL migration in
`database/migrations/`. Do not replace the schema or drop tables on a working
database just to apply a feature update.

Before making structural changes to a database with real records, take a
backup and test the migration on a separate local database first.

## Security checklist

- Never commit `.env`, database passwords, JWT secrets, or owner passwords.
- Never commit `server/uploads/` or payment receipts.
- Use a different JWT secret and local database password for each developer.
- Rotate credentials if they were ever committed to a shared or public Git
  repository. Removing a secret in a later commit does not erase it from Git
  history.
