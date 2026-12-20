import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export async function auth(req, res, next) {
	try {
		const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
		if (!token) return res.status(401).json({ message: 'Sign in to continue' });
		const payload = jwt.verify(token, process.env.JWT_SECRET);
		req.user = await User.findById(payload.sub).select('_id name email role isActive referralCode tokenVersion');
		if (!req.user) return res.status(401).json({ message: 'Account not found' });
		if (!req.user.isActive) return res.status(403).json({ message: 'This account is inactive' });
		if ((payload.ver || 0) !== (req.user.tokenVersion || 0)) return res.status(401).json({ message: 'Session expired; please sign in again' });
		req.user.tokenVersion = undefined;
		next();
	} catch {
		return res.status(401).json({ message: 'Invalid or expired session' });
	}
}

export function adminOnly(req, res, next) {
	if (req.user?.role !== 'ADMIN') return res.status(403).json({ message: 'Admin access required' });
	next();
}
