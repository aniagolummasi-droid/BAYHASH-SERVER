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
					tls: {
						minVersion: 'TLSv1.2',
						servername: process.env.SMTP_HOST,
						...(process.env.NODE_ENV !== 'production' ? { rejectUnauthorized: false } : {}),
					},
				});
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

export async function sendEmail(to, subject, body) {
	if (!to) return;
	const mailer = await transport();
	const info = await mailer.sendMail({
		from: process.env.SMTP_FROM || process.env.SMTP_USER || 'BAYHASH <demo@bayhash.local>',
		to,
		subject,
		html: `<div style="background:#0b0e14;color:#f4f4f5;padding:28px;font:15px Arial"><h2 style="color:#facc15">BAYHASH</h2><p>${body}</p><small style="color:#9ca3af">Automated account notification. Verify asset, amount, and network details before taking action.</small></div>`,
	});
	console.log('Email accepted by SMTP server:', { subject, messageId: info.messageId, acceptedCount: info.accepted?.length || 0 });
	const preview = nodemailer.getTestMessageUrl(info);
	if (preview) console.log('Email preview:', preview);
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
	const mailer = await transport();
	return mailer.verify();
}
