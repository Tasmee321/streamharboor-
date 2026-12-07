import { randomUUID } from 'node:crypto';

export function createReviews(db) {
  const own=db.prepare('SELECT display_name,rating,body,state,updated_at FROM customer_reviews WHERE user_id=?');
  const eligible=db.prepare(
    "SELECT EXISTS(SELECT 1 FROM orders WHERE user_id=? AND mode IN ('stripe','support-invoice') AND status IN ('paid','active'))"
    +" OR EXISTS(SELECT 1 FROM trials WHERE user_id=? AND status='active') AS allowed");
  return {
    own:(userId)=>own.get(userId),
    eligible:async(userId)=>Boolean((await eligible.get(userId,userId)).allowed),
    published:()=>db.prepare("SELECT display_name,rating,body,published_at FROM customer_reviews WHERE state='published' ORDER BY published_at DESC,id DESC LIMIT 6").all(),
    moderateQueue:()=>db.prepare("SELECT id,display_name,rating,body,state,revision,updated_at FROM customer_reviews WHERE state!='withdrawn' ORDER BY (state='pending') DESC,updated_at DESC,id DESC LIMIT 100").all(),
    change:(id,state,revision)=>db.prepare("UPDATE customer_reviews SET state=?,revision=revision+1,published_at=CASE WHEN ?='published' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=? AND revision=? AND state!='withdrawn' AND state!=?")
      .run(state,state,id,revision,state),
    put:(userId,name,rating,body)=>db.prepare("INSERT INTO customer_reviews(id,user_id,display_name,rating,body,state) VALUES (?,?,?,?,?,'pending')"
      +" ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,rating=excluded.rating,body=excluded.body,state='pending',revision=customer_reviews.revision+1,published_at=NULL,updated_at=CURRENT_TIMESTAMP")
      .run(randomUUID(),userId,name,rating,body),
    withdraw:(userId)=>db.prepare("UPDATE customer_reviews SET state='withdrawn',revision=revision+1,published_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND state!='withdrawn'").run(userId),
  };
}
