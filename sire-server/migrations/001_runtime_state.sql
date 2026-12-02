CREATE TABLE IF NOT EXISTS sire_runtime_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);