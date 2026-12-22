import { PRICING_PLANS, type PaidPlanId } from '../../../shared/constants.ts';
import { config } from '../../config.ts';
import { db } from '../../db.ts';

export class AdminManualAdapter {
  readonly id = 'admin_manual' as const;

  canActivate(userRole: string): boolean {
    return config.nodeEnv !== 'production' || userRole === 'admin';
  }

  activate(userId: string, planId: PaidPlanId) {
    const plan = PRICING_PLANS.find((p) => p.id === planId);
    if (!plan || plan.id === 'free') {
      throw new Error('طرح انتخابی معتبر نیست.');
    }
    const subscription = db.activateManualSubscription(userId, planId, plan.durationDays);
    return { plan, subscription };
  }
}
