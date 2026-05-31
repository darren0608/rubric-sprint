/**
 * RUBRIC Sprint — Telegram Bot Bridge
 *
 * Natural language interface to the Sprint API.
 * Zero dependencies (uses Node 18+ built-in fetch).
 *
 * Usage:  node telegram-bot.js
 * Config: .env file with TELEGRAM_BOT_TOKEN and SPRINT_API
 */

const { readFileSync, existsSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

// ---- Load .env ----
const envPath = join(__dirname, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.+)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const SPRINT_API = process.env.SPRINT_API || 'http://127.0.0.1:5060';
const STATE_FILE = join(__dirname, 'data', 'telegram-state.json');

if (!BOT_TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN not set in .env');
  process.exit(1);
}

const TG = `https://api.telegram.org/bot${BOT_TOKEN}`;

// ---- State: track authorized chat + last update offset ----
let state = { offset: 0, chatIds: [] };
if (existsSync(STATE_FILE)) {
  try { state = JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch {}
}
function saveState() {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

// ---- Telegram API helpers ----
async function tg(method, body) {
  const res = await fetch(`${TG}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function sendMsg(chatId, text, opts = {}) {
  return tg('sendMessage', { chat_id: chatId, text, parse_mode: 'Markdown', ...opts });
}

// ---- Sprint API helpers (with retry for Render cold starts) ----
async function fetchRetry(url, opts = {}, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
      return res;
    } catch (err) {
      if (i === retries) throw err;
      console.log(`Fetch attempt ${i + 1} failed, retrying in 3s...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

async function sprintGet(endpoint) {
  const res = await fetchRetry(`${SPRINT_API}${endpoint}`);
  return res.json();
}

async function sprintPost(endpoint, body) {
  const res = await fetchRetry(`${SPRINT_API}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

// ---- Natural Language Parser ----

const STOP_WORDS = new Set(['the','a','an','is','are','was','were','it','its','my','i','me','to','for','of','on','in','at','by','as','and','or','but','not','this','that','with','has','have','had','do','does','did','will','can','could','should','would','just','also','then','so','if','be','been','being']);

function getSearchTerms(text) {
  // Remove common action/stop words, return meaningful search terms
  const actionWords = new Set(['done','complete','completed','finish','finished','close','closed','start','begin','started','working','pick','up','take','grab','claim','progress','review','ready','needs','submit','move','mark','set','make','put','get','show','list','task','tasks','all']);
  return text.toLowerCase().split(/\s+/)
    .filter(w => w.length > 1 && !STOP_WORDS.has(w) && !actionWords.has(w))
    .join(' ') || null;
}

function parseIntent(text) {
  const t = text.trim();
  const lower = t.toLowerCase();
  const idMatch = lower.match(/\b([EMO]-\d{4})\b/i);
  const taskId = idMatch ? idMatch[1].toUpperCase() : null;

  // --- Commands ---
  if (lower === '/start') return { intent: 'welcome' };
  if (lower === '/help') return { intent: 'help' };

  // --- Bare task ID → show detail ---
  if (taskId && lower.replace(/[emo]-\d{4}/i, '').trim().length < 3) {
    return { intent: 'query_task', taskId };
  }

  // --- List / Query (show, list, what's, my tasks, etc.) ---
  if (/^(show|list|what|my\s*tasks|my\s*board|sprint|backlog|status|tasks)/i.test(lower)) {
    if (taskId) return { intent: 'query_task', taskId };
    if (/\b(todo|to[\s-]?do)\b/i.test(lower)) return { intent: 'list', filter: 'Todo' };
    if (/\b(in[\s-]?progress|wip|working|started|active)\b/i.test(lower)) return { intent: 'list', filter: 'In Progress' };
    if (/\b(review|reviewing)\b/i.test(lower)) return { intent: 'list', filter: 'Review' };
    if (/\b(done|completed?|finished?)\b/i.test(lower)) return { intent: 'list', filter: 'Done' };
    if (/\b(blocked?)\b/i.test(lower)) return { intent: 'list', filter: 'blocked' };
    // "show smartlab" → search for tasks matching "smartlab"
    const search = getSearchTerms(lower);
    if (search) return { intent: 'search', search };
    return { intent: 'list', filter: null };
  }

  // --- Create task ---
  if (/^(new|add|create)\b/i.test(lower) || /\b(new task|add task|create task)\b/i.test(lower)) {
    const taskText = t.replace(/^(new|add|create)\s*(task)?:?\s*/i, '').trim();
    return { intent: 'create', taskText };
  }

  // --- Add note ---
  if (/\b(note|comment)\b/i.test(lower) && taskId) {
    const noteText = t.replace(/.*?[EMO]-\d{4}\s*/i, '').replace(/^:?\s*/, '').trim();
    return { intent: 'add_note', taskId, note: noteText || null };
  }

  // --- Assign ---
  if (/\b(assign|give|hand)\b/i.test(lower)) {
    const agents = ['cynic labs', 'regime trader', 'second brain'];
    let assignee = null;
    for (const a of agents) {
      if (lower.includes(a)) { assignee = a.split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join(' '); break; }
    }
    return { intent: 'assign', taskId, assignee };
  }

  // --- Mark done/complete (must have a task reference) ---
  if (/\b(done|complete[d]?|finish(ed)?|close[d]?)\b/i.test(lower)) {
    const search = getSearchTerms(lower);
    if (taskId || search) return { intent: 'update_status', status: 'Done', taskId, search };
    // Bare "done" with nothing else → list done tasks
    return { intent: 'list', filter: 'Done' };
  }

  // --- Start / In Progress ---
  if (/\b(start|begin|pick.?up|working|take.?on|grab|claim)\b/i.test(lower)) {
    const search = getSearchTerms(lower);
    if (taskId || search) return { intent: 'update_status', status: 'In Progress', taskId, search };
    return { intent: 'list', filter: 'In Progress' };
  }

  // --- Review ---
  if (/\b(review|submit)\b/i.test(lower)) {
    const search = getSearchTerms(lower);
    if (taskId || search) return { intent: 'update_status', status: 'Review', taskId, search };
    return { intent: 'list', filter: 'Review' };
  }

  // --- Fallback: task ID anywhere ---
  if (taskId) return { intent: 'query_task', taskId };

  // --- Fallback: try fuzzy search ---
  return { intent: 'search', search: lower };
}

// ---- Find task by fuzzy name match ----
function findTaskByName(tasks, search) {
  if (!search) return null;
  const terms = search.toLowerCase().split(/\s+/).filter(w => w.length > 1);
  if (!terms.length) return null;

  let best = null, bestScore = 0;
  for (const task of tasks) {
    const haystack = `${task.id} ${task.task} ${task.project} ${task.theme} ${task.description} ${task.epic} ${task.assignee} ${task.tags?.join(' ') || ''}`.toLowerCase();
    let score = 0;
    for (const term of terms) {
      // Exact word match = 2 points, partial/substring = 1 point
      if (haystack.split(/\s+/).some(w => w === term)) score += 2;
      else if (haystack.includes(term)) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = task; }
  }
  return bestScore > 0 ? best : null;
}

// Find ALL matching tasks (for listing)
function findTasksByName(tasks, search) {
  if (!search) return tasks;
  const terms = search.toLowerCase().split(/\s+/).filter(w => w.length > 1);
  if (!terms.length) return tasks;

  return tasks
    .map(task => {
      const haystack = `${task.id} ${task.task} ${task.project} ${task.theme} ${task.description} ${task.tags?.join(' ') || ''}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (haystack.includes(term)) score++;
      }
      return { task, score };
    })
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(r => r.task);
}

// ---- Format helpers ----
function fmtTask(t) {
  const status = { 'Todo': '⬜', 'In Progress': '🟡', 'Review': '🔵', 'Done': '✅' }[t.status] || '⬜';
  return `${status} \`${t.id}\` *${t.task}*\n   _${t.assignee}_ · ${t.priority} · ${t.sprint || 'No sprint'}`;
}

function fmtTaskDetail(t) {
  const status = { 'Todo': '⬜', 'In Progress': '🟡', 'Review': '🔵', 'Done': '✅' }[t.status] || '⬜';
  let msg = `${status} *${t.task}*\n`;
  msg += `ID: \`${t.id}\`\n`;
  msg += `Epic: ${t.epic} · Status: ${t.status}\n`;
  msg += `Assignee: ${t.assignee} · Priority: ${t.priority}\n`;
  msg += `Sprint: ${t.sprint || '—'} · Effort: ${t.effort}\n`;
  if (t.description) msg += `\n${t.description}\n`;
  if (t.tags?.length) msg += `\nTags: ${t.tags.join(', ')}\n`;
  if (t.notes?.length) {
    msg += `\n📝 *Notes:*\n`;
    for (const n of t.notes.slice(-3)) {
      msg += `• ${n.text}${n.by ? ' — _' + n.by + '_' : ''}${n.date || n.at ? ' (' + (n.date || n.at?.slice(0, 10)) + ')' : ''}\n`;
    }
  }
  return msg;
}

// ---- Handle a single message ----
async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text) return;

  // Register chat
  if (!state.chatIds.includes(chatId)) {
    state.chatIds.push(chatId);
    saveState();
  }

  const parsed = parseIntent(text);

  try {
    switch (parsed.intent) {
      case 'welcome': {
        await sendMsg(chatId, `🔶 *RUBRIC Sprint Bot*\n\nI'm connected to your Sprint board. Talk to me naturally:\n\n• "what's on my plate"\n• "start working on the smartlab task"\n• "E-0003 is done"\n• "new task: review TGS data"\n• "assign E-0004 to Second Brain"\n\nType /help for more.`);
        break;
      }

      case 'help': {
        await sendMsg(chatId, `*Commands (natural language):*\n\n📋 *View tasks:*\n"show my tasks" / "what's todo" / "list in progress"\n\n▶️ *Start a task:*\n"start E-0003" / "working on smartlab"\n\n✅ *Complete:*\n"done E-0003" / "smartlab is finished"\n\n🔵 *Review:*\n"E-0003 ready for review"\n\n➕ *Create:*\n"new task: fix login page"\n\n📝 *Add note:*\n"note E-0003 deployed to staging"\n\n👤 *Assign:*\n"assign E-0003 to Cynic Labs"\n\n🔍 *Task detail:*\n"E-0003" / "status of smartlab"`);
        break;
      }

      case 'list': {
        const data = await sprintGet('/api/sprint/tasks');
        let tasks = data.tasks || [];

        if (parsed.filter === 'blocked') {
          tasks = tasks.filter(t => t.tags?.includes('blocked') || t.description?.toLowerCase().includes('blocked'));
        } else if (parsed.filter) {
          tasks = tasks.filter(t => t.status === parsed.filter);
        } else {
          // Default: show non-Done current sprint tasks
          tasks = tasks.filter(t => t.status !== 'Done');
        }

        if (!tasks.length) {
          await sendMsg(chatId, parsed.filter ? `No ${parsed.filter} tasks.` : 'No active tasks.');
          break;
        }

        const lines = tasks.slice(0, 15).map(fmtTask);
        const header = parsed.filter ? `*${parsed.filter} tasks:*` : `*Active tasks (${tasks.length}):*`;
        await sendMsg(chatId, `${header}\n\n${lines.join('\n\n')}`);
        break;
      }

      case 'query_task': {
        const data = await sprintGet('/api/sprint/tasks');
        const task = data.tasks?.find(t => t.id === parsed.taskId);
        if (!task) { await sendMsg(chatId, `Task \`${parsed.taskId}\` not found.`); break; }
        await sendMsg(chatId, fmtTaskDetail(task));
        break;
      }

      case 'search': {
        const data = await sprintGet('/api/sprint/tasks');
        const matches = findTasksByName(data.tasks || [], parsed.search).slice(0, 8);
        if (!matches.length) {
          await sendMsg(chatId, `No tasks matching "${parsed.search}". Try /help for commands.`);
          break;
        }
        const lines = matches.map(fmtTask);
        await sendMsg(chatId, `*Matching "${parsed.search}":*\n\n${lines.join('\n\n')}`);
        break;
      }

      case 'update_status': {
        const data = await sprintGet('/api/sprint/tasks');
        let task;
        if (parsed.taskId) {
          task = data.tasks?.find(t => t.id === parsed.taskId);
        } else if (parsed.search) {
          task = findTaskByName(data.tasks, parsed.search);
        }
        if (!task) {
          // Show closest matches to help user
          const matches = parsed.search ? findTasksByName(data.tasks, parsed.search).slice(0, 5) : [];
          if (matches.length) {
            const lines = matches.map(fmtTask);
            await sendMsg(chatId, `Couldn't find an exact match. Did you mean one of these?\n\n${lines.join('\n\n')}\n\nReply with the ID e.g. "done E-0003"`);
          } else {
            const active = data.tasks?.filter(t => t.status !== 'Done').slice(0, 8) || [];
            const lines = active.map(fmtTask);
            await sendMsg(chatId, `Couldn't find that task. Here are your active tasks:\n\n${lines.join('\n\n')}\n\nReply with the ID e.g. "done E-0003"`);
          }
          break;
        }
        const oldStatus = task.status;
        await sprintPost('/api/sprint/tasks', { _action: 'update', id: task.id, status: parsed.status });
        const emoji = { 'In Progress': '🟡', 'Review': '🔵', 'Done': '✅' }[parsed.status] || '⬜';
        await sendMsg(chatId, `${emoji} *${task.task}* (\`${task.id}\`)\n${oldStatus} → ${parsed.status}`);
        break;
      }

      case 'create': {
        if (!parsed.taskText) {
          await sendMsg(chatId, `What's the task? e.g. "new task: review TGS data"`);
          break;
        }
        const config = await sprintGet('/api/sprint/config');
        const epic = Object.keys(config.epics || {})[0] || 'Engineering';
        const result = await sprintPost('/api/sprint/tasks', {
          epic,
          task: parsed.taskText,
          status: 'Todo',
          assignee: config.assignees?.[0] || '',
          priority: 'Mid',
          effort: 'M',
          sprint: currentSprintLabel(),
        });
        if (result.success) {
          await sendMsg(chatId, `➕ Created \`${result.task.id}\`: *${result.task.task}*\n_${result.task.assignee}_ · ${result.task.sprint}`);
        } else {
          await sendMsg(chatId, `Failed to create task: ${result.error || 'unknown error'}`);
        }
        break;
      }

      case 'add_note': {
        if (!parsed.note) {
          await sendMsg(chatId, `What's the note? e.g. "note E-0003 deployed to staging"`);
          break;
        }
        const result = await sprintPost('/api/sprint/tasks', {
          _action: 'add_note',
          id: parsed.taskId,
          note: parsed.note,
          by: msg.from?.first_name || 'Telegram',
        });
        if (result.success) {
          await sendMsg(chatId, `📝 Note added to \`${parsed.taskId}\`: ${parsed.note}`);
        } else {
          await sendMsg(chatId, `Failed: ${result.error || 'task not found'}`);
        }
        break;
      }

      case 'assign': {
        if (!parsed.taskId || !parsed.assignee) {
          await sendMsg(chatId, `Specify task and agent. e.g. "assign E-0003 to Cynic Labs"`);
          break;
        }
        await sprintPost('/api/sprint/tasks', { _action: 'update', id: parsed.taskId, assignee: parsed.assignee });
        await sendMsg(chatId, `👤 \`${parsed.taskId}\` assigned to *${parsed.assignee}*`);
        break;
      }

      default: {
        // Try fuzzy task search as last resort
        const data = await sprintGet('/api/sprint/tasks');
        const match = findTaskByName(data.tasks, text);
        if (match) {
          await sendMsg(chatId, fmtTaskDetail(match));
        } else {
          await sendMsg(chatId, `Not sure what you mean. Try /help for examples.`);
        }
      }
    }
  } catch (err) {
    console.error('Handler error:', err.message);
    await sendMsg(chatId, `⚠️ Error: ${err.message}`).catch(() => {});
  }
}

// Sprint label helper (duplicated from server.js for standalone use)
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

// ---- Notification: broadcast to all registered chats ----
async function broadcast(text) {
  for (const chatId of state.chatIds) {
    await sendMsg(chatId, text).catch(() => {});
  }
}

// ---- Polling loop ----
async function poll() {
  while (true) {
    try {
      const res = await fetch(`${TG}/getUpdates?offset=${state.offset}&timeout=30`);
      const data = await res.json();

      if (data.ok && data.result?.length) {
        for (const update of data.result) {
          state.offset = update.update_id + 1;
          if (update.message?.text) {
            await handleMessage(update.message);
          }
        }
        saveState();
      }
    } catch (err) {
      console.error('Poll error:', err.message);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
}

// ---- Watch for task completions (optional notification system) ----
let lastSnapshot = {};
async function watchChanges() {
  try {
    const data = await sprintGet('/api/sprint/tasks');
    const tasks = data.tasks || [];
    for (const t of tasks) {
      const prev = lastSnapshot[t.id];
      if (prev && prev !== t.status) {
        if (t.status === 'Done') {
          await broadcast(`✅ Task completed: *${t.task}* (\`${t.id}\`)\n_${t.assignee}_`);
        } else if (t.status === 'Review') {
          await broadcast(`🔵 Ready for review: *${t.task}* (\`${t.id}\`)\n_${t.assignee}_`);
        }
      }
      lastSnapshot[t.id] = t.status;
    }
  } catch {}
}

// ---- Boot ----
(async () => {
  console.log('RUBRIC Sprint Telegram Bot starting...');
  console.log(`Sprint API: ${SPRINT_API}`);

  // Initial snapshot (don't notify for existing state)
  try {
    const data = await sprintGet('/api/sprint/tasks');
    for (const t of (data.tasks || [])) lastSnapshot[t.id] = t.status;
  } catch (err) {
    console.warn('Could not reach Sprint API on start — will retry. Is the sprint server running?');
  }

  // Keep Render awake — ping self every 10 min
  if (SPRINT_API.includes('onrender.com')) {
    setInterval(() => {
      fetch(`${SPRINT_API}/api/sprint/config`).catch(() => {});
    }, 10 * 60 * 1000);
    console.log('Keep-alive ping enabled (every 10 min)');
  }

  // Start polling + watcher
  poll();
  setInterval(watchChanges, 30000); // Check for dashboard changes every 30s

  console.log('Bot is running. Send /start in Telegram to begin.');
})();
