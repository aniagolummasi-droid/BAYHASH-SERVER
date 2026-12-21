import nodemailer from 'nodemailer';

let transporterPromise;

async function transport() {
	if (!transporterPromise) {
		transporterPromise = (async () => {
			if (process.env.SMTP_HOST) {
				const port = Number(process.env.SMTP_PORT || 587);
				return nodemailer.createTransport({
					host: process.env.SMTP_HOST,
					port,
					secure: port === 465,
					requireTLS: port === 587,
					auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
					connectionTimeout: 10000,
					greetingTimeout: 10000,
					socketTimeout: 15000,
					tls: {
						minVersion: 'TLSv1.2',
						servername: process.env.SMTP_HOST,
						...(process.env.NODE_ENV !== 'production' ? { rejectUnauthorized: false } : {}),
					},
				});
			}
			if (isProduction()) {
				throw new Error('Production email needs SMTP settings or an HTTPS provider; Ethereal test mail is disabled.');
			}

			const account = await nodemailer.createTestAccount();
			console.log('Ethereal test mailbox:', account.user);
			return nodemailer.createTransport({
				host: 'smtp.ethereal.email',
				port: 587,
				secure: false,
				requireTLS: true,
				auth: { user: account.user, pass: account.pass },
			});
		})();
	}
	return transporterPromise;
}

const isProduction = () => process.env.NODE_ENV === 'production';
const hasHttpsProvider = () => Boolean(process.env.RESEND_API_KEY || process.env.BREVO_API_KEY);
const hasSmtpCredentials = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function htmlMessage(body) {
	return `<div style="background:#0b0e14;color:#f4f4f5;padding:28px;font:15px Arial"><h2 style="color:#facc15">BAYHASH</h2><p>${body}</p><small style="color:#9ca3af">Automated account notification. Verify asset, amount, and network details before taking action.</small></div>`;
}

function mailFrom() {
	const from = String(process.env.MAIL_FROM || '').replace(/[\r\n]+/g, ' ').trim();
	if (!from) throw new Error('MAIL_FROM is required for HTTPS email providers.');
	return from;
}

function brevoSender() {
	const from = mailFrom().replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
	const match = from.match(/^(.*?)\s*<\s*([^<>]+?)\s*>$/);
	const name = (match?.[1] || 'BAYHASH').trim().replace(/^['"]|['"]$/g, '') || 'BAYHASH';
	const email = (match?.[2] || from).trim();
	if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)) {
		throw new Error('MAIL_FROM must contain a valid sender email address for Brevo.');
	}
	return { name, email };
}

async function providerResponse(response, provider) {
	const payload = await response.json().catch(() => ({}));
	if (!response.ok) {
		const detail = payload.message || payload.error || `HTTP ${response.status}`;
		throw new Error(`${provider} email API failed: ${detail}`);
	}
	return payload;
}

async function sendViaHttpsProvider(to, subject, html) {
	const sender = mailFrom();
	if (process.env.RESEND_API_KEY) {
		const response = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ from: sender, to: [to], subject, html }),
			signal: AbortSignal.timeout(15000),
		});
		const payload = await providerResponse(response, 'Resend');
		console.info('Email accepted by Resend:', { subject, id: payload.id || 'accepted' });
		return payload;
	}

	if (process.env.BREVO_API_KEY) {
		const response = await fetch('https://api.brevo.com/v3/smtp/email', {
			method: 'POST',
			headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
			body: JSON.stringify({ sender: brevoSender(), to: [{ email: to }], subject, htmlContent: html }),
			signal: AbortSignal.timeout(15000),
		});
		const payload = await providerResponse(response, 'Brevo');
		console.info('Email accepted by Brevo:', { subject, messageId: payload.messageId || 'accepted' });
		return payload;
	}

	throw new Error('No HTTPS email provider is configured. Set RESEND_API_KEY or BREVO_API_KEY.');
}

async function sendViaSmtp(to, subject, html) {
	const mailer = await transport();
	const info = await mailer.sendMail({
		from: process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || 'BAYHASH <demo@bayhash.local>',
		to,
		subject,
		html,
	});
	console.info('Email accepted by SMTP server:', { subject, messageId: info.messageId, acceptedCount: info.accepted?.length || 0 });
	const preview = nodemailer.getTestMessageUrl(info);
	if (preview) console.info('Email preview:', preview);
	return info;
}

