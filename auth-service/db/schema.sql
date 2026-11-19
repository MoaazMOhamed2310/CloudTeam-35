-- Tables owned by auth-service (Moaaz). Run first: the other services point to users and plots.
-- Run once in the Neon Console > SQL Editor, then run seed.sql.
-- The CHECK rules repeat the API's validation inside the database (Lab 5).

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(80)  NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,
  role          TEXT         NOT NULL DEFAULT 'resident' CHECK (role IN ('resident', 'admin')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE plots (
  id       SERIAL PRIMARY KEY,
  label    VARCHAR(20)  NOT NULL UNIQUE,
  size     VARCHAR(30)  NOT NULL,
  location VARCHAR(100) NOT NULL,
  status   TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'assigned', 'maintenance'))
);

CREATE TABLE applications (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  season           VARCHAR(40)  NOT NULL,
  note             VARCHAR(300) NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  assigned_plot_id INTEGER REFERENCES plots(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Failed sign-ins, for the login rate limit
CREATE TABLE login_attempts (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(120) NOT NULL,
  ip         VARCHAR(64)  NOT NULL,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_time ON login_attempts (created_at);
