import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from './prisma.service';
import { precheckTransactionPinInput } from './auth/pin-policy';

@Injectable()
export class PinGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const userId = req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        transactionPinHash: true,
        txPinFails: true,
        txPinLockedUntil: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const check = precheckTransactionPinInput({
      pin,
      transactionPinHash: user.transactionPinHash,
      txPinFails: user.txPinFails || 0,
      txPinLockedUntil: user.txPinLockedUntil,
    });

    if (!check.ok) {
      if (check.code === 'LOCKED') {
        throw new HttpException(check.message, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new BadRequestException(check.message);
    }

    const ok = await bcrypt.compare(
      check.cleanPin,
      user.transactionPinHash as string,
    );
    if (!ok) {
      const fails = (user.txPinFails || 0) + 1;
      const lockedUntil =
        fails >= 3 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          txPinFails: fails,
          txPinLockedUntil: lockedUntil,
        },
      });
      if (lockedUntil) {
        throw new HttpException(
          'Too many wrong transaction PIN attempts. Locked for 15 minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException(
        `Incorrect transaction PIN (${3 - fails} tries left)`,
      );
    }

    if ((user.txPinFails || 0) > 0 || user.txPinLockedUntil) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { txPinFails: 0, txPinLockedUntil: null },
      });
    }

    if (req.body && 'pin' in req.body) {
      delete req.body.pin;
    }

    return true;
  }
}
