import { Router } from 'express';
import { auth, adminOnly } from '../middlewares/auth.js';
import InvestmentPlan from '../models/InvestmentPlan.js';
import PlatformWallet from '../models/PlatformWallet.js';
import Transaction from '../models/Transaction.js';
import User from '../models/User.js';
import { approveDeposit, rejectDeposit } from '../services/depositService.js';
import { resolveWithdrawal } from '../services/withdrawalService.js';
import { withdrawalApproved, withdrawalRejected } from '../services/emailService.js';

const r = Router();
r.use(auth, adminOnly);

r.get('/platform-wallets', async (req, res, next) => {
	try { res.json(await PlatformWallet.find().sort({ currency: 1 })); } catch (error) { next(error); }
});

r.get('/users/count', async (req, res, next) => {
	try { res.json({ registeredUsers: await User.countDocuments({ role: 'USER' }) }); } catch (error) { next(error); }
});

r.get('/users', async (req, res, next) => {
	try {
		const requestedPage = Number.parseInt(req.query.page, 10);
		const requestedLimit = Number.parseInt(req.query.limit, 10);
		const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
		const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 25;
		const filter = { role: 'USER' };
		const [users, total] = await Promise.all([
			User.find(filter)
				.select('_id name email role isActive createdAt')
				.sort({ createdAt: -1, _id: -1 })
				.skip((page - 1) * limit)
				.limit(limit)
				.lean(),
			User.countDocuments(filter),
		]);
		res.json({ users, page, limit, total, totalPages: Math.ceil(total / limit) });
	} catch (error) { next(error); }
});

r.put('/platform-wallets/:currency', async (req, res, next) => {
	try {
		const currency = String(req.params.currency).toUpperCase();
		if (!['USDT', 'BTC', 'ETH'].includes(currency)) return res.status(400).json({ message: 'Unsupported currency' });
		const network = String(req.body.network || '').trim();
		const walletAddress = String(req.body.walletAddress || '').trim();
		const qrNote = String(req.body.qrNote || '').trim();
		if (!network || !walletAddress) return res.status(400).json({ message: 'Network and receiving address are required' });
		const wallet = await PlatformWallet.findOneAndUpdate(
			{ currency },
			{ $set: { network, walletAddress, qrNote, isActive: req.body.isActive !== false } },
			{ new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
		);
		res.json(wallet);
	} catch (error) { next(error); }
});

r.get('/deposits', async (req, res, next) => {
	try {
		res.json(await Transaction.find({ type: 'DEPOSIT', status: 'PENDING' }).populate('userId', 'name email').sort({ createdAt: 1 }));
	} catch (error) { next(error); }
});

r.get('/withdrawals', async (req, res, next) => {
	try {
		res.json(await Transaction.find({ type: 'WITHDRAWAL', status: 'PENDING' }).populate('userId', 'name email').sort({ createdAt: 1 }));
	} catch (error) { next(error); }
});

r.post('/withdrawals/:id/approve', async (req, res, next) => {
	try {
		const transaction = await resolveWithdrawal(req.params.id, { decision: 'APPROVED', adminId: req.user._id });
		withdrawalApproved(transaction.userId?.email, transaction.amount.toString(), transaction.currency, transaction.metadata?.address).catch(console.error);
		res.json({ transaction, message: 'Withdrawal approved and marked completed' });
	} catch (error) {
		if (error.message === 'Pending withdrawal not found') return res.status(404).json({ message: error.message });
		next(error);
	}
});

r.post('/withdrawals/:id/reject', async (req, res, next) => {
	try {
		const reason = String(req.body.reason || '').trim();
		if (reason.length > 500) return res.status(400).json({ message: 'Rejection reason must be 500 characters or fewer' });
		const transaction = await resolveWithdrawal(req.params.id, { decision: 'REJECTED', adminId: req.user._id, reason });
		withdrawalRejected(transaction.userId?.email, transaction.amount.toString(), transaction.currency, transaction.metadata?.address, reason).catch(console.error);
		res.json({ transaction, message: 'Withdrawal rejected and reserved amount returned to the user balance' });
	} catch (error) {
		if (error.message === 'Pending withdrawal not found') return res.status(404).json({ message: error.message });
		next(error);
	}
});

r.post('/deposits/:id/approve', async (req, res, next) => {
	try {
		const transaction = await approveDeposit(req.params.id);
		if (!transaction) return res.status(404).json({ message: 'Pending deposit not found' });
		res.json({ transaction, message: 'Deposit approved and wallet credited' });
	} catch (error) {
		if (error.message === 'Pending deposit not found') return res.status(404).json({ message: error.message });
		next(error);
	}
});

r.post('/deposits/:id/reject', async (req, res, next) => {
	try {
		res.json({ transaction: await rejectDeposit(req.params.id), message: 'Deposit rejected' });
	} catch (error) {
		if (error.message === 'Pending deposit not found') return res.status(404).json({ message: error.message });
		next(error);
	}
});

r.post('/plans', async (req, res, next) => {
	try {
		const { name, minAmount, maxAmount, roiPercent, durationHours, payoutIntervalHours } = req.body;
		if (!name || ![minAmount, maxAmount, roiPercent, durationHours].every((value) => Number.isFinite(Number(value)))) return res.status(400).json({ message: 'Complete all plan fields' });
		res.status(201).json(await InvestmentPlan.create({ name, minAmount, maxAmount, roiPercent, durationHours, payoutIntervalHours }));
	} catch (error) { next(error); }
});

r.patch('/plans/:id', async (req, res, next) => {
	try {
		const plan = await InvestmentPlan.findByIdAndUpdate(req.params.id, { isActive: Boolean(req.body.isActive) }, { new: true });
		if (!plan) return res.status(404).json({ message: 'Plan not found' });
		res.json(plan);
	} catch (error) { next(error); }
});

export default r;
