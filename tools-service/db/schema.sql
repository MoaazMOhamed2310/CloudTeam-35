-- Tables owned by tools-service (Mayan). Run after auth-service/db/schema.sql (loans point to users).
-- Run once in the Neon Console > SQL Editor, then run seed.sql.

CREATE TABLE tools (
  id        SERIAL PRIMARY KEY,
  name      VARCHAR(80) NOT NULL,
  category  VARCHAR(40) NOT NULL,
  condition TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('good', 'fair', 'damaged'))
);

-- A loan must be returned by due_date. After that it is overdue.
CREATE TABLE loans (
  id               SERIAL PRIMARY KEY,
  tool_id          INTEGER NOT NULL REFERENCES tools(id),
  user_id          INTEGER NOT NULL REFERENCES users(id),
  checkout_date    TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_date         DATE NOT NULL DEFAULT (CURRENT_DATE + 7),
  return_date      TIMESTAMPTZ,
  status           TEXT NOT NULL DEFAULT 'on_loan' CHECK (status IN ('on_loan', 'returned')),
  return_condition TEXT CHECK (return_condition IN ('good', 'fair', 'damaged'))
);

-- Book a tool for future dates. Two active bookings of one tool may not overlap.
CREATE TABLE reservations (
  id         SERIAL PRIMARY KEY,
  tool_id    INTEGER NOT NULL REFERENCES tools(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  start_date DATE NOT NULL,
  end_date   DATE NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'collected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

-- A fine for returning a tool late (10 EGP a day, up to 300). One fine per loan at most.
CREATE TABLE fines (
  id         SERIAL PRIMARY KEY,
  loan_id    INTEGER NOT NULL UNIQUE REFERENCES loans(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  days_late  INTEGER NOT NULL CHECK (days_late > 0),
  amount     INTEGER NOT NULL CHECK (amount > 0),
  status     TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'waived')),
  note       VARCHAR(200) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at TIMESTAMPTZ
);

-- A damage report from the borrower. The photo itself is in S3; only its key is stored here.
CREATE TABLE damage_reports (
  id         SERIAL PRIMARY KEY,
  tool_id    INTEGER NOT NULL REFERENCES tools(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  note       VARCHAR(300) NOT NULL,
  photo_key  TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
