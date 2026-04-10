import { describe, it, expect } from 'vitest';
import { ethers } from 'ethers';

describe('Wallet Signature Verification', () => {
  it('should verify a valid wallet signature', async () => {
    const wallet = ethers.Wallet.createRandom();
    const message = 'Sign in to Web3Social\n\nNonce: abc123\nIssued at: 2024-01-01T00:00:00Z\n\nThis request will expire in 5 minutes.';

    const signature = await wallet.signMessage(message);
    const recoveredAddress = ethers.verifyMessage(message, signature);

    expect(recoveredAddress.toLowerCase()).toBe(wallet.address.toLowerCase());
  });

  it('should fail verification with wrong message', async () => {
    const wallet = ethers.Wallet.createRandom();
    const message = 'Original message';
    const wrongMessage = 'Wrong message';

    const signature = await wallet.signMessage(message);
    const recoveredAddress = ethers.verifyMessage(wrongMessage, signature);

    expect(recoveredAddress.toLowerCase()).not.toBe(wallet.address.toLowerCase());
  });

  it('should fail verification with tampered signature', () => {
    const message = 'Test message';
    const badSignature = '0x' + '00'.repeat(65);

    expect(() => ethers.verifyMessage(message, badSignature)).toThrow();
  });

  it('should recover different addresses for different wallets', async () => {
    const wallet1 = ethers.Wallet.createRandom();
    const wallet2 = ethers.Wallet.createRandom();
    const message = 'Same message';

    const sig1 = await wallet1.signMessage(message);
    const sig2 = await wallet2.signMessage(message);

    const recovered1 = ethers.verifyMessage(message, sig1);
    const recovered2 = ethers.verifyMessage(message, sig2);

    expect(recovered1.toLowerCase()).not.toBe(recovered2.toLowerCase());
  });
});
