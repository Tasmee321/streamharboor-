import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient } from '@libsql/client/web';
import { contentRevisionsSchema } from './content-revisions.js';

const schema=`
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
    CREATE INDEX IF NOT EXISTS orders_lifecycle ON orders(status,expires_at,mode);
    CREATE UNIQUE INDEX IF NOT EXISTS orders_support_invoice ON orders(payment_ref) WHERE mode='support-invoice';
    CREATE TABLE IF NOT EXISTS customer_references(
      user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      reference TEXT NOT NULL UNIQUE DEFAULT ('SH-CUS-' || upper(hex(randomblob(8)))));
    CREATE TABLE IF NOT EXISTS order_references(
      order_id TEXT NOT NULL PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
      reference TEXT NOT NULL UNIQUE DEFAULT ('SH-ORD-' || upper(hex(randomblob(8)))));
    -- Abort rather than leaving a missing reference if an outer INSERT OR IGNORE suppresses a collision.
    CREATE TRIGGER IF NOT EXISTS assign_customer_reference AFTER INSERT ON users BEGIN
      INSERT INTO customer_references(user_id) VALUES (NEW.id);
      SELECT RAISE(ABORT,'Could not assign a customer reference')
        WHERE NOT EXISTS (SELECT 1 FROM customer_references WHERE user_id=NEW.id);
    END;
    CREATE TRIGGER IF NOT EXISTS assign_order_reference AFTER INSERT ON orders BEGIN
      INSERT INTO order_references(order_id) VALUES (NEW.id);
      SELECT RAISE(ABORT,'Could not assign an order reference')
        WHERE NOT EXISTS (SELECT 1 FROM order_references WHERE order_id=NEW.id);
    END;
    CREATE TABLE IF NOT EXISTS store_migrations(name TEXT NOT NULL PRIMARY KEY);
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
    CREATE TABLE IF NOT EXISTS chat_typing(subject TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS chat_typing_expiry ON chat_typing(expires);
    CREATE TABLE IF NOT EXISTS assistant_answers(message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      topic TEXT NOT NULL, href TEXT, label TEXT);
    CREATE TABLE IF NOT EXISTS assistant_reply_state(
      reply_id INTEGER PRIMARY KEY REFERENCES assistant_answers(message_id) ON DELETE CASCADE,
      source_id INTEGER NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
      available_at INTEGER NOT NULL,resolution TEXT CHECK(resolution IN ('solved','unresolved'))
    );
    CREATE TABLE IF NOT EXISTS chat_handoffs(subject TEXT PRIMARY KEY,requested_at INTEGER NOT NULL);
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
    CREATE INDEX IF NOT EXISTS trials_lifecycle ON trials(status,expires_at);
    CREATE TABLE IF NOT EXISTS trial_plans(user_id TEXT PRIMARY KEY REFERENCES trials(user_id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id),plan_name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS archived_customers(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, removed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS customer_notes(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, note TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS private_access_details(
      scope TEXT NOT NULL CHECK(scope IN ('order','trial')), entity_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, sealed TEXT NOT NULL,
      PRIMARY KEY(scope,entity_id));
    CREATE INDEX IF NOT EXISTS private_access_by_customer ON private_access_details(user_id);
    CREATE TABLE IF NOT EXISTS customer_reviews(
      id TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),body TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('pending','published','hidden','withdrawn')),
      revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,published_at TEXT
    );
    CREATE INDEX IF NOT EXISTS reviews_public ON customer_reviews(state,published_at);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY, message_key TEXT UNIQUE NOT NULL, recipient TEXT NOT NULL,
      subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS mail_due ON mail(status,next_attempt,id);
    CREATE INDEX IF NOT EXISTS mail_recipient_history ON mail(recipient,id);
    CREATE TABLE IF NOT EXISTS oauth_attempts(state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_challenges(id TEXT PRIMARY KEY,email TEXT NOT NULL,purpose TEXT NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,credential TEXT,digest TEXT NOT NULL,
      issued INTEGER NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,UNIQUE(email,purpose));
    ${contentRevisionsSchema}
    CREATE INDEX IF NOT EXISTS auth_challenges_expiry ON auth_challenges(expires);
  `;
const defaults=[['monthly','Monthly',1,1299,1],['quarterly','Quarterly',3,2599,1],
  ['halfyear','Half-year',6,3999,1],['annual','Annual',12,5499,1]];
const seed='INSERT OR IGNORE INTO plans(id,name,months,amount,connections) VALUES (?,?,?,?,?)';

