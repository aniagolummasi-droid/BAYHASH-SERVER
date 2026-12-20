import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  currency: { type: String, enum: ['USDT', 'BTC', 'ETH'], required: true, unique: true },
  network: { type: String, required: true, trim: true },
  walletAddress: { type: String, default: '', trim: true },
  qrNote: { type: String, default: '', trim: true },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

export default mongoose.model('PlatformWallet', schema);
