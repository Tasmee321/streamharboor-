import { integrations } from './services.js';
import { deploymentOrigin } from './deployment.js';

try {
  const appUrl=deploymentOrigin(process.env);
  const {smtp}=integrations(process.env,appUrl);
  if(!smtp) throw new Error('Set BREVO_API_KEY or SMTP_URL, and MAIL_FROM.');
  await smtp.verify();
  console.log('Email provider authentication passed. No email was sent.');
} catch(error) {
  console.error('Email verification did not pass:',error.code || error.message);
  process.exitCode=1;
}
