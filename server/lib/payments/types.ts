import type { PlanId } from '../../../shared/constants.ts';

export interface PaymentRequestInput {
  userId: string;
  email: string;
  plan: PlanId;
  amountToman: number;
  description: string;
  callbackUrl: string;
}

export interface PaymentRequestResult {
  authority: string;
  paymentUrl: string;
  mode:
    | 'zarinpal_sandbox_live'
    | 'zarinpal_sandbox_local'
    | 'bazaar_iab_stub'
    | 'myket_iab_stub';
  messageFa?: string;
}

export interface PaymentVerifyInput {
  authority: string;
  amountToman: number;
  status: 'OK' | 'NOK';
  productId?: string;
  expectedDeveloperPayload?: string;
}

export interface PaymentVerifyResult {
  verified: boolean;
  refId: string | null;
  messageFa: string;
  consumptionState?: number;
  developerPayload?: string | null;
}

export interface PaymentProvider {
  readonly id: 'zarinpal_sandbox' | 'bazaar_iab' | 'myket_iab';
  requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult>;
  verifyPayment(input: PaymentVerifyInput): Promise<PaymentVerifyResult>;
}
