import bcrypt from 'bcryptjs';
import PlatformWallet from '../models/PlatformWallet.js';
import User from '../models/User.js';
import Wallet from '../models/Wallet.js';

export async function seedPlatformWallets() {
  const defaults = [
    { currency: 'USDT', network: 'TRC20' },
    { currency: 'BTC', network: 'Bitcoin' },
    { currency: 'ETH', network: 'ERC20' },
  ];
  for (const wallet of defaults) {
    await PlatformWallet.updateOne(
      { currency: wallet.currency },
      { $setOnInsert: { ...wallet, walletAddress: '', qrNote: '', isActive: true } },
      { upsert: true },
    );
  }
  console.log('Platform receiving wallet placeholders ready');
}

export async function ensureAdmin() {
  const email = String(process.env.ADMIN_EMAIL || 'admin@bayhash.com').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin123!';
  let admin = await User.findOne({ role: 'ADMIN' });

  if (!admin) {
    admin = await User.findOne({ email });
    if (admin) {
      admin.role = 'ADMIN';
      await admin.save();
    } else {
      admin = await User.create({
        name: 'BAYHASH Admin',
        email,
        passwordHash: await bcrypt.hash(password, 12),
        role: 'ADMIN',
        referralCode: 'BAYADMIN',
      });
    }
  }

  for (const currency of ['USDT', 'BTC', 'ETH']) {
    await Wallet.updateOne(
      { userId: admin._id, currency },
      { $setOnInsert: { userId: admin._id, currency, availableBalance: '0', lockedBalance: '0' } },
      { upsert: true },
    );
  }
  console.log(`Admin account available: ${admin.email}`);
}
