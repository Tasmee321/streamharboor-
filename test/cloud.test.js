import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { tursoSettings } from '../src/store.js';
import { integrations, mailCheckFailure } from '../src/services.js';

test('Turso configuration requires its HTTPS database address and scoped token',()=>{
  const url='libsql://test-team.aws-eu-central-1.turso.io';
  assert.deepEqual(tursoSettings({TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:'test'}),{
    url:'https://test-team.aws-eu-central-1.turso.io',authToken:'test',
  });
  assert.throws(()=>tursoSettings({TURSO_DATABASE_URL:url}),/Configure both/);
  assert.throws(()=>tursoSettings({TURSO_DATABASE_URL:'https://example.com',TURSO_AUTH_TOKEN:'test'}),/Turso dashboard/);
});

test('libSQL adapter initializes, rolls back and persists edits across connections',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'streamharbor-libsql-'));
  // All native SQLite handles are released when this child exits, including on Windows.
  const verify=async()=>{
    const {default:assert}=await import('node:assert/strict');
    const {createClient}=await import('@libsql/client');
    const {openStore,transaction}=await import('./src/store.js');
    const options={url:process.argv[1]};
    let db=await openStore(undefined,options,createClient);
    assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM plans').get()).total,4);
    const label=db.prepare('SELECT amount FROM plans WHERE id=?');
    const update=db.prepare('UPDATE plans SET amount=? WHERE id=?');
    await assert.rejects(transaction(db,async()=>{
      assert.equal((await update.run(1200,'monthly')).changes,1);
      assert.equal((await label.get('monthly')).amount,1200);
      throw new Error('abort scripted edit');
    }),/abort scripted edit/);
    assert.equal((await label.get('monthly')).amount,1299);
    await transaction(db,async()=>{ await update.run(1675,'monthly'); });
    await transaction(db,async()=>{
      await db.prepare('INSERT INTO users(id,name,email) VALUES (?,?,?)').run('cloud-user','Member','member@example.test');
      await db.prepare(`INSERT INTO orders(id,user_id,plan_id,plan_name,months,amount,connections,mode,status)
        VALUES ('cloud-order','cloud-user','monthly','Monthly',1,1675,1,'stripe','paid')`).run();
    });
    await db.close();
    db=await openStore(undefined,options,createClient);
    assert.equal((await db.prepare("SELECT amount FROM plans WHERE id='monthly'").get()).amount,1675);
    assert.match((await db.prepare("SELECT reference FROM customer_references WHERE user_id='cloud-user'").get()).reference,/^SH-CUS-[0-9A-F]{16}$/);
    assert.match((await db.prepare("SELECT reference FROM order_references WHERE order_id='cloud-order'").get()).reference,/^SH-ORD-[0-9A-F]{16}$/);
    await db.close();
  };
  try {
    const url=pathToFileURL(join(directory,'cloud-test.sqlite')).href;
    await promisify(execFile)(process.execPath,['--input-type=module','-e','await ('+verify.toString()+')()',url],{timeout:10000});
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
});

test('SMTP uses TLS for both supported modes and restores encoded mailbox credentials',()=>{
  const base=new URL('https://streamharbortv.com');
  const username='support@example.test', password=randomUUID()+'@:/?#%';
  const credentials=encodeURIComponent(username)+':'+encodeURIComponent(password);
  const sender='StreamHarbor TV <'+username+'>';
  for(const [scheme,port,secure] of [['smtps',465,true],['smtp',587,false]]) {
    const {smtp}=integrations({SMTP_URL:scheme+'://'+credentials+'@smtp.example.test',MAIL_FROM:sender},base);
    assert.equal(smtp.options.host,'smtp.example.test');
    assert.equal(smtp.options.port,port);
    assert.equal(smtp.options.secure,secure);
    assert.equal(smtp.options.requireTLS,!secure);
    assert.deepEqual(smtp.options.auth,{user:username,pass:password});
    assert.equal(smtp.options.disableFileAccess,true);
    assert.equal(smtp.options.disableUrlAccess,true);
    assert.equal(typeof smtp.verify,'function');
  }
  assert.equal(integrations({},base).smtp,null);
  assert.throws(()=>integrations({SMTP_URL:'smtps://'+credentials+'@smtp.example.test'},base),/MAIL_FROM is required/);
  for(const invalid of [
    'https://'+credentials+'@smtp.example.test',
    'smtps://'+credentials+'@smtp.example.test:0',
    'smtps://'+credentials+'@smtp.example.test?ignored=true',
    'smtps://support:%GG@smtp.example.test',
  ]) {
    assert.throws(()=>integrations({SMTP_URL:invalid,MAIL_FROM:sender},base),error=>
      /SMTP_URL must use/.test(error.message) && !error.message.includes(password) && !error.message.includes(invalid));
  }
});

test('SMTP diagnostics distinguish authentication, connectivity and TLS without leaking server replies',()=>{
  const privateDetail=randomUUID();
  const fixtures=[
    ['EAUTH',/SMTP authentication failed/],
    ['ETIMEDOUT',/outbound SMTP port/],
    ['EDNS',/server name/],
    ['ETLS',/encryption mode/],
    ['UNKNOWN',/SMTP connection check failed/],
  ];
  for(const [code,hint] of fixtures) {
    const detail=mailCheckFailure(Object.assign(new Error(privateDetail),{code}));
    assert.match(detail,hint);
    assert.ok(!detail.includes(privateDetail));
  }
});
