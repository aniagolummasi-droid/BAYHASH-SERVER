import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import Transaction from '../models/Transaction.js';
import Wallet from '../models/Wallet.js';

const decimal = (value) => new Decimal(value?.toString?.() || value || '0');

export async function resolveWithdrawal(transactionId, { decision, adminId, reason = '' }) {
	if (!['APPROVED', 'REJECTED'].includes(decision)) throw new Error('Invalid withdrawal decision');

	const session = await mongoose.startSession();
	let resolvedId;

	try {
		await session.withTransaction(async () => {
			const transaction = await Transaction.findOne({
				_id: transactionId,
				type: 'WITHDRAWAL',
				status: 'PENDING',
			}).session(session);
			if (!transaction) throw new Error('Pending withdrawal not found');

			const wallet = await Wallet.findOne({
				userId: transaction.userId,
				currency: transaction.currency,
			}).session(session);
			if (!wallet) throw new Error('User wallet not found');

			const amount = decimal(transaction.amount);
			if (!amount.isFinite() || amount.lte(0)) throw new Error('Withdrawal amount is invalid');

			const metadata = { ...(transaction.metadata || {}) };
			const wasLocked = metadata.balanceLocked === true;
			const wasReserved = metadata.balanceReserved !== false;
			const available = decimal(wallet.availableBalance);
			const locked = decimal(wallet.lockedBalance);

			if (wasLocked) {
				if (locked.lt(amount)) throw new Error('Locked withdrawal balance is insufficient');
				wallet.lockedBalance = mongoose.Types.Decimal128.fromString(locked.minus(amount).toString());
				if (decision === 'REJECTED') {
					wallet.availableBalance = mongoose.Types.Decimal128.fromString(available.plus(amount).toString());
				}
			} else if (wasReserved) {
				// Current and legacy requests already deducted the amount from available balance.
				if (decision === 'REJECTED') {
					wallet.availableBalance = mongoose.Types.Decimal128.fromString(available.plus(amount).toString());
				}
			} else if (decision === 'APPROVED') {
				if (available.lt(amount)) throw new Error('Available wallet balance is insufficient');
				wallet.availableBalance = mongoose.Types.Decimal128.fromString(available.minus(amount).toString());
			}

			const reviewedAt = new Date();
			transaction.status = decision === 'APPROVED' ? 'COMPLETED' : 'REJECTED';
			transaction.metadata = {
				...metadata,
				balanceReserved: false,
				balanceLocked: false,
				reviewDecision: decision,
				reviewedAt,
				reviewedBy: String(adminId),
				...(decision === 'REJECTED' ? { rejectionReason: reason } : {}),
			};

			await wallet.save({ session });
			await transaction.save({ session });
			resolvedId = transaction._id;
		});
	} finally {
		await session.endSession();
	}

	return Transaction.findById(resolvedId).populate('userId', 'name email');
}