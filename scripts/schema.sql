CREATE TABLE IF NOT EXISTS planning (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL DEFAULT 0,
  plan jsonb
);
INSERT INTO planning (singleton) VALUES (true) ON CONFLICT DO NOTHING;
