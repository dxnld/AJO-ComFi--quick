import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  formatResendOtpError,
  normalizeOtpTargetInput,
} from './otp-errors';
import {
  OTP_INVALID_MESSAGE,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  canExposeDemoCode,
  generateOtpCode,
  hashOtp,
  otpMatches,
} from './otp-security';

@Injectable()
export class OtpService {
  constructor(private prisma: PrismaService) {}

  private normalizeTarget(target: { email?: string; phone?: string }): {
    key: string;
    channel: 'email' | 'phone';
  } {
    const res = normalizeOtpTargetInput(target);
    if (!res.ok) {
      throw new BadRequestException(res.message);
    }
    return res.value;
  }

  async sendOtp(target: string | { email?: string; phone?: string }) {
    const { key, channel } =
      typeof target === 'string'
        ? this.normalizeTarget(
            target.includes('@') ? { email: target } : { phone: target },
          )
        : this.normalizeTarget(target);

    const now = Date.now();

    // Per-recipient limits: stop OTP spam from burning the sending budget.
    const recent = await this.prisma.otp.findMany({
      where: { phone: key, createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
      orderBy: { createdAt: 'desc' },
    });
    if (recent.length >= OTP_MAX_SENDS_PER_HOUR) {
      throw new HttpException(
        'Too many verification codes requested. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (
      recent[0] &&
      now - new Date(recent[0].createdAt).getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      throw new HttpException(
        'Please wait a minute before requesting another code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const resendKey = process.env.RESEND_API_KEY;
    const termiiKey = process.env.TERMII_API_KEY;
    const providerConfigured = channel === 'email' ? !!resendKey : !!termiiKey;
    const exposeDemo = !providerConfigured && canExposeDemoCode();

    // In production we never pretend a code was sent when no provider is set up.
    if (!providerConfigured && !exposeDemo) {
      throw new ServiceUnavailableException(
        'Verification is temporarily unavailable. Please try again later.',
      );
    }

    const code = generateOtpCode();

    // Only the newest code can ever work: expire older unverified ones.
    await this.prisma.otp.updateMany({
      where: { phone: key, verified: false },
      data: { expiresAt: new Date(now - 1000) },
    });

    // Only a keyed hash of the code is stored, never the code itself.
    await this.prisma.otp.create({
      data: {
        phone: key,
        code: hashOtp(key, code),
        expiresAt: new Date(now + OTP_TTL_MS),
      },
    });

    if (channel === 'email') {
      if (resendKey) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM || 'AJO ComFi <onboarding@resend.dev>',
            to: [key],
            subject: 'Your AJO ComFi verification code',
            html: `<p>Your AJO ComFi verification code is <strong>${code}</strong>.</p><p>It is valid for 5 minutes. Never share this code with anyone. AJO ComFi will never ask you for it.</p>`,
            text: `Your AJO ComFi verification code is ${code}. Valid for 5 minutes. Never share this code with anyone. AJO ComFi will never ask you for it.`,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as
            | { message?: string; name?: string }
            | null;
          throw new BadRequestException(
            formatResendOtpError(res.status, errBody),
          );
        }
        return { sent: true, channel: 'email' };
      }
      return { sent: true, channel: 'email', demoCode: code };
    }

    if (termiiKey) {
      const res = await fetch('https://api.ng.termii.com/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: key,
          from: process.env.TERMII_SENDER_ID || 'AjoComFi',
          sms: `Your AJO ComFi verification code is ${code}. Valid for 5 minutes. Never share it with anyone.`,
          type: 'plain',
          channel: 'generic',
          api_key: termiiKey,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new BadRequestException(
          errBody?.message || 'Failed to send OTP SMS',
        );
      }
      return { sent: true, channel: 'phone' };
    }

    return { sent: true, channel: 'phone', demoCode: code };
  }

  async verifyOtp(
    target: string | { email?: string; phone?: string },
    code: string,
  ) {
    const { key } =
      typeof target === 'string'
        ? this.normalizeTarget(
            target.includes('@') ? { email: target } : { phone: target },
          )
        : this.normalizeTarget(target);

    const otp = await this.prisma.otp.findFirst({
      where: {
        phone: key,
        verified: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || (otp.attempts ?? 0) >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException(OTP_INVALID_MESSAGE);
    }

    if (!otpMatches(key, code, otp.code)) {
      await this.prisma.otp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } }, // atomic: parallel guesses can't dodge the cap
      });
      throw new BadRequestException(OTP_INVALID_MESSAGE);
    }

    await this.prisma.otp.update({
      where: { id: otp.id },
      data: { verified: true },
    });

    return { verified: true };
  }
}
