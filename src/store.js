import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password TEXT, google_id TEXT UNIQUE, role TEXT DEFAULT 'customer' CHECK(role IN ('customer','support','owner')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY, name TEXT NOT NULL, months INTEGER UNIQUE NOT NULL,
      amount INTEGER NOT NULL CHECK(amount > 0), connections INTEGER NOT NULL CHECK(connections > 0),
      enabled INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      plan_id TEXT NOT NULL REFERENCES plans(id), plan_name TEXT NOT NULL, months INTEGER NOT NULL,
      amount INTEGER NOT NULL, connections INTEGER NOT NULL, mode TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','active','refunded','failed')),
      payment_ref TEXT, paid_at TEXT, expires_at TEXT, access_url TEXT, setup_note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id,created_at);
    CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY, percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 90),
      expires_at TEXT, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS order_discounts(order_id TEXT PRIMARY KEY REFERENCES orders(id), code TEXT NOT NULL REFERENCES coupons(code),
      subtotal INTEGER NOT NULL CHECK(subtotal > 0), discount INTEGER NOT NULL CHECK(discount > 0));
    CREATE INDEX IF NOT EXISTS discounts_code ON order_discounts(code);
    CREATE TABLE IF NOT EXISTS order_regions(order_id TEXT PRIMARY KEY REFERENCES orders(id), country TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, user_id TEXT REFERENCES users(id), guest_id TEXT,
      sender TEXT NOT NULL CHECK(sender IN ('visitor','staff')), body TEXT NOT NULL, name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(user_id IS NOT NULL OR guest_id IS NOT NULL));
    CREATE INDEX IF NOT EXISTS messages_user ON messages(user_id,id);
    CREATE INDEX IF NOT EXISTS messages_guest ON messages(guest_id,id);
    CREATE TABLE IF NOT EXISTS chat_reads(subject TEXT PRIMARY KEY, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS assistant_answers(message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      topic TEXT NOT NULL, href TEXT, label TEXT);
    CREATE TABLE IF NOT EXISTS store_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS invoice_requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),
      plan_id TEXT NOT NULL REFERENCES plans(id),plan_name TEXT NOT NULL,months INTEGER NOT NULL,connections INTEGER NOT NULL,
      country TEXT NOT NULL,coupon TEXT NOT NULL,amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','contacted','closed')),
      staff_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS invoices_user ON invoice_requests(user_id,status);
    CREATE TABLE IF NOT EXISTS mail_attempts(id INTEGER PRIMARY KEY,started INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS mail_attempts_started ON mail_attempts(started);
    CREATE TABLE IF NOT EXISTS trials(user_id TEXT PRIMARY KEY REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','declined')),
      device TEXT NOT NULL, country TEXT NOT NULL, note TEXT, expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY, message_key TEXT UNIQUE NOT NULL, recipient TEXT NOT NULL,
      subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS oauth_attempts(state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS email_codes(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL, user_id TEXT REFERENCES users(id),
      digest TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
  `);
  const seed = db.prepare('INSERT OR IGNORE INTO plans(id,name,months,amount,connections) VALUES (?,?,?,?,?)');
  for (const plan of [['monthly','Monthly',1,1299,1],['quarterly','Quarterly',3,2599,1],
    ['halfyear','Half-year',6,3999,1],['annual','Annual',12,5499,1]]) seed.run(...plan);
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function expirationFrom(months, start = new Date()) {
  const expires = new Date(start);
  const day = expires.getUTCDate();
  expires.setUTCDate(1);
  expires.setUTCMonth(expires.getUTCMonth() + months);
  const monthEnd = new Date(Date.UTC(expires.getUTCFullYear(), expires.getUTCMonth() + 1, 0)).getUTCDate();
  expires.setUTCDate(Math.min(day, monthEnd));
  return expires.toISOString();
}
