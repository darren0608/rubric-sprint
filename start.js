/**
 * Combined entry point — runs sprint server + telegram bot in one process.
 * Used for Render free tier (single web service).
 */

// Start the sprint server
require('./server-cloud.js');

// Start the telegram bot (if token is set)
if (process.env.TELEGRAM_BOT_TOKEN) {
  // Small delay to let server bind first
  setTimeout(() => {
    process.env.SPRINT_API = `http://127.0.0.1:${process.env.PORT || 5060}`;
    require('./telegram-bot.js');
  }, 2000);
} else {
  console.log('TELEGRAM_BOT_TOKEN not set — bot disabled');
}
