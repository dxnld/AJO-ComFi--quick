import {
  Injectable,
  OnModuleInit,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';
import * as bcrypt from 'bcryptjs';
import { isValidLoginPin, isValidTransactionPin } from './auth/pin-policy';

export const DEMO_USER_USERNAME = 'judgedemo';
export const DEMO_USER_EMAIL = 'judge.demo@ajocomfi.app';
export const DEMO_USER_PIN = '246810';
export const DEMO_TX_PIN = '1357';

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  onModuleInit() {
    if (process.env.DEMO_LOGIN_ENABLED !== 'true') {
      return;
    }
    const t = setTimeout(() => {
      void this.ensureDemoUser().catch(() => {});
    }, 500);
    t.unref();
  }

  async ensureDemoUser() {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: DEMO_USER_USERNAME }, { email: DEMO_USER_EMAIL }],
      },
    });
    if (existing) {
      if (!existing.transactionPinHash) {
        const txHash = await bcrypt.hash(DEMO_TX_PIN, 10);
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { transactionPinHash: txHash, txPinFails: 0, txPinLockedUntil: null },
        });
      }
      const wallet = await this.prisma.wallet.findUnique({
        where: { userId: existing.id },
      });
      if (!wallet) {
        await this.prisma.wallet.create({
          data: {
            userId: existing.id,
            available: 250000,
            pending: 0,
            escrow: 0,
            usdcBalance: 150,
          },
        });
      }
      return existing;
    }

    const pinHash = await bcrypt.hash(DEMO_USER_PIN, 10);
    const transactionPinHash = await bcrypt.hash(DEMO_TX_PIN, 10);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: DEMO_USER_EMAIL,
          username: DEMO_USER_USERNAME,
          displayName: 'Ajo Judge Demo',
          pinHash,
          transactionPinHash,
          ajoScore: 760,
          kycTier: 'TIER1',
        },
      });
      await tx.wallet.create({
        data: {
          userId: created.id,
          available: 250000,
          pending: 0,
          escrow: 0,
          usdcBalance: 150,
        },
      });
      await tx.transaction.create({
        data: {
          userId: created.id,
          type: 'DEPOSIT',
          amount: 250000,
          status: 'COMPLETED',
          reference: `DEMO-NGN-${created.id.slice(0, 8)}`,
          metadata: { rail: 'PAYSTACK', mode: 'DEMO' },
        },
      });
      await tx.transaction.create({
        data: {
          userId: created.id,
          type: 'DEPOSIT',
          amount: 150,
          status: 'COMPLETED',
          reference: `DEMO-USDC-${created.id.slice(0, 8)}`,
          metadata: {
            rail: 'CELO_USDC',
            asset: 'USDC',
            amountUsdc: 150,
            chainId: 42220,
          },
        },
      });
      return created;
    });
  }

  async demoLogin() {
    if (process.env.DEMO_LOGIN_ENABLED !== 'true') {
      throw new ForbiddenException(
        'Demo login is disabled in live money mode.',
      );
    }
    const user = await this.ensureDemoUser();
    if (user.pinFails > 0 || user.pinLockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFails: 0, pinLockedUntil: null },
      });
    }
    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
      demoPin: DEMO_USER_PIN,
      demoTxPin: DEMO_TX_PIN,
    };
  }

  async register(
    email: string,
    username: string,
    displayName: string,
    pin: string,
    phone?: string,
  ) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPhone = phone?.trim() || undefined;

    // A verified code only counts for 15 minutes (same window as the other
    // OTP-gated actions), so an old verification can't be reused to register later.
    const verifiedOtp = await this.prisma.otp.findFirst({
      where: {
        phone: cleanEmail,
        verified: true,
        createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!verifiedOtp) {
      throw new BadRequestException(
        'Email not verified. Please verify your email OTP first.',
      );
    }

    const exists = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: cleanEmail },
          { username: cleanUsername },
          ...(cleanPhone ? [{ phone: cleanPhone }] : []),
        ],
      },
    });

    if (exists) {
      throw new BadRequestException('Email or username already exists');
    }

    const pinHash = await bcrypt.hash(pin, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: cleanEmail,
          phone: cleanPhone || null,
          username: cleanUsername,
          displayName: displayName.trim(),
          pinHash,
          ajoScore: 500,
        },
      });

      await tx.wallet.create({
        data: {
          userId: newUser.id,
          available: 0,
          pending: 0,
          escrow: 0,
        },
      });

      return newUser;
    });

    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
    };
  }

  async login(identifier: string, pin: string) {
    const clean = (identifier || '').trim().toLowerCase();
    if (!clean) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = await this.prisma.user.findFirst({
      where: clean.includes('@')
        ? { email: clean }
        : { OR: [{ username: clean }, { email: clean }] },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.pinLockedUntil && new Date(user.pinLockedUntil) > new Date()) {
      throw new HttpException(
        'Too many wrong PIN attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const ok = await bcrypt.compare(pin, user.pinHash);
    if (!ok) {
      if (user.username !== DEMO_USER_USERNAME) {
        const fails = (user.pinFails || 0) + 1;
        const lockedUntil =
          fails >= 3 ? new Date(Date.now() + 15 * 60 * 1000) : null;
        await this.prisma.user.update({
          where: { id: user.id },
          data: { pinFails: fails, pinLockedUntil: lockedUntil },
        });
        if (lockedUntil) {
          throw new HttpException(
            'Too many wrong PIN attempts. Locked for 15 minutes.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.pinFails > 0 || user.pinLockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFails: 0, pinLockedUntil: null },
      });
    }

    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.safeUser(user);
  }

  async changePin(userId: string, currentPin: string, newPin: string) {
    if (currentPin === newPin) {
      throw new BadRequestException('New PIN must be different from current PIN');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const ok = await bcrypt.compare(currentPin, user.pinHash);
    if (!ok) throw new BadRequestException('Current PIN is incorrect');

    const pinHash = await bcrypt.hash(newPin, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash, pinFails: 0, pinLockedUntil: null },
    });
    return { ok: true };
  }

  async resetPin(
    target: { email?: string; phone?: string },
    newPin: string,
  ) {
    const cleanEmail = target.email?.trim().toLowerCase();
    const cleanPhone = target.phone?.trim();
    const key = cleanEmail || cleanPhone;
    if (!key) {
      throw new BadRequestException('Email address is required');
    }

    const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
    const verifiedOtp = await this.prisma.otp.findFirst({
      where: { phone: key, verified: true, createdAt: { gte: recentCutoff } },
      orderBy: { createdAt: 'desc' },
    });

    if (!verifiedOtp) {
      throw new BadRequestException(
        cleanEmail
          ? 'Verify a fresh OTP for this email first.'
          : 'Verify a fresh OTP for this phone number first.',
      );
    }

    const user = cleanEmail
      ? await this.prisma.user.findFirst({ where: { email: cleanEmail } })
      : await this.prisma.user.findUnique({ where: { phone: cleanPhone } });

    if (!user) {
      throw new BadRequestException('No account found for this email');
    }

    const pinHash = await bcrypt.hash(newPin, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { pinHash, pinFails: 0, pinLockedUntil: null },
    });

    return { ok: true };
  }

  async setTransactionPin(userId: string, newPin: string) {
    const cleanPin = (newPin || '').trim();
    if (!isValidTransactionPin(cleanPin)) {
      throw new BadRequestException('Transaction PIN must be exactly 4 digits');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    if (user.transactionPinHash) {
      throw new BadRequestException(
        'Transaction PIN is already set. Use Change Transaction PIN instead.',
      );
    }

    const sameAsLogin = await bcrypt.compare(cleanPin, user.pinHash);
    if (sameAsLogin) {
      throw new BadRequestException(
        'Transaction PIN must be different from your login PIN',
      );
    }

    const transactionPinHash = await bcrypt.hash(cleanPin, 10);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        transactionPinHash,
        txPinFails: 0,
        txPinLockedUntil: null,
      },
    });

    return { ok: true, user: this.safeUser(updated) };
  }

  async changeTransactionPin(
    userId: string,
    currentPin: string,
    newPin: string,
  ) {
    const cleanCurr = (currentPin || '').trim();
    const cleanNew = (newPin || '').trim();
    if (!isValidTransactionPin(cleanCurr) || !isValidTransactionPin(cleanNew)) {
      throw new BadRequestException('Transaction PIN must be exactly 4 digits');
    }
    if (cleanCurr === cleanNew) {
      throw new BadRequestException(
        'New transaction PIN must be different from current transaction PIN',
      );
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.transactionPinHash) {
      throw new BadRequestException(
        'Set your 4-digit transaction PIN first.',
      );
    }

    const ok = await bcrypt.compare(cleanCurr, user.transactionPinHash);
    if (!ok) {
      throw new BadRequestException('Current transaction PIN is incorrect');
    }

    const transactionPinHash = await bcrypt.hash(cleanNew, 10);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        transactionPinHash,
        txPinFails: 0,
        txPinLockedUntil: null,
      },
    });

    return { ok: true, user: this.safeUser(updated) };
  }

  async resetTransactionPin(
    userId: string,
    loginPin: string,
    newPin: string,
  ) {
    const cleanLogin = (loginPin || '').trim();
    const cleanNew = (newPin || '').trim();
    if (!isValidLoginPin(cleanLogin)) {
      throw new BadRequestException('Enter your 6-digit login PIN');
    }
    if (!isValidTransactionPin(cleanNew)) {
      throw new BadRequestException('New transaction PIN must be exactly 4 digits');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const ok = await bcrypt.compare(cleanLogin, user.pinHash);
    if (!ok) {
      throw new BadRequestException('6-digit login PIN is incorrect');
    }

    const transactionPinHash = await bcrypt.hash(cleanNew, 10);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        transactionPinHash,
        txPinFails: 0,
        txPinLockedUntil: null,
      },
    });

    return { ok: true, user: this.safeUser(updated) };
  }

  async updateProfile(
    userId: string,
    displayName?: string,
    email?: string,
    phone?: string,
  ) {
    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!currentUser) {
      throw new UnauthorizedException('User not found');
    }

    const data: Record<string, any> = {};
    if (displayName && displayName.trim().length >= 2) {
      data.displayName = displayName.trim();
    }
    if (email !== undefined) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail) {
        const conflict = await this.prisma.user.findFirst({
          where: { email: cleanEmail, id: { not: userId } },
        });
        if (conflict) {
          throw new BadRequestException('Email is already used by another account');
        }
        data.email = cleanEmail;
      }
    }
    if (phone !== undefined) {
      const cleanPhone = phone.trim();
      if (cleanPhone) {
        if (cleanPhone !== (currentUser.phone || '')) {
          const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
          const verifiedOtp = await this.prisma.otp.findFirst({
            where: {
              phone: cleanPhone,
              verified: true,
              createdAt: { gte: recentCutoff },
            },
            orderBy: { createdAt: 'desc' },
          });
          if (!verifiedOtp) {
            throw new BadRequestException(
              'Verify your phone number with the 6-digit code first.',
            );
          }
        }
        const conflict = await this.prisma.user.findFirst({
          where: { phone: cleanPhone, id: { not: userId } },
        });
        if (conflict) {
          throw new BadRequestException('Phone number is already used by another account');
        }
        data.phone = cleanPhone;
      } else {
        data.phone = null;
      }
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return this.safeUser(updated);
  }

  private safeUser(u: any) {
    return {
      id: u.id,
      phone: u.phone || null,
      username: u.username,
      displayName: u.displayName,
      email: u.email || null,
      ajoScore: u.ajoScore,
      kycTier: u.kycTier,
      status: u.status,
      hasTransactionPin: Boolean(u.transactionPinHash),
      createdAt: u.createdAt,
    };
  }

  signRememberToken(userId: string): string {
    return this.jwt.sign({ sub: userId, kind: 'remember' }, { expiresIn: '30d' });
  }

  async restoreRememberedSession(token: string) {
    let payload: { sub?: string; kind?: string };
    try {
      payload = this.jwt.verify<{ sub?: string; kind?: string }>(token);
    } catch {
      throw new UnauthorizedException('Saved session expired');
    }
    if (!payload?.sub || payload.kind !== 'remember') {
      throw new UnauthorizedException('Invalid saved session');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }
    return {
      ...this.sign(user.id),
      user: this.safeUser(user),
    };
  }

  private sign(userId: string) {
    return {
      accessToken: this.jwt.sign({ sub: userId }),
    };
  }
}
