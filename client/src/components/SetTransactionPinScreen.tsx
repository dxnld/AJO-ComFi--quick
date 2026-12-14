import React, { useState } from 'react';
import { Check, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiCall } from '../api';
import { User } from '../types';

export const SetTransactionPinScreen: React.FC<{
  isModal?: boolean;
  onSuccess: (updatedUser: User) => Promise<void> | void;
  onDismiss?: () => void;
  onLogout?: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ isModal = false, onSuccess, onDismiss, onLogout, onNotify }) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      return onNotify('Transaction PIN must be exactly 4 digits', true);
    }
    if (pin !== confirmPin) {
      return onNotify('Transaction PINs do not match', true);
    }
    setBusy(true);
    try {
      const res = await apiCall<{ ok: boolean; user: User }>(
        '/auth/set-transaction-pin',
        {
          method: 'POST',
          body: JSON.stringify({ pin }),
        },
      );
      setPin('');
      setConfirmPin('');
      onNotify('4-digit transaction PIN set');
      await onSuccess(res.user);
    } catch (err: any) {
      onNotify(err?.message || 'Could not save transaction PIN', true);
    } finally {
      setBusy(false);
    }
  };

  const card = (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md surface-card rounded-3xl p-6 space-y-5 border border-[var(--c-border)] shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-[var(--c-accent)]/15 text-[var(--c-lilac)] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight">
            Set transaction PIN
          </h2>
          <p className="text-xs text-[var(--c-muted)] mt-1 leading-relaxed">
            Your login PIN is 6 digits. Set a separate{' '}
            <strong className="text-[var(--c-text)]">4-digit transaction PIN</strong>{' '}
            before any transfer, Ajo payment, loan, or withdrawal can pass.
          </p>
        </div>
      </div>

      <div className="space-y-3.5">
        <div>
          <label
            htmlFor="set-tx-pin-input"
            className="block text-xs font-medium text-[var(--c-muted)] mb-1.5"
          >
            4-digit transaction PIN
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[var(--c-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="set-tx-pin-input"
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={4}
              required
              autoFocus
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
              }
              placeholder="4 digits"
              className="w-full min-h-[48px] rounded-xl surface-muted pl-10 pr-11 text-sm num tracking-[0.28em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
            />
            <button
              type="button"
              onClick={() => setShowPin((s) => !s)}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-[var(--c-muted)]"
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
            >
              {showPin ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="confirm-tx-pin-input"
            className="block text-xs font-medium text-[var(--c-muted)] mb-1.5"
          >
            Confirm 4-digit transaction PIN
          </label>
          <input
            id="confirm-tx-pin-input"
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            maxLength={4}
            required
            value={confirmPin}
            onChange={(e) =>
              setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))
            }
            placeholder="4 digits"
            className="w-full min-h-[48px] rounded-xl surface-muted px-3.5 text-sm num tracking-[0.28em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={busy || pin.length !== 4 || confirmPin.length !== 4}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Check className="w-4 h-4" />
        {busy ? 'Saving...' : 'Save transaction PIN'}
      </button>

      {(onDismiss || onLogout) && (
        <div className="flex items-center justify-between text-xs text-[var(--c-muted)] pt-1">
          {onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              className="hover:text-[var(--c-text)] font-medium"
            >
              Set later (transactions blocked)
            </button>
          ) : (
            <span />
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="text-[var(--c-lilac)] hover:underline font-semibold"
            >
              Log out
            </button>
          )}
        </div>
      )}
    </form>
  );

  if (!isModal) {
    return <div className="max-w-lg mx-auto py-4 flex justify-center">{card}</div>;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Set transaction PIN"
    >
      {card}
    </div>
  );
};
