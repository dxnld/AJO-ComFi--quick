import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  isValidLoginPin,
  isValidTransactionPin,
  precheckTransactionPinInput,
} from './pin-policy';
import { AuthService } from '../auth.service';
import { PinGuard } from '../pin.guard';
import { createInMemoryPrisma } from '../prisma.in-memory';

function makeExecutionContext(userId: string, pin: string) {
  const req = { user: { sub: userId }, body: { pin } };
  return {
    req,
    ctx: {
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as any,
  };
}

test('login PIN requires 6 digits while transaction PIN requires 4 digits', () => {
  assert.equal(isValidLoginPin('246810'), true);
  assert.equal(isValidLoginPin('1234'), false);
  assert.equal(isValidTransactionPin('1357'), true);
  assert.equal(isValidTransactionPin('246810'), false);
});

test('precheckTransactionPinInput blocks transactions when transaction PIN is not set', () => {
  const res = precheckTransactionPinInput({
    pin: '1357',
    transactionPinHash: null,
    txPinFails: 0,
    txPinLockedUntil: null,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'NOT_SET');
    assert.match(res.message, /4-digit transaction PIN/i);
  }
});

test('precheckTransactionPinInput rejects 6-digit login PINs for transactions', () => {
  const res = precheckTransactionPinInput({
    pin: '246810',
    transactionPinHash: '$2a$10$hash',
    txPinFails: 0,
    txPinLockedUntil: null,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'INVALID_FORMAT');
  }
});

test('precheckTransactionPinInput enforces 15-minute lockout', () => {
  const future = new Date(Date.now() + 5 * 60 * 1000);
  const res = precheckTransactionPinInput({
    pin: '1357',
    transactionPinHash: '$2a$10$hash',
    txPinFails: 3,
    txPinLockedUntil: future,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'LOCKED');
  }
});

test('AuthService + PinGuard enforce separate 6-digit login PIN and 4-digit transaction PIN lifecycle', async () => {
  const prisma = createInMemoryPrisma();
  const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
  const auth = new AuthService(prisma as any, jwtStub as any);
  const guard = new PinGuard(prisma as any);

  await prisma.otp.create({
    data: {
      phone: 'newmember@example.com',
      code: '123456',
      verified: true,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });

  const reg = await auth.register(
    'newmember@example.com',
    'newmember',
    'New Member',
    '654321',
  );
  assert.equal(reg.user.hasTransactionPin, false);

  // Blocked by PinGuard until 4-digit transaction PIN is set
  await assert.rejects(
    () => guard.canActivate(makeExecutionContext(reg.user.id, '2468').ctx),
    /Set your 4-digit transaction PIN/i,
  );

  // Cannot set a 6-digit PIN as transaction PIN
  await assert.rejects(
    () => auth.setTransactionPin(reg.user.id, '654321'),
    /4 digits/i,
  );

  // Setting a 4-digit transaction PIN marks hasTransactionPin = true
  const setRes = await auth.setTransactionPin(reg.user.id, '2468');
  assert.equal(setRes.user.hasTransactionPin, true);

  // 4-digit transaction PIN cannot be used for login; 6-digit login PIN works
  await assert.rejects(() => auth.login('newmember', '2468'));
  const logged = await auth.login('newmember', '654321');
  assert.equal(logged.user.hasTransactionPin, true);

  // 6-digit login PIN cannot be used for transactions
  await assert.rejects(
    () => guard.canActivate(makeExecutionContext(reg.user.id, '654321').ctx),
    /4-digit transaction PIN/i,
  );

  // Valid 4-digit transaction PIN passes PinGuard and scrubs body.pin
  const okAttempt = makeExecutionContext(reg.user.id, '2468');
  assert.equal(await guard.canActivate(okAttempt.ctx), true);
  assert.equal('pin' in okAttempt.req.body, false);

  // Changing transaction PIN requires old 4-digit PIN and updates it
  await auth.changeTransactionPin(reg.user.id, '2468', '9753');
  await assert.rejects(() =>
    guard.canActivate(makeExecutionContext(reg.user.id, '2468').ctx),
  );
  assert.equal(
    await guard.canActivate(makeExecutionContext(reg.user.id, '9753').ctx),
    true,
  );

  // Resetting transaction PIN uses the 6-digit login PIN
  await assert.rejects(
    () => auth.resetTransactionPin(reg.user.id, '000000', '4321'),
    /incorrect/i,
  );
  const resetRes = await auth.resetTransactionPin(
    reg.user.id,
    '654321',
    '4321',
  );
  assert.equal(resetRes.user.hasTransactionPin, true);
  assert.equal(
    await guard.canActivate(makeExecutionContext(reg.user.id, '4321').ctx),
    true,
  );
});
