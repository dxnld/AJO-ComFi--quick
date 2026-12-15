export type CallMediaMode = 'av' | 'audio' | 'viewer';
export type CallType = 'video' | 'audio';

export interface CallMediaState {
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  mediaMode: CallMediaMode;
}

export interface CallParticipant {
  userId: string;
  username: string;
  displayName: string;
  joinedAt: string;
  media: CallMediaState;
}

export interface CallRoomSnapshot {
  communityId: string;
  active: boolean;
  callType?: CallType | null;
  startedAt: string | null;
  participantCount: number;
  participants: CallParticipant[];
}

export interface CallRoomMeta {
  communityId: string;
  startedAt: string;
  callType: CallType;
  initiator: {
    userId: string;
    username: string;
    displayName: string;
  };
  participantCount: number;
}

interface InternalParticipant {
  socketId: string;
  participant: CallParticipant;
}

interface InternalRoom {
  communityId: string;
  startedAt: string;
  callType: CallType;
  initiator: {
    userId: string;
    username: string;
    displayName: string;
  };
  declinedUserIds: Set<string>;
  participants: Map<string, InternalParticipant>;
}

const DEFAULT_MEDIA: CallMediaState = {
  audioEnabled: true,
  videoEnabled: true,
  screenSharing: false,
  mediaMode: 'av',
};

export function sanitizeMediaState(
  input?: Partial<CallMediaState> | null,
  fallback: CallMediaState = DEFAULT_MEDIA,
): CallMediaState {
  const mode: CallMediaMode =
    input?.mediaMode === 'audio' || input?.mediaMode === 'viewer' || input?.mediaMode === 'av'
      ? input.mediaMode
      : fallback.mediaMode;
  return {
    audioEnabled:
      typeof input?.audioEnabled === 'boolean' ? input.audioEnabled : fallback.audioEnabled,
    videoEnabled:
      typeof input?.videoEnabled === 'boolean' ? input.videoEnabled : fallback.videoEnabled,
    screenSharing:
      typeof input?.screenSharing === 'boolean' ? input.screenSharing : fallback.screenSharing,
    mediaMode: mode,
  };
}

export class VideoCallRooms {
  private rooms = new Map<string, InternalRoom>();

  joinRoom(
    communityId: string,
    socketId: string,
    user: { userId: string; username: string; displayName: string },
    media?: Partial<CallMediaState> | null,
    nowIso: string = new Date().toISOString(),
    requestedCallType?: CallType,
  ): {
    snapshot: CallRoomSnapshot;
    joinedNew: boolean;
    roomStarted: boolean;
    replacedSocketId: string | null;
    participant: CallParticipant;
  } {
    let room = this.rooms.get(communityId);
    let roomStarted = false;
    if (!room) {
      roomStarted = true;
      const inferredType: CallType =
        requestedCallType === 'audio' || requestedCallType === 'video'
          ? requestedCallType
          : media?.mediaMode === 'audio' || media?.videoEnabled === false
            ? 'audio'
            : 'video';
      room = {
        communityId,
        startedAt: nowIso,
        callType: inferredType,
        initiator: {
          userId: user.userId,
          username: user.username,
          displayName: user.displayName,
        },
        declinedUserIds: new Set(),
        participants: new Map(),
      };
      this.rooms.set(communityId, room);
    }

    room.declinedUserIds.delete(user.userId);
    const existing = room.participants.get(user.userId);
    let replacedSocketId: string | null = null;
    let joinedNew = false;

    if (existing) {
      if (existing.socketId !== socketId) {
        replacedSocketId = existing.socketId;
      }
      existing.socketId = socketId;
      existing.participant = {
        ...existing.participant,
        username: user.username,
        displayName: user.displayName,
        media: sanitizeMediaState(media, existing.participant.media),
      };
    } else {
      joinedNew = true;
      room.participants.set(user.userId, {
        socketId,
        participant: {
          userId: user.userId,
          username: user.username,
          displayName: user.displayName,
          joinedAt: nowIso,
          media: sanitizeMediaState(media, DEFAULT_MEDIA),
        },
      });
    }

    return {
      snapshot: this.toSnapshot(communityId, room),
      joinedNew,
      roomStarted,
      replacedSocketId,
      participant: room.participants.get(user.userId)!.participant,
    };
  }

