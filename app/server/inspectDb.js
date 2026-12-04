require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Pool } = require('pg');

async function inspect() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is missing in .env');
    process.exit(1);
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 8000,
  });

  try {
    const ver = await pool.query('SELECT version(), current_database(), current_user');
    console.log('Connected:', ver.rows[0]);

    const tablesRes = await pool.query(`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name
    `);
    console.log(`Existing user tables (${tablesRes.rows.length}):`);
    for (const row of tablesRes.rows) {
      const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "${row.table_schema}"."${row.table_name}"`);
      const colsRes = await pool.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2
        ORDER BY ordinal_position
      `, [row.table_schema, row.table_name]);
      console.log(` - ${row.table_schema}.${row.table_name} (${cntRes.rows[0].cnt} rows):`, colsRes.rows.map(c => `${c.column_name}:${c.data_type}`).join(', '));
    }
  } catch (err) {
    console.error('DB Inspection Error:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

inspect();
