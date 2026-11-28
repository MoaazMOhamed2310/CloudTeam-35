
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