export function tursoSettings(env) {
  const address=env.TURSO_DATABASE_URL?.trim(), authToken=env.TURSO_AUTH_TOKEN?.trim();
  if(!address && !authToken) return null;
  if(!address || !authToken) throw new Error('Configure both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
  const url=new URL(address);
  if(!['libsql:','https:'].includes(url.protocol) || !url.hostname.endsWith('.turso.io') || url.port ||
    (url.pathname && url.pathname!=='/') || url.search || url.hash || url.username || url.password) {
    throw new Error('Use the database URL shown in your Turso dashboard.');
  }
  return {url:'https://'+url.hostname,authToken};
}

export async function openStore(path, cloudOptions, connect=createClient) {
  let connection;
  if(cloudOptions) {
    const client=connect(cloudOptions);
    connection={
      invoke:async(executor,method,sql,args)=>{
        const result=await executor.execute({sql,args});
        if(method==='get') return result.rows[0];
        if(method==='all') return result.rows;
        return {changes:result.rowsAffected,lastInsertRowid:result.lastInsertRowid};
      },
      read:client,exec:sql=>client.executeMultiple(sql),close:()=>client.close(),
      begin:()=>client.transaction('write'),
      commit:tx=>tx.commit(),rollback:tx=>tx.rollback(),
    };
  } else {
    if(path!==':memory:') mkdirSync(dirname(path),{recursive:true});
    const db=new DatabaseSync(path);
    try { db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;'); }
    catch(error) {db.close();throw error;}
    connection={
      invoke:(executor,method,sql,args)=>executor.prepare(sql)[method](...args),
      read:db,exec:sql=>db.exec(sql),close:()=>db.close(),
      begin:()=>{db.exec('BEGIN IMMEDIATE');return db;},
      commit:tx=>tx.exec('COMMIT'),rollback:tx=>tx.exec('ROLLBACK'),
    };
  }
  const scope=new AsyncLocalStorage();
  let pending=Promise.resolve();
  function schedule(work) {
    if(cloudOptions) return Promise.resolve().then(work);
    const result=pending.then(work);
    pending=result.catch(()=>{});
    return result;
  }
  function invoke(method,sql,args) {
    const context=scope.getStore();
    if(context) {
      if(!context.active) throw new Error('Transaction has ended.');
      return connection.invoke(context.executor,method,sql,args);
    }
    return schedule(()=>connection.invoke(connection.read,method,sql,args));
  }
  const store={
    prepare(sql) {
      return Object.fromEntries(['get','all','run'].map(method=>[method,(...args)=>invoke(method,sql,args)]));
    },
    transaction(work) {
      if(scope.getStore()) throw new Error('Nested transactions are not supported.');
      return schedule(async()=>{
        const executor=await connection.begin(),context={executor,active:true};
        try {
          const result=await scope.run(context,work);
          await connection.commit(executor);
          return result;
        } catch(error) {
          try { await connection.rollback(executor); } catch { /* Preserve the original failure. */ }
          throw error;
        } finally {context.active=false;}
      });
    },
    close:()=>schedule(()=>connection.close()),
  };
  try {
    await connection.exec(schema);
    await store.transaction(async()=>{
      const migration=await store.prepare('INSERT INTO store_migrations(name) VALUES (?) ON CONFLICT(name) DO NOTHING')
        .run('public-references-v1');
      if(migration.changes) {
        await store.prepare(`INSERT INTO customer_references(user_id) SELECT id FROM users
          WHERE NOT EXISTS (SELECT 1 FROM customer_references WHERE user_id=users.id)`).run();
        await store.prepare(`INSERT INTO order_references(order_id) SELECT id FROM orders
          WHERE NOT EXISTS (SELECT 1 FROM order_references WHERE order_id=orders.id)`).run();
      }
      const insert=store.prepare(seed);
      for(const record of defaults) await insert.run(...record);
    });
    return store;
  } catch(error) {
    await store.close();
    throw error;
  }
}

export const transaction=(db,work)=>db.transaction(work);

export function expirationFrom(months, start = new Date()) {
  const expires = new Date(start);
  const day = expires.getUTCDate();
  expires.setUTCDate(1);
  expires.setUTCMonth(expires.getUTCMonth() + months);
  const monthEnd = new Date(Date.UTC(expires.getUTCFullYear(), expires.getUTCMonth() + 1, 0)).getUTCDate();
  expires.setUTCDate(Math.min(day, monthEnd));
  return expires.toISOString();
}
