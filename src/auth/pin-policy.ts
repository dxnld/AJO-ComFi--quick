export const LOGIN_PIN_LENGTH = 6;
export const TRANSACTION_PIN_LENGTH = 4;

export function isValidLoginPin(pin: string): boolean {
  return /^\d{6}$/.test((pin || '').trim());
}

export function isValidTransactionPin(pin: string): boolean {
  return /^\d{4}$/.test((pin || '').trim());
}

export interface TransactionPinAuthInput {
  pin: string;
  transactionPinHash: string | null | undefined;
  txPinFails: number;
  txPinLockedUntil: Date | string | null | undefined;
  now?: Date;
}

export type TransactionPinValidationError =
  | 'INVALID_FORMAT'
  | 'NOT_SET'
  | 'LOCKED';

export function precheckTransactionPinInput(
  input: TransactionPinAuthInput,
): { ok: true; cleanPin: string } | { ok: false; code: TransactionPinValidationError; message: string } {
  const cleanPin = typeof input.pin === 'string' ? input.pin.trim() : '';
  if (!isValidTransactionPin(cleanPin)) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'A 4-digit transaction PIN is required',
    };
  }

  if (!input.transactionPinHash) {
    return {
      ok: false,
      code: 'NOT_SET',
      message: 'Set your 4-digit transaction PIN before making transactions.',
    };
  }

  const now = input.now || new Date();
  if (input.txPinLockedUntil && new Date(input.txPinLockedUntil) > now) {
    return {
      ok: false,
      code: 'LOCKED',
      message: 'Too many wrong transaction PIN attempts. Try again in 15 minutes.',
    };
  }

  return { ok: true, cleanPin };
}
