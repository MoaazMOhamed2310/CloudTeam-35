
CREATE TABLE damage_reports (
  id         SERIAL PRIMARY KEY,
  tool_id    INTEGER NOT NULL REFERENCES tools(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  note       VARCHAR(300) NOT NULL,
  photo_key  TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
