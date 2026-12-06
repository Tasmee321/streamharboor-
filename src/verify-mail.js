import { integrations } from './services.js';
import { deploymentOrigin } from './deployment.js';

try {
  const appUrl=deploymentOrigin(process.env);
  const {smtp}=integrations(process.env,appUrl);
  if(!smtp) throw new Error('Set SMTP_URL and MAIL_FROM in .env.');
  await smtp.verify();
  console.log('SMTP connection and authentication passed. No email was sent.');
} catch(error) {
  console.error('SMTP verification did not pass:',process.env.SMTP_URL?(error.code || error.name):'SMTP_URL is not set.');
  process.exitCode=1;
}
