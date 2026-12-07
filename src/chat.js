import { cleanSupportCopy } from './support.js';

export const typingDelay = 2_000;
const assistant='StreamHarbor Assistant';

export function createChat(db) {
  const add=db.prepare('INSERT INTO messages(user_id,guest_id,sender,body,name) VALUES (?,?,?,?,?)');
  const handoff=db.prepare('SELECT 1 AS pending FROM chat_handoffs WHERE subject=?');
  const existingHandoff=async (identity)=>Boolean(await handoff.get(identity.subject));
  function target(identity) {
    return identity.column==='user_id'?[identity.key,null]:[null,identity.key];
  }
  function record(message) {
    return message.name===assistant && message.topic==='received'?{...message,body:cleanSupportCopy(message.body)}:message;
  }
  return {
    async addVisitor(identity,body,name) {
      const {lastInsertRowid}=await add.run(...target(identity),'visitor',body,name);
      return lastInsertRowid;
    },
    async queue(identity,source,answer) {
      const {lastInsertRowid}=await add.run(...target(identity),'staff',answer.body,assistant);
      await db.prepare('INSERT INTO assistant_answers(message_id,topic,href,label) VALUES (?,?,?,?)')
        .run(lastInsertRowid,answer.topic,answer.href,answer.label);
      await db.prepare('INSERT INTO assistant_reply_state(reply_id,source_id,available_at) VALUES (?,?,?)')
        .run(lastInsertRowid,source,Date.now()+typingDelay);
    },
    existingHandoff,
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
      if (!identity) return {messages:[],nextReplyIn:null,handoffPending:false};
      const now=Date.now();
      const [messages,next,pending]=await Promise.all([
        db.prepare(`SELECT m.id,m.sender,m.body,m.name,m.created_at,a.topic,a.href,a.label,r.resolution,
          (r.reply_id IS NOT NULL AND a.topic NOT IN ('greeting','handoff')) AS can_resolve
          FROM messages m LEFT JOIN assistant_answers a ON a.message_id=m.id
          LEFT JOIN assistant_reply_state r ON r.reply_id=m.id WHERE m.${identity.column}=?
            AND (r.available_at IS NULL OR r.available_at<=?) ORDER BY m.id DESC LIMIT 100`).all(identity.key,now),
        db.prepare(`SELECT min(r.available_at) AS at FROM assistant_reply_state r JOIN messages m ON m.id=r.reply_id
          WHERE m.${identity.column}=? AND r.available_at>?`).get(identity.key,now),
        existingHandoff(identity),
      ]);
      return {messages:messages.reverse().map(record),nextReplyIn:next?.at==null?null:Math.max(0,next.at-Date.now()),handoffPending:pending};
    },
    async staffHistory(thread) {
      const messages=await db.prepare(`SELECT m.id,m.sender,m.body,m.name,m.created_at,a.topic FROM messages m
        LEFT JOIN assistant_answers a ON a.message_id=m.id LEFT JOIN assistant_reply_state r ON r.reply_id=m.id
        WHERE (m.user_id=? OR m.guest_id=?) AND (r.available_at IS NULL OR r.available_at<=?)
        ORDER BY m.id DESC LIMIT 100`).all(thread,thread,Date.now());
      return messages.reverse().map(record);
    },
    threads:()=>db.prepare(`SELECT coalesce(m.user_id,m.guest_id) AS id,m.body,m.created_at,m.sender,
      coalesce(u.name,'Guest') AS name,u.email,(h.subject IS NOT NULL) AS handoff
      FROM messages m LEFT JOIN users u ON u.id=m.user_id
      LEFT JOIN chat_handoffs h ON h.subject=CASE WHEN m.user_id IS NOT NULL THEN 'user:'||m.user_id ELSE 'guest:'||m.guest_id END
      WHERE m.id IN (SELECT max(id) FROM messages WHERE name!='StreamHarbor Assistant' OR sender='visitor'
        GROUP BY coalesce(user_id,guest_id)) ORDER BY handoff DESC,m.id DESC LIMIT 100`).all(),
  };
}
