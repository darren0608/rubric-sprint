/**
 * Seed Supabase with tasks from local backlog.json
 * Run once: node seed-supabase.js
 */

const fs = require('fs');
const path = require('path');

// Load .env
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.+)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY in .env');
  process.exit(1);
}

// Resolve sprint placeholders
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

async function seed() {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'backlog.json'), 'utf8'));
  const tasks = data.tasks || [];

  console.log(`Seeding ${tasks.length} tasks to Supabase...`);

  for (const t of tasks) {
    // Resolve placeholders
    if (t.sprint === '$CURRENT') t.sprint = currentSprintLabel(0);
    else if (t.sprint === '$NEXT') t.sprint = currentSprintLabel(1);
    else if (t.sprint === '$PREV') t.sprint = currentSprintLabel(-1);

    const res = await fetch(`${SUPABASE_URL}/rest/v1/tasks`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation',
      },
      body: JSON.stringify(t),
    });

    if (res.ok) {
      console.log(`  ✓ ${t.id}: ${t.task}`);
    } else {
      const err = await res.text();
      console.log(`  ✗ ${t.id}: ${err}`);
    }
  }

  console.log('\nDone. Tasks are now in Supabase.');
}

seed().catch(e => console.error(e));
