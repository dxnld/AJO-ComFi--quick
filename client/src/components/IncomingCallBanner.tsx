import React, { useState } from 'react';
import { Phone, PhoneOff, Video, Volume2, VolumeX } from 'lucide-react';
import { IncomingCallAlert } from '../types';
import { AjoLogo } from './AjoLogo';
import { setRingtoneMuted } from '../utils/callRingtone';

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

  const toggleSilence = () => {
    const next = !silenced;
    setSilenced(next);
    setRingtoneMuted(next);
  };

  return (
    <div
      role="alertdialog"
      aria-label={`Incoming AJO ComFi ${call.callType} call from ${call.callerDisplayName}`}
      data-testid="incoming-call-banner"
      className="fixed top-4 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-[420px] z-[60] surface-card rounded-2xl p-4 border border-emerald-400/70 shadow-2xl space-y-3.5 bg-[var(--c-surface)]/95 backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <span className="absolute -inset-1 rounded-full bg-emerald-500/35 animate-ping" />
            <div className="relative">
              <AjoLogo size={40} />
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                AJO ComFi · Ringing
              </span>
              <span className="text-[11px] text-[var(--c-muted)]">
                · {call.callType === 'video' ? 'Video call' : 'Audio call'}
              </span>
            </div>
            <div className="font-display text-sm font-bold truncate mt-0.5">
              {call.callerDisplayName} is calling
            </div>
            <div className="text-xs text-[var(--c-muted)] truncate">
              {call.communityName} · @{call.callerUsername}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleSilence}
          aria-label={silenced ? 'Unmute ringtone' : 'Silence ringtone'}
          title={silenced ? 'Unmute ringtone' : 'Silence ringtone'}
          className="w-9 h-9 rounded-full surface-muted flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
        >
          {silenced ? (
            <VolumeX className="w-4 h-4 text-[var(--c-muted)]" />
          ) : (
            <Volume2 className="w-4 h-4 text-emerald-400" />
          )}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onDecline}
          data-testid="incoming-call-decline-btn"
          className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <PhoneOff className="w-4 h-4 shrink-0" />
          <span>Decline</span>
        </button>

        <button
          type="button"
          onClick={() => onAccept('audio')}
          data-testid="incoming-call-accept-audio-btn"
          className="min-h-[44px] rounded-xl surface-muted hover:bg-[var(--c-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Phone className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
          <span>Audio</span>
        </button>

        <button
          type="button"
          onClick={() => onAccept('video')}
          data-testid="incoming-call-accept-video-btn"
          className="btn-primary min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Video className="w-4 h-4 shrink-0" />
          <span>Video</span>
        </button>
      </div>
    </div>
  );
};
