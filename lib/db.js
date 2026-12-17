import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export const isStatelessEnv = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);

let sqliteChecked = false;
let sqliteAvailable = false;

function initDb() {
  if (isStatelessEnv) {
    sqliteChecked = true;
    sqliteAvailable = false;
    return null;
  }
  if (globalThis.__nbtcDb) {
    sqliteChecked = true;
    sqliteAvailable = true;
    return globalThis.__nbtcDb;
  }
  try {
    const sqliteMod = 'node:' + 'sqlite';
    const { DatabaseSync } = require(sqliteMod);
    const dataDir = path.join(process.cwd(), 'data');
    const dbPath = path.join(dataDir, 'nbtc.db');
    fs.mkdirSync(dataDir, { recursive: true });

    const conn = new DatabaseSync(dbPath);
    conn.exec('PRAGMA busy_timeout = 5000');
    conn.exec('CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY, data TEXT NOT NULL, imported_at TEXT NOT NULL)');
    conn.exec(`CREATE TABLE IF NOT EXISTS presets (
      id INTEGER PRIMARY KEY,
      field TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(field, value)
    )`);
    globalThis.__nbtcDb = conn;
    sqliteChecked = true;
    sqliteAvailable = true;
    return conn;
  } catch {
    sqliteChecked = true;
    sqliteAvailable = false;
    return null;
  }
}

export function isDbAvailable() {
  if (!sqliteChecked) initDb();
  return sqliteAvailable;
}

export function storageHeaders() {
  return { 'X-Storage-Mode': isDbAvailable() ? 'sqlite' : 'browser' };
}

const mapRow = (r) => ({ id: r.id, imported_at: r.imported_at, ...JSON.parse(r.data) });

export const all = () => {
  const db = initDb();
  if (!db) return [];
  return db.prepare('SELECT * FROM records ORDER BY id').all().map(mapRow);
};

export const latestImportedAt = () => {
  const db = initDb();
  if (!db) return null;
  return db.prepare('SELECT MAX(imported_at) AS latest FROM records').get()?.latest || null;
};

export const listBatches = () => {
  const db = initDb();
  if (!db) return [];
  return db.prepare('SELECT imported_at, COUNT(*) AS count FROM records GROUP BY imported_at ORDER BY imported_at DESC').all();
};

export function selectRecords({ scope = 'all', batch = '', batches = [] } = {}) {
  const db = initDb();
  if (!db) return [];
  const batchList = [
    ...(Array.isArray(batches) ? batches : []),
    ...(batch ? [batch] : []),
  ].map((s) => String(s || '').trim()).filter(Boolean);

  if (batchList.length > 0) {
    const placeholders = batchList.map(() => '?').join(', ');
    return db
      .prepare(`SELECT * FROM records WHERE imported_at IN (${placeholders}) ORDER BY id`)
      .all(...batchList)
      .map(mapRow);
  }
  if (scope === 'latest') {
    const latest = latestImportedAt();
    if (!latest) return [];
    return db.prepare('SELECT * FROM records WHERE imported_at = ? ORDER BY id').all(latest).map(mapRow);
  }
  return all();
}

export function insert(rows) {
  const db = initDb();
  if (!db) return new Date().toISOString();
  const st = db.prepare('INSERT INTO records (data, imported_at) VALUES (?, ?)');
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try { rows.forEach((r) => st.run(JSON.stringify(r), now)); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  return now;
}

export const remove = (id) => {
  const db = initDb();
  if (!db) return;
  return id
    ? db.prepare('DELETE FROM records WHERE id = ?').run(Number(id))
    : db.exec('DELETE FROM records');
};

export function updateRecords(updates) {
  const db = initDb();
  if (!db) return 0;
  const sel = db.prepare('SELECT id, data FROM records WHERE id = ?');
  const upd = db.prepare('UPDATE records SET data = ? WHERE id = ?');
  let updated = 0;
  db.exec('BEGIN');
  try {
    for (const item of updates) {
      const id = Number(item.id);
      if (!id || !item.patch || typeof item.patch !== 'object') continue;
      const existing = sel.get(id);
      if (!existing) continue;
      const merged = { ...JSON.parse(existing.data), ...item.patch };
      upd.run(JSON.stringify(merged), id);
      updated += 1;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return updated;
}

// Column value presets (คลังข้อมูลแต่ละคอลัมน์)
export const listPresets = () => {
  const db = initDb();
  if (!db) return [];
  return db.prepare('SELECT id, field, value, created_at FROM presets ORDER BY field, id DESC').all();
};

export function addPresets(items) {
  const db = initDb();
  if (!db) return 0;
  const st = db.prepare('INSERT OR IGNORE INTO presets (field, value, created_at) VALUES (?, ?, ?)');
  const now = new Date().toISOString();
  let added = 0;
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const field = String(item.field || '').trim();
      const value = String(item.value || '').trim();
      if (!field || !value) continue;
      const res = st.run(field, value, now);
      if (res.changes > 0) added += 1;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return added;
}

export const removePreset = (id, field) => {
  const db = initDb();
  if (!db) return;
  if (id) return db.prepare('DELETE FROM presets WHERE id = ?').run(Number(id));
  if (field) return db.prepare('DELETE FROM presets WHERE field = ?').run(String(field));
  return db.exec('DELETE FROM presets');
};
