import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDB } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import walletRoutes from './routes/walletRoutes.js';
import investmentRoutes from './routes/investmentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import { runPayoutCycle, startPayoutWorker } from './workers/payoutWorker.js';
import { isAuthorizedCronRequest } from './utils/cronAuth.js';
import InvestmentPlan from './models/InvestmentPlan.js';
import { ensureAdmin, seedPlatformWallets } from './seed/seedDefaults.js';

const app = express();
const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1));
app.set('view engine', 'ejs');
app.set('views', path.join(currentDirectory, 'views'));
const configuredOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = new Set([
  ...configuredOrigins,
  'https://bayhash.vercel.app',
  'http://localhost:5173',
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed'));
  },
}));
app.use(express.json({ limit: '1mb' }));

let initializationPromise;

async function initializeApplication() {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await connectDB();
      if (process.env.VERCEL !== '1') {
        await seedPlans();
        await seedPlatformWallets();
        await ensureAdmin();
      }
    })().catch((error) => {
      initializationPromise = undefined;
      throw error;
    });
  }
  return initializationPromise;
}

app.get('/api/cron/payouts', async (req, res, next) => {
  if (!process.env.CRON_SECRET) {
    return res.status(503).json({ message: 'Payout cron is not configured.' });
  }
  if (!isAuthorizedCronRequest(req)) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  try {
    await initializeApplication();
    res.json({ ok: true, ...(await runPayoutCycle()) });
  } catch (error) {
    next(error);
  }
});

app.use((req, res, next) => {
  initializeApplication().then(() => next()).catch(next);
});

app.get('/api/health', (req, res) => res.json({ ok: true, mode: 'simulation' }));
app.get(['/admin', '/admin/dashboard'], (req, res) => res.render('admin'));
app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/investments', investmentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/agent', agentRoutes);
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ message: 'Server error' });
});

async function seedPlans() {
  const plans = [
    ['Starter', 50, 499, 2, 24, 24],
    ['Silver', 500, 4999, 3, 72, 24],
    ['Gold', 5000, 24999, 5, 168, 24],
    ['VIP', 25000, 100000, 8, 336, 24],
  ];
  for (const [name, minAmount, maxAmount, roiPercent, durationHours, payoutIntervalHours] of plans) {
    await InvestmentPlan.updateOne(
      { name },
      { $set: { name, minAmount, maxAmount, roiPercent, durationHours, payoutIntervalHours, isActive: true } },
      { upsert: true },
    );
  }
  console.log('Investment plans ready: Starter, Silver, Gold, VIP');
}

export default app;

if (process.env.VERCEL !== '1') {
  const port = process.env.PORT || 4000;
  initializeApplication()
    .then(() => {
      app.listen(port, () => console.log(`BAYHASH API listening on ${port}`));
      startPayoutWorker();
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
