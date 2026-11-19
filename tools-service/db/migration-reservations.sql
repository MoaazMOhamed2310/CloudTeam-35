-- Run ONCE on the existing Neon database (it already has tools and loans).
ALTER TABLE loans ADD COLUMN due_date DATE NOT NULL DEFAULT (CURRENT_DATE + 7);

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
