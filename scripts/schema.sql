CREATE TABLE IF NOT EXISTS planning (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL DEFAULT 0,
  plan jsonb
);
INSERT INTO planning (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS constitutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot jsonb NOT NULL,
  effective_from date NOT NULL,
  committed_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('active','queued','withdrawn','superseded')),
  withdrawn_at timestamptz,
  effective_until date,
  CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  CHECK ((status = 'superseded') = (effective_until IS NOT NULL)),
  CHECK (effective_until > effective_from)
);
CREATE UNIQUE INDEX IF NOT EXISTS constitution_slots ON constitutions(status)
  WHERE status IN ('active','queued');
CREATE UNIQUE INDEX IF NOT EXISTS committed_dates ON constitutions(effective_from)
  WHERE status <> 'withdrawn';

CREATE OR REPLACE FUNCTION protect_constitution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR
    (NEW.id, NEW.snapshot, NEW.effective_from, NEW.committed_at)
    IS DISTINCT FROM (OLD.id, OLD.snapshot, OLD.effective_from, OLD.committed_at)
    OR NOT ((OLD.status = 'queued' AND NEW.status IN ('active','withdrawn'))
         OR (OLD.status = 'active' AND NEW.status = 'superseded')) THEN
    RAISE EXCEPTION 'Committed constitution is protected';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER protect_constitution BEFORE UPDATE OR DELETE ON constitutions
  FOR EACH ROW EXECUTE FUNCTION protect_constitution();

ALTER TABLE planning ADD COLUMN IF NOT EXISTS generated_through date;

-- Ordinality preserves the committed display order even after subsequent edits.
CREATE OR REPLACE VIEW committed_obligations AS
  SELECT c.id AS constitution_id, c.effective_from, c.effective_until,
         (c.snapshot->>'start')::integer AS week_start,
         (d.value->>'id')::uuid AS department_id, d.value->>'name' AS department_name,
         d.ordinality::integer AS department_order,
         (o.value->>'id')::uuid AS obligation_id, o.value->>'name' AS obligation_name,
         o.ordinality::integer AS obligation_order,
         (o.value->>'minutes')::integer AS planned_minutes, o.value->'weekdays' AS weekdays
  FROM constitutions c
  CROSS JOIN LATERAL jsonb_array_elements(c.snapshot->'departments') WITH ORDINALITY d
  CROSS JOIN LATERAL jsonb_array_elements(d.value->'obligations') WITH ORDINALITY o
  WHERE c.status IN ('active','superseded');

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  constitution_id uuid NOT NULL REFERENCES constitutions(id),
  obligation_id uuid NOT NULL,
  scheduled_date date NOT NULL,
  cycle_start date NOT NULL,
  planned_minutes integer NOT NULL CHECK (planned_minutes BETWEEN 1 AND 1440),
  department_id uuid NOT NULL,
  department_name text NOT NULL,
  obligation_name text NOT NULL,
  department_order integer NOT NULL,
  obligation_order integer NOT NULL,
  UNIQUE (constitution_id, obligation_id, scheduled_date)
);
CREATE INDEX IF NOT EXISTS session_agenda ON sessions(scheduled_date, department_order, obligation_order);

-- A JSONB snapshot cannot be the target of a composite foreign key. Resolve and
-- validate the version + obligation pair here, ignoring caller-provided labels.
CREATE OR REPLACE FUNCTION protect_session() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  source record;
  weekday integer := extract(dow FROM NEW.scheduled_date)::integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Session baseline is protected';
  END IF;
  SELECT * INTO source FROM committed_obligations o
    WHERE o.constitution_id = NEW.constitution_id AND o.obligation_id = NEW.obligation_id
      AND NEW.scheduled_date >= o.effective_from
      AND (o.effective_until IS NULL OR NEW.scheduled_date < o.effective_until)
      AND o.weekdays @> to_jsonb(weekday);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session outside committed schedule';
  END IF;
  NEW.cycle_start := NEW.scheduled_date - ((weekday - source.week_start + 7) % 7);
  NEW.planned_minutes := source.planned_minutes;
  NEW.department_id := source.department_id;
  NEW.department_name := source.department_name;
  NEW.obligation_name := source.obligation_name;
  NEW.department_order := source.department_order;
  NEW.obligation_order := source.obligation_order;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER protect_session BEFORE INSERT OR UPDATE OR DELETE ON sessions
  FOR EACH ROW EXECUTE FUNCTION protect_session();

-- Existing Stage 1 drafts retain their content when first assigned an identity.
ALTER TABLE planning ADD COLUMN IF NOT EXISTS draft_id uuid;
UPDATE planning SET draft_id=gen_random_uuid() WHERE plan IS NOT NULL AND draft_id IS NULL;

