import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tursoSettings } from '../src/store.js';
import { brevoMailer } from '../src/services.js';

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
    await db.close();
    db=await openStore(undefined,options,createClient);
    assert.equal((await db.prepare("SELECT amount FROM plans WHERE id='monthly'").get()).amount,1675);
    await db.close();
  };
  try {
    const url=pathToFileURL(join(directory,'cloud-test.sqlite')).href;
    await promisify(execFile)(process.execPath,['--input-type=module','-e','await ('+verify.toString()+')()',url],{timeout:10000});
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
});

test('Brevo uses HTTPS and accepts branded HTML with a plaintext fallback',async()=>{
  const calls=[];
  const transport=brevoMailer('test-only-key','StreamHarbor <ops@example.test>',async(url,options)=>{
    calls.push({url,options});
    return Response.json({ok:true});
  });
  await transport.verify();
  await transport.sendMail({to:'customer@example.test',subject:'Your OTP',text:'Code: 123456',html:'<p>Code: 123456</p>'});
  assert.equal(calls[0].url,'https://api.brevo.com/v3/account');
  assert.equal(calls[0].options.method,'GET');
  assert.equal(calls[1].url,'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[1].options.headers['api-key'],'test-only-key');
  assert.deepEqual(JSON.parse(calls[1].options.body),{
    sender:{name:'StreamHarbor',email:'ops@example.test'},to:[{email:'customer@example.test'}],
    subject:'Your OTP',textContent:'Code: 123456',htmlContent:'<p>Code: 123456</p>',
  });
});

test('Brevo reports a safe diagnostic without echoing provider details',async()=>{
  const transport=brevoMailer('test-only-key','ops@example.test',async()=>Response.json(
    {code:'permission_denied',message:'This IP address is not authorized. Private example: 192.0.2.20.'},{status:403}));
  await assert.rejects(transport.verify(),error=>error.code==='BREVO_HTTP_403_IP_NOT_AUTHORIZED'
    && !error.message.includes('192.0.2.20'));
});
