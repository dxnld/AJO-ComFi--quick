import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { VideoCallRooms } from './video-call-rooms';

describe('VideoCallRooms', () => {
  it('starts a room on first join, isolates rooms by communityId, and cleans up on last leave', () => {
    const rooms = new VideoCallRooms();

    const empty = rooms.getRoomSnapshot('c1');
    assert.equal(empty.active, false);
    assert.equal(empty.participantCount, 0);

    const joinA = rooms.joinRoom(
      'c1',
      'sock-1',
      { userId: 'u1', username: 'ada', displayName: 'Ada' },
      { audioEnabled: true, videoEnabled: false, mediaMode: 'audio' },
      '2026-12-15T10:00:00.000Z',
    );
    assert.equal(joinA.roomStarted, true);
    assert.equal(joinA.joinedNew, true);
    assert.equal(joinA.replacedSocketId, null);
    assert.equal(joinA.snapshot.active, true);
    assert.equal(joinA.snapshot.callType, 'audio');
    assert.equal(joinA.snapshot.startedAt, '2026-12-15T10:00:00.000Z');
    assert.equal(joinA.snapshot.participantCount, 1);
    assert.equal(joinA.snapshot.participants[0].media.videoEnabled, false);
    assert.equal(joinA.snapshot.participants[0].media.mediaMode, 'audio');
    assert.equal(rooms.getRoomMeta('c1')?.initiator.userId, 'u1');

    const joinB = rooms.joinRoom(
      'c1',
      'sock-2',
      { userId: 'u2', username: 'tunde', displayName: 'Tunde' },
      undefined,
      '2026-12-15T10:00:05.000Z',
    );
    assert.equal(joinB.roomStarted, false);
    assert.equal(joinB.snapshot.participantCount, 2);
    assert.equal(joinB.snapshot.startedAt, '2026-12-15T10:00:00.000Z');
    assert.equal(rooms.getRoomSnapshot('c2').active, false);

    const leaveA = rooms.leaveBySocket('c1', 'sock-1');
    assert.equal(leaveA.removedParticipant?.userId, 'u1');
    assert.equal(leaveA.roomEnded, false);
    assert.equal(leaveA.snapshot.active, true);
    assert.equal(leaveA.snapshot.participantCount, 1);

    const leaveB = rooms.leaveBySocket('c1', 'sock-2');
    assert.equal(leaveB.removedParticipant?.userId, 'u2');
    assert.equal(leaveB.roomEnded, true);
    assert.equal(leaveB.snapshot.active, false);
    assert.equal(leaveB.snapshot.participantCount, 0);
    assert.deepEqual(rooms.listActiveCommunityIds(), []);
  });

  it('tracks per-call declines and resets them when a fresh call starts', () => {
    const rooms = new VideoCallRooms();
    rooms.joinRoom(
      'c1',
      'sock-1',
      { userId: 'u1', username: 'ada', displayName: 'Ada' },
      { audioEnabled: false, videoEnabled: false, mediaMode: 'viewer' },
      '2026-12-15T10:00:00.000Z',
      'video',
    );
    assert.equal(rooms.getRoomMeta('c1')?.callType, 'video');
    assert.equal(rooms.markDeclined('c1', 'u1'), false);
    assert.equal(rooms.markDeclined('c1', 'u2'), true);
    assert.equal(rooms.markDeclined('c1', 'u2'), false);
    assert.equal(rooms.hasDeclined('c1', 'u2'), true);

    rooms.leaveBySocket('c1', 'sock-1');
    assert.equal(rooms.hasDeclined('c1', 'u2'), false);
  });

  it('handles reconnect socket replacement idempotently without kicking the new socket on stale disconnect', () => {
    const rooms = new VideoCallRooms();

    rooms.joinRoom('c1', 'sock-old', {
      userId: 'u1',
      username: 'ada',
      displayName: 'Ada',
    });

    const reconnect = rooms.joinRoom(
      'c1',
      'sock-new',
      { userId: 'u1', username: 'ada', displayName: 'Ada' },
      { audioEnabled: false, videoEnabled: true, mediaMode: 'av' },
    );

    assert.equal(reconnect.joinedNew, false);
    assert.equal(reconnect.replacedSocketId, 'sock-old');
    assert.equal(reconnect.snapshot.participantCount, 1);
    assert.equal(rooms.getSocketId('c1', 'u1'), 'sock-new');

    // Disconnecting the old socket must NOT drop the reconnected participant
    const staleLeave = rooms.leaveBySocket('c1', 'sock-old');
    assert.equal(staleLeave.removedParticipant, null);
    assert.equal(staleLeave.snapshot.participantCount, 1);
    assert.equal(rooms.isParticipantSocket('c1', 'u1', 'sock-new'), true);
    assert.equal(rooms.isParticipantSocket('c1', 'u1', 'sock-old'), false);
  });

  it('only lets the active participant socket mutate media state', () => {
    const rooms = new VideoCallRooms();
    rooms.joinRoom('c1', 'sock-1', {
      userId: 'u1',
      username: 'ada',
      displayName: 'Ada',
    });

    const denied = rooms.setMediaState('c1', 'u1', 'wrong-sock', {
      audioEnabled: false,
    });
    assert.equal(denied.updated, false);
    assert.equal(denied.snapshot.participants[0].media.audioEnabled, true);

    const allowed = rooms.setMediaState('c1', 'u1', 'sock-1', {
      audioEnabled: false,
      screenSharing: true,
    });
    assert.equal(allowed.updated, true);
    assert.equal(allowed.participant?.media.audioEnabled, false);
    assert.equal(allowed.participant?.media.screenSharing, true);
  });
});
