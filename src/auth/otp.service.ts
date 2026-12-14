import { Injectable, BadRequestException } from '@nestjs/common';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma.service';
import {
  formatResendOtpError,
  normalizeOtpTargetInput,
} from './otp-errors';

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

    const code = String(randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.otp.create({
      data: { phone: key, code, expiresAt },
    });

    if (channel === 'email') {
      const resendKey = process.env.RESEND_API_KEY;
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
            html: `<p>Your AJO ComFi verification code is <strong>${code}</strong>.</p><p>It is valid for 5 minutes.</p>`,
            text: `Your AJO ComFi verification code is ${code}. Valid for 5 minutes.`,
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

    const termiiKey = process.env.TERMII_API_KEY;
    if (termiiKey) {
      const res = await fetch('https://api.ng.termii.com/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: key,
          from: process.env.TERMII_SENDER_ID || 'AjoComFi',
          sms: `Your AJO ComFi verification code is ${code}. Valid for 5 minutes.`,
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
      where: { phone: key, code: (code || '').trim(), verified: false },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw new BadRequestException('Invalid OTP code');
    }

    if (new Date(otp.expiresAt) < new Date()) {
      throw new BadRequestException('OTP has expired');
    }

    await this.prisma.otp.update({
      where: { id: otp.id },
      data: { verified: true },
    });

    return { verified: true };
  }
}
