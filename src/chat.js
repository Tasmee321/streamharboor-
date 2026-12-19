import { cleanSupportCopy } from './support.js';

export const typingDelay = 2_000;
const presenceLife=6_500, presenceCleanup=60_000;
// After a human replies the assistant stays muted for this long, so it never
// talks over an agent mid-conversation. A visitor returning later gets the
// assistant again once the thread has been quiet for this window.
const humanReplyWindow=30*60*1000;
const assistant='StreamHarbor Assistant';

export function createChat(db) {
  const add=db.prepare('INSERT INTO messages(user_id,guest_id,sender,body,name) VALUES (?,?,?,?,?)');
  const handoff=db.prepare('SELECT 1 AS pending FROM chat_handoffs WHERE subject=?');
  const existingHandoff=async (identity)=>Boolean(await handoff.get(identity.subject));
  const lastStaff=db.prepare(`SELECT created_at FROM messages WHERE user_id=? AND sender='staff' AND name<>?
    ORDER BY id DESC LIMIT 1`);
  const lastStaffGuest=db.prepare(`SELECT created_at FROM messages WHERE guest_id=? AND sender='staff' AND name<>?
    ORDER BY id DESC LIMIT 1`);
  const removePresence=db.prepare('DELETE FROM chat_typing WHERE subject=?');
  const prunePresence=db.prepare('DELETE FROM chat_typing WHERE expires<=?');
  const readKey=(identity,reader)=>reader==='staff'?'staff:'+identity.subject:identity.subject;
  const typingKey=(identity,side)=>side+':'+identity.subject;
  let pruneAfter=0;
  function target(identity) {
    return identity.column==='user_id'?[identity.key,null]:[null,identity.key];
  }
  function record(message) {
    const {typing,...fields}=message;
    return {...fields,read:Boolean(fields.read),
      ...(fields.name===assistant?{body:cleanSupportCopy(fields.body,fields.topic)}:{})};
  }
  return {
    async addVisitor(identity,body,name) {
      const {lastInsertRowid}=await add.run(...target(identity),'visitor',body,name);
      return lastInsertRowid;
    },
    async setTyping(identity,side,active) {
      const key=typingKey(identity,side);
      if(!active) return removePresence.run(key);
      const now=Date.now();
      const changed=await db.prepare(`INSERT INTO chat_typing(subject,expires)
        SELECT ?,? WHERE EXISTS(SELECT 1 FROM messages WHERE ${identity.column}=?)
        ON CONFLICT(subject) DO UPDATE SET expires=excluded.expires`).run(key,now+presenceLife,identity.key);
      if(changed.changes && now>=pruneAfter) {
        pruneAfter=now+presenceCleanup;
        await prunePresence.run(now);
      }
      return changed;
    },
    async markRead(identity,reader,through) {
      const source=reader==='staff'?'visitor':'staff';
      return (await db.prepare(`INSERT INTO chat_reads(subject,seen)
        SELECT ?,m.id FROM messages m LEFT JOIN assistant_reply_state r ON r.reply_id=m.id
        WHERE m.id=? AND m.${identity.column}=? AND m.sender=? AND (r.available_at IS NULL OR r.available_at<=?)
        ON CONFLICT(subject) DO UPDATE SET seen=max(seen,excluded.seen)`)
        .run(readKey(identity,reader),through,identity.key,source,Date.now())).changes;
    },
    async queue(identity,source,answer) {
      const {lastInsertRowid}=await add.run(...target(identity),'staff',answer.body,assistant);
      await db.prepare('INSERT INTO assistant_answers(message_id,topic,href,label) VALUES (?,?,?,?)')
        .run(lastInsertRowid,answer.topic,answer.href,answer.label);
      await db.prepare('INSERT INTO assistant_reply_state(reply_id,source_id,available_at) VALUES (?,?,?)')
        .run(lastInsertRowid,source,Date.now()+typingDelay);
    },
    existingHandoff,
    // True while an agent reply is younger than humanReplyWindow.
    // messages.created_at is SQLite UTC text: "YYYY-MM-DD HH:MM:SS".
    async staffActive(identity) {
      const row=await (identity.column==='user_id'?lastStaff:lastStaffGuest).get(identity.key,assistant);
      if(!row) return false;
      const stamp=Date.parse(row.created_at.replace(' ','T')+'Z');
      return Number.isFinite(stamp) && Date.now()-stamp<humanReplyWindow;
    },
    // Drop assistant replies that are still waiting out typingDelay: the
    // agent answered first, so the bot's queued line must never surface.
    dropPendingAnswers(identity) {
      return db.prepare(`DELETE FROM messages WHERE ${identity.column}=? AND sender='staff' AND name=?
        AND id IN (SELECT reply_id FROM assistant_reply_state WHERE available_at>?)`)
        .run(identity.key,assistant,Date.now());
    },
    startHandoff:identity=>db.prepare('INSERT OR IGNORE INTO chat_handoffs(subject,requested_at) VALUES (?,?)')
      .run(identity.subject,Date.now()),
    finishHandoff:subject=>db.prepare('DELETE FROM chat_handoffs WHERE subject=?').run(subject),
    resolve(identity,reply,solved) {
      return db.prepare(`UPDATE assistant_reply_state SET resolution=coalesce(resolution,?) WHERE reply_id=? AND available_at<=?
        AND EXISTS(SELECT 1 FROM messages m JOIN assistant_answers a ON a.message_id=m.id WHERE m.id=?
          AND m.${identity.column}=? AND a.topic NOT IN ('greeting','handoff'))`)
        .run(solved?'solved':'unresolved',reply,Date.now(),reply,identity.key);
    },
    async view(identity) {
      if (!identity) return {messages:[],nextReplyIn:null,handoffPending:false,staffTyping:false};
      const now=Date.now();
      const [messages,state]=await Promise.all([
        db.prepare(`SELECT m.id,m.sender,m.body,m.name,m.created_at,a.topic,a.href,a.label,r.resolution,
          (r.reply_id IS NOT NULL AND a.topic NOT IN ('greeting','handoff')) AS can_resolve,
          (m.sender='visitor' AND m.id<=coalesce((SELECT seen FROM chat_reads WHERE subject=?),0)) AS read
          FROM messages m LEFT JOIN assistant_answers a ON a.message_id=m.id
          LEFT JOIN assistant_reply_state r ON r.reply_id=m.id WHERE m.${identity.column}=?
            AND (r.available_at IS NULL OR r.available_at<=?) ORDER BY m.id DESC LIMIT 100`).all(readKey(identity,'staff'),identity.key,now),
        db.prepare(`SELECT
          (SELECT min(r.available_at) FROM assistant_reply_state r JOIN messages m ON m.id=r.reply_id
            WHERE m.${identity.column}=? AND r.available_at>?) AS at,
          EXISTS(SELECT 1 FROM chat_handoffs WHERE subject=?) AS pending,
          EXISTS(SELECT 1 FROM chat_typing WHERE subject=? AND expires>?) AS typing`)
          .get(identity.key,now,identity.subject,typingKey(identity,'staff'),now),
      ]);
      return {messages:messages.reverse().map(record),nextReplyIn:state.at==null?null:Math.max(0,state.at-Date.now()),
        handoffPending:Boolean(state.pending),staffTyping:Boolean(state.typing)};
    },
    async staffHistory(identity) {
      const now=Date.now();
      const messages=await db.prepare(`SELECT m.id,m.sender,m.body,m.name,m.created_at,a.topic,
        (m.sender='staff' AND a.message_id IS NULL AND m.id<=coalesce((SELECT seen FROM chat_reads WHERE subject=?),0)) AS read,
        EXISTS(SELECT 1 FROM chat_typing WHERE subject=? AND expires>?) AS typing FROM messages m
        LEFT JOIN assistant_answers a ON a.message_id=m.id LEFT JOIN assistant_reply_state r ON r.reply_id=m.id
        WHERE m.${identity.column}=? AND (r.available_at IS NULL OR r.available_at<=?)
        ORDER BY m.id DESC LIMIT 100`).all(readKey(identity,'visitor'),typingKey(identity,'visitor'),now,identity.key,now);
      const visitorTyping=Boolean(messages[0]?.typing);
      return {messages:messages.reverse().map(record),visitorTyping};
    },
    threads:()=>db.prepare(`SELECT coalesce(m.user_id,m.guest_id) AS id,m.body,m.created_at,m.sender,
      coalesce(u.name,'Guest') AS name,u.email,(h.subject IS NOT NULL) AS handoff
      FROM messages m LEFT JOIN users u ON u.id=m.user_id
      LEFT JOIN chat_handoffs h ON h.subject=CASE WHEN m.user_id IS NOT NULL THEN 'user:'||m.user_id ELSE 'guest:'||m.guest_id END
      WHERE m.id IN (SELECT max(id) FROM messages WHERE name!='StreamHarbor Assistant' OR sender='visitor'
        GROUP BY coalesce(user_id,guest_id)) ORDER BY handoff DESC,m.id DESC LIMIT 100`).all(),
  };
}
