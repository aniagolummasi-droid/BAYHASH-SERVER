import mongoose from 'mongoose';

const schema = new mongoose.Schema({
	userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
	type: { type: String, required: true },
	amount: { type: mongoose.Schema.Types.Decimal128, required: true },
	currency: { type: String, enum: ['USDT', 'BTC', 'ETH'], required: true },
	txHash: { type: String, trim: true },
	proofNote: { type: String, trim: true },
	status: { type: String, enum: ['PENDING', 'COMPLETED', 'REJECTED', 'FAILED'], default: 'COMPLETED' },
	metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

export default mongoose.model('Transaction', schema);
