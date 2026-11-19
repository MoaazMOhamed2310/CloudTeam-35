-- Run ONCE on the existing Neon database (it already has users, plots and applications).
CREATE TABLE login_attempts (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(120) NOT NULL,
  ip         VARCHAR(64)  NOT NULL,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_time ON login_attempts (created_at);
