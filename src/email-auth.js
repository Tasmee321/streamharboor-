import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { hash, passwordHash, passwordMatches, secret } from './services.js';
import { transaction } from './store.js';
import { otpMail } from './mail-templates.js';

const minutes=10, validity=minutes*60_000, cooldown=45_000, maxAttempts=5;
const challengePattern=/^[A-Za-z0-9_-]{43}$/;
const stamp=(challenge,code)=>createHmac('sha256',challenge).update(code).digest();
const fingerprint=(account)=>account?hash(account.password || ''):null;

export function createEmailAuth({db,smtp,budget,from,base,requireOk,welcome}) {
  const userByEmail=db.prepare('SELECT id,role,password FROM users WHERE email=?');
  const remove=db.prepare('DELETE FROM auth_challenges WHERE id=?');
  return {
    async send(purpose,email,password,previous) {
      const challenge=secret(), id=hash(challenge), now=Date.now();
      const accepted={challenge,expiresIn:minutes*60,retryAfter:cooldown/1000};
      const account=await userByEmail.get(email);
      const publicAccount=account?.role==='customer';
      const eligible=purpose==='signup'?!account:purpose==='reset'?publicAccount && Boolean(account.password)
        :!account || publicAccount && (!account.password || (typeof password==='string' && password.length<=128
          && await passwordMatches(password,account.password)));
      if (!eligible) return accepted;
      const code=String(randomInt(1_000_000)).padStart(6,'0');
      const issued=await transaction(db,async()=>{
        await db.prepare('DELETE FROM auth_challenges WHERE expires<=?').run(now);
        const recent=await db.prepare('SELECT id,issued,expires FROM auth_challenges WHERE email=? AND purpose=?').get(email,purpose);
        if (recent?.issued>now-cooldown) return recent;
        await db.prepare('DELETE FROM auth_challenges WHERE email=? AND purpose=?').run(email,purpose);
        await db.prepare('INSERT INTO auth_challenges(id,email,purpose,user_id,credential,digest,issued,expires) VALUES (?,?,?,?,?,?,?,?)')
          .run(id,email,purpose,account?.id || null,fingerprint(account),stamp(challenge,code).toString('hex'),now,now+validity);
        return null;
      });
      if (issued) {
        if (typeof previous==='string' && challengePattern.test(previous) && hash(previous)===issued.id) {
          return {challenge:previous,expiresIn:Math.ceil((issued.expires-now)/1000),retryAfter:Math.ceil((issued.issued+cooldown-now)/1000)};
        }
        return accepted;
      }
      if (!await budget.reserve(now)) {
        await remove.run(id);
        return accepted;
      }
      try {
        await smtp.sendMail({from,to:email,...otpMail({base,purpose,code,minutes})});
      } catch (error) {
        await remove.run(id);
        console.error('Verification email:',error.code || error.name);
        requireOk(false,503,'Email delivery is temporarily unavailable. Try again shortly.');
      }
      return accepted;
    },
    async verify(purpose,{challenge,code,name,password}) {
      requireOk(typeof challenge==='string' && challengePattern.test(challenge) &&
        typeof code==='string' && /^\d{6}$/.test(code),400,'Enter your six-digit code.');
      const id=hash(challenge);
      const accountId=await transaction(db,async()=>{
        const row=await db.prepare('SELECT * FROM auth_challenges WHERE id=? AND purpose=? AND expires>? AND attempts<?')
          .get(id,purpose,Date.now(),maxAttempts);
        if (!row) return null;
        const recorded=Buffer.from(row.digest,'hex');
        if (recorded.length!==32 || !timingSafeEqual(recorded,stamp(challenge,code))) {
          await db.prepare('UPDATE auth_challenges SET attempts=attempts+1 WHERE id=?').run(id);
          return null;
        }
        await remove.run(id);
        const account=await userByEmail.get(row.email);
        if (row.user_id) {
          if (account?.role!=='customer' || account.id!==row.user_id || fingerprint(account)!==row.credential) return null;
          if (purpose==='reset') {
            await db.prepare('UPDATE users SET password=? WHERE id=?').run(await passwordHash(password),account.id);
            await db.prepare('DELETE FROM sessions WHERE user_id=?').run(account.id);
            await db.prepare('DELETE FROM auth_challenges WHERE email=?').run(row.email);
          }
          return account.id;
        }
        if (account || purpose==='reset') return null;
        const userId=randomUUID();
        const displayName=name || row.email.split('@')[0].slice(0,80);
        const encoded=purpose==='signup'?await passwordHash(password):null;
        const inserted=await db.prepare('INSERT OR IGNORE INTO users(id,name,email,password) VALUES (?,?,?,?)')
          .run(userId,displayName,row.email,encoded);
        if (!inserted.changes) return null;
        await welcome(userId,displayName,row.email);
        return userId;
      });
      requireOk(accountId,400,'This code is invalid or expired. Request another code.');
      return accountId;
    },
  };
}