CREATE TABLE IF NOT EXISTS outcome_events (
  session_id uuid NOT NULL REFERENCES sessions(id),
  revision integer NOT NULL CHECK (revision > 0),
  action text NOT NULL CHECK (action IN ('Completed','Partial','Excused','Undo','Missed')),
  actual_minutes integer CHECK (actual_minutes BETWEEN 0 AND 1440),
  reason text,
  source text NOT NULL CHECK (source IN ('User','System')),
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (session_id, revision),
  CHECK ((action='Undo') = (actual_minutes IS NULL)),
  CHECK (action NOT IN ('Excused','Undo') OR coalesce(btrim(reason),'') <> ''),
  CHECK (action NOT IN ('Excused','Missed') OR actual_minutes=0)
);

-- Upgrade local Stage 3 databases that only allowed system-generated misses.
ALTER TABLE outcome_events ADD COLUMN IF NOT EXISTS correction_reason text;
DO $$
DECLARE old_constraint text;
BEGIN
  FOR old_constraint IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='outcome_events'::regclass AND contype='c'
      AND pg_get_constraintdef(oid) LIKE '%Missed%System%'
      AND conname <> 'outcome_source_check'
  LOOP
    EXECUTE format('ALTER TABLE outcome_events DROP CONSTRAINT %I', old_constraint);
  END LOOP;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='outcome_events'::regclass
                 AND conname='outcome_source_check') THEN
    ALTER TABLE outcome_events ADD CONSTRAINT outcome_source_check CHECK (
      ((action='Missed' AND correction_reason IS NULL) = (source='System'))
      AND (correction_reason IS NULL OR (action <> 'Undo' AND btrim(correction_reason) <> ''))
    );
  END IF;
END;
$$;

CREATE OR REPLACE VIEW session_state AS
  SELECT s.*, coalesce(e.revision,0) AS revision,
         coalesce(nullif(e.action,'Undo'),'Pending') AS outcome, e.actual_minutes
  FROM sessions s
  LEFT JOIN LATERAL (
    SELECT revision, action, actual_minutes FROM outcome_events
    WHERE session_id=s.id ORDER BY revision DESC LIMIT 1
  ) e ON true;

CREATE OR REPLACE FUNCTION protect_outcome() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior record;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Outcome history is append-only';
  END IF;
  SELECT s.*, (NEW.recorded_at AT TIME ZONE (c.snapshot->>'zone'))::date AS local_day
  INTO STRICT prior FROM session_state s JOIN constitutions c ON c.id=s.constitution_id
  WHERE s.id=NEW.session_id;
  IF NEW.revision <> prior.revision+1
     OR (NEW.action='Undo' OR NEW.correction_reason IS NOT NULL) <> (prior.outcome<>'Pending')
     OR prior.scheduled_date > prior.local_day
     OR (NEW.action='Missed' AND prior.scheduled_date >= prior.local_day)
     OR (NEW.action<>'Missed' AND NEW.correction_reason IS NULL AND prior.scheduled_date <> prior.local_day)
     OR (NEW.action='Completed' AND NEW.actual_minutes < prior.planned_minutes)
     OR (NEW.action='Partial' AND NEW.actual_minutes NOT BETWEEN 1 AND prior.planned_minutes-1)
  THEN
    RAISE EXCEPTION 'Invalid outcome transition';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER protect_outcome BEFORE INSERT OR UPDATE OR DELETE ON outcome_events
  FOR EACH ROW EXECUTE FUNCTION protect_outcome();

CREATE TABLE IF NOT EXISTS extra_sessions (
  id uuid PRIMARY KEY,
  constitution_id uuid NOT NULL REFERENCES constitutions(id),
  department_id uuid NOT NULL,
  local_date date NOT NULL,
  actual_minutes integer NOT NULL CHECK (actual_minutes BETWEEN 1 AND 1440),
  recorded_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_sessions_date ON extra_sessions(local_date);

CREATE OR REPLACE FUNCTION protect_extra_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Extra session history is append-only';
  END IF;
  IF NOT EXISTS (
    SELECT FROM constitutions c
    CROSS JOIN LATERAL jsonb_array_elements(c.snapshot->'departments') d
    WHERE c.id=NEW.constitution_id AND c.status='active'
      AND (d.value->>'id')::uuid=NEW.department_id
      AND NEW.local_date >= c.effective_from
      AND NEW.local_date=(NEW.recorded_at AT TIME ZONE (c.snapshot->>'zone'))::date
  ) THEN
    RAISE EXCEPTION 'Extra session must belong to an active department on its recording date';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER protect_extra_session BEFORE INSERT OR UPDATE OR DELETE ON extra_sessions
  FOR EACH ROW EXECUTE FUNCTION protect_extra_session();
