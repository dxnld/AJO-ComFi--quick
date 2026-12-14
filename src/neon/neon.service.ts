import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma.service';

const NEON_UPLOAD_BUCKET = 'uploads';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

type NeonEnvSdk = {
  functionBaseUrl: (
    slug: string,
    vars?: { NEON_BRANCH_ID?: string; NEON_FUNCTION_HOST_SUFFIX?: string },
  ) => string;
};

type RealtimeServerSdk = {
  createRealtime: (opts: {
    secret: string;
    db: string;
    url?: string;
    debugMode?: boolean;
  }) => {
    seal: (args: { query: unknown }) => Promise<{
      capability: string;
      expiresAt: number;
      queryFingerprint: string;
    }>;
  };
  rawSql: (sql: string, params?: unknown[]) => unknown;
};

type JoseSdk = {
  createRemoteJWKSet: (url: URL) => unknown;
  jwtVerify: (
    jwt: string,
    jwks: unknown,
    options?: { issuer?: string; audience?: string },
  ) => Promise<{ payload: Record<string, any> }>;
};

@Injectable()
export class NeonService {
  private s3Client: S3Client | null = null;
  private realtimeServer: ReturnType<RealtimeServerSdk['createRealtime']> | null =
    null;
  private jwksCache: unknown = null;

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  private getNeonEnvSdk(): NeonEnvSdk {
    return require('@neon/env') as NeonEnvSdk;
  }

  private getRealtimeServerSdk(): RealtimeServerSdk {
    return require('@neon/realtime/server') as RealtimeServerSdk;
  }

  private getJoseSdk(): JoseSdk {
    return require('jose') as JoseSdk;
  }

