import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { getAuthToken } from '../api';
import {
  CallMediaMode,
  CallMediaState,
  CallParticipant,
  CallRoomSnapshot,
  User,
} from '../types';
import { AjoLogo } from './AjoLogo';
import { startOutgoingRingback, stopCallTones } from '../utils/callRingtone';

interface CircleVideoCallModalProps {
  communityId: string;
  communityName: string;
  user: User;
  initialMode?: 'video' | 'audio';
  embedded?: boolean;
  onClose: () => void;
  onNotify: (msg: string, bad?: boolean) => void;
  onRoomUpdate?: (snapshot: CallRoomSnapshot) => void;
}

function resolveIceServers(): RTCIceServer[] {
  const raw = (import.meta as any)?.env?.VITE_ICE_SERVERS_JSON;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // fall through to public STUN servers
    }
  }
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/video`;
}

const PeerMediaTile: React.FC<{
  participant: CallParticipant;
  stream: MediaStream | null;
  isLocal: boolean;
}> = ({ participant, stream, isLocal }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      el.play().catch(() => {
        // Autoplay fallback handled by user interaction
      });
    }
  }, [stream]);

  const hasLiveVideoTrack = Boolean(
    stream &&
      stream
        .getVideoTracks()
        .some((track) => track.readyState === 'live' && track.enabled),
  );
  const showVideo =
    hasLiveVideoTrack &&
    (participant.media.videoEnabled || participant.media.screenSharing);

  const initials = (
    participant.displayName ||
    participant.username ||
    'M'
  )
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div
      data-testid={`video-tile-${participant.userId}`}
      className="relative surface-card rounded-2xl overflow-hidden min-h-[215px] sm:min-h-[235px] flex items-center justify-center bg-[#09120d]"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`w-full h-full object-cover transition-opacity duration-200 ${
          showVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
        } ${isLocal && !participant.media.screenSharing ? '-scale-x-100' : ''}`}
      />

      {!showVideo && (
        <div className="flex flex-col items-center justify-center gap-2 pt-5 px-5 pb-16 text-center z-10">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full surface-muted border border-[var(--c-border)] flex items-center justify-center font-display text-lg sm:text-xl font-extrabold text-[var(--c-lilac)]">
            {initials}
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-white">
              {isLocal ? `${participant.displayName} (You)` : participant.displayName}
            </div>
            <div className="text-[11px] text-[var(--c-muted)]">
              {participant.media.mediaMode === 'viewer'
                ? 'Listening in viewer mode'
                : participant.media.audioEnabled
                  ? 'Camera off · Audio active'
                  : 'Camera & mic off'}
            </div>
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent flex items-center justify-between gap-2 z-20">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white truncate">
            {isLocal ? `You (${participant.displayName})` : participant.displayName}
          </div>
          <div className="text-[10px] text-white/70 truncate">
            @{participant.username}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {participant.media.screenSharing && (
            <span className="px-2 py-0.5 rounded-md bg-[var(--c-accent)] text-white text-[10px] font-semibold">
              Sharing
            </span>
          )}
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center ${
              participant.media.audioEnabled
                ? 'bg-white/15 text-white'
                : 'bg-rose-600/85 text-white'
            }`}
            title={participant.media.audioEnabled ? 'Microphone on' : 'Muted'}
          >
            {participant.media.audioEnabled ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
          </span>
        </div>
      </div>
    </div>
  );
};