export async function sendEmail(to, subject, body) {
	if (!to) throw new Error(`Cannot send "${subject}": recipient address is missing.`);
	const html = htmlMessage(body);
	const smtpConfigured = Boolean(process.env.SMTP_HOST);
	const smtpCredentialsConfigured = hasSmtpCredentials();
	const httpsProviderConfigured = hasHttpsProvider();

	if (isProduction() && !httpsProviderConfigured && !smtpCredentialsConfigured) {
		throw new Error('Production email is not configured. Set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY/BREVO_API_KEY and MAIL_FROM in Render.');
	}

	const shouldTrySmtp = smtpConfigured && (!isProduction() || smtpCredentialsConfigured);
	if (shouldTrySmtp) {
		try {
			return await sendViaSmtp(to, subject, html);
		} catch (smtpError) {
			if (!httpsProviderConfigured) {
				console.error('SMTP email delivery failed:', { code: smtpError.code || 'SMTP_ERROR', message: smtpError.message });
				throw smtpError;
			}
			console.warn('SMTP email delivery failed; trying HTTPS provider fallback:', { code: smtpError.code || 'SMTP_ERROR', message: smtpError.message });
		}
	}

	if (httpsProviderConfigured) {
		try {
			return await sendViaHttpsProvider(to, subject, html);
		} catch (providerError) {
			console.error('HTTPS email provider delivery failed:', { code: providerError.code || 'EMAIL_API_ERROR', message: providerError.message });
			throw providerError;
		}
	}
	if (isProduction()) {
		throw new Error('No production email provider is configured. Configure SMTP credentials or an HTTPS email provider in Render.');
	}
	return sendViaSmtp(to, subject, html);
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

export const registrationWelcome = (email, name) => sendEmail(
	email,
	'Welcome to BAYHASH',
	`Hello ${escapeHtml(name)}, your account has been created successfully.`,
);

export const passwordResetEmail = (email, resetUrl) => sendEmail(
	email,
	'Reset your BAYHASH password',
	`We received a request to reset your password. <a href="${escapeHtml(resetUrl)}" style="color:#facc15">Reset your password</a>. This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this message.`,
);

export const passwordResetConfirmation = (email) => sendEmail(
	email,
	'Your BAYHASH password was changed',
	'Your account password was successfully changed. If you did not make this change, contact support immediately.',
);

export const loginAlert = (email, details = {}) => {
	const loginTime = details.loginTime || new Date().toISOString();
	const ipAddress = details.ipAddress || 'Unknown';
	return sendEmail(email, 'BAYHASH sign-in alert', `A new sign-in was recorded for your account.<br><b>Login time:</b> ${escapeHtml(loginTime)}<br><b>IP address:</b> ${escapeHtml(ipAddress)}`);
};

export const walletFunded = (email, amount, currency) => sendEmail(email, 'Wallet balance credited', `${escapeHtml(amount)} ${escapeHtml(currency)} has been credited to your BAYHASH wallet following deposit approval.`);
export const depositUnderReview = (email, amount, currency, txHash) => sendEmail(email, 'Deposit received for review', `Your deposit request for ${escapeHtml(amount)} ${escapeHtml(currency)} has been submitted and is awaiting review.<br><b>Transaction hash:</b> ${escapeHtml(txHash)}`);
export const depositApproved = walletFunded;
export const depositRejected = (email, amount, currency) => sendEmail(email, 'Deposit request not approved', `Your deposit request for ${escapeHtml(amount)} ${escapeHtml(currency)} could not be approved. No wallet balance was credited. Please contact support if you believe this is an error.`);
export const investmentStarted = (email, amount, currency) => sendEmail(email, 'Demo investment started', `${escapeHtml(amount)} ${escapeHtml(currency)} was allocated to a simulated investment plan.`);
export const withdrawalRequested = (email, amount, currency) => sendEmail(email, 'Withdrawal request received', `Your request to withdraw ${escapeHtml(amount)} ${escapeHtml(currency)} has been received and is awaiting administrator review.`);
export const withdrawalApproved = (email, amount, currency, address) => sendEmail(
	email,
	'Withdrawal request approved',
	`Your withdrawal request for ${escapeHtml(amount)} ${escapeHtml(currency)} to ${escapeHtml(address || 'the submitted destination')} was approved and marked completed in your account records. This action does not itself broadcast a blockchain payment.`,
);
export const withdrawalRejected = (email, amount, currency, address, reason = '') => sendEmail(
	email,
	'Withdrawal request declined',
	`Your withdrawal request for ${escapeHtml(amount)} ${escapeHtml(currency)} to ${escapeHtml(address || 'the submitted destination')} was declined. The reserved amount has been returned to your available balance.${reason ? `<br><b>Reason:</b> ${escapeHtml(reason)}` : ''}`,
);

export async function verifyEmailTransport() {
	if (hasHttpsProvider() && (isProduction() || !process.env.SMTP_HOST)) {
		if (!process.env.MAIL_FROM) throw new Error('Set MAIL_FROM to verify the configured HTTPS email provider.');
		return true;
	}
	const mailer = await transport();
	return mailer.verify();
}
