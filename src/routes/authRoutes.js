import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import User from '../models/User.js';
import Wallet from '../models/Wallet.js';
import { auth } from '../middlewares/auth.js';
import { loginAlert, passwordResetConfirmation, passwordResetEmail, registrationWelcome } from '../services/emailService.js';

const router = Router();
const passwordRecoveryLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	message: { message: 'Too many password recovery attempts. Please wait and try again.' },
});
const userPayload = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role, isActive: user.isActive, referralCode: user.referralCode });

router.post('/register', async (req, res, next) => {
	try {
		const { name, email, password, referralCode } = req.body;
		if (!name || !email || !password || password.length < 8) return res.status(400).json({ message: 'Name, valid email and password (8+ characters) are required' });
		const normalizedEmail = String(email).toLowerCase().trim();
		if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ message: 'Email is already registered' });
		const referrer = referralCode ? await User.findOne({ referralCode }) : null;
		const user = await User.create({ name, email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12), referralCode: Math.random().toString(36).slice(2, 10).toUpperCase(), referredBy: referrer?._id || null });
		await Wallet.insertMany(['USDT', 'BTC', 'ETH'].map((currency) => ({ userId: user._id, currency, availableBalance: '0', lockedBalance: '0' })), { ordered: true });
		const token = jwt.sign({ sub: user._id, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
		registrationWelcome(user.email, user.name).catch((error) => console.error('Registration email failed:', error.message));
		res.status(201).json({ token, user: userPayload(user) });
	} catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
	try {
		const user = await User.findOne({ email: String(req.body.email || '').toLowerCase().trim() });
		if (!user || !(await bcrypt.compare(req.body.password || '', user.passwordHash))) return res.status(401).json({ message: 'Email or password is incorrect' });
		if (!user.isActive) return res.status(403).json({ message: 'This account is inactive' });
		const token = jwt.sign({ sub: user._id, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
		const forwarded = req.headers['x-forwarded-for'];
		const ipAddress = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || req.ip || req.socket?.remoteAddress || 'Unknown').split(',')[0].trim();
		loginAlert(user.email, { loginTime: new Date().toISOString(), ipAddress }).catch(console.error);
		res.json({ token, user: userPayload(user) });
	} catch (error) { next(error); }
});

router.post('/forgot-password', passwordRecoveryLimiter, async (req, res, next) => {
	try {
		const email = String(req.body.email || '').trim().toLowerCase();
		const user = email ? await User.findOne({ email, isActive: true }) : null;
		if (user) {
			const rawToken = randomBytes(32).toString('hex');
			user.passwordResetTokenHash = createHash('sha256').update(rawToken).digest('hex');
			user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
			await user.save();
			const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, '');
			const resetUrl = `${clientOrigin}/reset-password?token=${rawToken}`;
			passwordResetEmail(user.email, resetUrl).catch((error) => console.error('Password reset email failed:', error.message));
		}
		res.json({ message: 'If an active account exists for that email, a password reset link will be sent.' });
	} catch (error) { next(error); }
});

router.post('/reset-password', passwordRecoveryLimiter, async (req, res, next) => {
	try {
		const token = String(req.body.token || '');
		const password = String(req.body.password || '');
		if (!/^[a-f0-9]{64}$/i.test(token) || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
			return res.status(400).json({ message: 'A valid reset link and a password of at least 8 characters are required.' });
		}

		const tokenHash = createHash('sha256').update(token).digest('hex');
		const user = await User.findOne({
			passwordResetTokenHash: tokenHash,
			passwordResetExpiresAt: { $gt: new Date() },
			isActive: true,
		});
		if (!user) return res.status(400).json({ message: 'This password reset link is invalid or expired. Request a new one.' });

		user.passwordHash = await bcrypt.hash(password, 12);
		user.passwordResetTokenHash = undefined;
		user.passwordResetExpiresAt = undefined;
		user.tokenVersion = (user.tokenVersion || 0) + 1;
		await user.save();
		passwordResetConfirmation(user.email).catch((error) => console.error('Password reset confirmation email failed:', error.message));
		res.json({ message: 'Password changed successfully. You can now sign in.' });
	} catch (error) { next(error); }
});

router.get('/me', auth, (req, res) => res.json({ user: req.user }));
export default router;
