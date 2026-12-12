import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  AuthService,
  DEMO_USER_EMAIL,
  DEMO_USER_PIN,
  DEMO_USER_USERNAME,
} from '../auth.service';
import { createInMemoryPrisma } from '../prisma.in-memory';

describe('Judge demo login & seeding', () => {
  it('blocks demoLogin() when DEMO_LOGIN_ENABLED is not true', async () => {
    const prev = process.env.DEMO_LOGIN_ENABLED;
    delete process.env.DEMO_LOGIN_ENABLED;
    try {
      const prisma = createInMemoryPrisma();
      const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
      const auth = new AuthService(prisma as any, jwtStub as any);
      await assert.rejects(() => auth.demoLogin(), /disabled/i);
    } finally {
      if (prev === undefined) delete process.env.DEMO_LOGIN_ENABLED;
      else process.env.DEMO_LOGIN_ENABLED = prev;
    }
  });

  it('provisions pre-funded judgedemo user and signs JWT via demoLogin() when enabled', async () => {
    const prev = process.env.DEMO_LOGIN_ENABLED;
    process.env.DEMO_LOGIN_ENABLED = 'true';
    try {
      const prisma = createInMemoryPrisma();
      const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
      const auth = new AuthService(prisma as any, jwtStub as any);

      const res = await auth.demoLogin();
      assert.equal(res.user.username, DEMO_USER_USERNAME);
      assert.equal(res.user.email, DEMO_USER_EMAIL);
      assert.equal(res.demoPin, DEMO_USER_PIN);
      assert.ok(res.accessToken.startsWith('jwt-'));

      const wallet = await prisma.wallet.findUnique({
        where: { userId: res.user.id },
      });
      assert.equal(Number(wallet.available), 250000);
      assert.equal(Number(wallet.usdcBalance), 150);

      const loginRes = await auth.login(DEMO_USER_USERNAME, DEMO_USER_PIN);
      assert.equal(loginRes.user.id, res.user.id);
    } finally {
      if (prev === undefined) delete process.env.DEMO_LOGIN_ENABLED;
      else process.env.DEMO_LOGIN_ENABLED = prev;
    }
  });

  it('never locks judgedemo after repeated wrong PIN attempts', async () => {
    const prisma = createInMemoryPrisma();
    const jwtStub = { sign: ({ sub }: { sub: string }) => `jwt-${sub}` };
    const auth = new AuthService(prisma as any, jwtStub as any);

    await auth.ensureDemoUser();

    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => auth.login(DEMO_USER_USERNAME, '000000'));
    }

    const ok = await auth.login(DEMO_USER_EMAIL, DEMO_USER_PIN);
    assert.equal(ok.user.username, DEMO_USER_USERNAME);
  });
});
