# RUBRIC Sprint & Backlog — Install Prompt

> Paste this into your AI agent to install and configure the Sprint & Backlog template.

---

Install the RUBRIC Sprint & Backlog template from `[path-to-template]/sprint-backlog/`.

1. Copy the template directory to the target location
2. Read `config.json` and update:
   - `epics` — set the user's categories and prefix letters
   - `assignees` — set the user's agent names or team members
   - `sprintCadence` — weekly by default
3. Clear the sample tasks from `data/backlog.json` (any task with "(sample)" in the project or task field)
4. Create initial tasks based on the user's requirements
5. Start the server: `node server.js`
6. Verify at `http://127.0.0.1:5050`

If Scaffold is present, register this template as a module in the Scaffold config.
