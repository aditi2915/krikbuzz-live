// Postgres in production (DATABASE_URL). Without it, PGlite (Postgres inside Node) for local use and tests.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
     password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')))`,
  `CREATE TABLE IF NOT EXISTS balls (
     match_id TEXT NOT NULL, seq INTEGER NOT NULL, game INTEGER NOT NULL, innings INTEGER NOT NULL,
     over_no INTEGER NOT NULL, data JSONB NOT NULL, PRIMARY KEY (match_id, seq))`,
  `CREATE TABLE IF NOT EXISTS predictions (
     match_id TEXT NOT NULL, game INTEGER NOT NULL, innings INTEGER NOT NULL, over_no INTEGER NOT NULL,
     user_id INTEGER NOT NULL REFERENCES users(id), bucket INTEGER NOT NULL, points INTEGER,
     PRIMARY KEY (match_id, game, innings, over_no, user_id))`,
  `CREATE TABLE IF NOT EXISTS chat (
     id SERIAL PRIMARY KEY, match_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
     name TEXT NOT NULL, body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

export async function createDb(url, dataDir) {
  let db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 10 });
    pool.on('error', (e) => console.error('db pool error', e.message));
    db = { query: async (q, p) => (await pool.query(q, p)).rows, close: () => pool.end() };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    if (dataDir) (await import('node:fs')).mkdirSync(dataDir, { recursive: true });
    const lite = new PGlite(dataDir);
    db = { query: async (q, p) => (await lite.query(q, p)).rows, close: () => lite.close() };
  }
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}
