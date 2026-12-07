import { integrations, mailCheckFailure } from './services.js';
import { deploymentOrigin } from './deployment.js';

try {
  const appUrl=deploymentOrigin(process.env);
  const {smtp}=integrations(process.env,appUrl);
  if(!smtp) throw new Error('Set SMTP_URL and MAIL_FROM.');
  try { await smtp.verify(); }
  catch(error) { throw new Error(mailCheckFailure(error)); }
  console.log('SMTP authentication passed. No email was sent.');
} catch(error) {
  console.error('Email verification did not pass:',error.message);
  process.exitCode=1;
}
