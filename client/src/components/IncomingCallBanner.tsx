import React, { useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { IncomingCallAlert } from '../types';
import { AjoLogo } from './AjoLogo';
import { isCallAudioUnlocked, setRingtoneMuted } from '../utils/callRingtone';

interface IncomingCallBannerProps {
  call: IncomingCallAlert;
  onAccept: (mode: 'video' | 'audio') => void;
  onDecline: () => void;
}

export const IncomingCallBanner: React.FC<IncomingCallBannerProps> = ({
  call,
  onAccept,
  onDecline,
}) => {
  const [silenced, setSilenced] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const toggleSilence = () => {
    const next = !silenced;
    setSilenced(next);
    setRingtoneMuted(next);
  };

  const callerInitial = (call.callerDisplayName || call.callerUsername || 'M')
    .trim()
    .charAt(0)
    .toUpperCase();

  if (minimized) {
    return (
      <div
        role="alertdialog"
        aria-label={`Incoming AJO ComFi ${call.callType} call from ${call.callerDisplayName}`}
        data-testid="incoming-call-banner"
        className="fixed top-20 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-[400px] z-[60] surface-card rounded-2xl p-3.5 border border-emerald-400/75 shadow-2xl space-y-3 bg-[var(--c-surface)]/95 backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <span className="absolute -inset-1 rounded-full bg-emerald-500/35 animate-ping" />
              <div className="relative">
                <AjoLogo size={36} />
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                AJO ComFi · Ringing
              </div>
              <div className="text-xs font-bold truncate">
                {call.callerDisplayName} · {call.communityName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleSilence}
              aria-label={silenced ? 'Unmute ringtone' : 'Silence ringtone'}
              className="w-8 h-8 rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            >
              {silenced ? (
                <VolumeX className="w-3.5 h-3.5 text-[var(--c-muted)]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              aria-label="Expand incoming call"
              className="w-8 h-8 rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onDecline}
            data-testid="incoming-call-decline-btn"
            className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={() => onAccept('audio')}
            data-testid="incoming-call-accept-audio-btn"
            className="min-h-[40px] rounded-xl surface-muted hover:bg-[var(--c-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Phone className="w-3.5 h-3.5 text-[var(--c-lilac)]" />
            <span>Audio</span>
          </button>
          <button
            type="button"
            onClick={() => onAccept('video')}
            data-testid="incoming-call-accept-video-btn"
            className="btn-primary min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={`Incoming AJO ComFi ${call.callType} call from ${call.callerDisplayName}`}
      data-testid="incoming-call-banner"
      className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm surface-card rounded-3xl p-6 border border-emerald-400/60 shadow-2xl space-y-6 bg-[var(--c-surface)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AjoLogo size={28} />
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 truncate">
              AJO ComFi · Ringing
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleSilence}
              aria-label={silenced ? 'Unmute ringtone' : 'Silence ringtone'}
              title={silenced ? 'Unmute ringtone' : 'Silence ringtone'}
              className="w-9 h-9 rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            >
              {silenced ? (
                <VolumeX className="w-4 h-4 text-[var(--c-muted)]" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              aria-label="Minimize incoming call"
              title="Minimize"
              className="w-9 h-9 rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)]"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <div className="relative flex items-center justify-center">
            <span className="absolute w-24 h-24 rounded-full bg-emerald-500/20 animate-ping" />
            <span className="absolute w-20 h-20 rounded-full border-2 border-emerald-400/45 animate-pulse" />
            <div className="relative w-[72px] h-[72px] rounded-full surface-muted border-2 border-emerald-400/80 flex items-center justify-center font-display text-2xl font-extrabold text-[var(--c-lilac)] shadow-lg">
              {callerInitial}
            </div>
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
              <PhoneIncoming className="w-3.5 h-3.5 animate-bounce" />
              <span>
                Incoming {call.callType === 'video' ? 'video' : 'audio'} call
              </span>
            </div>
            <h2 className="font-display text-xl font-extrabold">
              {call.callerDisplayName}
            </h2>
            <p className="text-xs text-[var(--c-muted)]">
              {call.communityName} · @{call.callerUsername}
            </p>
            {!silenced && !isCallAudioUnlocked() && (
              <p className="text-[11px] text-amber-300 pt-1">
                Tap speaker icon to play ringtone audio
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onDecline}
            data-testid="incoming-call-decline-btn"
            className="min-h-[50px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex flex-col items-center justify-center gap-1"
          >
            <PhoneOff className="w-4 h-4 shrink-0" />
            <span>Decline</span>
          </button>

          <button
            type="button"
            onClick={() => onAccept('audio')}
            data-testid="incoming-call-accept-audio-btn"
            className="min-h-[50px] rounded-2xl surface-muted hover:bg-[var(--c-surface-2)] text-xs font-bold flex flex-col items-center justify-center gap-1"
          >
            <Phone className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
            <span>Audio</span>
          </button>

          <button
            type="button"
            onClick={() => onAccept('video')}
            data-testid="incoming-call-accept-video-btn"
            className="btn-primary min-h-[50px] rounded-2xl text-xs font-bold flex flex-col items-center justify-center gap-1"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>Video</span>
          </button>
        </div>
      </div>
    </div>
  );
};
