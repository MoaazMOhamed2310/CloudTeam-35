-- Tables owned by duties-service (Mahmoud).
-- Run AFTER auth-service/db/schema.sql (duties point to users and plots).
-- Run once in the Neon Console > SQL Editor. "IF NOT EXISTS" makes it safe to run again.
-- The CHECK rules repeat the API's validation inside the database (Lab 5).

-- One watering duty: a resident waters one plot on one day.
CREATE TABLE IF NOT EXISTS duties (
  id               SERIAL PRIMARY KEY,
  plot_id          INTEGER NOT NULL REFERENCES plots(id),
  assigned_user_id INTEGER NOT NULL REFERENCES users(id),
  duty_date        DATE NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A plot can only have one open (pending) duty per day
CREATE UNIQUE INDEX IF NOT EXISTS duties_one_open_per_plot_day
  ON duties (plot_id, duty_date) WHERE status = 'pending';

-- Audit log: who did what and when. Every service may INSERT; only duties-service reads it.
-- Never store passwords or tokens here.
CREATE TABLE IF NOT EXISTS audit_logs (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id),
  action     VARCHAR(40)  NOT NULL,
  details    VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- If the duties table already existed without created_at (old backend/schema.sql), add it
ALTER TABLE duties ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
