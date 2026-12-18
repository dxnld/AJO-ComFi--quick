import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { OtpService } from './otp.service';
import { SlidingWindowLimiter } from './otp-ip-limit.guard';
import { hashOtp, otpMatches } from './otp-security';
import { createInMemoryPrisma } from '../prisma.in-memory';

const EMAIL = 'member@example.com';

function withEnv<T>(env: Record<string, string | undefined>, fn: () => Promise<T>) {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) {
    saved[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  return fn().finally(() => {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
}

const devEnv = {
  NODE_ENV: 'test',
  RESEND_API_KEY: undefined,
  TERMII_API_KEY: undefined,
  OTP_SECRET: 'unit-test-secret',
};

test('OTP is stored as a keyed hash, never as the plain code', async () => {
  await withEnv(devEnv, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    const res: any = await svc.sendOtp({ email: EMAIL });
    assert.match(res.demoCode, /^\d{6}$/);

    const row = await prisma.otp.findFirst({ where: { phone: EMAIL } });
    assert.notEqual(row.code, res.demoCode);
    assert.equal(row.code, hashOtp(EMAIL, res.demoCode));
    assert.equal(row.attempts, 0);

    const ok = await svc.verifyOtp({ email: EMAIL }, res.demoCode);
    assert.deepEqual(ok, { verified: true });
  });
});

test('production never returns the code and refuses to fake-send without a provider', async () => {
  await withEnv({ ...devEnv, NODE_ENV: 'production' }, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    await assert.rejects(() => svc.sendOtp({ email: EMAIL }), /temporarily unavailable/i);
    const rows = await prisma.otp.findMany({ where: { phone: EMAIL } });
    assert.equal(rows.length, 0);
  });
});

test('five wrong guesses lock the code, even if the right code is then used', async () => {
  await withEnv(devEnv, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    const { demoCode }: any = await svc.sendOtp({ email: EMAIL });
    const wrong = demoCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => svc.verifyOtp({ email: EMAIL }, wrong), /invalid or expired/i);
    }
    await assert.rejects(() => svc.verifyOtp({ email: EMAIL }, demoCode), /invalid or expired/i);
  });
});

test('expired codes are rejected with the same generic message', async () => {
  await withEnv(devEnv, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    const { demoCode }: any = await svc.sendOtp({ email: EMAIL });
    await prisma.otp.updateMany({
      where: { phone: EMAIL },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await assert.rejects(() => svc.verifyOtp({ email: EMAIL }, demoCode), /invalid or expired/i);
  });
});

test('resend cooldown blocks rapid requests, and a new code invalidates the old one', async () => {
  await withEnv(devEnv, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    const first: any = await svc.sendOtp({ email: EMAIL });

    await assert.rejects(() => svc.sendOtp({ email: EMAIL }), /wait a minute/i);

    // pretend the cooldown has passed
    await prisma.otp.updateMany({
      where: { phone: EMAIL },
      data: { createdAt: new Date(Date.now() - 2 * 60 * 1000) },
    });
    const second: any = await svc.sendOtp({ email: EMAIL });

    if (first.demoCode !== second.demoCode) {
      await assert.rejects(
        () => svc.verifyOtp({ email: EMAIL }, first.demoCode),
        /invalid or expired/i,
      );
    }
    assert.deepEqual(await svc.verifyOtp({ email: EMAIL }, second.demoCode), { verified: true });
  });
});

test('hourly cap stops OTP spam to one recipient', async () => {
  await withEnv(devEnv, async () => {
    const prisma = createInMemoryPrisma();
    const svc = new OtpService(prisma as any);
    for (let i = 0; i < 5; i++) {
      await svc.sendOtp({ email: EMAIL });
      await prisma.otp.updateMany({
        where: { phone: EMAIL },
        data: { createdAt: new Date(Date.now() - (30 + i) * 1000 * 60 + i * 1000) },
      });
    }
    await assert.rejects(() => svc.sendOtp({ email: EMAIL }), /too many/i);
  });
});

test('otpMatches is exact and bound to the recipient', () => {
  process.env.OTP_SECRET = 'unit-test-secret';
  const h = hashOtp(EMAIL, '123456');
  assert.equal(otpMatches(EMAIL, '123456', h), true);
  assert.equal(otpMatches(EMAIL, ' 123456 ', h), true);
  assert.equal(otpMatches(EMAIL, '123457', h), false);
  assert.equal(otpMatches('other@example.com', '123456', h), false);
  assert.equal(otpMatches(EMAIL, '123456', 'not-hex'), false);
});

test('per-IP limiter allows the limit then blocks, and recovers after the window', () => {
  const lim = new SlidingWindowLimiter(3, 1000);
  assert.equal(lim.allow('1.1.1.1', 0), true);
  assert.equal(lim.allow('1.1.1.1', 10), true);
  assert.equal(lim.allow('1.1.1.1', 20), true);
  assert.equal(lim.allow('1.1.1.1', 30), false);
  assert.equal(lim.allow('2.2.2.2', 30), true);
  assert.equal(lim.allow('1.1.1.1', 1500), true);
});
