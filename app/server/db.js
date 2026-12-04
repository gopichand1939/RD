const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Pool, Client } = require('pg');

const dbUrl = process.env.DATABASE_URL;
const realtimeUrl = process.env.REALTIME_DATABASE_URL || dbUrl;

let pool = null;
if (dbUrl) {
  pool = new Pool({
    connectionString: dbUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 8000,
  });

  pool.on('error', (err) => {
    console.error('[PG Pool Error]', err.message);
  });
}

async function checkHealth() {
  if (!pool) {
    return { ok: false, error: 'DATABASE_URL is not configured in environment variables.' };
  }
  const start = Date.now();
  try {
    const res = await pool.query('SELECT current_database() AS db, current_user AS user, NOW() AS server_time');
    return {
      ok: true,
      database: res.rows[0].db,
      user: res.rows[0].user,
      serverTime: res.rows[0].server_time,
      latencyMs: Date.now() - start,
      realtimeConfigured: Boolean(realtimeUrl),
    };
  } catch (err) {
    return { ok: false, error: err.message, latencyMs: Date.now() - start };
  }
}

function createRealtimeClient() {
  if (!realtimeUrl) return null;
  return new Client({ connectionString: realtimeUrl });
}

module.exports = { pool, checkHealth, createRealtimeClient };