  private getDbName(): string {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return 'neondb';
    try {
      const parsed = new URL(dbUrl);
      return parsed.pathname.replace(/^\//, '') || 'neondb';
    } catch {
      return 'neondb';
    }
  }

  private getS3(): S3Client {
    if (this.s3Client) return this.s3Client;

    const endpoint = process.env.AWS_ENDPOINT_URL_S3;
    const region = process.env.AWS_REGION || 'us-east-2';
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

    if (!endpoint || !accessKeyId || !secretAccessKey) {
      throw new InternalServerErrorException(
        'Neon Object Storage environment variables are not configured',
      );
    }

    this.s3Client = new S3Client({
      region,
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
    return this.s3Client;
  }

  private getRealtime() {
    if (this.realtimeServer) return this.realtimeServer;
    const secret = process.env.NEON_REALTIME_SECRET;
    if (!secret) {
      throw new InternalServerErrorException(
        'NEON_REALTIME_SECRET is not configured',
      );
    }
    const { createRealtime } = this.getRealtimeServerSdk();
    this.realtimeServer = createRealtime({
      secret,
      db: this.getDbName(),
      url: process.env.NEON_REALTIME_URL,
    });
    return this.realtimeServer;
  }

  getPublicConfig() {
    let helloFunctionUrl: string | null = null;
    if (process.env.NEON_BRANCH_ID && process.env.NEON_FUNCTION_HOST_SUFFIX) {
      try {
        helloFunctionUrl = this.getNeonEnvSdk().functionBaseUrl('hello');
      } catch {
        helloFunctionUrl = null;
      }
    }

    return {
      branch: process.env.NEON_BRANCH || null,
      branchId: process.env.NEON_BRANCH_ID || null,
      postgresConfigured: Boolean(process.env.DATABASE_URL),
      authBaseUrl: process.env.NEON_AUTH_BASE_URL || null,
      realtimeUrl: process.env.NEON_REALTIME_URL || null,
      storageConfigured: Boolean(
        process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID,
      ),
      storageBucket: NEON_UPLOAD_BUCKET,
      storageRegion: process.env.AWS_REGION || null,
      aiGatewayConfigured: Boolean(
        process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN,
      ),
      helloFunctionUrl,
    };
  }

  async verifyPostgres() {
    if (!process.env.DATABASE_URL) {
      return { ok: false, mode: 'in-memory', error: 'DATABASE_URL not set' };
    }
    try {
      const rows = (await this.prisma.$queryRawUnsafe(
        `SELECT current_database() AS db, now()::text AS now`,
      )) as Array<{ db: string; now: string }>;
      return {
        ok: true,
        mode: 'lakebase-postgres',
        pooled: process.env.DATABASE_URL.includes('-pooler'),
        db: rows[0]?.db || this.getDbName(),
        now: rows[0]?.now || null,
      };
    } catch (err: any) {
      return {
        ok: false,
        mode: 'error',
        error: err?.message || 'Postgres check failed',
      };
    }
  }

  async verifyNeonAuthJwks() {
    const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    if (!jwksUrl || !baseUrl) {
      return { ok: false, error: 'Neon Auth env vars not configured' };
    }
    try {
      const res = await fetch(jwksUrl);
      const data = (await res.json().catch(() => ({}))) as {
        keys?: Array<{ kid?: string; alg?: string }>;
      };
      return {
        ok: res.ok && Array.isArray(data.keys),
        status: res.status,
        baseUrl,
        jwksUrl,
        keyCount: Array.isArray(data.keys) ? data.keys.length : 0,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'JWKS fetch failed' };
    }
  }

  async verifyNeonAuthJwt(token: string) {
    const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    if (!jwksUrl || !baseUrl) {
      throw new InternalServerErrorException('Neon Auth is not configured');
    }

    const { createRemoteJWKSet, jwtVerify } = this.getJoseSdk();
    if (!this.jwksCache) {
      this.jwksCache = createRemoteJWKSet(new URL(jwksUrl));
    }

    const issuer = new URL(baseUrl).origin;
    try {
      const { payload } = await jwtVerify(token, this.jwksCache, { issuer });
      if (!payload.sub) {
        throw new UnauthorizedException('Invalid Neon Auth token subject');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired Neon Auth token');
    }
  }

  async exchangeNeonAuthToken(token: string) {
    const payload = await this.verifyNeonAuthJwt(token);
    const email =
      typeof payload.email === 'string'
        ? payload.email.trim().toLowerCase()
        : undefined;
    const displayName =
      typeof payload.name === 'string' && payload.name.trim().length >= 2
        ? payload.name.trim()
        : email
          ? email.split('@')[0]
          : 'Ajo Member';

    if (!email) {
      throw new BadRequestException(
        'Neon Auth JWT does not contain an email claim',
      );
    }

    let user = await this.prisma.user.findFirst({ where: { email } });
    if (!user) {
      const baseSlug =
        email
          .split('@')[0]
          .replace(/[^a-z0-9_]/gi, '')
          .toLowerCase()
          .slice(0, 14) || 'member';
      const username = `${baseSlug}_${randomBytes(2).toString('hex')}`;
      const pinHash = await bcrypt.hash(randomBytes(16).toString('hex'), 10);

      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            username,
            displayName,
            pinHash,
            ajoScore: 500,
          },
        });
        await tx.wallet.create({
          data: {
            userId: created.id,
            available: 0,
            pending: 0,
            escrow: 0,
          },
        });
        return created;
      });
    }

