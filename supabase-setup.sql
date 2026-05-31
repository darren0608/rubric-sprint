-- RUBRIC Sprint — Supabase table setup
-- Paste this into Supabase SQL Editor and click Run

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  epic TEXT NOT NULL DEFAULT 'Engineering',
  theme TEXT DEFAULT '',
  project TEXT DEFAULT '',
  task TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Todo',
  assignee TEXT DEFAULT '',
  priority TEXT DEFAULT 'Mid',
  effort TEXT DEFAULT 'M',
  quarter TEXT DEFAULT '',
  sprint TEXT DEFAULT '',
  tags TEXT[] DEFAULT '{}',
  notes JSONB DEFAULT '[]',
  created DATE DEFAULT CURRENT_DATE,
  updated DATE DEFAULT CURRENT_DATE,
  completed DATE
);

-- Disable RLS (server handles auth via basic auth)
ALTER TABLE tasks DISABLE ROW LEVEL SECURITY;

-- Index for common queries
CREATE INDEX IF NOT EXISTS idx_tasks_sprint ON tasks(sprint);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
