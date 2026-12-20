import { Router } from 'express';
import { auth, adminOnly } from '../middlewares/auth.js';
import Wallet from '../models/Wallet.js';
import Transaction from '../models/Transaction.js';
import PlatformWallet from '../models/PlatformWallet.js';
import { fundWalletTest, requestWithdrawal } from '../services/investmentService.js';
import { depositUnderReview, withdrawalApproved, withdrawalRejected } from '../services/emailService.js';
import { resolveWithdrawal } from '../services/withdrawalService.js';
import Decimal from 'decimal.js';

const r = Router();
r.use(auth);

r.get('/', async (req, res, next) => {
	try { res.json(await Wallet.find({ userId: req.user._id })); } catch (error) { next(error); }
});

r.get('/history', async (req, res, next) => {
	try { res.json(await Transaction.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100)); } catch (error) { next(error); }
});

r.get('/deposit-addresses', async (req, res, next) => {
	try { res.json(await PlatformWallet.find({ isActive: true }).select('currency network walletAddress qrNote isActive').sort({ currency: 1 })); } catch (error) { next(error); }
});

r.post('/deposit-request', async (req, res, next) => {
	try {
		const currency = String(req.body.currency || '').toUpperCase();
		const amount = new Decimal(req.body.amount || 0);
		const txHash = String(req.body.txHash || '').trim();
		const proofNote = String(req.body.proofNote || '').trim();
		if (!['USDT', 'BTC', 'ETH'].includes(currency) || !amount.isFinite() || amount.lte(0) || amount.gt(100000000)) return res.status(400).json({ message: 'Enter a valid currency and amount' });
		if (txHash.length < 8 || txHash.length > 200) return res.status(400).json({ message: 'Enter a valid transaction hash' });
		if (proofNote.length > 1000) return res.status(400).json({ message: 'Proof note must be 1000 characters or fewer' });
		const platformWallet = await PlatformWallet.findOne({ currency, isActive: true });
		if (!platformWallet?.walletAddress) return res.status(400).json({ message: 'Receiving address is not configured for this currency' });
		const transaction = await Transaction.create({ userId: req.user._id, type: 'DEPOSIT', amount: amount.toString(), currency, txHash, proofNote, status: 'PENDING' });
		depositUnderReview(req.user.email, amount.toString(), currency, txHash).catch(console.error);
		res.status(201).json({ transaction, message: 'Deposit submitted for review' });
	} catch (error) { next(error); }
});

r.post('/fund-test', async (req, res) => {
	try { res.json({ wallet: await fundWalletTest({ ...req.body, userId: req.user._id, email: req.user.email }), message: 'Simulated demo funds added' }); }
	catch (error) { res.status(400).json({ message: error.message }); }
});

r.post('/withdraw', async (req, res) => {
	try { res.status(201).json(await requestWithdrawal({ ...req.body, userId: req.user._id, email: req.user.email })); }
	catch (error) { res.status(400).json({ message: error.message }); }
});

r.get('/admin/withdrawals', adminOnly, async (req, res, next) => {
	try { res.json(await Transaction.find({ type: 'WITHDRAWAL', status: 'PENDING' }).populate('userId', 'name email').sort({ createdAt: 1 })); }
	catch (error) { next(error); }
});

r.patch('/admin/withdrawals/:id', adminOnly, async (req, res, next) => {
	try {
		const decision = req.body.status;
		if (!['APPROVED', 'REJECTED'].includes(decision)) return res.status(400).json({ message: 'Invalid status' });
		const reason = String(req.body.reason || '').trim();
		if (reason.length > 500) return res.status(400).json({ message: 'Rejection reason must be 500 characters or fewer' });
		const transaction = await resolveWithdrawal(req.params.id, { decision, adminId: req.user._id, reason });
		if (decision === 'APPROVED') withdrawalApproved(transaction.userId?.email, transaction.amount.toString(), transaction.currency, transaction.metadata?.address).catch(console.error);
		else withdrawalRejected(transaction.userId?.email, transaction.amount.toString(), transaction.currency, transaction.metadata?.address, reason).catch(console.error);
		res.json(transaction);
	} catch (error) {
		if (error.message === 'Pending withdrawal not found') return res.status(404).json({ message: error.message });
		next(error);
	}
});

export default r;
