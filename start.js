/**
 * Combined entry point — runs sprint server + telegram bot in one process.
 * Used for Render free tier (single web service).
 */

// Capture the port before starting anything
const PORT = process.env.PORT || 5060;

// Start the sprint server
require('./server-cloud.js');

// Start the telegram bot (if token is set)
if (process.env.TELEGRAM_BOT_TOKEN) {
  // Small delay to let server bind first
  setTimeout(() => {
    // Use external URL if on Render, otherwise localhost
    process.env.SPRINT_API = process.env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${PORT}`;
    console.log('Telegram bot SPRINT_API:', process.env.SPRINT_API);
    require('./telegram-bot.js');
  }, 3000);
} else {
  console.log('TELEGRAM_BOT_TOKEN not set — bot disabled');
}
