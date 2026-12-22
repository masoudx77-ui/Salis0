import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSTTProvider } from '../server/lib/ai/index.ts';
import { BazaarIabStubProvider } from '../server/lib/payments/bazaarIabStub.ts';
import { ZarinPalSandboxProvider } from '../server/lib/payments/zarinpalSandbox.ts';

describe('AI STT adapter factory', () => {
  it('returns swappable cloud STT adapters by provider name', () => {
    assert.equal(createSTTProvider('gemini_audio').id, 'gemini_audio');
    assert.equal(createSTTProvider('groq_whisper').id, 'groq_whisper');
  });
});

describe('Payment providers', () => {
  it('returns Bazaar IAB stub notice for web preview', async () => {
    const bazaar = new BazaarIabStubProvider();
    const res = await bazaar.requestPayment({
      userId: 'u1',
      email: 'test@example.com',
      plan: 'pro_monthly',
      amountToman: 290000,
      description: 'Test',
      callbackUrl: 'http://localhost:3000/pricing',
    });
    assert.equal(res.mode, 'bazaar_iab_stub');
    const verified = await bazaar.verifyPayment({
      authority: res.authority,
      amountToman: 290000,
      status: 'OK',
    });
    assert.equal(verified.verified, false);
  });

  it('handles ZarinPal local sandbox request and OK/NOK callback verification', async () => {
    const zp = new ZarinPalSandboxProvider();
    const req = await zp.requestPayment({
      userId: 'u1',
      email: 'test@example.com',
      plan: 'pro_monthly',
      amountToman: 290000,
      description: 'Monthly plan',
      callbackUrl: 'http://localhost:3000/pricing',
    });
    assert.ok(req.authority.startsWith('ZP-SBX-'));

    const okRes = await zp.verifyPayment({
      authority: req.authority,
      amountToman: 290000,
      status: 'OK',
    });
    assert.equal(okRes.verified, true);
    assert.ok(okRes.refId);

    const cancelRes = await zp.verifyPayment({
      authority: req.authority,
      amountToman: 290000,
      status: 'NOK',
    });
    assert.equal(cancelRes.verified, false);
  });
});
