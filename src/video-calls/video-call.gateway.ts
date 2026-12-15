import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { PrismaService } from '../prisma.service';
import {
  CallMediaState,
  CallRoomSnapshot,
  CallType,
  VideoCallRooms,
} from './video-call-rooms';

interface SocketContext {
  socketId: string;
  ws: WebSocket;
  userId: string | null;
  username: string;
  displayName: string;
  communityId: string | null;
  scope: 'circle' | 'user' | null;
  isAlive: boolean;
  authTimer?: ReturnType<typeof setTimeout>;
}

@Injectable()
export class VideoCallGateway implements OnModuleDestroy {
  private wss: WebSocketServer | null = null;
  private httpServer: HttpServer | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private rooms = new VideoCallRooms();
  private watchersByCommunity = new Map<string, Set<WebSocket>>();
  private userSocketsByUserId = new Map<string, Set<WebSocket>>();
  private contexts = new Map<WebSocket, SocketContext>();
  private socketsById = new Map<string, WebSocket>();

  private readonly onUpgradeBound = (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    void this.handleUpgrade(req, socket, head);
  };

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  attachToHttpServer(server: HttpServer) {
    if (this.httpServer === server && this.wss) return;
    this.httpServer = server;
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 256 * 1024,
    });

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    server.on('upgrade', this.onUpgradeBound);

    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.wss) return;
      for (const ws of this.wss.clients) {
        const ctx = this.contexts.get(ws);
        if (!ctx) continue;
        if (!ctx.isAlive) {
          ws.terminate();
          continue;
        }
        ctx.isAlive = false;
        if (ws.readyState === WebSocket.OPEN) {
          ws.ping();
        }
      }
    }, 25_000);
  }

  onModuleDestroy() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.httpServer) {
      this.httpServer.off('upgrade', this.onUpgradeBound);
      this.httpServer = null;
    }
    if (this.wss) {
      for (const client of this.wss.clients) {
        try {
          client.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
      this.wss.close();
      this.wss = null;
    }
    this.watchersByCommunity.clear();
    this.userSocketsByUserId.clear();
    this.contexts.clear();
    this.socketsById.clear();
  }

  async assertCommunityCallAccess(communityId: string, userId: string) {
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { id: true, name: true, ownerId: true, status: true },
    });
    if (!community) {
      throw new NotFoundException('Circle not found');
    }
    if (community.ownerId !== userId) {
      const member = await this.prisma.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId } },
        select: { id: true },
      });
      if (!member) {
        throw new ForbiddenException('Join this circle to join its video call');
      }
    }
    return community;
  }

  getRoomSnapshot(communityId: string): CallRoomSnapshot {
    return this.rooms.getRoomSnapshot(communityId);
  }

  private async handleUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) {
    if (!this.wss) {
      socket.destroy();
      return;
    }

    let pathname = '';
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      pathname = url.pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws/video') {
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss?.emit('connection', ws, req);
    });
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage) {
    const socketId = randomUUID();
    const ctx: SocketContext = {
      socketId,
      ws,
      userId: null,
      username: '',
      displayName: '',
      communityId: null,
      scope: null,
      isAlive: true,
    };
    this.contexts.set(ws, ctx);
    this.socketsById.set(socketId, ws);

    ctx.authTimer = setTimeout(() => {
      if (!ctx.userId && ws.readyState === WebSocket.OPEN) {
        this.sendJson(ws, { type: 'error', message: 'Authentication timeout' });
        ws.close(4001, 'Auth timeout');
      }
    }, 8_000);

    ws.on('pong', () => {
      ctx.isAlive = true;
    });

    ws.on('message', (raw) => {
      void this.handleMessage(ws, ctx, raw.toString());
    });

    ws.on('close', () => {
      this.cleanupSocket(ws, ctx);
    });

    ws.on('error', () => {
      this.cleanupSocket(ws, ctx);
    });

    // Optional query-string authentication fallback
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const token = url.searchParams.get('token');
      const communityId = url.searchParams.get('communityId');
      const mode = url.searchParams.get('mode');
      if (token && communityId) {
        void this.authenticateContext(ws, ctx, {
          token,
          communityId,
          joinImmediately: mode === 'call',
        });
      }
    } catch {
      // Wait for explicit auth frame
    }
  }

  private async authenticateContext(
    ws: WebSocket,
    ctx: SocketContext,
    params: {
      token: string;
      communityId: string;
      joinImmediately?: boolean;
      media?: Partial<CallMediaState>;
      callType?: CallType;
    },
  ) {
    if (ctx.userId) return;
    if (!params.token || !params.communityId) {
      this.sendJson(ws, { type: 'error', message: 'Missing token or circle ID' });
      ws.close(4001, 'Missing credentials');
      return;
    }

    try {
      const payload = await this.jwt.verifyAsync<{ sub?: string }>(params.token);
      if (!payload?.sub) {
        throw new Error('Invalid token payload');
      }

      const [user, community] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: payload.sub },
          select: { id: true, username: true, displayName: true, status: true },
        }),
        this.assertCommunityCallAccess(params.communityId, payload.sub),
      ]);

      if (!user || user.status !== 'ACTIVE') {
        throw new ForbiddenException('Account is not active');
      }

      if (ctx.authTimer) {
        clearTimeout(ctx.authTimer);
        ctx.authTimer = undefined;
      }

      ctx.userId = user.id;
      ctx.username = user.username || 'member';
      ctx.displayName = user.displayName || user.username || 'Member';
      ctx.communityId = community.id;
      ctx.scope = 'circle';

      let watchers = this.watchersByCommunity.get(community.id);
      if (!watchers) {
        watchers = new Set();
        this.watchersByCommunity.set(community.id, watchers);
      }
      watchers.add(ws);

      this.sendJson(ws, {
        type: 'authenticated',
        userId: ctx.userId,
        communityId: ctx.communityId,
        room: this.rooms.getRoomSnapshot(community.id),
      });

      if (params.joinImmediately) {
        await this.joinCall(ws, ctx, params.media, params.callType);
      }
    } catch (err: any) {
      this.sendJson(ws, {
        type: 'error',
        message: err?.message || 'Authentication failed',
      });
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(4003, 'Unauthorized');
      }
    }
  }

  private async authenticateUserInbox(
    ws: WebSocket,
    ctx: SocketContext,
    token: string,
  ) {
    if (ctx.userId) return;
    if (!token) {
      this.sendJson(ws, { type: 'error', message: 'Missing token' });
      ws.close(4001, 'Missing token');
      return;
    }

    try {
      const payload = await this.jwt.verifyAsync<{ sub?: string }>(token);
      if (!payload?.sub) {
        throw new Error('Invalid token payload');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, username: true, displayName: true, status: true },
      });
      if (!user || user.status !== 'ACTIVE') {
        throw new ForbiddenException('Account is not active');
      }

      if (ctx.authTimer) {
        clearTimeout(ctx.authTimer);
        ctx.authTimer = undefined;
      }

      ctx.userId = user.id;
      ctx.username = user.username || 'member';
      ctx.displayName = user.displayName || user.username || 'Member';
      ctx.communityId = null;
      ctx.scope = 'user';

      let userSockets = this.userSocketsByUserId.get(user.id);
      if (!userSockets) {
        userSockets = new Set();
        this.userSocketsByUserId.set(user.id, userSockets);
      }
      userSockets.add(ws);

      this.sendJson(ws, {
        type: 'user-authenticated',
        userId: user.id,
      });

      await this.pushActiveRingingCallsToUser(ws, user.id);
    } catch (err: any) {
      this.sendJson(ws, {
        type: 'error',
        message: err?.message || 'Authentication failed',
      });
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(4003, 'Unauthorized');
      }
    }
  }

  private async handleMessage(ws: WebSocket, ctx: SocketContext, raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      this.sendJson(ws, { type: 'error', message: 'Invalid JSON payload' });
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      this.sendJson(ws, { type: 'pong', ts: Date.now() });
      return;
    }

    if (msg.type === 'auth-user') {
      await this.authenticateUserInbox(
        ws,
        ctx,
        typeof msg.token === 'string' ? msg.token : '',
      );
      return;
    }

    if (msg.type === 'auth') {
      const requestedCallType: CallType | undefined =
        msg.callType === 'audio' || msg.callType === 'video' ? msg.callType : undefined;
      await this.authenticateContext(ws, ctx, {
        token: typeof msg.token === 'string' ? msg.token : '',
        communityId: typeof msg.communityId === 'string' ? msg.communityId : '',
        joinImmediately: Boolean(msg.join),
        media: msg.media && typeof msg.media === 'object' ? msg.media : undefined,
        callType: requestedCallType,
      });
      return;
    }

    if (!ctx.userId) {
      this.sendJson(ws, { type: 'error', message: 'Authenticate first' });
      return;
    }

    if (msg.type === 'decline-call') {
      const targetCommunityId =
        typeof msg.communityId === 'string' && msg.communityId
          ? msg.communityId
          : ctx.communityId;
      if (!targetCommunityId) return;
      await this.handleDeclineCall(ctx, targetCommunityId);
      return;
    }

    if (!ctx.communityId) {
      this.sendJson(ws, { type: 'error', message: 'Join a circle channel first' });
      return;
    }

    switch (msg.type) {
      case 'join-call': {
        const requestedCallType: CallType | undefined =
          msg.callType === 'audio' || msg.callType === 'video' ? msg.callType : undefined;
        await this.joinCall(
          ws,
          ctx,
          msg.media && typeof msg.media === 'object' ? msg.media : undefined,
          requestedCallType,
        );
        break;
      }
      case 'leave-call': {
        this.leaveCall(ctx);
        break;
      }
      case 'media-state': {
        if (!msg.media || typeof msg.media !== 'object') return;
        const result = this.rooms.setMediaState(
          ctx.communityId,
          ctx.userId,
          ctx.socketId,
          msg.media,
        );
        if (result.updated) {
          this.broadcastRoomState(ctx.communityId, result.snapshot);
        }
        break;
      }
      case 'webrtc-offer':
      case 'webrtc-answer':
      case 'webrtc-ice': {
        this.relayWebRtcSignal(ctx, msg);
        break;
      }
      case 'ring-circle': {
        await this.handleRingCircle(ctx);
        break;
      }
      default:
        break;
    }
  }

  private async joinCall(
    ws: WebSocket,
    ctx: SocketContext,
    media?: Partial<CallMediaState>,
    callType?: CallType,
  ) {
    if (!ctx.userId || !ctx.communityId) return;

    const community = await this.prisma.community.findUnique({
      where: { id: ctx.communityId },
      select: {
        id: true,
        name: true,
        ownerId: true,
        status: true,
        members: { select: { userId: true } },
      },
    });
    if (!community || community.status === 'CANCELLED' || community.status === 'ARCHIVED') {
      this.sendJson(ws, {
        type: 'error',
        message: 'Video calls are closed for archived or cancelled circles',
      });
      return;
    }

    const joined = this.rooms.joinRoom(
      ctx.communityId,
      ctx.socketId,
      {
        userId: ctx.userId,
        username: ctx.username,
        displayName: ctx.displayName,
      },
      media,
      undefined,
      callType,
    );

    if (joined.replacedSocketId) {
      const oldWs = this.socketsById.get(joined.replacedSocketId);
      if (oldWs && oldWs !== ws && oldWs.readyState === WebSocket.OPEN) {
        this.sendJson(oldWs, {
          type: 'replaced',
          message: 'You joined this call from another window',
        });
        oldWs.close(4009, 'Replaced by newer call session');
      }
    }

    this.sendJson(ws, {
      type: 'call-joined',
      userId: ctx.userId,
      room: joined.snapshot,
    });

    this.broadcastRoomState(ctx.communityId, joined.snapshot);

    // Dismiss any incoming ring banner on the joining user's own tabs
    this.sendToUserSockets(ctx.userId, {
      type: 'call-dismissed',
      communityId: ctx.communityId,
    });

    // Notify all other circle members when a new call starts
    if (joined.roomStarted) {
      const recipientIds = new Set<string>([
        community.ownerId,
        ...community.members.map((m) => m.userId),
      ]);
      recipientIds.delete(ctx.userId);

      const callPayload = {
        type: 'incoming-call',
        call: {
          communityId: community.id,
          communityName: community.name,
          callerUserId: ctx.userId,
          callerUsername: ctx.username,
          callerDisplayName: ctx.displayName,
          callType: joined.snapshot.callType || 'video',
          startedAt: joined.snapshot.startedAt || new Date().toISOString(),
        },
      };

      for (const recipientId of recipientIds) {
        this.sendToUserSockets(recipientId, callPayload);
      }
    }
  }

  private leaveCall(ctx: SocketContext) {
    if (!ctx.communityId) return;
    const communityId = ctx.communityId;
    const left = this.rooms.leaveBySocket(communityId, ctx.socketId);
    if (left.removedParticipant) {
      this.broadcastToCallParticipants(
        communityId,
        {
          type: 'peer-left',
          userId: left.removedParticipant.userId,
        },
        left.removedParticipant.userId,
      );
      this.broadcastRoomState(communityId, left.snapshot);

      if (left.roomEnded) {
        void this.notifyCommunityCallEnded(communityId);
      }
    }
  }

  private async handleDeclineCall(ctx: SocketContext, communityId: string) {
    if (!ctx.userId) return;
    try {
      await this.assertCommunityCallAccess(communityId, ctx.userId);
    } catch {
      return;
    }
    const recorded = this.rooms.markDeclined(communityId, ctx.userId);
    this.sendToUserSockets(ctx.userId, {
      type: 'call-dismissed',
      communityId,
    });
    if (recorded) {
      this.broadcastToCallParticipants(
        communityId,
        {
          type: 'call-declined',
          communityId,
          userId: ctx.userId,
          username: ctx.username,
          displayName: ctx.displayName,
        },
        ctx.userId,
      );
    }
  }

  private async handleRingCircle(ctx: SocketContext) {
    if (!ctx.userId || !ctx.communityId) return;
    if (!this.rooms.isParticipantSocket(ctx.communityId, ctx.userId, ctx.socketId)) {
      return;
    }
    const meta = this.rooms.getRoomMeta(ctx.communityId);
    if (!meta) return;

    const community = await this.prisma.community.findUnique({
      where: { id: ctx.communityId },
      select: {
        id: true,
        name: true,
        ownerId: true,
        status: true,
        members: { select: { userId: true } },
      },
    });
    if (!community || community.status === 'CANCELLED' || community.status === 'ARCHIVED') {
      return;
    }

    const recipientIds = new Set<string>([
      community.ownerId,
      ...community.members.map((m) => m.userId),
    ]);
    recipientIds.delete(ctx.userId);

    const callPayload = {
      type: 'incoming-call',
      call: {
        communityId: community.id,
        communityName: community.name,
        callerUserId: meta.initiator.userId,
        callerUsername: meta.initiator.username,
        callerDisplayName: meta.initiator.displayName,
        callType: meta.callType,
        startedAt: meta.startedAt,
      },
    };

    for (const recipientId of recipientIds) {
      if (this.rooms.hasDeclined(community.id, recipientId)) continue;
      if (this.rooms.getSocketId(community.id, recipientId)) continue;
      this.sendToUserSockets(recipientId, callPayload);
    }
  }

  async getActiveRingingCallsForUser(userId: string) {
    const activeIds = this.rooms.listActiveCommunityIds();
    if (activeIds.length === 0) return [];

    const ringingMeta = activeIds
      .map((cid) => this.rooms.getRoomMeta(cid))
      .filter((meta): meta is NonNullable<typeof meta> => {
        if (!meta) return false;
        if (meta.participantCount !== 1) return false;
        if (meta.initiator.userId === userId) return false;
        if (this.rooms.hasDeclined(meta.communityId, userId)) return false;
        const ageMs = Date.now() - Date.parse(meta.startedAt);
        return !Number.isNaN(ageMs) && ageMs < 120_000;
      });

    if (ringingMeta.length === 0) return [];

    const communities = await this.prisma.community.findMany({
      where: {
        id: { in: ringingMeta.map((m) => m.communityId) },
        status: { notIn: ['CANCELLED', 'ARCHIVED'] },
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
      select: { id: true, name: true },
    });

    const nameById = new Map(communities.map((c) => [c.id, c.name]));
    return ringingMeta
      .map((meta) => {
        const name = nameById.get(meta.communityId);
        if (!name) return null;
        return {
          communityId: meta.communityId,
          communityName: name,
          callerUserId: meta.initiator.userId,
          callerUsername: meta.initiator.username,
          callerDisplayName: meta.initiator.displayName,
          callType: meta.callType,
          startedAt: meta.startedAt,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }

  private async pushActiveRingingCallsToUser(ws: WebSocket, userId: string) {
    const calls = await this.getActiveRingingCallsForUser(userId);
    for (const call of calls) {
      this.sendJson(ws, {
        type: 'incoming-call',
        call,
      });
    }
  }

  private async notifyCommunityCallEnded(communityId: string) {
    try {
      const community = await this.prisma.community.findUnique({
        where: { id: communityId },
        select: { ownerId: true, members: { select: { userId: true } } },
      });
      if (!community) return;
      const recipientIds = new Set<string>([
        community.ownerId,
        ...community.members.map((m) => m.userId),
      ]);
      for (const uid of recipientIds) {
        this.sendToUserSockets(uid, {
          type: 'call-ended',
          communityId,
        });
      }
    } catch {
      // ignore non-fatal DB lookup errors during shutdown
    }
  }

  private sendToUserSockets(userId: string, payload: unknown) {
    const sockets = this.userSocketsByUserId.get(userId);
    if (!sockets || sockets.size === 0) return;
    const serialized = JSON.stringify(payload);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }

  private relayWebRtcSignal(ctx: SocketContext, msg: any) {
    if (!ctx.userId || !ctx.communityId) return;
    if (!this.rooms.isParticipantSocket(ctx.communityId, ctx.userId, ctx.socketId)) {
      return;
    }

    const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
    if (!targetUserId || targetUserId === ctx.userId) return;

    const targetSocketId = this.rooms.getSocketId(ctx.communityId, targetUserId);
    if (!targetSocketId) return;

    const targetWs = this.socketsById.get(targetSocketId);
    if (!targetWs || targetWs.readyState !== WebSocket.OPEN) return;

    if (msg.type === 'webrtc-offer' || msg.type === 'webrtc-answer') {
      if (!msg.sdp || typeof msg.sdp !== 'object') return;
      this.sendJson(targetWs, {
        type: msg.type,
        fromUserId: ctx.userId,
        sdp: msg.sdp,
      });
      return;
    }

    if (msg.type === 'webrtc-ice') {
      if (!msg.candidate || typeof msg.candidate !== 'object') return;
      this.sendJson(targetWs, {
        type: 'webrtc-ice',
        fromUserId: ctx.userId,
        candidate: msg.candidate,
      });
    }
  }

  private cleanupSocket(ws: WebSocket, ctx: SocketContext) {
    if (ctx.authTimer) {
      clearTimeout(ctx.authTimer);
      ctx.authTimer = undefined;
    }
    this.socketsById.delete(ctx.socketId);
    this.contexts.delete(ws);

    if (ctx.userId) {
      const userSockets = this.userSocketsByUserId.get(ctx.userId);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          this.userSocketsByUserId.delete(ctx.userId);
        }
      }
    }

    if (ctx.communityId) {
      const watchers = this.watchersByCommunity.get(ctx.communityId);
      if (watchers) {
        watchers.delete(ws);
        if (watchers.size === 0) {
          this.watchersByCommunity.delete(ctx.communityId);
        }
      }
      this.leaveCall(ctx);
    }
  }

  private broadcastRoomState(communityId: string, snapshot: CallRoomSnapshot) {
    const watchers = this.watchersByCommunity.get(communityId);
    if (!watchers) return;
    const payload = JSON.stringify({
      type: 'room-state',
      room: snapshot,
    });
    for (const watcher of watchers) {
      if (watcher.readyState === WebSocket.OPEN) {
        watcher.send(payload);
      }
    }
  }

  private broadcastToCallParticipants(
    communityId: string,
    data: unknown,
    excludeUserId?: string,
  ) {
    const snapshot = this.rooms.getRoomSnapshot(communityId);
    const serialized = JSON.stringify(data);
    for (const p of snapshot.participants) {
      if (excludeUserId && p.userId === excludeUserId) continue;
      const sid = this.rooms.getSocketId(communityId, p.userId);
      if (!sid) continue;
      const targetWs = this.socketsById.get(sid);
      if (targetWs && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(serialized);
      }
    }
  }

  private sendJson(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
