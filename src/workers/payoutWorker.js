import cron from 'node-cron';
import Decimal from 'decimal.js';
import ActiveInvestment from '../models/ActiveInvestment.js';
import InvestmentPlan from '../models/InvestmentPlan.js';
import Wallet from '../models/Wallet.js';
import Transaction from '../models/Transaction.js';

let activeCycle;

async function processDuePayouts() {
  const now = new Date();
  const dueInvestments = await ActiveInvestment.find({
    status: 'ACTIVE',
    nextPayoutAt: { $lte: now },
  });
  let processed = 0;

  for (const investment of dueInvestments) {
    const plan = await InvestmentPlan.findById(investment.planId);
    if (!plan) continue;

    const principal = new Decimal(investment.principalAmount.toString());
    const payout = principal
      .mul(plan.roiPercent.toString())
      .div(100)
      .mul(plan.payoutIntervalHours)
      .div(plan.durationHours);
    const wallet = await Wallet.findOne({ userId: investment.userId, currency: investment.currency });
    if (!wallet) continue;

    wallet.availableBalance = new Decimal(wallet.availableBalance.toString()).plus(payout).toString();
    await wallet.save();
    investment.totalEarned = new Decimal(investment.totalEarned.toString()).plus(payout).toString();
    await Transaction.create({
      userId: investment.userId,
      type: 'DEMO_ROI_PAYOUT',
      amount: payout.toString(),
      currency: investment.currency,
      status: 'COMPLETED',
      metadata: { investmentId: investment._id, simulated: true },
    });

    if (now >= investment.endsAt) {
      wallet.lockedBalance = new Decimal(wallet.lockedBalance.toString()).minus(principal).toString();
      wallet.availableBalance = new Decimal(wallet.availableBalance.toString()).plus(principal).toString();
      await wallet.save();
      investment.status = 'COMPLETED';
    } else {
      investment.nextPayoutAt = new Date(Math.min(
        now.getTime() + plan.payoutIntervalHours * 60 * 60 * 1000,
        investment.endsAt.getTime(),
      ));
    }

    await investment.save();
    processed += 1;
  }

  return { checked: dueInvestments.length, processed };
}

export function runPayoutCycle() {
  if (!activeCycle) {
    activeCycle = processDuePayouts().finally(() => {
      activeCycle = undefined;
    });
  }
  return activeCycle;
}

export function startPayoutWorker() {
  return cron.schedule('* * * * *', async () => {
    try {
      await runPayoutCycle();
    } catch (error) {
      console.error('Demo payout worker error:', error);
    }
  });
}
