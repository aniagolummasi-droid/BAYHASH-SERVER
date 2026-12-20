import mongoose from 'mongoose';

const schema = new mongoose.Schema({
	name: { type: String, required: true, trim: true },
	email: { type: String, required: true, unique: true, lowercase: true, trim: true },
	passwordHash: { type: String, required: true },
	role: { type: String, enum: ['USER', 'ADMIN'], default: 'USER' },
	isActive: { type: Boolean, default: true },
	referralCode: { type: String, unique: true },
	referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
	passwordResetTokenHash: { type: String, default: undefined },
	passwordResetExpiresAt: { type: Date, default: undefined },
	tokenVersion: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.model('User', schema);