export const CircleVideoCallModal: React.FC<CircleVideoCallModalProps> = ({
  communityId,
  communityName,
  user,
  initialMode = 'video',
  embedded = true,
  onClose,
  onNotify,
  onRoomUpdate,
}) => {
  const [expanded, setExpanded] = useState(!embedded);
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'error'
  >('connecting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [ringNotice, setRingNotice] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [room, setRoom] = useState<CallRoomSnapshot>({
    communityId,
    active: true,
    startedAt: null,
    participantCount: 1,
    participants: [],
  });
  const [localMedia, setLocalMedia] = useState<CallMediaState>({
    audioEnabled: true,
    videoEnabled: initialMode === 'video',
    screenSharing: false,
    mediaMode: initialMode === 'audio' ? 'audio' : 'av',
  });
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localMediaRef = useRef<CallMediaState>(localMedia);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const closedByUserRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onNotifyRef = useRef(onNotify);
  const onRoomUpdateRef = useRef(onRoomUpdate);
  const initialModeRef = useRef(initialMode);
  const iceServers = useMemo(() => resolveIceServers(), []);

  useEffect(() => {
    localMediaRef.current = localMedia;
  }, [localMedia]);

  useEffect(() => {
    onCloseRef.current = onClose;
    onNotifyRef.current = onNotify;
    onRoomUpdateRef.current = onRoomUpdate;
  }, [onClose, onNotify, onRoomUpdate]);

  const sendSignal = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const syncTracksToPeer = useCallback(
    (pc: RTCPeerConnection, stream: MediaStream | null) => {
      if (!stream) return;
      const senders = pc.getSenders();
      for (const track of stream.getTracks()) {
        const existing = senders.find((s) => s.track?.kind === track.kind);
        if (existing) {
          existing.replaceTrack(track).catch(() => {});
        } else {
          pc.addTrack(track, stream);
        }
      }
    },
    [],
  );

  const cleanupPeer = useCallback((remoteUserId: string) => {
    const pc = peersRef.current.get(remoteUserId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onnegotiationneeded = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(remoteUserId);
    }
    pendingIceRef.current.delete(remoteUserId);
    makingOfferRef.current.delete(remoteUserId);
    setRemoteStreams((prev) => {
      if (!prev[remoteUserId]) return prev;
      const next = { ...prev };
      delete next[remoteUserId];
      return next;
    });
  }, []);

  const createOrGetPeer = useCallback(
    (remoteUserId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers });
      peersRef.current.set(remoteUserId, pc);

      const activeStream = screenStreamRef.current || localStreamRef.current;
      if (activeStream) {
        syncTracksToPeer(pc, activeStream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'webrtc-ice',
            targetUserId: remoteUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const incoming = event.streams?.[0] || new MediaStream([event.track]);
        setRemoteStreams((prev) => ({
          ...prev,
          [remoteUserId]: incoming,
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          cleanupPeer(remoteUserId);
        }
      };

      pc.onnegotiationneeded = async () => {
        if (user.id <= remoteUserId && pc.signalingState === 'stable') {
          // Wait for deterministic initiator unless renegotiating already active peer
          if (!pc.currentRemoteDescription) return;
        }
        try {
          makingOfferRef.current.set(remoteUserId, true);
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendSignal({
              type: 'webrtc-offer',
              targetUserId: remoteUserId,
              sdp: pc.localDescription,
            });
          }
        } catch {
          // Ignore transient negotiation race
        } finally {
          makingOfferRef.current.set(remoteUserId, false);
        }
      };

      return pc;
    },
    [cleanupPeer, iceServers, sendSignal, syncTracksToPeer, user.id],
  );

  const initiateOffer = useCallback(
    async (remoteUserId: string) => {
      if (remoteUserId === user.id) return;
      const pc = createOrGetPeer(remoteUserId);
      if (pc.signalingState !== 'stable') return;
      try {
        makingOfferRef.current.set(remoteUserId, true);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          sendSignal({
            type: 'webrtc-offer',
            targetUserId: remoteUserId,
            sdp: pc.localDescription,
          });
        }
      } catch {
        // Peer connection closed or transient failure
      } finally {
        makingOfferRef.current.set(remoteUserId, false);
      }
    },
    [createOrGetPeer, sendSignal, user.id],
  );

  useEffect(() => {
    if (connectionState !== 'connected') return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [connectionState]);

  const acquireLocalMedia = useCallback(
    async (mode: 'video' | 'audio' = initialModeRef.current): Promise<{
      stream: MediaStream | null;
      media: CallMediaState;
      notice: string | null;
    }> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return {
          stream: null,
          media: {
            audioEnabled: false,
            videoEnabled: false,
            screenSharing: false,
            mediaMode: 'viewer',
          },
          notice:
            'Mic and camera permissions unavailable in this browser — listening live in AJO ComFi.',
        };
      }

      if (mode === 'audio') {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          return {
            stream: audioStream,
            media: {
              audioEnabled: true,
              videoEnabled: false,
              screenSharing: false,
              mediaMode: 'audio',
            },
            notice: null,
          };
        } catch {
          return {
            stream: null,
            media: {
              audioEnabled: false,
              videoEnabled: false,
              screenSharing: false,
              mediaMode: 'viewer',
            },
            notice:
              'Microphone permission unavailable — listening live in AJO ComFi.',
          };
        }
      }

      try {
        const avStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        return {
          stream: avStream,
          media: {
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            mediaMode: 'av',
          },
          notice: null,
        };
      } catch {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          return {
            stream: audioStream,
            media: {
              audioEnabled: true,
              videoEnabled: false,
              screenSharing: false,
              mediaMode: 'audio',
            },
            notice:
              'No camera detected — connected with AJO ComFi audio.',
          };
        } catch {
          return {
            stream: null,
            media: {
              audioEnabled: false,
              videoEnabled: false,
              screenSharing: false,
              mediaMode: 'viewer',
            },
            notice:
              'Camera & mic unavailable on this device — listening live in AJO ComFi.',
          };
        }
      }
    },
    [],
  );

  const applyLocalStream = useCallback(
    (stream: MediaStream | null, media: CallMediaState, notice: string | null) => {
      if (localStreamRef.current && localStreamRef.current !== stream) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      localStreamRef.current = stream;
      localMediaRef.current = media;
      setLocalStream(stream);
      setLocalMedia(media);
      setMediaNotice(notice);

      if (stream) {
        for (const [remoteId, pc] of peersRef.current.entries()) {
          syncTracksToPeer(pc, stream);
          if (user.id > remoteId || pc.currentRemoteDescription) {
            void initiateOffer(remoteId);
          }
        }
      }

      sendSignal({ type: 'media-state', media });
    },
    [initiateOffer, sendSignal, syncTracksToPeer, user.id],
  );

  useEffect(() => {
    closedByUserRef.current = false;
    let cancelled = false;
    let heartbeat: number | undefined;
    let reconnectTimer: number | undefined;

    const handleRoomSnapshot = (nextRoom: CallRoomSnapshot) => {
      setRoom(nextRoom);
      onRoomUpdateRef.current?.(nextRoom);

      const remoteIds = new Set(
        nextRoom.participants
          .map((p) => p.userId)
          .filter((id) => id !== user.id),
      );

      for (const existingPeerId of Array.from(peersRef.current.keys())) {
        if (!remoteIds.has(existingPeerId)) {
          cleanupPeer(existingPeerId);
        }
      }

      for (const remoteId of remoteIds) {
        const alreadyExists = peersRef.current.has(remoteId);
        createOrGetPeer(remoteId);
        if (!alreadyExists && user.id > remoteId) {
          void initiateOffer(remoteId);
        }
      }
    };

    const connectWs = () => {
      if (cancelled || closedByUserRef.current) return;
      const token = getAuthToken();
      if (!token) {
        setConnectionState('error');
        setErrorText('Please sign in again to join this call.');
        return;
      }

      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            communityId,
            join: true,
            media: localMediaRef.current,
            callType: initialModeRef.current,
          }),
        );
        window.clearInterval(heartbeat);
        heartbeat = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);
      };

      ws.onmessage = async (event) => {
        if (cancelled) return;
        let msg: any;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        switch (msg.type) {
          case 'authenticated':
          case 'call-joined':
          case 'room-state': {
            setConnectionState('connected');
            setErrorText(null);
            if (msg.room) {
              handleRoomSnapshot(msg.room as CallRoomSnapshot);
            }
            break;
          }
          case 'peer-left': {
            if (typeof msg.userId === 'string') {
              cleanupPeer(msg.userId);
            }
            break;
          }
          case 'call-declined': {
            const who = msg.displayName || msg.username || 'A member';
            const notice = `${who} declined the call`;
            setRingNotice(notice);
            onNotifyRef.current(notice);
            break;
          }
          case 'webrtc-offer': {
            const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
            if (!fromUserId || !msg.sdp) break;
            const pc = createOrGetPeer(fromUserId);
            const polite = user.id < fromUserId;
            const offerCollision =
              makingOfferRef.current.get(fromUserId) || pc.signalingState !== 'stable';
            if (offerCollision && !polite) {
              break;
            }
            try {
              if (offerCollision) {
                await pc.setLocalDescription({ type: 'rollback' });
              }
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              const queued = pendingIceRef.current.get(fromUserId) || [];
              pendingIceRef.current.delete(fromUserId);
              for (const candidate of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                sendSignal({
                  type: 'webrtc-answer',
                  targetUserId: fromUserId,
                  sdp: pc.localDescription,
                });
              }
            } catch {
              // Ignore malformed/stale offer
            }
            break;
          }
          case 'webrtc-answer': {
            const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
            if (!fromUserId || !msg.sdp) break;
            const pc = peersRef.current.get(fromUserId);
            if (!pc) break;
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              const queued = pendingIceRef.current.get(fromUserId) || [];
              pendingIceRef.current.delete(fromUserId);
              for (const candidate of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
              }
            } catch {
              // Ignore stale answer
            }
            break;
          }
          case 'webrtc-ice': {
            const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
            if (!fromUserId || !msg.candidate) break;
            const pc = createOrGetPeer(fromUserId);
            if (!pc.remoteDescription) {
              const list = pendingIceRef.current.get(fromUserId) || [];
              list.push(msg.candidate);
              pendingIceRef.current.set(fromUserId, list);
            } else {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
            }
            break;
          }
          case 'replaced': {
            closedByUserRef.current = true;
            onNotifyRef.current('Call continued in another window');
            onCloseRef.current();
            break;
          }
          case 'error': {
            setErrorText(msg.message || 'Could not connect to call');
            setConnectionState('error');
            break;
          }
          default:
            break;
        }
      };

      ws.onclose = () => {
        window.clearInterval(heartbeat);
        if (cancelled || closedByUserRef.current) return;
        setConnectionState('reconnecting');
        reconnectTimer = window.setTimeout(connectWs, 1_500);
      };
    };

    (async () => {
      const initial = await acquireLocalMedia();
      if (cancelled) {
        initial.stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      applyLocalStream(initial.stream, initial.media, initial.notice);
      connectWs();
    })();

    return () => {
      cancelled = true;
      closedByUserRef.current = true;
      stopCallTones();
      window.clearInterval(heartbeat);
      window.clearTimeout(reconnectTimer);

      const ws = wsRef.current;
      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'leave-call' }));
          } catch {
            // ignore
          }
        }
        ws.close();
        wsRef.current = null;
      }

      for (const peerId of Array.from(peersRef.current.keys())) {
        cleanupPeer(peerId);
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
    };
  }, [
    acquireLocalMedia,
    applyLocalStream,
    cleanupPeer,
    communityId,
    createOrGetPeer,
    initiateOffer,
    sendSignal,
    user.id,
  ]);

  const toggleMic = async () => {
    let stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) {
      if (!navigator.mediaDevices?.getUserMedia) {
        onNotify('Microphone unavailable in this browser', true);
        return;
      }
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        const nextStream = new MediaStream([
          ...(stream ? stream.getVideoTracks() : []),
          ...audioOnly.getAudioTracks(),
        ]);
        const nextMedia: CallMediaState = {
          ...localMedia,
          audioEnabled: true,
          mediaMode: localMedia.videoEnabled ? 'av' : 'audio',
        };
        localStreamRef.current = nextStream;
        setLocalStream(nextStream);
        setLocalMedia(nextMedia);
        setMediaNotice(null);
        for (const [remoteId, pc] of peersRef.current.entries()) {
          syncTracksToPeer(pc, nextStream);
          void initiateOffer(remoteId);
        }
        sendSignal({ type: 'media-state', media: nextMedia });
      } catch {
        onNotify('Microphone access unavailable on this device', true);
      }
      return;
    }

    const nextEnabled = !localMedia.audioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = nextEnabled;
    });
    const nextMedia: CallMediaState = {
      ...localMedia,
      audioEnabled: nextEnabled,
    };
    setLocalMedia(nextMedia);
    sendSignal({ type: 'media-state', media: nextMedia });
  };

  const toggleCamera = async () => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) {
      if (!navigator.mediaDevices?.getUserMedia) {
        onNotify('Camera unavailable in this browser', true);
        return;
      }
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        const nextStream = new MediaStream([
          ...(stream ? stream.getAudioTracks() : []),
          ...camStream.getVideoTracks(),
        ]);
        const nextMedia: CallMediaState = {
          ...localMedia,
          videoEnabled: true,
          mediaMode: 'av',
        };
        localStreamRef.current = nextStream;
        setLocalStream(nextStream);
        setLocalMedia(nextMedia);
        setMediaNotice(null);
        for (const [remoteId, pc] of peersRef.current.entries()) {
          syncTracksToPeer(pc, nextStream);
          void initiateOffer(remoteId);
        }
        sendSignal({ type: 'media-state', media: nextMedia });
      } catch {
        onNotify('Camera access unavailable on this device', true);
      }
      return;
    }

    const nextEnabled = !localMedia.videoEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = nextEnabled;
    });
    const nextMedia: CallMediaState = {
      ...localMedia,
      videoEnabled: nextEnabled,
      mediaMode: nextEnabled ? 'av' : localMedia.audioEnabled ? 'audio' : 'viewer',
    };
    setLocalMedia(nextMedia);
    sendSignal({ type: 'media-state', media: nextMedia });
  };

  const toggleScreenShare = async () => {
    if (localMedia.screenSharing && screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const fallbackStream = localStreamRef.current;
      for (const [remoteId, pc] of peersRef.current.entries()) {
        if (fallbackStream) {
          syncTracksToPeer(pc, fallbackStream);
        }
        void initiateOffer(remoteId);
      }
      const nextMedia: CallMediaState = { ...localMedia, screenSharing: false };
      setLocalMedia(nextMedia);
      setLocalStream(fallbackStream);
      sendSignal({ type: 'media-state', media: nextMedia });
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      onNotify('Screen sharing is not supported in this browser', true);
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = display;
      const videoTrack = display.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (screenStreamRef.current) {
            screenStreamRef.current = null;
            setLocalStream(localStreamRef.current);
            const resetMedia: CallMediaState = {
              ...localMediaRef.current,
              screenSharing: false,
            };
            setLocalMedia(resetMedia);
            sendSignal({ type: 'media-state', media: resetMedia });
            for (const [remoteId, pc] of peersRef.current.entries()) {
              if (localStreamRef.current) {
                syncTracksToPeer(pc, localStreamRef.current);
              }
              void initiateOffer(remoteId);
            }
          }
        };
      }

      for (const [remoteId, pc] of peersRef.current.entries()) {
        syncTracksToPeer(pc, display);
        void initiateOffer(remoteId);
      }
      setLocalStream(display);
      const nextMedia: CallMediaState = { ...localMedia, screenSharing: true };
      setLocalMedia(nextMedia);
      sendSignal({ type: 'media-state', media: nextMedia });
    } catch {
      onNotify('Screen share cancelled', true);
    }
  };

  const retryMediaDevices = async () => {
    const res = await acquireLocalMedia();
    applyLocalStream(res.stream, res.media, res.notice);
    if (!res.notice) {
      onNotify('Camera and microphone connected');
    }
  };

  const handleLeave = () => {
    closedByUserRef.current = true;
    stopCallTones();
    sendSignal({ type: 'leave-call' });
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    onCloseRef.current();
  };

  const ringCircleMembers = () => {
    sendSignal({ type: 'ring-circle' });
    startOutgoingRingback();
    onNotifyRef.current(`Ringing members in ${communityName} again`);
  };

  const localParticipant: CallParticipant = useMemo(() => {
    const fromRoom = room.participants.find((p) => p.userId === user.id);
    if (fromRoom) {
      return { ...fromRoom, media: localMedia };
    }
    return {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      joinedAt: new Date().toISOString(),
      media: localMedia,
    };
  }, [localMedia, room.participants, user.displayName, user.id, user.username]);

  const remoteParticipants = useMemo(
    () => room.participants.filter((p) => p.userId !== user.id),
    [room.participants, user.id],
  );

  useEffect(() => {
    if (connectionState === 'connected' && remoteParticipants.length === 0) {
      startOutgoingRingback();
      return () => stopCallTones();
    }
    stopCallTones();
    return undefined;
  }, [connectionState, remoteParticipants.length]);

  const totalCount = Math.max(1, room.participants.length);
  const gridColsClass =
    totalCount === 1
      ? 'grid-cols-1 max-w-2xl mx-auto'
      : totalCount === 2
        ? 'grid-cols-1 sm:grid-cols-2 max-w-5xl mx-auto'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-6xl mx-auto';

  const canShareScreen =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getDisplayMedia);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const statusLabel =
    connectionState === 'connected'
      ? remoteParticipants.length === 0
        ? `Ringing · ${mins}:${secs}`
        : `${totalCount} in call · ${mins}:${secs}`
      : connectionState === 'reconnecting'
        ? 'Reconnecting...'
        : connectionState === 'error'
          ? 'Disconnected'
          : 'Connecting...';

  return (
    <div
      role={expanded ? 'dialog' : 'region'}
      aria-modal={expanded ? true : undefined}
      aria-label={`AJO ComFi ${communityName} call`}
      data-testid="circle-video-call-modal"
      className={
        expanded
          ? 'fixed inset-0 z-50 bg-[var(--c-bg)] flex flex-col'
          : 'surface-card rounded-2xl overflow-hidden border border-emerald-500/45 flex flex-col'
      }
    >
      <header
        className={`px-3.5 py-2.5 border-b border-[var(--c-border)] bg-[var(--c-surface)]/95 flex items-center justify-between gap-2.5 ${
          expanded ? 'backdrop-blur-md px-4 py-3' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <AjoLogo size={32} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-bold truncate">
                {communityName}
              </h2>
              <span className="text-[11px] font-semibold text-[var(--c-lilac)] shrink-0">
                · {localMedia.videoEnabled ? 'Video' : 'Audio'}
              </span>
            </div>
            <p
              data-testid="video-call-status"
              className="text-[11px] text-[var(--c-muted)] flex items-center gap-1.5 mt-0.5 num truncate"
            >
              {localMedia.videoEnabled ? (
                <Video className="w-3 h-3 text-[var(--c-accent)] shrink-0" />
              ) : (
                <Phone className="w-3 h-3 text-[var(--c-accent)] shrink-0" />
              )}
              <span className="truncate">AJO ComFi · {statusLabel}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {embedded && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="min-h-[38px] min-w-[38px] rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
              aria-label={expanded ? 'Return call to chat screen' : 'Expand call view'}
              title={expanded ? 'Dock in chat' : 'Full screen'}
            >
              {expanded ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}
          {expanded && (
            <button
              type="button"
              onClick={handleLeave}
              className="min-h-[38px] min-w-[38px] rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
              aria-label="Leave call"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {(errorText || mediaNotice) && (
        <div className="px-3.5 pt-2.5">
          <div
            className={`max-w-5xl mx-auto rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
              errorText
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-[var(--c-border)] surface-muted text-[var(--c-muted)]'
            }`}
          >
            <span>{errorText || mediaNotice}</span>
            {mediaNotice && !errorText && (
              <button
                type="button"
                onClick={retryMediaDevices}
                className="min-h-[32px] px-2.5 rounded-lg surface-card font-semibold text-[var(--c-text)] inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--c-surface-2)]"
              >
                <RefreshCw className="w-3 h-3" />
                Retry cam &amp; mic
              </button>
            )}
          </div>
        </div>
      )}

      <div className={expanded ? 'flex-1 overflow-y-auto p-4' : 'p-3.5'}>
        <div className={`grid ${gridColsClass} gap-3 w-full`}>
          <PeerMediaTile
            participant={localParticipant}
            stream={localStream}
            isLocal
          />
          {remoteParticipants.map((p) => (
            <PeerMediaTile
              key={p.userId}
              participant={p}
              stream={remoteStreams[p.userId] || null}
              isLocal={false}
            />
          ))}
        </div>

        {remoteParticipants.length === 0 && (
          <div
            data-testid="call-ringing-status"
            className="mt-3 surface-muted rounded-xl px-3.5 py-2.5 text-[11px] text-[var(--c-muted)] flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="truncate">
                {ringNotice
                  ? `${ringNotice} · Still ringing ${communityName}...`
                  : `Ringing members in ${communityName}...`}
              </span>
            </div>
            <button
              type="button"
              onClick={ringCircleMembers}
              data-testid="ring-members-btn"
              className="min-h-[30px] px-2.5 rounded-lg surface-card hover:bg-[var(--c-surface-2)] text-[var(--c-text)] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Phone className="w-3 h-3 text-emerald-400" />
              <span>Ring again</span>
            </button>
          </div>
        )}
      </div>

      <footer className="px-3.5 py-3 border-t border-[var(--c-border)] bg-[var(--c-surface)]/95">
        <div className="max-w-xl mx-auto flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={toggleMic}
            aria-label={localMedia.audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
            data-testid="video-toggle-mic-btn"
            className={`min-h-[44px] min-w-[44px] px-3.5 rounded-full font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              localMedia.audioEnabled
                ? 'surface-muted hover:bg-[var(--c-surface-2)]'
                : 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
            }`}
          >
            {localMedia.audioEnabled ? (
              <Mic className="w-4 h-4 shrink-0" />
            ) : (
              <MicOff className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {localMedia.audioEnabled ? 'Mute' : 'Unmute'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            aria-label={localMedia.videoEnabled ? 'Turn camera off' : 'Turn camera on'}
            data-testid="video-toggle-cam-btn"
            className={`min-h-[44px] min-w-[44px] px-3.5 rounded-full font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              localMedia.videoEnabled
                ? 'surface-muted hover:bg-[var(--c-surface-2)]'
                : 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
            }`}
          >
            {localMedia.videoEnabled ? (
              <Video className="w-4 h-4 shrink-0" />
            ) : (
              <VideoOff className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {localMedia.videoEnabled ? 'Camera' : 'Cam off'}
            </span>
          </button>

          {canShareScreen && (
            <button
              type="button"
              onClick={toggleScreenShare}
              aria-label={localMedia.screenSharing ? 'Stop sharing screen' : 'Share screen'}
              className={`min-h-[44px] min-w-[44px] px-3.5 rounded-full font-semibold text-xs hidden sm:inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                localMedia.screenSharing
                  ? 'btn-primary'
                  : 'surface-muted hover:bg-[var(--c-surface-2)]'
              }`}
            >
              <MonitorUp className="w-4 h-4 shrink-0" />
              <span>{localMedia.screenSharing ? 'Stop share' : 'Share'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLeave}
            data-testid="video-leave-call-btn"
            className="min-h-[44px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <PhoneOff className="w-4 h-4 shrink-0" />
            <span>Leave call</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
