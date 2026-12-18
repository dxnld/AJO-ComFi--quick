import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

/**
 * Small in-memory per-IP limiter for the OTP endpoints. It stops one client
 * hammering send/verify across many different emails. (Per-recipient limits
 * live in the database, so they survive restarts and multiple instances.)
 */
export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Returns true if the request is allowed. */
  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) || []).filter((t) => t > cutoff);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(cutoff);
    return true;
  }

  private prune(cutoff: number) {
    for (const [k, v] of this.hits) {
      if (!v.some((t) => t > cutoff)) this.hits.delete(k);
    }
  }
}

const limiter = new SlidingWindowLimiter(20, 10 * 60 * 1000);

@Injectable()
export class OtpIpLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    // `trust proxy` is set in main.ts, so req.ip is the real client behind Render.
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!limiter.allow(ip)) {
      throw new HttpException(
        'Too many attempts. Please try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
