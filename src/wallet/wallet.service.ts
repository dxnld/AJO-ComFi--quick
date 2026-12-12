import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { randomUUID } from 'crypto';
import { assertWithin, assertBalanceCap } from '../kyc/limits';
import { PaystackService } from './paystack.service';
import {
  classifyPaystackTransferStatus,
  isVerifiedPaystackCharge,
  toKobo,
} from './paystack.utils';

@Injectable()
export class WalletService {
  constructor(
    private prisma: PrismaService,
    private paystack: PaystackService,
  ) {}

  async balance(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    const available = wallet ? Number(wallet.available) : 0;
    const pending = wallet ? Number(wallet.pending) : 0;
    const escrow = wallet ? Number((wallet as any).escrow || 0) : 0;
    const usdcBalance = wallet ? Number((wallet as any).usdcBalance || 0) : 0;
    return {
      available,
      pending,
      escrow,
      balance: available,
      usdcBalance,
      currency: 'NGN',
    };
  }

  async fund(_userId: string, _amount: number) {
    throw new ForbiddenException(
      'Test deposits have been removed. Only real money deposits are supported.',
    );
  }

  async initializePaystackDeposit(
    userId: string,
    amount: number,
    method: 'bank' | 'card',
    origin: string,
  ) {
    if (process.env.PAYSTACK_DEPOSITS_ENABLED !== 'true') {
      throw new BadRequestException(
        'Paystack deposits are coming soon. Please use USDC / stablecoin deposits for now.',
      );
    }
    if (!this.paystack.isConfigured()) {
      throw new BadRequestException('Paystack is not configured on the server.');
    }
    if (!(amount >= 100 && amount <= 1000000)) {
      throw new BadRequestException('Amount must be between ₦100 and ₦1,000,000');
    }
    await assertBalanceCap(this.prisma, userId, amount);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true, username: true },
    });
    if (!user?.email) {
      throw new BadRequestException(
        'Add an email address to your profile before funding with Paystack.',
      );
    }

    const reference = `PSK-${randomUUID()}`;
    const channels =
      method === 'card' ? ['card'] : ['bank_transfer', 'bank', 'ussd'];
    const cleanOrigin = origin.replace(/\/$/, '');
    const callbackUrl = `${cleanOrigin}/?paystack_ref=${encodeURIComponent(reference)}`;

    const init = await this.paystack.initializeTransaction({
      email: user.email,
      amountNgn: amount,
      reference,
      callbackUrl,
      channels,
      metadata: {
        userId,
        username: user.username,
        method,
      },
    });

    await this.prisma.transaction.create({
      data: {
        userId,
        type: 'DEPOSIT',
        amount,
        status: 'PENDING',
        reference: init.reference,
        metadata: {
          rail: 'PAYSTACK',
          mode: this.paystack.mode(),
          channel: method,
          expectedKobo: init.amountKobo,
        },
      },
    });

    return {
      reference: init.reference,
      authorizationUrl: init.authorizationUrl,
      accessCode: init.accessCode,
      amount,
      mode: this.paystack.mode(),
      currency: 'NGN',
    };
  }

  async verifyPaystackDeposit(reference: string, expectedUserId?: string) {
    const cleanRef = (reference || '').trim();
    if (!cleanRef) {
      throw new BadRequestException('Payment reference is required');
    }

    const txRow = await this.prisma.transaction.findUnique({
      where: { reference: cleanRef },
    });
    if (!txRow || txRow.type !== 'DEPOSIT') {
      throw new NotFoundException('Deposit transaction not found');
    }
    if (expectedUserId && txRow.userId !== expectedUserId) {
      throw new ForbiddenException('You can only verify your own deposit');
    }

    if (txRow.status === 'COMPLETED') {
      const w = await this.prisma.wallet.findUnique({
        where: { userId: txRow.userId },
      });
      return {
        reference: cleanRef,
        status: 'COMPLETED',
        alreadyCredited: true,
        amount: Number(txRow.amount),
        available: Number(w?.available ?? 0),
        mode: this.paystack.mode(),
        currency: 'NGN',
      };
    }

    const verified = await this.paystack.verifyTransaction(cleanRef);
    const meta = (txRow.metadata as Record<string, any>) || {};
    const expectedKobo = Number(
      meta.expectedKobo || toKobo(Number(txRow.amount)),
    );

    if (
      !isVerifiedPaystackCharge({
        status: verified.status,
        currency: verified.currency,
        paidKobo: verified.amount,
        expectedKobo,
      })
    ) {
      throw new BadRequestException(
        `Payment is ${verified.status || 'pending'}${verified.gateway_response ? ` (${verified.gateway_response})` : ''}. Complete Paystack checkout first, then verify again.`,
      );
    }

    if (
      verified.metadata?.userId &&
      String(verified.metadata.userId) !== txRow.userId
    ) {
      throw new ForbiddenException('Payment user mismatch');
    }

    const creditAmount = Number(txRow.amount);
    await assertBalanceCap(this.prisma, txRow.userId, creditAmount);

    const available = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.transaction.updateMany({
        where: { id: txRow.id, status: 'PENDING' },
        data: {
          status: 'COMPLETED',
          metadata: {
            ...meta,
            paystackId: verified.id,
            paystackChannel: verified.channel || meta.channel,
            paidAt: verified.paid_at || new Date().toISOString(),
            gatewayResponse: verified.gateway_response || 'Successful',
          },
        },
      });

      if (claimed.count === 1) {
        const updatedWallet = await tx.wallet.update({
          where: { userId: txRow.userId },
          data: { available: { increment: creditAmount } },
        });
        return Number(updatedWallet.available);
      }

      const existingWallet = await tx.wallet.findUnique({
        where: { userId: txRow.userId },
      });
      return Number(existingWallet?.available ?? 0);
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId: txRow.userId,
          title: 'Wallet funded',
          body: `₦${creditAmount.toLocaleString('en-NG')} added to your wallet via Paystack.`,
        },
      });
    } catch {
      // non-fatal
    }

    return {
      reference: cleanRef,
      status: 'COMPLETED',
      amount: creditAmount,
      available,
      mode: this.paystack.mode(),
      currency: 'NGN',
    };
  }

  async handlePaystackWebhook(
    rawBody: Buffer | string,
    signature: string | undefined,
    payload: any,
  ) {
    if (!this.paystack.verifyWebhook(rawBody, signature)) {
      throw new UnauthorizedException('Invalid Paystack webhook signature');
    }

    const event = String(payload?.event || '');
    const data = payload?.data || {};
    const reference = String(data?.reference || '').trim();
    if (!reference) {
      return { received: true };
    }

    if (event === 'charge.success') {
      try {
        await this.verifyPaystackDeposit(reference);
      } catch {
        // Ignore unknown or non-matching references cleanly so Paystack receives 200 OK
      }
      return { received: true };
    }

    if (
      event === 'transfer.success' ||
      event === 'transfer.failed' ||
      event === 'transfer.reversed'
    ) {
      const txRow = await this.prisma.transaction.findUnique({
        where: { reference },
      });
      if (!txRow || txRow.type !== 'WITHDRAWAL' || txRow.status !== 'PENDING') {
        return { received: true };
      }

      const amount = Number(txRow.amount);
      const meta = (txRow.metadata as Record<string, any>) || {};

      if (event === 'transfer.success') {
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.transaction.updateMany({
            where: { id: txRow.id, status: 'PENDING' },
            data: {
              status: 'COMPLETED',
              metadata: {
                ...meta,
                paystackStatus: 'success',
                settledAt: new Date().toISOString(),
              },
            },
          });
          if (claimed.count === 1) {
            await tx.wallet.update({
              where: { userId: txRow.userId },
              data: { pending: { decrement: amount } },
            });
          }
        });
      } else {
        const nextStatus =
          event === 'transfer.reversed' ? 'REVERSED' : 'FAILED';
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.transaction.updateMany({
            where: { id: txRow.id, status: 'PENDING' },
            data: {
              status: nextStatus,
              metadata: {
                ...meta,
                paystackStatus: event,
                failedAt: new Date().toISOString(),
              },
            },
          });
          if (claimed.count === 1) {
            await tx.wallet.update({
              where: { userId: txRow.userId },
              data: {
                pending: { decrement: amount },
                available: { increment: amount },
              },
            });
          }
        });
      }
    }

    return { received: true };
  }

  async verifyPaystackWithdrawal(reference: string, expectedUserId?: string) {
    const cleanRef = (reference || '').trim();
    if (!cleanRef) {
      throw new BadRequestException('Withdrawal reference is required');
    }

    const txRow = await this.prisma.transaction.findUnique({
      where: { reference: cleanRef },
    });
    if (!txRow || txRow.type !== 'WITHDRAWAL') {
      throw new NotFoundException('Withdrawal transaction not found');
    }
    if (expectedUserId && txRow.userId !== expectedUserId) {
      throw new ForbiddenException('You can only verify your own withdrawal');
    }

    if (txRow.status !== 'PENDING') {
      const w = await this.prisma.wallet.findUnique({
        where: { userId: txRow.userId },
      });
      return {
        reference: cleanRef,
        status: txRow.status,
        amount: Number(txRow.amount),
        available: Number(w?.available ?? 0),
        pending: Number(w?.pending ?? 0),
        currency: 'NGN',
      };
    }

    if (!this.paystack.isConfigured()) {
      throw new BadRequestException('Paystack is not configured on the server.');
    }

    const transfer = await this.paystack.verifyTransfer(cleanRef);
    const nextStatus = classifyPaystackTransferStatus(transfer.status);
    const amount = Number(txRow.amount);
    const meta = (txRow.metadata as Record<string, any>) || {};

    if (nextStatus === 'PENDING') {
      const w = await this.prisma.wallet.findUnique({
        where: { userId: txRow.userId },
      });
      return {
        reference: cleanRef,
        status: 'PENDING',
        paystackStatus: transfer.status || 'pending',
        amount,
        available: Number(w?.available ?? 0),
        pending: Number(w?.pending ?? 0),
        currency: 'NGN',
      };
    }

    const updatedWallet = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.transaction.updateMany({
        where: { id: txRow.id, status: 'PENDING' },
        data: {
          status: nextStatus,
          metadata: {
            ...meta,
            transferCode: transfer.transfer_code || meta.transferCode,
            paystackStatus: transfer.status || nextStatus.toLowerCase(),
            ...(nextStatus === 'COMPLETED'
              ? { settledAt: transfer.transferred_at || new Date().toISOString() }
              : { failedAt: new Date().toISOString() }),
          },
        },
      });

      if (claimed.count === 1) {
        if (nextStatus === 'COMPLETED') {
          return tx.wallet.update({
            where: { userId: txRow.userId },
            data: { pending: { decrement: amount } },
          });
        }
        return tx.wallet.update({
          where: { userId: txRow.userId },
          data: {
            pending: { decrement: amount },
            available: { increment: amount },
          },
        });
      }

      return tx.wallet.findUnique({ where: { userId: txRow.userId } });
    });

    return {
      reference: cleanRef,
      status: nextStatus,
      amount,
      available: Number(updatedWallet?.available ?? 0),
      pending: Number(updatedWallet?.pending ?? 0),
      currency: 'NGN',
    };
  }

  async transactions(userId: string) {
    const rows = await this.prisma.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((t) => ({
      id: t.id,
      type: t.type,
      amount: Number(t.amount),
      status: t.status,
      reference: t.reference,
      metadata: t.metadata,
      createdAt: t.createdAt,
    }));
  }

  async transfer(fromUserId: string, toUsername: string, amount: number) {
    if (!(amount > 0)) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const cleanTarget = toUsername.trim().toLowerCase();
    const receiver = await this.prisma.user.findUnique({
      where: { username: cleanTarget },
      select: { id: true, username: true, displayName: true },
    });
    if (!receiver) throw new NotFoundException('Recipient username not found');
    if (receiver.id === fromUserId) {
      throw new BadRequestException('Cannot transfer to yourself');
    }
    const toUserId = receiver.id;
    await assertWithin(this.prisma, fromUserId, 'TRANSFER_OUT', amount);
    const reference = `TRF-${randomUUID()}`;

    const senderUser = await this.prisma.user.findUnique({
      where: { id: fromUserId },
      select: { username: true },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.wallet.findUnique({ where: { userId: toUserId } });
      if (!target) throw new NotFoundException('Recipient wallet not found');

      const debited = await tx.wallet.updateMany({
        where: { userId: fromUserId, available: { gte: amount } },
        data: { available: { decrement: amount } },
      });
      if (debited.count !== 1) {
        throw new BadRequestException('Insufficient balance');
      }

      await tx.wallet.update({
        where: { userId: toUserId },
        data: { available: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          userId: fromUserId,
          type: 'TRANSFER_OUT',
          amount,
          status: 'COMPLETED',
          reference,
          metadata: { toUsername: receiver.username },
        },
      });
      await tx.transaction.create({
        data: {
          userId: toUserId,
          type: 'TRANSFER_IN',
          amount,
          status: 'COMPLETED',
          reference: `${reference}-IN`,
          metadata: { fromUserId, fromUsername: senderUser?.username },
        },
      });
      return {
        transactionId: reference,
        reference,
        status: 'SUCCESS',
        amount,
        to: receiver.username,
        currency: 'NGN',
      };
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId: toUserId,
          title: 'Transfer received',
          body: `You received ₦${amount.toLocaleString('en-NG')} from @${senderUser?.username || 'member'}.`,
        },
      });
    } catch {
      // non-fatal
    }

    return result;
  }
}
