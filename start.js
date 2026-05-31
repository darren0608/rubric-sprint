/**
 * Combined entry point — runs sprint server + telegram bot in one process.
 * Used for Render free tier (single web service).
 */

// Start the sprint server
require('./server-cloud.js');

// Start the telegram bot (if token is set)
if (process.env.TELEGRAM_BOT_TOKEN) {
  setTimeout(() => {
    console.log('Telegram bot SPRINT_API:', process.env.SPRINT_API || 'not set, using default');
    require('./telegram-bot.js');
  }, 3000);
} else {
  console.log('TELEGRAM_BOT_TOKEN not set — bot disabled');
}