    return {
      accessToken: this.jwt.sign({ sub: user.id }),
      neonSub: payload.sub,
      user: {
        id: user.id,
        phone: user.phone || null,
        username: user.username,
        displayName: user.displayName,
        email: user.email || null,
        ajoScore: user.ajoScore,
        kycTier: user.kycTier,
        status: user.status,
        hasTransactionPin: Boolean((user as any).transactionPinHash),
        createdAt: user.createdAt,
      },
    };
  }

  async uploadUserObject(
    userId: string,
    filename: string,
    contentType: string,
    dataBase64: string,
  ) {
    const cleanName = (filename || 'document.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    if (!dataBase64) {
      throw new BadRequestException('File data is required');
    }

    const stripped = dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('Uploaded file cannot be empty');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('File exceeds 5MB upload limit');
    }

    const key = `users/${userId}/${randomUUID()}-${cleanName}`;
    const safeContentType =
      contentType && /^[a-z0-9.+\-]+\/[a-z0-9.+\-]+$/i.test(contentType)
        ? contentType
        : 'application/octet-stream';

    const s3 = this.getS3();
    await s3.send(
      new PutObjectCommand({
        Bucket: NEON_UPLOAD_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: safeContentType,
      }),
    );

    const url = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: NEON_UPLOAD_BUCKET, Key: key }),
      { expiresIn: 3600 },
    );

    return {
      bucket: NEON_UPLOAD_BUCKET,
      key,
      contentType: safeContentType,
      size: buffer.length,
      url,
    };
  }

  async listUserObjects(userId: string) {
    const s3 = this.getS3();
    const prefix = `users/${userId}/`;
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: NEON_UPLOAD_BUCKET,
        Prefix: prefix,
        MaxKeys: 50,
      }),
    );

    const items = (res.Contents || [])
      .filter((obj) => obj.Key)
      .map((obj) => ({
        key: obj.Key!,
        name: obj.Key!.replace(prefix, '').replace(/^[0-9a-f-]{36}-/, ''),
        size: obj.Size || 0,
        lastModified: obj.LastModified?.toISOString() || null,
      }));

    return { bucket: NEON_UPLOAD_BUCKET, items };
  }

  async presignUserObject(userId: string, key: string) {
    if (!key || !key.startsWith(`users/${userId}/`)) {
      throw new ForbiddenException('Access denied for requested storage key');
    }
    const s3 = this.getS3();
    const url = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: NEON_UPLOAD_BUCKET, Key: key }),
      { expiresIn: 3600 },
    );
    return { bucket: NEON_UPLOAD_BUCKET, key, url, expiresIn: 3600 };
  }

  async deleteUserObject(userId: string, key: string) {
    if (!key || !key.startsWith(`users/${userId}/`)) {
      throw new ForbiddenException('Access denied for requested storage key');
    }
    const s3 = this.getS3();
    await s3.send(
      new DeleteObjectCommand({
        Bucket: NEON_UPLOAD_BUCKET,
        Key: key,
      }),
    );
    return { ok: true, key };
  }

  async invokeFunction(slug = 'hello', path = '/') {
    const { functionBaseUrl } = this.getNeonEnvSdk();
    const base = functionBaseUrl(slug);
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const res = await fetch(`${base}${normalizedPath}`);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Keep plain text response if non-JSON
    }
    return {
      ok: res.ok,
      status: res.status,
      url: `${base}${normalizedPath}`,
      data: parsed,
    };
  }

  async listAiModels() {
    const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
    const token = process.env.NEON_AI_GATEWAY_TOKEN;
    if (!baseUrl || !token) {
      throw new InternalServerErrorException(
        'Neon AI Gateway environment variables are not configured',
      );
    }

    const res = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        name?: string;
        owned_by?: string;
        enabled?: boolean;
        unavailable_reason?: string;
        recovery_url?: string;
      }>;
    };

    const models = Array.isArray(body.data) ? body.data : [];
    const enabledModels = models.filter((m) => m.enabled);
    const firstUnavailable = models.find((m) => !m.enabled);

    return {
      ok: res.ok,
      status: res.status,
      baseUrl,
      totalModels: models.length,
      enabledCount: enabledModels.length,
      enabledModels: enabledModels.map((m) => ({
        id: m.id,
        name: m.name || m.id,
        ownedBy: m.owned_by || null,
      })),
      unavailableReason:
        enabledModels.length === 0
          ? firstUnavailable?.unavailable_reason || 'credits_required'
          : null,
      recoveryUrl:
        enabledModels.length === 0
          ? firstUnavailable?.recovery_url || null
          : null,
    };
  }

  async aiComplete(prompt: string, model = 'gpt-5-mini') {
    const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
    const token = process.env.NEON_AI_GATEWAY_TOKEN;
    if (!baseUrl || !token) {
      throw new InternalServerErrorException(
        'Neon AI Gateway environment variables are not configured',
      );
    }
    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt) {
      throw new BadRequestException('Prompt is required');
    }

    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: cleanPrompt }],
      }),
    });

    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      model,
      data,
    };
  }

  async sealCircleMessagesQuery(userId: string, communityId: string) {
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { id: true, ownerId: true },
    });
    if (!community) {
      throw new NotFoundException('Circle not found');
    }

    if (community.ownerId !== userId) {
      const membership = await this.prisma.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId } },
      });
      if (!membership) {
        throw new ForbiddenException('Join this circle to subscribe to chat');
      }
    }

    const { rawSql } = this.getRealtimeServerSdk();
    const realtime = this.getRealtime();

    const query = rawSql(
      `SELECT m."id", m."communityId", m."userId", m."content", m."createdAt", u."username", u."displayName"
       FROM "Message" m
       INNER JOIN "User" u ON u."id" = m."userId"
       INNER JOIN "Community" c ON c."id" = m."communityId"
       LEFT JOIN "CommunityMember" cm ON cm."communityId" = m."communityId" AND cm."userId" = $2
       WHERE m."communityId" = $1 AND (c."ownerId" = $2 OR cm."userId" IS NOT NULL)
       ORDER BY m."createdAt" ASC
       LIMIT 200`,
      [communityId, userId],
    );

    const sealed = await realtime.seal({ query });
    return {
      realtimeUrl: process.env.NEON_REALTIME_URL || null,
      sealedQuery: sealed,
    };
  }

  async sealWalletQuery(userId: string) {
    const { rawSql } = this.getRealtimeServerSdk();
    const realtime = this.getRealtime();

    const query = rawSql(
      `SELECT "id", "userId", "available", "pending", "escrow", "usdcBalance", "updatedAt"
       FROM "Wallet"
       WHERE "userId" = $1`,
      [userId],
    );

    const sealed = await realtime.seal({ query });
    return {
      realtimeUrl: process.env.NEON_REALTIME_URL || null,
      sealedQuery: sealed,
    };
  }

  async healthSummary() {
    const [postgres, auth, fn, ai] = await Promise.all([
      this.verifyPostgres(),
      this.verifyNeonAuthJwks(),
      this.invokeFunction('hello', '/').catch((err: any) => ({
        ok: false,
        error: err?.message || 'Function invoke failed',
      })),
      this.listAiModels().catch((err: any) => ({
        ok: false,
        error: err?.message || 'AI Gateway check failed',
      })),
    ]);

    let storage: Record<string, any>;
    try {
      const s3 = this.getS3();
      const listed = await s3.send(
        new ListObjectsV2Command({
          Bucket: NEON_UPLOAD_BUCKET,
          MaxKeys: 1,
        }),
      );
      storage = {
        ok: true,
        bucket: NEON_UPLOAD_BUCKET,
        region: process.env.AWS_REGION || 'us-east-2',
        keyCountSample: listed.KeyCount ?? 0,
      };
    } catch (err: any) {
      storage = { ok: false, error: err?.message || 'Object Storage failed' };
    }

    let realtime: Record<string, any>;
    try {
      const { rawSql } = this.getRealtimeServerSdk();
      const rt = this.getRealtime();
      const sealed = await rt.seal({
        query: rawSql(`SELECT "id" FROM "Wallet" WHERE "userId" = $1`, ['health']),
      });
      realtime = {
        ok: Boolean(sealed?.capability && process.env.NEON_REALTIME_URL),
        url: process.env.NEON_REALTIME_URL || null,
        expiresAt: sealed.expiresAt,
      };
    } catch (err: any) {
      realtime = { ok: false, error: err?.message || 'Realtime seal failed' };
    }

    return {
      branch: process.env.NEON_BRANCH || null,
      branchId: process.env.NEON_BRANCH_ID || null,
      postgres,
      auth,
      functions: fn,
      objectStorage: storage,
      aiGateway: ai,
      realtime,
    };
  }
}