  leaveBySocket(
    communityId: string,
    socketId: string,
  ): {
    snapshot: CallRoomSnapshot;
    removedParticipant: CallParticipant | null;
    roomEnded: boolean;
  } {
    const room = this.rooms.get(communityId);
    if (!room) {
      return {
        snapshot: this.emptySnapshot(communityId),
        removedParticipant: null,
        roomEnded: false,
      };
    }

    let removedParticipant: CallParticipant | null = null;
    for (const [uid, entry] of room.participants.entries()) {
      if (entry.socketId === socketId) {
        removedParticipant = entry.participant;
        room.participants.delete(uid);
        break;
      }
    }

    if (!removedParticipant) {
      return {
        snapshot: this.toSnapshot(communityId, room),
        removedParticipant: null,
        roomEnded: false,
      };
    }

    if (room.participants.size === 0) {
      this.rooms.delete(communityId);
      return {
        snapshot: this.emptySnapshot(communityId),
        removedParticipant,
        roomEnded: true,
      };
    }

    return {
      snapshot: this.toSnapshot(communityId, room),
      removedParticipant,
      roomEnded: false,
    };
  }

  markDeclined(communityId: string, userId: string): boolean {
    const room = this.rooms.get(communityId);
    if (!room) return false;
    if (room.participants.has(userId)) return false;
    if (room.declinedUserIds.has(userId)) return false;
    room.declinedUserIds.add(userId);
    return true;
  }

  hasDeclined(communityId: string, userId: string): boolean {
    return this.rooms.get(communityId)?.declinedUserIds.has(userId) ?? false;
  }

  getRoomMeta(communityId: string): CallRoomMeta | null {
    const room = this.rooms.get(communityId);
    if (!room || room.participants.size === 0) return null;
    return {
      communityId: room.communityId,
      startedAt: room.startedAt,
      callType: room.callType,
      initiator: { ...room.initiator },
      participantCount: room.participants.size,
    };
  }

  setMediaState(
    communityId: string,
    userId: string,
    socketId: string,
    media: Partial<CallMediaState>,
  ): {
    updated: boolean;
    snapshot: CallRoomSnapshot;
    participant: CallParticipant | null;
  } {
    const room = this.rooms.get(communityId);
    if (!room) {
      return {
        updated: false,
        snapshot: this.emptySnapshot(communityId),
        participant: null,
      };
    }

    const entry = room.participants.get(userId);
    if (!entry || entry.socketId !== socketId) {
      return {
        updated: false,
        snapshot: this.toSnapshot(communityId, room),
        participant: null,
      };
    }

    entry.participant = {
      ...entry.participant,
      media: sanitizeMediaState(media, entry.participant.media),
    };

    return {
      updated: true,
      snapshot: this.toSnapshot(communityId, room),
      participant: entry.participant,
    };
  }

  getSocketId(communityId: string, userId: string): string | null {
    return this.rooms.get(communityId)?.participants.get(userId)?.socketId || null;
  }

  isParticipantSocket(communityId: string, userId: string, socketId: string): boolean {
    const current = this.getSocketId(communityId, userId);
    return current !== null && current === socketId;
  }

  getRoomSnapshot(communityId: string): CallRoomSnapshot {
    const room = this.rooms.get(communityId);
    if (!room) return this.emptySnapshot(communityId);
    return this.toSnapshot(communityId, room);
  }

  listActiveCommunityIds(): string[] {
    return Array.from(this.rooms.keys());
  }

  private emptySnapshot(communityId: string): CallRoomSnapshot {
    return {
      communityId,
      active: false,
      callType: null,
      startedAt: null,
      participantCount: 0,
      participants: [],
    };
  }

  private toSnapshot(communityId: string, room: InternalRoom): CallRoomSnapshot {
    const participants = Array.from(room.participants.values()).map((e) => ({
      ...e.participant,
      media: { ...e.participant.media },
    }));
    return {
      communityId,
      active: participants.length > 0,
      callType: room.callType,
      startedAt: room.startedAt,
      participantCount: participants.length,
      participants,
    };
  }
}
