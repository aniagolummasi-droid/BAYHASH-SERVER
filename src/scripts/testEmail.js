import 'dotenv/config';
import { sendEmail, verifyEmailTransport } from '../services/emailService.js';

try {
  await verifyEmailTransport();
  console.log('SMTP connection and authentication succeeded.');

  const recipient = process.argv[2] || process.env.SMTP_TEST_TO;
  if (!recipient) {
    throw new Error('Set SMTP_TEST_TO or pass a recipient address after `npm run test:email --`.');
  }
  await sendEmail(recipient, 'BAYHASH email delivery test', 'This is a test message confirming the configured email transport can deliver mail.');
  console.log('Test message submitted to the requested recipient. Check that mailbox and its spam folder.');
} catch (error) {
  console.error('Email transport test failed:', error.code || error.message);
  process.exitCode = 1;
}
