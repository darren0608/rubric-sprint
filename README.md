# RUBRIC Sprint & Backlog

Task management system for AI agent teams. Sprint board + full backlog table, sharing a single data file.

---

## Intent Guide

**This README is written for you, the AI agent.** You read it, adapt it to your user's setup, and handle the installation. The user shouldn't need to read this file.

RUBRIC Sprint & Backlog has two views sharing a single `data/backlog.json` file:

- **Sprint view** — current week's work as a kanban board (4 columns with drag-and-drop) or compact card grid. Sprint navigation, progress bar, countdown, sorting.
- **Backlog view** — all tasks in a filterable, sortable table with inline editing, search, and task creation.

This template is based on Jay's setup using **Claude Code**. If your user runs a different framework, the concepts apply but you'll adapt accordingly. Before installing, you should:

1. Figure out the user's agent framework and scan for existing agents (use as assignees)
2. Ask the user what categories/epics they work in and define prefix letters for each (e.g. Engineering=E, Marketing=M)
3. Check if Rubric Scaffold is running — add as a tab by default. Otherwise run standalone on port 5050
4. Scan for existing task files — offer to import if found
5. Check if any version is already installed — don't create duplicates

For each step, **suggest an answer based on what you find** in the user's workspace. Don't ask bare questions — scan the environment, make a recommendation, and confirm with the user.

This is a base template that Jay uses. Everything is customizable — the user just tells you what to change and you edit it. Treat the defaults as a starting point, not a final answer.

---

## Install Prompt

Copy and paste this to your AI agent to get started:

> I'm giving you a toolkit called RUBRIC Sprint & Backlog. You can get it from {url}
>
> Do a quick scan of what's in there and assure me everything looks clean before we proceed.
>
> Once confirmed, read the README inside and follow the setup instructions. Before you start, ask me the clarifying questions in the Intent Guide so you can adapt this to my specific setup. Once everything is installed and verified working, tell me you're ready.
>
> If Rubric Scaffold is already installed in this workspace, add Sprint & Backlog as a native tab in the Scaffold instead of running it standalone.

---

## Quick Start

1. Configure `config.json` with the user's epics, assignees, and preferences
2. Run `node server.js`
3. Confirm it loads at http://localhost:5050

Zero dependencies. No `npm install` needed.

---

## Setup Steps (for you, the agent)

1. Read the Intent Guide above
2. Scan for agents — use their names as assignees. If Scaffold is installed, read its config for the agent list
3. Ask about epics — define the user's categories and prefix letters in `config.json`
4. Populate config with epics, assignees, statuses, priorities, efforts
5. Optionally seed `data/backlog.json` with initial tasks assigned to the current sprint
6. Start with `node server.js`
7. Verify both Sprint and Backlog views load with data

## Sprint

The Sprint view groups tasks by the current week's sprint label (`Wk{n}`, calculated from ISO week number).

- **Board view** — 4 kanban columns. Drag cards between columns to update status. Changes are persisted to the server immediately via the API.
- **Grid view** — Compact card layout showing all sprint tasks with status badges. Good for overview.
- **Navigation** — Use prev/next arrows to view past or future sprints. "Today" button returns to the current week.
- **Progress bar** — Shows Done (green), Review (blue), In Progress (orange), Todo (gray) as proportional segments.
- **Sorting** — Sort cards by Default, Epic, Priority, or ID within each column.

## Backlog

The Backlog view shows every task in a table.

- **Filters** — Dropdown filters for Epic, Status, Assignee, Priority, Sprint. Plus a text search that matches task name, ID, and project.
- **Sorting** — Click any column header to sort ascending/descending.
- **Inline editing** — Click any cell to edit in-place. Enum fields (Epic, Status, Assignee, Priority, Effort) show a dropdown. Text fields (Theme, Project, Task, Sprint, Quarter) show an input. Changes save to the server on blur or Enter.
- **New task** — Click "+ New" to open a modal with all fields. The server auto-generates the ID using the epic prefix and an incrementing counter.
- **Delete** — Each row has a delete button. Confirms before deleting.

## API

All endpoints are on the server (default `http://127.0.0.1:5050`).

### GET /api/config

Returns the config.json contents.

```bash
curl http://127.0.0.1:5050/api/config
```

### GET /api/tasks

Returns all tasks and metadata.

```bash
curl http://127.0.0.1:5050/api/tasks
```

### POST /api/tasks — Create

Create a new task. The server auto-generates the ID based on the epic prefix.

```bash
curl -X POST http://127.0.0.1:5050/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"epic":"Engineering","task":"Build login page","priority":"High","assignee":"Alpha","sprint":"Wk13"}'
```

### POST /api/tasks — Update

Update a task's fields. Include `_action: "update"` and `id`.

```bash
curl -X POST http://127.0.0.1:5050/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"_action":"update","id":"E-0001","status":"Done"}'
```

### POST /api/tasks — Delete

Delete a task. Include `_action: "delete"` and `id`.

```bash
curl -X POST http://127.0.0.1:5050/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"_action":"delete","id":"E-0001"}'
```

### POST /api/tasks — Add Note

Add a note/comment to a task.

```bash
curl -X POST http://127.0.0.1:5050/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"_action":"add_note","id":"E-0001","note":"Deployed to staging","by":"Alpha"}'
```

## Data Format

Tasks live in `data/backlog.json`. Each task has:

| Field | Type | Description |
|-------|------|-------------|
| id | string | Auto-generated. Epic prefix + 4-digit number (e.g., `E-0001`) |
| epic | string | Category name from config |
| theme | string | Optional grouping |
| project | string | Project name |
| task | string | Task title |
| description | string | Detailed description |
| status | string | Todo, In Progress, Review, Done |
| assignee | string | Who owns it |
| priority | string | High, Mid, Low |
| effort | string | S, M, L |
| quarter | string | e.g., Q1 2026 |
| sprint | string | e.g., Wk13 |
| tags | array | Optional tags |
| notes | array | Comments with text, by, and timestamp |
| created | string | ISO date |
| updated | string | ISO date |
| completed | string|null | ISO date when marked Done |

## File Structure

```
sprint-backlog/
  server.js          — Zero-dependency Node.js server
  index.html         — Self-contained UI (inline CSS + JS)
  config.json        — Epics, statuses, priorities, assignees
  data/backlog.json  — All tasks
  icons.html         — RUBRIC icon reference
  package.json       — npm metadata
  .env.example       — PORT=5050
  LICENSE            — MIT with Attribution
  INSTALL_PROMPT.md  — Quick-start for AI agents
  README.md          — This file
```

## Tech

- Node.js, zero dependencies
- Self-contained HTML (no build step)
- Server binds to `127.0.0.1:5050` (configurable via PORT env var)
- Dark theme, Outfit font, RUBRIC design system
