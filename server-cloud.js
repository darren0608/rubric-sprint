/**
 * RUBRIC Sprint — Cloud Server (Supabase + Basic Auth)
 *
 * Drop-in replacement for server.js when deploying to Render/Railway.
 * Uses Supabase Postgres instead of local JSON file.
 * Basic auth protects the dashboard.
 *
 * Env vars required:
 *   SUPABASE_URL, SUPABASE_ANON_KEY
 *   AUTH_USER, AUTH_PASS
 *   PORT (optional, default 5060)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT || '5060', 10);
const HOST = '0.0.0.0'; // Bind to all interfaces for cloud hosting
const CONFIG_FILE = path.join(__dirname, 'config.json');

// ---- Load .env (for local dev) ----
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.+)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;
const AUTH_USER = process.env.AUTH_USER || 'admin';
const AUTH_PASS = process.env.AUTH_PASS || 'rubric';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
  process.exit(1);
}

// ---- Helpers ----
const loadConfig = () => JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
const today = () => new Date().toISOString().slice(0, 10);

const sendJSON = (res, obj, status = 200) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
};

const readBody = (req) => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', chunk => data += chunk);
  req.on('end', () => resolve(data));
  req.on('error', reject);
});

// ---- Sprint label ----
function currentSprintLabel(offset = 0) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon + (offset * 7));
  monday.setHours(0, 0, 0, 0);
  const jan1 = new Date(monday.getFullYear(), 0, 1);
  const days = Math.floor((monday - jan1) / 86400000);
  const wk = Math.ceil((days + jan1.getDay() + 1) / 7);
  return 'Wk' + wk;
}

// ---- Supabase REST helpers ----
const SB_HEADERS = {
  'apikey': SUPABASE_KEY,
  'Authorization': `Bearer ${SUPABASE_KEY}`,
  'Content-Type': 'application/json',
  'Prefer': 'return=representation',
};

async function sbGet(table, query = '') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: { ...SB_HEADERS, 'Prefer': 'return=representation' },
  });
  return res.json();
}

async function sbInsert(table, row) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: SB_HEADERS,
    body: JSON.stringify(row),
  });
  return res.json();
}

async function sbUpdate(table, id, updates) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: SB_HEADERS,
    body: JSON.stringify(updates),
  });
  return res.json();
}

async function sbDelete(table, id) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: SB_HEADERS,
  });
  return res.status === 204 || res.ok;
}

// ---- Basic Auth middleware ----
function checkAuth(req, res) {
  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Basic ')) {
    res.writeHead(401, {
      'WWW-Authenticate': 'Basic realm="RUBRIC Sprint"',
      'Content-Type': 'text/plain',
    });
    res.end('Authentication required');
    return false;
  }
  const decoded = Buffer.from(auth.slice(6), 'base64').toString();
  const [user, pass] = decoded.split(':');
  if (user !== AUTH_USER || pass !== AUTH_PASS) {
    res.writeHead(401, {
      'WWW-Authenticate': 'Basic realm="RUBRIC Sprint"',
      'Content-Type': 'text/plain',
    });
    res.end('Invalid credentials');
    return false;
  }
  return true;
}

// ---- MIME types ----
const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

// ---- Server ----
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // CORS preflight (allow Telegram bot / external callers)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  // API routes skip auth for Telegram bot access (bot knows the URL)
  // Dashboard (HTML) requires auth
  const isApi = pathname.startsWith('/api/');

  if (!isApi && !checkAuth(req, res)) return;

  // ---- GET /api/sprint/config ----
  if (pathname === '/api/sprint/config' && req.method === 'GET') {
    try { sendJSON(res, loadConfig()); }
    catch (e) { sendJSON(res, { error: 'Could not read config' }, 500); }
    return;
  }

  // ---- GET /api/sprint/tasks ----
  if (pathname === '/api/sprint/tasks' && req.method === 'GET') {
    try {
      const tasks = await sbGet('tasks', 'select=*&order=created.desc');
      // Wrap in same format as local server
      sendJSON(res, { meta: { version: 1 }, tasks: Array.isArray(tasks) ? tasks : [] });
    } catch (e) {
      sendJSON(res, { error: e.message }, 500);
    }
    return;
  }

  // ---- POST /api/sprint/tasks ----
  if (pathname === '/api/sprint/tasks' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req));
      const config = loadConfig();
      const epicPrefixes = {};
      for (const [name, prefix] of Object.entries(config.epics || {})) {
        epicPrefixes[name] = prefix;
      }

      // CREATE
      if (!body._action) {
        const prefix = epicPrefixes[body.epic] || Object.values(epicPrefixes)[0] || 'X';

        // Get max existing ID for this prefix
        const existing = await sbGet('tasks', `id=like.${prefix}-*&select=id`);
        const maxNum = (Array.isArray(existing) ? existing : [])
          .reduce((max, t) => Math.max(max, parseInt(t.id.split('-')[1]) || 0), 0);
        const num = String(maxNum + 1).padStart(4, '0');
        const id = `${prefix}-${num}`;

        const task = {
          id,
          epic: body.epic || Object.keys(epicPrefixes)[0] || 'General',
          theme: body.theme || '',
          project: body.project || '',
          task: body.task || '',
          description: body.description || '',
          status: body.status || 'Todo',
          assignee: body.assignee || config.assignees?.[0] || '',
          priority: body.priority || 'Mid',
          effort: body.effort || 'M',
          quarter: body.quarter || '',
          sprint: body.sprint || '',
          tags: body.tags || [],
          notes: body.notes || [],
          created: today(),
          updated: today(),
          completed: null,
        };

        const result = await sbInsert('tasks', task);
        const inserted = Array.isArray(result) ? result[0] : result;
        sendJSON(res, { success: true, task: inserted }, 201);
        return;
      }

      // UPDATE
      if (body._action === 'update' && body.id) {
        const allowed = ['epic', 'theme', 'project', 'task', 'description', 'status', 'assignee', 'priority', 'effort', 'quarter', 'tags', 'notes', 'sprint'];
        const updates = {};
        const source = body.updates || body;
        for (const key of allowed) {
          if (source[key] !== undefined) updates[key] = source[key];
        }
        updates.updated = today();
        if (source.status === 'Done') updates.completed = today();

        const result = await sbUpdate('tasks', body.id, updates);
        const updated = Array.isArray(result) ? result[0] : result;
        sendJSON(res, { success: true, task: updated });
        return;
      }

      // DELETE
      if (body._action === 'delete' && body.id) {
        await sbDelete('tasks', body.id);
        sendJSON(res, { success: true });
        return;
      }

      // ADD NOTE
      if (body._action === 'add_note' && body.id && body.note) {
        const existing = await sbGet('tasks', `id=eq.${encodeURIComponent(body.id)}&select=notes`);
        const task = Array.isArray(existing) ? existing[0] : null;
        if (!task) { sendJSON(res, { error: 'Task not found' }, 404); return; }
        const notes = Array.isArray(task.notes) ? task.notes : [];
        notes.push({ text: body.note, by: body.by || 'Agent', at: new Date().toISOString() });
        const result = await sbUpdate('tasks', body.id, { notes, updated: today() });
        const updated = Array.isArray(result) ? result[0] : result;
        sendJSON(res, { success: true, task: updated });
        return;
      }

      sendJSON(res, { error: 'Unknown action' }, 400);
    } catch (e) {
      sendJSON(res, { error: e.message }, 400);
    }
    return;
  }

  // ---- Static files ----
  let filePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.join(__dirname, filePath);
  if (!fullPath.startsWith(__dirname)) { res.writeHead(403); res.end('Forbidden'); return; }

  try {
    const stat = fs.statSync(fullPath);
    if (stat.isFile()) {
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    } else {
      res.writeHead(404); res.end('Not Found');
    }
  } catch {
    res.writeHead(404); res.end('Not Found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`RUBRIC Sprint (Cloud) running on port ${PORT}`);
  console.log(`Auth: ${AUTH_USER} / ${'*'.repeat(AUTH_PASS.length)}`);
  console.log(`Supabase: ${SUPABASE_URL}`);
});
