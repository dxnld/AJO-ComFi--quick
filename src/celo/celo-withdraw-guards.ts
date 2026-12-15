import { ethers } from 'ethers';

export function hasValidTreasuryKey(rawKey?: string | null): boolean {
  const key = (rawKey || '').trim();
  if (!key) return false;
  try {
    new ethers.Wallet(key);
    return true;
  } catch {
    return false;
  }
}

export function evaluateCeloTreasuryReadiness(opts: {
  treasuryKey?: string | null;
  toAddress: string;
  amount: number;
  minWithdraw: number;
  maxWithdraw: number;
}): { ok: true } | { ok: false; message: string } {
  if (!ethers.isAddress(opts.toAddress)) {
    return { ok: false, message: 'Invalid Celo (0x) wallet address' };
  }
  if (
    !Number.isFinite(opts.amount) ||
    opts.amount < opts.minWithdraw ||
    opts.amount > opts.maxWithdraw
  ) {
    return {
      ok: false,
      message: `Celo withdrawal must be between ₦${opts.minWithdraw.toLocaleString('en-NG')} and ₦${opts.maxWithdraw.toLocaleString('en-NG')}`,
    };
  }
  const raw = (opts.treasuryKey || '').trim();
  if (!raw) {
    return {
      ok: false,
      message: 'Celo treasury signer is not configured on the server',
    };
  }
  if (!hasValidTreasuryKey(raw)) {
    return {
      ok: false,
      message:
        'Celo payout signer key on the server is invalid or not yet activated. Please try again later or withdraw to your bank account.',
    };
  }
  return { ok: true };
}

export function evaluateCryptoWithdrawReadiness(opts: {
  treasuryKey?: string | null;
  toAddress: string;
  amount: number;
  minCrypto: number;
  maxCrypto: number;
  routeFound: boolean;
  symbol?: string;
}): { ok: true } | { ok: false; message: string } {
  if (!opts.routeFound) {
    return { ok: false, message: 'Unsupported crypto network or token selected' };
  }
  if (!ethers.isAddress(opts.toAddress)) {
    return { ok: false, message: 'Invalid destination wallet (0x) address' };
  }
  const sym = opts.symbol || 'USDC';
  if (
    !Number.isFinite(opts.amount) ||
    opts.amount < opts.minCrypto ||
    opts.amount > opts.maxCrypto
  ) {
    return {
      ok: false,
      message: `Crypto withdrawal must be between ${opts.minCrypto} and ${opts.maxCrypto.toLocaleString('en-US')} ${sym}`,
    };
  }
  const raw = (opts.treasuryKey || '').trim();
  if (!raw) {
    return {
      ok: false,
      message: 'Crypto payout wallet is not configured on the server yet',
    };
  }
  if (!hasValidTreasuryKey(raw)) {
    return {
      ok: false,
      message:
        'Crypto payout wallet key on the server is invalid or not yet activated. Please try again later or withdraw to your bank account.',
    };
  }
  return { ok: true };
}
