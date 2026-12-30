// Runs only the Discord bot, for a host other than the website's
const { Pool } = require('pg');
const { start } = require('./bot');
const { DATABASE_URL, DISCORD_TOKEN } = process.env;
if (!DATABASE_URL || !DISCORD_TOKEN) throw Error('Set DATABASE_URL and DISCORD_TOKEN');
process.on('unhandledRejection', e => console.error('Unhandled error:', e?.message || e));
const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
pool.on('error', e => console.error('Database connection lost:', e.message));
start(pool).catch(e => {
  console.error('Discord bot failed to start:', e.message);
  setTimeout(() => process.exit(1), 600000); // wait before the host restarts it, to avoid hammering Discord
});
