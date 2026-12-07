import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tursoSettings } from '../src/store.js';
import { brevoMailer, mailCheckFailure } from '../src/services.js';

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

test('Brevo sandbox probes transactional sending without changing real email requests',async()=>{
  const calls=[];
  const transport=brevoMailer('test-only-key','StreamHarbor <ops@example.test>',async(url,options)=>{
    calls.push({url,options});
    return Response.json({ok:true});
  });
  await transport.verify();
  await transport.checkDelivery();
  await transport.sendMail({to:'customer@example.test',subject:'Your OTP',text:'Code: 123456',html:'<p>Code: 123456</p>'});
  assert.equal(calls[0].url,'https://api.brevo.com/v3/account');
  assert.equal(calls[0].options.method,'GET');
  assert.equal(calls[1].url,'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[1].options.headers['api-key'],'test-only-key');
  const sandbox=JSON.parse(calls[1].options.body);
  assert.deepEqual(sandbox.headers,{'X-Sib-Sandbox':'drop'});
  assert.deepEqual(sandbox.to,[{email:'ops@example.test'}]);
  assert.equal(sandbox.sender.email,'ops@example.test');
  assert.equal(calls[2].url,calls[1].url);
  assert.deepEqual(JSON.parse(calls[2].options.body),{
    sender:{name:'StreamHarbor',email:'ops@example.test'},to:[{email:'customer@example.test'}],
    subject:'Your OTP',textContent:'Code: 123456',htmlContent:'<p>Code: 123456</p>',
  });
});

test('Brevo send diagnostics distinguish blocked IPs, rejected senders and authentication',async()=>{
  const fixtures=[
    [403,{code:'permission_denied',message:'Unrecognised IP address 192.0.2.20.'},'IP_NOT_AUTHORIZED','outbound IP'],
    [400,{code:'invalid_parameter',message:'Sender person@example.test is not valid.'},'SENDER_NOT_AUTHORIZED','MAIL_FROM'],
    [401,{code:'unauthorized',message:'Fixture'} ,'UNAUTHORIZED','BREVO_API_KEY'],
    [403,{code:'account_under_validation',message:'Fixture'},'ACCOUNT_UNDER_VALIDATION','account review'],
  ];
  for(const [status,body,category,hint] of fixtures) {
    const transport=brevoMailer('test-only-key','ops@example.test',async()=>Response.json(body,{status}));
    await assert.rejects(transport.checkDelivery(),error=>{
      const detail=mailCheckFailure(error);
      return error.code==='BREVO_HTTP_'+status+'_'+category && detail.includes(hint)
        && !detail.includes('192.0.2.20') && !detail.includes('person@example.test');
    });
  }
  const nonJson=brevoMailer('test-only-key','ops@example.test',async()=>new Response('Forbidden',{status:403}));
  await assert.rejects(nonJson.checkDelivery(),{code:'BREVO_HTTP_403'});
});
