import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import Wallet from '../models/Wallet.js';
import Transaction from '../models/Transaction.js';
import { depositApproved, depositRejected } from './emailService.js';

const supportedCurrencies = ['USDT', 'BTC', 'ETH'];

export async function approveDeposit(transactionId) {
  const session = await mongoose.startSession();
  let approvedTransaction;

  try {
    await session.withTransaction(async () => {
      const transaction = await Transaction.findOneAndUpdate(
        { _id: transactionId, type: 'DEPOSIT', status: 'PENDING' },
        { $set: { status: 'COMPLETED' } },
        { new: true, session },
      );
      if (!transaction) throw new Error('Pending deposit not found');
      if (!supportedCurrencies.includes(transaction.currency)) throw new Error('Unsupported deposit currency');

      const wallet = await Wallet.findOne({ userId: transaction.userId, currency: transaction.currency }).session(session);
      if (!wallet) throw new Error('User wallet not found');
      const newBalance = new Decimal(wallet.availableBalance?.toString() || '0').plus(transaction.amount.toString());
      wallet.availableBalance = mongoose.Types.Decimal128.fromString(newBalance.toString());
      await wallet.save({ session });
      approvedTransaction = transaction;
    });
  } finally {
    await session.endSession();
  }

  if (approvedTransaction) {
    const user = await mongoose.model('User').findById(approvedTransaction.userId).select('email');
    depositApproved(user?.email, approvedTransaction.amount.toString(), approvedTransaction.currency).catch(console.error);
  }
  return approvedTransaction;
}

export async function rejectDeposit(transactionId) {
  const transaction = await Transaction.findOneAndUpdate(
    { _id: transactionId, type: 'DEPOSIT', status: 'PENDING' },
    { $set: { status: 'FAILED' } },
    { new: true },
  );
  if (!transaction) throw new Error('Pending deposit not found');
  const user = await mongoose.model('User').findById(transaction.userId).select('email');
  depositRejected(user?.email, transaction.amount.toString(), transaction.currency).catch(console.error);
  return transaction;
}
