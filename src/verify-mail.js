import { integrations, mailCheckFailure } from './services.js';
import { deploymentOrigin } from './deployment.js';

try {
  const appUrl=deploymentOrigin(process.env);
  const {smtp}=integrations(process.env,appUrl);
  if(!smtp) throw new Error('Set BREVO_API_KEY or SMTP_URL, and MAIL_FROM.');
  if(smtp.checkDelivery) await smtp.checkDelivery();
  else await smtp.verify();
  console.log(smtp.checkDelivery
    ?'Brevo accepted the sandbox request from the configured sender. No email was sent.'
    :'SMTP authentication passed. No email was sent.');
} catch(error) {
  console.error('Email verification did not pass:',error.code?mailCheckFailure(error):error.message);
  process.exitCode=1;
}
