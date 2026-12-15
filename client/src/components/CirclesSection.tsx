import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Ban,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Info,
  ListOrdered,
  Lock,
  LogOut,
  MessageSquare,
  MoreVertical,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Users,
  Video,
} from 'lucide-react';
import {
  createRealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';
import { apiCall, getAuthToken, naira, shortDate } from '../api';
import {
  ArchivedCircleItem,
  CallRoomSnapshot,
  CircleMessage,
  CircleProgress,
  CommunityDetail,
  CommunitySummary,
  ContributionItem,
  FormerMemberItem,
  MyPosition,
  PendingCallLaunch,
  ReviewData,
  TabName,
  User,
} from '../types';
import { SegmentedRing } from './AjoLogo';
import { SpiderEmptyState } from './SpiderEmptyState';
import { AgentBadge } from './AgentsSection';
import { CircleVideoCallModal } from './CircleVideoCallModal';

export const CirclesListView: React.FC<{
  myCircles: CommunitySummary[];
  publicCircles: CommunitySummary[];
  circleQ: string;
  onSearchChange: (q: string) => void;
  onOpenCircle: (id: string) => void;
  onJoinCircle: (id: string) => Promise<void>;
  onOpenCreate: () => void;
}> = ({
  myCircles,
  publicCircles,
  circleQ,
  onSearchChange,
  onOpenCircle,
  onJoinCircle,
  onOpenCreate,
}) => {
  const [listMode, setListMode] = useState<'active' | 'archive'>('active');
  const [archivedCircles, setArchivedCircles] = useState<ArchivedCircleItem[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setArchiveLoading(true);
    apiCall<ArchivedCircleItem[]>('/communities/archive')
      .then((rows) => {
        if (active) setArchivedCircles(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setArchivedCircles([]);
      })
      .finally(() => {
        if (active) setArchiveLoading(false);
      });
    return () => {
      active = false;
    };
  }, [myCircles]);

  const joinedIds = new Set(myCircles.map((c) => c.id));
  const activeCircles = myCircles.filter(
    (c) => c.status !== 'CANCELLED' && c.status !== 'ARCHIVED',
  );
  const query = circleQ.trim().toLowerCase();
  const matchingPublic = query
    ? publicCircles.filter(
        (c) =>
          !joinedIds.has(c.id) &&
          c.status === 'FILLING' &&
          c.name.toLowerCase().includes(query),
      )
    : [];

  const decisionLabel = (d?: string | null) => {
    if (d === 'JOIN_AGAIN') return 'Joined again';
    if (d === 'EXITED') return 'Exited group';
    if (d === 'ADMIN_JOIN_AGAIN') return 'Admin · Joined again';
    if (d === 'ADMIN_CLOSED') return 'Admin · Closed last';
    return 'Archived';
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 relative pb-16">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {listMode === 'archive' && (
            <button
              type="button"
              onClick={() => setListMode('active')}
              className="w-9 h-9 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
              aria-label="Back to circles"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {listMode === 'archive' ? 'Archive' : 'Circles'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() =>
            setListMode((m) => (m === 'archive' ? 'active' : 'archive'))
          }
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 border ${
            listMode === 'archive'
              ? 'bg-[var(--c-accent)] text-[#0a120d] border-transparent'
              : 'surface-card border-[var(--c-border)] text-[var(--c-text)] hover:bg-[var(--c-surface-2)]'
          }`}
        >
          <Archive className="w-3.5 h-3.5" />
          Archive ({archivedCircles.length})
        </button>
      </div>

      {listMode === 'archive' ? (
        <div className="space-y-4">
          <p className="text-xs text-[var(--c-muted)] leading-relaxed">
            Closed groups and saved member records after every cycle and payout finished, plus groups cancelled before the draw.
          </p>
          {archiveLoading ? (
            <div className="surface-card rounded-2xl p-6 text-xs text-[var(--c-muted)]">
              Loading archive list...
            </div>
          ) : archivedCircles.length === 0 ? (
            <SpiderEmptyState
              title="No archived groups yet"
              body="When all cycles complete and the admin accepts last to close a group, the group and its member records appear here."
            />
          ) : (
            <div className="space-y-4">
              {archivedCircles.map((item) => (
                <div
                  key={item.id}
                  className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-base font-bold truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-[var(--c-muted)] mt-0.5 num">
                        {naira(item.contributionAmount)} ·{' '}
                        {item.frequency.toLowerCase()} ·{' '}
                        {item.status === 'CANCELLED'
                          ? `Cancelled ${shortDate(item.cancelledAt || item.createdAt)}`
                          : `Closed ${shortDate(item.archivedAt || item.createdAt)}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCircle(item.id)}
                      className="min-h-[38px] px-3.5 rounded-xl surface-muted text-xs font-semibold hover:bg-[var(--c-surface-2)] shrink-0 whitespace-nowrap"
                    >
                      Open
                    </button>
                  </div>

                  {item.members.length > 0 ? (
                    <div className="divide-y divide-[var(--c-border)] border-t border-[var(--c-border)] pt-1">
                      {item.members.map((m) => (
                        <div
                          key={m.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {m.displayName || m.username} (@{m.username})
                            </div>
                            <div className="text-[11px] text-[var(--c-muted)] num">
                              {m.payoutPosition ? `Turn #${m.payoutPosition} · ` : ''}
                              {decisionLabel(m.decision)}
                              {typeof m.totalCollected === 'number' && m.totalCollected > 0
                                ? ` · Collected ${naira(m.totalCollected)}`
                                : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="num font-bold">{m.finalScore}</div>
                            <div className="text-[10px] text-[var(--c-muted)]">
                              Ajo Score
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[var(--c-muted)] border-t border-[var(--c-border)] pt-2.5">
                      {item.status === 'CANCELLED'
                        ? 'Cancelled by admin before payout draw.'
                        : 'No saved member archive entries.'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--c-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={circleQ}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Find groups to join"
              className="w-full min-h-[48px] rounded-full surface-card pl-11 pr-4 text-sm outline-none focus:ring-2 focus:ring-[var(--c-lilac)]"
            />
          </div>

          {query ? (
            <div className="space-y-3">
              <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
                GROUPS YOU CAN JOIN
              </div>
              {matchingPublic.length === 0 ? (
                <div className="surface-card rounded-2xl p-5 text-xs text-[var(--c-muted)]">
                  No open public groups match "{circleQ}".
                </div>
              ) : (
                <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                  {matchingPublic.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold shrink-0">
                          {c.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{c.name}</div>
                          <div className="text-xs text-[var(--c-muted)]">
                            {naira(c.contributionAmount)} {c.frequency.toLowerCase()}{' '}
                            ·{' '}
                            <span className="num">
                              {c.memberCount ?? 0} of {c.memberLimit}
                            </span>{' '}
                            joined
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinCircle(c.id)}
                        className="min-h-[40px] rounded-full surface-muted px-4 text-xs font-semibold hover:bg-[var(--c-accent)] hover:text-white transition-colors shrink-0 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Join
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                Only open groups you have not joined show up. Full and private
                groups are hidden.
              </p>
            </div>
          ) : activeCircles.length === 0 ? (
            <SpiderEmptyState
              title="No active circles yet"
              body="Search for a group to join, or start your own with the green button."
            />
          ) : (
            <div className="space-y-3">
              <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
                YOUR CIRCLES
              </div>
              <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                {activeCircles.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenCircle(c.id)}
                    className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)] first:rounded-t-2xl last:rounded-b-2xl"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold text-[var(--c-lilac)] shrink-0">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{c.name}</div>
                        <div className="text-xs text-[var(--c-muted)]">
                          {naira(c.contributionAmount)} · {c.frequency.toLowerCase()}
                          {c.status === 'COMPLETED'
                            ? ' · All cycles finished · Open chat'
                            : ''}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--c-muted)] shrink-0" />
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                Only active and filling groups appear here. Closed groups move to Archive.
              </p>
            </div>
          )}

          {!query &&
            publicCircles.filter((c) => !joinedIds.has(c.id) && c.status === 'FILLING')
              .length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="text-[11px] font-bold tracking-wider uppercase text-[var(--c-muted)]">
                  OPEN PUBLIC GROUPS
                </div>
                <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                  {publicCircles
                    .filter((c) => !joinedIds.has(c.id) && c.status === 'FILLING')
                    .map((c) => (
                      <div
                        key={c.id}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-sm font-bold shrink-0">
                            {c.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{c.name}</div>
                            <div className="text-xs text-[var(--c-muted)]">
                              {naira(c.contributionAmount)} {c.frequency.toLowerCase()}{' '}
                              ·{' '}
                              <span className="num">
                                {c.memberCount ?? 0} of {c.memberLimit}
                              </span>{' '}
                              joined
                              {c.agentCount && c.agentCount > 0
                                ? ` · ${c.agentCount} agent`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinCircle(c.id)}
                          className="min-h-[40px] rounded-full surface-muted px-4 text-xs font-semibold hover:bg-[var(--c-accent)] hover:text-white transition-colors shrink-0 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Join
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}
        </>
      )}

      <button
        type="button"
        onClick={onOpenCreate}
        className="btn-primary fixed bottom-20 right-5 lg:bottom-8 lg:right-8 z-30 w-14 h-14 rounded-2xl shadow-xl flex items-center justify-center"
        aria-label="Create an Ajo"
        title="Create an Ajo"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="5" r="2.2" fill="currentColor" />
          <circle cx="12" cy="19" r="2.2" fill="currentColor" />
          <circle cx="5" cy="12" r="2.2" fill="currentColor" />
          <circle cx="19" cy="12" r="2.2" fill="currentColor" />
          <path
            d="M12 8.5V15.5M8.5 12H15.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
};

export const CreateCircleView: React.FC<{
  user: User;
  onBack: () => void;
  onCreated: (id: string) => Promise<void>;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({ user, onBack, onCreated, onNotify }) => {
  const [name, setName] = useState('');
  const [contributionAmount, setContributionAmount] = useState('5000');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'>(
    'WEEKLY',
  );
  const [memberLimit, setMemberLimit] = useState('5');
  const [payoutOrder, setPayoutOrder] = useState<'RANDOM' | 'ADMIN_ASSIGNED'>(
    'RANDOM',
  );
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PRIVATE');
  const [graceDays, setGraceDays] = useState('3');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await apiCall<{ id: string }>(
        `/communities/owner/${user.id}`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            contributionAmount: Number(contributionAmount),
            frequency,
            memberLimit: Number(memberLimit),
            payoutOrder,
            visibility,
            graceDays: Number(graceDays),
          }),
        },
      );
      onNotify('Ajo circle created');
      await onCreated(created.id);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-lg font-bold">Create an Ajo</h1>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Group name
        </label>
        <input
          type="text"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Market Women Ajo"
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Contribution (₦)
        </label>
        <input
          type="number"
          min={500}
          required
          value={contributionAmount}
          onChange={(e) => setContributionAmount(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Each member pays this every cycle.
        </p>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Members
        </label>
        <input
          type="number"
          min={2}
          max={1000}
          required
          value={memberLimit}
          onChange={(e) => setMemberLimit(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">
          Between 2 and 30 (up to 1000).
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">Frequency</label>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['WEEKLY', 'Weekly'],
              ['BIWEEKLY', 'Biweekly'],
              ['MONTHLY', 'Monthly'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFrequency(val)}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold border ${
                frequency === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">
          Who can join
        </label>
        <div className="flex gap-2">
          {(
            [
              ['PRIVATE', 'Private'],
              ['PUBLIC', 'Public'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setVisibility(val)}
              className={`min-h-[38px] rounded-full px-5 text-xs font-semibold border ${
                visibility === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-[var(--c-muted)]">
          Payout order method
        </label>
        <div className="flex gap-2">
          {(
            [
              ['RANDOM', 'Draw randomly'],
              ['ADMIN_ASSIGNED', 'Set by hand'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPayoutOrder(val)}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold border ${
                payoutOrder === val
                  ? 'border-[var(--c-lilac)] surface-card text-[var(--c-text)]'
                  : 'border-[var(--c-border)] surface-card text-[var(--c-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs text-[var(--c-muted)] mb-1.5">
          Grace days after the due date
        </label>
        <input
          type="number"
          min={1}
          max={7}
          required
          value={graceDays}
          onChange={(e) => setGraceDays(e.target.value)}
          className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm num outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
        />
        <p className="text-[11px] text-[var(--c-muted)] mt-1">1 to 7 days.</p>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5"
      >
        <Plus className="w-4 h-4" />
        {busy ? 'Creating...' : 'Create Ajo'}
      </button>
    </form>
  );
};

export const CircleDetailView: React.FC<{
  communityId: string;
  user: User;
  pendingCallLaunch?: PendingCallLaunch | null;
  onConsumeCallLaunch?: () => void;
  onCallActiveChange?: (communityId: string | null) => void;
  onBack: () => void;
  onRefreshGlobal: () => Promise<void>;
  onReviewThenPin: (data: ReviewData) => void;
  onNotify: (msg: string, bad?: boolean) => void;
}> = ({
  communityId,
  user,
  pendingCallLaunch,
  onConsumeCallLaunch,
  onCallActiveChange,
  onBack,
  onRefreshGlobal,
  onReviewThenPin,
  onNotify,
}) => {
  const [circle, setCircle] = useState<CommunityDetail | null>(null);
  const [progress, setProgress] = useState<CircleProgress | null>(null);
  const [myPos, setMyPos] = useState<MyPosition | null>(null);
  const [contributions, setContributions] = useState<ContributionItem[]>([]);
  const [messages, setMessages] = useState<CircleMessage[]>([]);
  const [former, setFormer] = useState<FormerMemberItem[]>([]);
  const [msgText, setMsgText] = useState('');
  const [subView, setSubView] = useState<
    'detail' | 'chat' | 'schedule' | 'members' | 'info' | 'admin' | 'former'
  >('detail');
  const [menuOpen, setMenuOpen] = useState(false);
  const [absentIds, setAbsentIds] = useState<string[]>([]);
  const [manualOrder, setManualOrder] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState<'all' | 'humans' | 'agents'>(
    'all',
  );
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [callRoom, setCallRoom] = useState<CallRoomSnapshot | null>(null);
  const [videoCallOpen, setVideoCallOpen] = useState(false);
  const [callLaunchMode, setCallLaunchMode] = useState<'video' | 'audio'>('video');
  const [loading, setLoading] = useState(true);

  const launchCall = (mode: 'video' | 'audio') => {
    setCallLaunchMode(mode);
    setVideoCallOpen(true);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const detail = await apiCall<CommunityDetail>(
        `/communities/${communityId}`,
      );
      setCircle(detail);
      setManualOrder(detail.members.map((m) => m.userId));
      const [contribs, msgs] = await Promise.all([
        apiCall<ContributionItem[]>(
          `/communities/${communityId}/contributions`,
        ),
        apiCall<CircleMessage[]>(`/communities/${communityId}/messages`),
      ]);
      setContributions(contribs);
      setMessages(msgs);

      if (detail.isMember || detail.isOwner) {
        const [prog, form, callSnap] = await Promise.all([
          apiCall<CircleProgress>(`/communities/${communityId}/progress`).catch(
            () => null,
          ),
          apiCall<FormerMemberItem[]>(
            `/communities/${communityId}/former-members`,
          ).catch(() => []),
          apiCall<CallRoomSnapshot>(`/communities/${communityId}/call`).catch(
            () => null,
          ),
        ]);
        setProgress(prog);
        setFormer(form);
        if (callSnap) setCallRoom(callSnap);
      }
      if (detail.isMember) {
        const pos = await apiCall<MyPosition>(
          `/communities/${communityId}/my-position`,
        ).catch(() => null);
        setMyPos(pos);
      }
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSubView('detail');
    setMenuOpen(false);
    setVideoCallOpen(false);
    setCallRoom(null);
    void loadAll();
  }, [communityId]);

  useEffect(() => {
    onCallActiveChange?.(videoCallOpen ? communityId : null);
    return () => {
      onCallActiveChange?.(null);
    };
  }, [videoCallOpen, communityId, onCallActiveChange]);

  useEffect(() => {
    if (!pendingCallLaunch || pendingCallLaunch.communityId !== communityId) {
      return;
    }
    if (!circle || circle.id !== communityId) return;
    if (
      (!circle.isMember && !circle.isOwner) ||
      circle.status === 'CANCELLED' ||
      circle.status === 'ARCHIVED'
    ) {
      onConsumeCallLaunch?.();
      return;
    }
    setSubView('chat');
    setCallLaunchMode(pendingCallLaunch.mode);
    setVideoCallOpen(true);
    onConsumeCallLaunch?.();
  }, [pendingCallLaunch, communityId, circle, onConsumeCallLaunch]);

  useEffect(() => {
    if (
      videoCallOpen ||
      (!circle?.isMember && !circle?.isOwner) ||
      circle?.status === 'CANCELLED' ||
      circle?.status === 'ARCHIVED'
    ) {
      return;
    }

    const token = getAuthToken();
    if (!token) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let heartbeat: number | undefined;

    const connectWatcher = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/video`);

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(
          JSON.stringify({
            type: 'auth',
            token,
            communityId,
            join: false,
          }),
        );
        window.clearInterval(heartbeat);
        heartbeat = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(event.data));
          if (
            (msg.type === 'authenticated' || msg.type === 'room-state') &&
            msg.room
          ) {
            setCallRoom(msg.room as CallRoomSnapshot);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        window.clearInterval(heartbeat);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connectWatcher, 4_000);
        }
      };
    };

    connectWatcher();

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [communityId, circle?.isMember, circle?.isOwner, circle?.status, videoCallOpen]);

  useEffect(() => {
    if (subView !== 'chat' || (!circle?.isMember && !circle?.isOwner)) return;

    let cancelled = false;
    let client: ReturnType<typeof createRealtimeClient> | null = null;
    let sub: { unsubscribe: () => void; renew: (q: SealedLiveQuery<any>) => Promise<void> } | null = null;
    let renewTimer: number | undefined;

    type LiveMsgRow = {
      id: string;
      communityId: string;
      userId: string;
      content: string;
      createdAt: string | Date;
      username: string;
      displayName: string;
    };

    const scheduleRenew = (expiresAt: number) => {
      const delay = Math.max(10_000, expiresAt - Date.now() - 15_000);
      window.clearTimeout(renewTimer);
      renewTimer = window.setTimeout(async () => {
        if (cancelled || !sub) return;
        try {
          const fresh = await apiCall<{
            realtimeUrl: string | null;
            sealedQuery: SealedLiveQuery<LiveMsgRow>;
          }>(`/realtime/circles/${communityId}/seal`, { method: 'POST' });
          if (!cancelled && fresh.sealedQuery) {
            await sub.renew(fresh.sealedQuery);
            scheduleRenew(fresh.sealedQuery.expiresAt);
          }
        } catch {
          // Graceful fallback to manual/HTTP refresh
        }
      }, delay);
    };

    (async () => {
      try {
        const res = await apiCall<{
          realtimeUrl: string | null;
          sealedQuery: SealedLiveQuery<LiveMsgRow>;
        }>(`/realtime/circles/${communityId}/seal`, { method: 'POST' });
        if (cancelled || !res.realtimeUrl || !res.sealedQuery) return;

        client = createRealtimeClient({ url: res.realtimeUrl });
        const subscription = client.subscribe<LiveMsgRow>(res.sealedQuery);
        sub = subscription;

        subscription.onChange((snapshot) => {
          if (cancelled || !snapshot.data) return;
          setMessages(
            snapshot.data.map((r) => ({
              id: r.id,
              communityId: r.communityId,
              userId: r.userId,
              content: r.content,
              createdAt:
                r.createdAt instanceof Date
                  ? r.createdAt.toISOString()
                  : String(r.createdAt),
              user: {
                username: r.username,
                displayName: r.displayName,
              },
            })),
          );
        });

        scheduleRenew(res.sealedQuery.expiresAt);
      } catch {
        // Fallback silently to standard HTTP fetch
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(renewTimer);
      sub?.unsubscribe();
      client?.close();
    };
  }, [subView, communityId, circle?.isMember, circle?.isOwner]);

  const handleJoin = async () => {
    try {
      await apiCall(`/communities/${communityId}/join/${user.id}`, {
        method: 'POST',
      });
      onNotify('Joined circle');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleRandomDraw = async () => {
    try {
      await apiCall(`/communities/${communityId}/draw`, {
        method: 'POST',
        body: JSON.stringify({ absentUserIds: absentIds }),
      });
      onNotify('Random draw completed');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleAssignOrder = async () => {
    try {
      await apiCall(`/communities/${communityId}/positions`, {
        method: 'POST',
        body: JSON.stringify({ order: manualOrder }),
      });
      onNotify('Payout order saved');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const moveMember = (idx: number, dir: -1 | 1) => {
    const next = [...manualOrder];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setManualOrder(next);
  };

  const handleContribute = () => {
    if (!circle) return;
    const amount = Number(circle.contributionAmount);
    onReviewThenPin({
      screenTitle: 'Review payment',
      summaryVerb: 'Paying into circle',
      summaryTarget: circle.name,
      title: `Contribute ${naira(amount)} to ${circle.name}`,
      subtitle: `Cycle ${progress?.cycle || circle.currentCycle} of ${progress?.totalCycles || circle.memberLimit}`,
      amount,
      rows: [
        { label: 'Circle', value: circle.name },
        { label: 'Cycle', value: `${progress?.cycle || circle.currentCycle}` },
        { label: 'Fee', value: '₦0' },
      ],
      back: 'circle' as TabName,
      pinLabel: `to ${circle.name}`,
      exec: async (pin) => {
        const res = await apiCall(
          `/communities/${communityId}/contribute/${user.id}`,
          {
            method: 'POST',
            body: JSON.stringify({ pin }),
          },
        );
        await Promise.all([loadAll(), onRefreshGlobal()]);
        return {
          title: res.cycleComplete
            ? 'Contribution & payout complete'
            : 'Contribution paid',
          amount,
          reference: res.contribution?.id || 'CONTRIB',
          status: 'COMPLETED',
          fee: '₦0',
          details: [
            { label: 'Circle', value: circle.name },
            { label: 'Cycle', value: String(res.contribution?.cycle || '') },
          ],
          back: 'circle',
        };
      },
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    try {
      await apiCall(`/communities/${communityId}/messages/${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ content: msgText.trim() }),
      });
      setMsgText('');
      const msgs = await apiCall<CircleMessage[]>(
        `/communities/${communityId}/messages`,
      );
      setMessages(msgs);
    } catch (e: any) {
      onNotify(e.message, true);
    }
  };

  const handleCancelGroup = async () => {
    setLifecycleBusy(true);
    try {
      await apiCall(`/communities/${communityId}/cancel`, {
        method: 'POST',
      });
      setCancelConfirmOpen(false);
      onNotify('Group cancelled before draw');
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleEndDecision = async (decision: 'JOIN_AGAIN' | 'EXITED') => {
    setLifecycleBusy(true);
    try {
      await apiCall(`/communities/${communityId}/end-decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotify(
        decision === 'JOIN_AGAIN'
          ? 'Saved choice: Join again for next round'
          : 'Saved choice: Exit group',
      );
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleCloseAndArchive = async (
    action: 'CLOSE_AND_ARCHIVE' | 'JOIN_AGAIN_AND_CLOSE',
  ) => {
    setLifecycleBusy(true);
    try {
      const res = await apiCall<{ renewedName?: string | null }>(
        `/communities/${communityId}/close-archive`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        },
      );
      onNotify(
        res?.renewedName
          ? `Group archived & "${res.renewedName}" created`
          : 'Group closed and member records saved to archive list',
      );
      await Promise.all([loadAll(), onRefreshGlobal()]);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setLifecycleBusy(false);
    }
  };

  if (loading || !circle) {
    return (
      <div className="max-w-lg mx-auto surface-card rounded-2xl p-6 text-sm text-[var(--c-muted)]">
        Loading circle...
      </div>
    );
  }

  const cycleTotal = progress?.totalCycles || circle.memberLimit;
  const currentCycle = progress?.cycle || circle.currentCycle;
  const collected = progress?.collected ?? 0;
  const target =
    progress?.target ?? Number(circle.contributionAmount) * circle.memberLimit;
  const paidIdsThisCycle = new Set(
    contributions
      .filter((c) => c.cycle === currentCycle && c.userId)
      .map((c) => c.userId!),
  );
  const agentMembers = circle.agentMembers || [];
  const totalJoinedCount = circle.members.length + agentMembers.length;
  const ownerMember = circle.members.find((m) => m.userId === circle.ownerId);
  const latestMsg = messages[messages.length - 1];
  const stepDays =
    circle.frequency === 'MONTHLY'
      ? 30
      : circle.frequency === 'BIWEEKLY'
        ? 14
        : 7;

  const copyInvite = async () => {
    try {
      await navigator.clipboard?.writeText(
        `Join "${circle.name}" on AJO ComFi (${naira(circle.contributionAmount)} ${circle.frequency.toLowerCase()})`,
      );
      onNotify('Invite details copied');
    } catch {
      onNotify(`Share circle name "${circle.name}" to invite members`);
    }
  };

  const goInnerBack = () => {
    if (subView === 'former') setSubView('admin');
    else if (subView !== 'detail') {
      setVideoCallOpen(false);
      setSubView('detail');
    } else onBack();
  };

  const canVideoCall =
    Boolean(circle.isMember || circle.isOwner) &&
    circle.status !== 'CANCELLED' &&
    circle.status !== 'ARCHIVED';

  return (
    <div className="max-w-lg mx-auto space-y-5 relative">
      {subView === 'detail' && (
        <>
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBack}
                className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="font-display text-lg font-bold truncate">
                {circle.name}
              </h1>
            </div>
            <span className="px-3 py-1 rounded-full surface-card text-[11px] font-bold text-emerald-400 shrink-0">
              {circle.status}
            </span>
          </div>

          <div className="surface-card rounded-2xl p-6 flex flex-col items-center space-y-5">
            <SegmentedRing
              total={progress?.memberCount || circle.memberLimit}
              paidCount={progress?.contributedCount || 0}
              minePaid={Boolean(progress?.iContributed)}
              size={188}
              strokeWidth={14}
              centerLabel={
                <div className="px-4">
                  <div className="num text-2xl font-extrabold tracking-tight">
                    {naira(collected)}
                  </div>
                  <div className="text-xs text-[var(--c-muted)] mt-0.5">
                    of {naira(target)}
                  </div>
                  <div className="text-[11px] text-[var(--c-muted)] mt-0.5">
                    Cycle {currentCycle} of {cycleTotal}
                  </div>
                </div>
              }
            />

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[var(--c-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-text)]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-lilac)]" />
                You
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--c-border)]" />
                Not paid yet
              </span>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="num text-lg font-extrabold">
                {naira(circle.contributionAmount)}
              </span>
              <span className="text-xs text-[var(--c-muted)]">
                {circle.status === 'CANCELLED'
                  ? 'Cancelled before draw'
                  : circle.status === 'ARCHIVED'
                    ? 'Closed & archived'
                    : circle.status === 'FILLING'
                      ? `${totalJoinedCount}/${circle.memberLimit} joined${agentMembers.length > 0 ? ` · ${agentMembers.length} agent` : ''}`
                      : progress?.finished
                        ? 'All cycles complete'
                        : !progress?.drawn
                          ? 'Waiting for draw'
                          : progress?.iContributed
                            ? 'Paid this cycle'
                            : `Grace: ${circle.graceDays} days`}
              </span>
            </div>

            {circle.status === 'CANCELLED' ? (
              <div className="rounded-xl surface-muted px-4 py-3 text-xs text-[var(--c-muted)] flex items-center gap-2">
                <Ban className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  This group was cancelled by the admin before the payout draw.
                </span>
              </div>
            ) : circle.status === 'ARCHIVED' ? (
              <div className="space-y-2.5">
                <div className="rounded-xl surface-muted px-4 py-3 text-xs text-[var(--c-muted)] flex items-center gap-2">
                  <Archive className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Group closed and archived. All member records are saved in the archive list.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('former')}
                  className="w-full min-h-[44px] rounded-xl surface-muted text-xs font-semibold hover:bg-[var(--c-surface-2)]"
                >
                  View saved member archive
                </button>
              </div>
            ) : circle.status === 'COMPLETED' &&
              circle.lifecycle?.completion?.eligibleForEndPrompt ? (
              <div className="space-y-2.5">
                <div className="rounded-xl surface-muted px-4 py-3 text-xs text-[var(--c-text)] leading-relaxed">
                  All cycles finished, every member collected their payout, and all financial commitments are settled. Open Group Chat to choose <strong>Join again</strong> or <strong>Exit group</strong>.
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('chat')}
                  className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  Open group chat to decide
                </button>
              </div>
            ) : !circle.isMember && circle.status === 'FILLING' ? (
              <button
                type="button"
                onClick={handleJoin}
                className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Join circle
              </button>
            ) : circle.isMember &&
              circle.status === 'ACTIVE' &&
              progress?.drawn &&
              !progress.finished &&
              !progress.iContributed ? (
              <button
                type="button"
                onClick={handleContribute}
                className="btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Pay {naira(circle.contributionAmount)}
              </button>
            ) : (
              <div className="rounded-xl surface-muted px-4 py-2.5 text-xs text-[var(--c-muted)]">
                {circle.status === 'COMPLETED'
                  ? circle.lifecycle?.completion?.blockers?.[0] ||
                    'Waiting for all payouts and financial settlements to complete.'
                  : progress?.iContributed
                    ? 'You have paid for this cycle.'
                    : circle.status === 'FILLING'
                      ? 'Payments begin once all members join and positions are drawn.'
                      : 'Waiting for payout order draw.'}
              </div>
            )}

            <p className="text-xs text-[var(--c-muted)]">
              Paying after the {circle.graceDays}-day grace period lowers your
              Ajo Score.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSubView('chat')}
            className={`w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[var(--c-surface-2)] ${
              canVideoCall && callRoom?.active ? 'border border-emerald-500/45' : ''
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold">Group chat</div>
                <div className="text-xs text-[var(--c-muted)] truncate">
                  {canVideoCall && callRoom?.active
                    ? `Live AJO ComFi call (${callRoom.participantCount} in call) · Open chat to join`
                    : latestMsg
                      ? `${latestMsg.user?.displayName || 'Member'}: ${latestMsg.content}`
                      : 'Chat, audio & video calls with members'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {messages.length > 0 && (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[var(--c-lilac)] text-[#0a120d] text-[11px] font-bold flex items-center justify-center num">
                  {messages.length}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
            </div>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSubView('schedule')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Calendar className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">Schedule</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('members')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Users className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">
                Members ({totalJoinedCount})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('info')}
              className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
            >
              <Info className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
              <span className="text-xs font-semibold">Group info</span>
            </button>
            {circle.isOwner && (
              <button
                type="button"
                onClick={() => setSubView('admin')}
                className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--c-surface-2)]"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
                <span className="text-xs font-semibold">Admin tools</span>
              </button>
            )}
          </div>
        </>
      )}

      {subView === 'chat' && (
        <div className="space-y-4 relative">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={goInnerBack}
                className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base font-bold truncate">
                  {circle.name}
                </h1>
                <p className="text-xs text-[var(--c-muted)] truncate">
                  {totalJoinedCount} members · {naira(circle.contributionAmount)}{' '}
                  {circle.frequency.toLowerCase()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canVideoCall && !videoCallOpen && (
                <>
                  <button
                    type="button"
                    onClick={() => launchCall('audio')}
                    data-testid="group-chat-audio-call-btn"
                    aria-label={callRoom?.active ? 'Join group audio call' : 'Start group audio call'}
                    className="min-h-[44px] min-w-[44px] sm:px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 surface-card hover:bg-[var(--c-surface-2)]"
                  >
                    <Phone className="w-4 h-4 text-[var(--c-lilac)] shrink-0" />
                    <span className="hidden sm:inline">Audio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchCall('video')}
                    data-testid="group-chat-video-call-btn"
                    aria-label={callRoom?.active ? 'Join group video call' : 'Start group video call'}
                    className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                      callRoom?.active
                        ? 'btn-primary'
                        : 'surface-card hover:bg-[var(--c-surface-2)]'
                    }`}
                  >
                    <Video className="w-4 h-4 shrink-0" />
                    <span>
                      {callRoom?.active
                        ? `Join (${callRoom.participantCount})`
                        : 'Video'}
                    </span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="w-11 h-11 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
                aria-label="Circle menu"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>
          </div>

          {canVideoCall && videoCallOpen && (
            <CircleVideoCallModal
              communityId={communityId}
              communityName={circle.name}
              user={user}
              initialMode={callLaunchMode}
              embedded
              onClose={() => {
                setVideoCallOpen(false);
                setCallRoom((prev) => {
                  if (!prev) return prev;
                  const remaining = prev.participants.filter(
                    (p) => p.userId !== user.id,
                  );
                  return {
                    ...prev,
                    active: remaining.length > 0,
                    participantCount: remaining.length,
                    participants: remaining,
                  };
                });
                window.setTimeout(() => {
                  apiCall<CallRoomSnapshot>(`/communities/${communityId}/call`)
                    .then(setCallRoom)
                    .catch(() => {});
                }, 200);
              }}
              onNotify={onNotify}
              onRoomUpdate={setCallRoom}
            />
          )}

          {canVideoCall && callRoom?.active && !videoCallOpen && (
            <div
              data-testid="live-call-banner"
              className="surface-card rounded-2xl p-3.5 border border-emerald-500/45 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[var(--c-accent)] text-white flex items-center justify-center shrink-0">
                  <Video className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold">
                    AJO ComFi call live ({callRoom.participantCount} in call)
                  </div>
                  <div className="text-[11px] text-[var(--c-muted)] truncate">
                    {callRoom.participants
                      .map((p) => p.displayName || p.username)
                      .join(', ')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => launchCall('audio')}
                  className="surface-muted hover:bg-[var(--c-surface-2)] min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Audio
                </button>
                <button
                  type="button"
                  onClick={() => launchCall('video')}
                  className="btn-primary min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5" />
                  Join video
                </button>
              </div>
            </div>
          )}

          {menuOpen && (
            <div className="absolute right-0 top-12 z-30 w-64 surface-card rounded-2xl shadow-2xl p-2 divide-y divide-[var(--c-border)]">
              <div className="space-y-1 pb-1">
                {(
                  [
                    [
                      'schedule',
                      'Schedule',
                      'Your collection date and cycle calendar',
                      Calendar,
                    ],
                    ['members', 'Members', 'Usernames and Ajo Scores', Users],
                    ['info', 'Group info', 'Amount, rules and dates', Info],
                  ] as const
                ).map(([view, title, sub, Icon]) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSubView(view);
                    }}
                    className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[var(--c-surface-2)]"
                  >
                    <div className="w-8 h-8 rounded-lg surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[11px] text-[var(--c-muted)]">{sub}</div>
                    </div>
                  </button>
                ))}
              </div>
              {circle.isOwner && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSubView('admin');
                    }}
                    className="w-full text-left p-2.5 rounded-xl flex items-start gap-3 hover:bg-[var(--c-surface-2)]"
                  >
                    <div className="w-8 h-8 rounded-lg surface-muted flex items-center justify-center text-[var(--c-lilac)] shrink-0">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">Admin tools</div>
                      <div className="text-[11px] text-[var(--c-muted)]">
                        Only the admin sees this
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {progress && (
            <div className="surface-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex-1 space-y-1.5 min-w-0">
                <div className="text-xs font-bold num">
                  Cycle {progress.cycle} of {progress.totalCycles} ·{' '}
                  {progress.contributedCount} of {progress.memberCount} paid
                </div>
                <div className="h-1.5 w-full rounded-full surface-muted overflow-hidden">
                  <div
                    className="h-full bg-[var(--c-accent)] rounded-full"
                    style={{
                      width: `${
                        progress.memberCount > 0
                          ? Math.round(
                              (progress.contributedCount / progress.memberCount) *
                                100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
              {circle.isMember &&
                progress.drawn &&
                !progress.finished &&
                !progress.iContributed && (
                  <button
                    type="button"
                    onClick={handleContribute}
                    className="btn-primary min-h-[36px] rounded-xl px-3.5 text-xs font-semibold shrink-0"
                  >
                    Pay now
                  </button>
                )}
            </div>
          )}

          {circle.drawnAt && (
            <div className="surface-muted rounded-xl px-4 py-2.5 text-center text-[11px] text-[var(--c-muted)]">
              Draw complete. Open the menu (⋮) and tap Schedule to see your turn.
            </div>
          )}

          <div className="space-y-3 min-h-[260px] max-h-[55vh] overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center text-xs text-[var(--c-muted)]">
                No messages yet. Say hello to your circle members.
              </div>
            ) : (
              messages.map((m) => {
                const mine = m.userId === user.id;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      mine ? 'items-end' : 'items-start'
                    }`}
                  >
                    {!mine && (
                      <span className="text-[11px] text-[var(--c-muted)] mb-1 px-1">
                        {m.user?.displayName || 'Member'}
                      </span>
                    )}
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${
                        mine
                          ? 'bg-[var(--c-lilac)] text-[#0a120d] font-medium'
                          : 'surface-card'
                      }`}
                    >
                      {m.content}
                    </div>
                    <span className="text-[10px] text-[var(--c-muted)] mt-1 px-1">
                      {shortDate(m.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {circle.status === 'COMPLETED' &&
            circle.lifecycle?.completion?.eligibleForEndPrompt && (
              <div
                data-testid="end-of-cycle-chat-prompt"
                className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 border border-emerald-500/35"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    All cycles &amp; payouts settled
                  </div>
                  <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                    Every member has collected their funds and all financial commitments are settled. Each member chooses <strong>Join again</strong> or <strong>Exit group</strong>, and the admin accepts last to close and archive this group.
                  </p>
                </div>

                <div className="divide-y divide-[var(--c-border)] border-t border-b border-[var(--c-border)]">
                  {circle.lifecycle.memberChoices.map((mc) => (
                    <div
                      key={mc.userId}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-semibold truncate">
                        {mc.displayName} (@{mc.username})
                      </span>
                      <span
                        className={`font-semibold shrink-0 ${
                          mc.decision === 'JOIN_AGAIN'
                            ? 'text-emerald-400'
                            : mc.decision === 'EXITED'
                              ? 'text-amber-400'
                              : mc.decision === 'ADMIN_LAST'
                                ? 'text-[var(--c-lilac)]'
                                : 'text-[var(--c-muted)]'
                        }`}
                      >
                        {mc.decision === 'JOIN_AGAIN'
                          ? 'Join again'
                          : mc.decision === 'EXITED'
                            ? 'Exit group'
                            : mc.decision === 'ADMIN_LAST'
                              ? 'Admin · Accepts last'
                              : 'Pending response'}
                      </span>
                    </div>
                  ))}
                </div>

                {!circle.isOwner && circle.isMember && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={() => handleEndDecision('JOIN_AGAIN')}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                          circle.lifecycle.myDecision === 'JOIN_AGAIN'
                            ? 'btn-primary'
                            : 'surface-muted hover:bg-[var(--c-surface-2)]'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Join again
                      </button>
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={() => handleEndDecision('EXITED')}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap border ${
                          circle.lifecycle.myDecision === 'EXITED'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[var(--c-border)] surface-muted hover:bg-[var(--c-surface-2)]'
                        }`}
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Exit group
                      </button>
                    </div>
                    {circle.lifecycle.myDecision && (
                      <p className="text-[11px] text-[var(--c-muted)]">
                        Your choice ({circle.lifecycle.myDecision === 'JOIN_AGAIN' ? 'Join again' : 'Exit group'}) is saved. Waiting for the admin to accept last and close the group.
                      </p>
                    )}
                  </div>
                )}

                {circle.isOwner && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-[var(--c-muted)] num">
                      Member responses: {circle.lifecycle.decisions.respondedCount} of{' '}
                      {circle.lifecycle.decisions.totalNonAdmin}
                    </div>
                    {!circle.lifecycle.decisions.canAdminCloseLast ? (
                      <button
                        type="button"
                        disabled
                        className="w-full min-h-[44px] rounded-xl surface-muted px-4 text-xs font-semibold text-[var(--c-muted)] opacity-60 cursor-not-allowed"
                      >
                        Waiting for all members to choose before admin accepts last
                      </button>
                    ) : (
                      <div className="space-y-2">
                        {circle.lifecycle.decisions.joinAgainUserIds.length > 0 && (
                          <button
                            type="button"
                            disabled={lifecycleBusy}
                            onClick={() => handleCloseAndArchive('JOIN_AGAIN_AND_CLOSE')}
                            className="btn-primary w-full min-h-[44px] rounded-xl px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Accept, Join Again &amp; Close Group
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={() => handleCloseAndArchive('CLOSE_AND_ARCHIVE')}
                          className={`w-full min-h-[44px] rounded-xl px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                            circle.lifecycle.decisions.joinAgainUserIds.length > 0
                              ? 'surface-muted hover:bg-[var(--c-surface-2)]'
                              : 'btn-primary'
                          }`}
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Accept Last &amp; Close Group (Save Archive)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

          {circle.status === 'COMPLETED' &&
            circle.lifecycle &&
            !circle.lifecycle.completion.eligibleForEndPrompt && (
              <div className="surface-muted rounded-xl px-4 py-2.5 text-xs text-[var(--c-muted)]">
                {circle.lifecycle.completion.blockers[0] ||
                  'Waiting for all member payouts and financial settlements before Join again / Exit unlocks.'}
              </div>
            )}

          {circle.status === 'CANCELLED' || circle.status === 'ARCHIVED' ? (
            <div className="surface-muted rounded-xl px-4 py-3 text-xs text-[var(--c-muted)] text-center">
              {circle.status === 'CANCELLED'
                ? 'This group was cancelled before the draw. Chat is read-only.'
                : 'This group is closed and archived. Member details are saved in the archive list.'}
            </div>
          ) : (
            (circle.isMember || circle.isOwner) && (
              <form onSubmit={handleSendMessage} className="flex gap-2">
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write a message"
                  className="flex-1 min-h-[46px] rounded-full surface-card px-4 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
                <button
                  type="submit"
                  className="btn-primary w-11 h-11 rounded-full flex items-center justify-center shrink-0"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )
          )}
        </div>
      )}

      {subView === 'schedule' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Schedule</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <div className="wallet-hero rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-emerald-100/80">
                Your collection date
              </span>
              {myPos?.drawn && typeof myPos.daysLeft === 'number' && (
                <span className="px-2.5 py-1 rounded-full bg-black/25 text-xs font-semibold text-[var(--c-lilac)] num">
                  In {myPos.daysLeft} days
                </span>
              )}
            </div>

            <div className="font-display text-2xl font-extrabold leading-tight">
              {myPos?.drawn && myPos.collectionDate
                ? new Date(myPos.collectionDate).toLocaleDateString('en-NG', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Waiting for payout draw'}
            </div>

            <div className="pt-3 border-t border-white/15 flex items-end justify-between">
              <div>
                <div className="text-xs text-emerald-100/80">You will receive</div>
                <div className="num text-2xl font-extrabold mt-0.5">
                  {naira(Number(circle.contributionAmount) * cycleTotal)}
                </div>
              </div>
              {myPos?.drawn && (
                <span className="text-xs text-emerald-100/80 num">
                  Cycle {myPos.position} of {cycleTotal}
                </span>
              )}
            </div>
          </div>

          <section className="space-y-2.5">
            <h2 className="font-display text-base font-bold">Cycle calendar</h2>
            <div className="surface-card rounded-2xl p-4 space-y-4">
              {Array.from({ length: cycleTotal }).map((_, idx) => {
                const cycleNum = idx + 1;
                const done = cycleNum < currentCycle || Boolean(progress?.finished);
                const active = cycleNum === currentCycle && !progress?.finished;
                const isMine = myPos?.drawn && myPos.position === cycleNum;
                let dtLabel = `Cycle ${cycleNum}`;
                if (circle.startedAt) {
                  const d = new Date(circle.startedAt);
                  d.setDate(d.getDate() + cycleNum * stepDays);
                  dtLabel = `Cycle ${cycleNum} · ${d.toLocaleDateString('en-NG', {
                    day: 'numeric',
                    month: 'short',
                  })}`;
                }
                return (
                  <div
                    key={cycleNum}
                    className="flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          done
                            ? 'bg-white text-emerald-950'
                            : isMine
                              ? 'bg-[var(--c-lilac)] text-[#0a120d]'
                              : active
                                ? 'border-2 border-white'
                                : 'border border-[var(--c-border)]'
                        }`}
                      >
                        {done ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : isMine ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : null}
                      </div>
                      <div>
                        <div className="text-sm font-bold">{dtLabel}</div>
                        <div className="text-xs text-[var(--c-muted)]">
                          {isMine
                            ? 'Your turn'
                            : done
                              ? 'Another member collected'
                              : active
                                ? 'Collecting now'
                                : 'Another member'}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`text-xs font-semibold num ${
                        isMine
                          ? 'text-[var(--c-lilac)]'
                          : active
                            ? 'text-[var(--c-text)]'
                            : 'text-[var(--c-muted)]'
                      }`}
                    >
                      {isMine
                        ? `${naira(target)} to you`
                        : done
                          ? 'Paid out'
                          : active
                            ? `${naira(collected)} of ${naira(target)}`
                            : 'Upcoming'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Your payout is released when every member has paid that cycle. Only
            you and the admin can see your position.
          </div>
        </div>
      )}

      {subView === 'members' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Members</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--c-muted)] num">
              {totalJoinedCount} of {circle.memberLimit} members joined ({circle.members.length} human · {agentMembers.length} agent)
            </p>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['humans', 'Humans'],
                  ['agents', 'Agents'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMemberFilter(val)}
                  className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                    memberFilter === val
                      ? 'border-emerald-400 bg-emerald-500/20 text-[var(--c-text)]'
                      : 'border-[var(--c-border)] surface-muted text-[var(--c-muted)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
            {memberFilter !== 'agents' &&
              circle.members.map((m) => (
                <div
                  key={m.userId}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-display text-xs font-bold shrink-0">
                      {(m.displayName || m.username || 'M').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold truncate">
                          {m.displayName || m.username || 'Member'}
                        </span>
                        {m.userId === circle.ownerId && (
                          <span className="px-2 py-0.5 rounded-full border border-[var(--c-lilac)]/50 text-[var(--c-lilac)] text-[10px] font-semibold">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--c-muted)]">
                        @{m.username}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-base font-extrabold">
                      {m.ajoScore}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)]">
                      Ajo Score
                    </div>
                  </div>
                </div>
              ))}

            {memberFilter !== 'humans' &&
              agentMembers.map((am) => (
                <div
                  key={am.agentId}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-400/40 flex items-center justify-center font-display text-xs font-bold text-amber-300 shrink-0">
                      {am.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold truncate">
                          {am.name}
                        </span>
                        <AgentBadge />
                      </div>
                      <div className="text-xs text-[var(--c-muted)] font-mono truncate">
                        {am.walletAddress.slice(0, 8)}...{am.walletAddress.slice(-6)}
                        {am.coveredDebt > 0 ? ` · Cover debt ${naira(am.coveredDebt)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-base font-extrabold text-[var(--c-lilac)]">
                      {am.agentScore}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)]">
                      Agent Score
                    </div>
                  </div>
                </div>
              ))}

            {memberFilter === 'agents' && agentMembers.length === 0 && (
              <div className="p-5 text-xs text-[var(--c-muted)]">
                No autonomous Bee Agents have joined this circle yet.
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Members can see each other&apos;s usernames, autonomous Agent badges, and separate Human / Agent Scores. Collection dates and payment status stay private.
          </div>
        </div>
      )}

      {subView === 'info' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Group info</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <div className="wallet-hero rounded-2xl p-5 space-y-1">
            <p className="text-xs text-emerald-100/80">Pot each cycle</p>
            <div className="num text-3xl font-extrabold">
              {naira(Number(circle.contributionAmount) * circle.memberLimit)}
            </div>
            <p className="text-xs text-emerald-100/85">
              {circle.memberLimit} members × {naira(circle.contributionAmount)}{' '}
              {circle.frequency.toLowerCase()}
            </p>
          </div>

          <div className="surface-card rounded-2xl px-4 divide-y divide-[var(--c-border)] text-sm">
            {[
              ['Status', circle.status],
              ['Cycle', `${currentCycle} of ${cycleTotal}`],
              ['Started', shortDate(circle.startedAt)],
              ['Grace period', `${circle.graceDays} days`],
              ['Who can join', circle.visibility],
              ['Admin', `@${ownerMember?.username || 'admin'}`],
            ].map(([k, v]) => (
              <div key={k} className="py-3.5 flex items-center justify-between">
                <span className="text-[var(--c-muted)]">{k}</span>
                <span className="font-semibold num">{v}</span>
              </div>
            ))}
          </div>

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Paying after the grace period lowers your Ajo Score. Your payout is
            released when every member has paid that cycle.
          </div>
        </div>
      )}

      {subView === 'admin' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Admin tools</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          {circle.status === 'FILLING' ? (
            <>
              <div className="surface-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">
                    Payout order
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-muted)]">
                    Waiting
                  </span>
                </div>
                <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                  {circle.members.length} of {circle.memberLimit} members have
                  joined. You can set the payout order once the group is full.
                </p>
                <div className="h-2 rounded-full surface-muted overflow-hidden">
                  <div
                    className="h-full bg-[var(--c-text)] rounded-full"
                    style={{
                      width: `${Math.round(
                        (circle.members.length / circle.memberLimit) * 100,
                      )}%`,
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 opacity-50 pointer-events-none">
                  <div className="surface-muted rounded-xl py-2.5 text-center text-xs font-semibold">
                    Draw randomly
                  </div>
                  <div className="surface-muted rounded-xl py-2.5 text-center text-xs font-semibold">
                    Set by hand
                  </div>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold">
                  Invite members
                </h2>
                <p className="text-xs text-[var(--c-muted)]">
                  Share your circle name. {circle.memberLimit - circle.members.length}{' '}
                  more people can join.
                </p>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="w-full min-h-[44px] rounded-xl surface-muted text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
                >
                  <Share2 className="w-4 h-4" />
                  Share invite code
                </button>
              </div>

              {circle.lifecycle?.canCancel && (
                <div className="surface-card rounded-2xl p-5 space-y-3 border border-amber-500/30">
                  <div className="space-y-1">
                    <h2 className="font-display text-base font-bold">
                      Cancel group
                    </h2>
                    <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                      Only the admin can cancel this group before the payout draw is completed.
                    </p>
                  </div>
                  {!cancelConfirmOpen ? (
                    <button
                      type="button"
                      onClick={() => setCancelConfirmOpen(true)}
                      className="w-full min-h-[44px] rounded-xl border border-amber-400/50 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-amber-500/15"
                    >
                      <Ban className="w-4 h-4" />
                      Cancel group before draw
                    </button>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-xs text-amber-300">
                        Cancel &ldquo;{circle.name}&rdquo;? Joined members will be notified and no draw can be run afterward.
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={handleCancelGroup}
                          className="min-h-[44px] rounded-xl bg-amber-500 text-[#0a120d] text-xs font-bold"
                        >
                          {lifecycleBusy ? 'Cancelling...' : 'Confirm cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={() => setCancelConfirmOpen(false)}
                          className="min-h-[44px] rounded-xl surface-muted text-xs font-semibold"
                        >
                          Keep group
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              {progress && (
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold">
                      This cycle
                    </h2>
                    <span className="text-xs text-[var(--c-muted)] num">
                      Cycle {progress.cycle} of {progress.totalCycles}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--c-muted)]">Paid so far</span>
                    <span className="font-bold num">
                      {progress.contributedCount} of {progress.memberCount}{' '}
                      members
                    </span>
                  </div>
                  <div className="h-2 rounded-full surface-muted overflow-hidden">
                    <div
                      className="h-full bg-[var(--c-text)] rounded-full"
                      style={{
                        width: `${
                          progress.memberCount > 0
                            ? Math.round(
                                (progress.contributedCount /
                                  progress.memberCount) *
                                  100,
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNotify(
                        `Reminder noted for ${
                          progress.memberCount - progress.contributedCount
                        } unpaid member(s)`,
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl surface-muted text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--c-surface-2)]"
                  >
                    <Bell className="w-4 h-4" />
                    Remind {progress.memberCount - progress.contributedCount}{' '}
                    unpaid members
                  </button>
                </div>
              )}

              {!circle.drawnAt && (
                <div className="surface-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold">
                      Payout order
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full surface-muted text-[11px] font-semibold text-[var(--c-lilac)]">
                      Group full
                    </span>
                  </div>
                  <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                    All {circle.memberLimit} members have joined, so you can set
                    who collects in each cycle. Members only see their own date.
                  </p>

                  {circle.payoutOrder === 'RANDOM' ? (
                    <>
                      <div className="space-y-2">
                        {circle.members.map((m) => (
                          <label
                            key={m.userId}
                            className="flex items-center justify-between p-3 rounded-xl surface-muted text-xs cursor-pointer"
                          >
                            <span>
                              {m.displayName} (@{m.username})
                            </span>
                            <input
                              type="checkbox"
                              checked={absentIds.includes(m.userId)}
                              onChange={(e) =>
                                setAbsentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.userId]
                                    : prev.filter((id) => id !== m.userId),
                                )
                              }
                            />
                          </label>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleRandomDraw}
                        className="btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <Shuffle className="w-4 h-4" />
                        Draw randomly
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {manualOrder.map((uid, idx) => {
                          const m = circle.members.find((x) => x.userId === uid);
                          return (
                            <div
                              key={uid}
                              className="flex items-center justify-between p-3 rounded-xl surface-muted text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-full surface-card flex items-center justify-center font-bold num">
                                  {idx + 1}
                                </span>
                                <span className="font-semibold">
                                  {m?.displayName}
                                </span>
                              </div>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, -1)}
                                  className="w-7 h-7 rounded-full surface-card flex items-center justify-center"
                                  aria-label="Move up"
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveMember(idx, 1)}
                                  className="w-7 h-7 rounded-full surface-card flex items-center justify-center"
                                  aria-label="Move down"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleAssignOrder}
                          className="btn-primary flex-1 min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          Save order
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setManualOrder(circle.members.map((m) => m.userId))
                          }
                          className="surface-muted rounded-xl px-4 min-h-[44px] text-xs font-semibold flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">Members</h2>
                  <span className="text-xs text-[var(--c-muted)] num">
                    {totalJoinedCount} of {circle.memberLimit} joined
                  </span>
                </div>
                <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
                  {circle.members.map((m) => {
                    const paid = paidIdsThisCycle.has(m.userId);
                    return (
                      <div
                        key={m.userId}
                        className="p-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full surface-muted flex items-center justify-center font-bold text-xs shrink-0">
                            {(m.displayName || m.username || 'M').charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold truncate">
                            {m.userId === user.id
                              ? 'You (admin)'
                              : m.displayName || m.username || 'Member'}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            paid
                              ? 'text-emerald-400'
                              : m.userId === user.id
                                ? 'text-[var(--c-lilac)]'
                                : 'text-[var(--c-muted)]'
                          }`}
                        >
                          {paid ? '✓ Paid' : 'Not paid yet'}
                        </span>
                      </div>
                    );
                  })}
                  {agentMembers.map((am) => {
                    const paid = am.lastPaidCycle >= currentCycle;
                    return (
                      <div
                        key={am.agentId}
                        className="p-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-amber-500/15 border border-amber-400/40 flex items-center justify-center font-bold text-xs text-amber-300 shrink-0">
                            {am.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold truncate">
                              {am.name}
                            </span>
                            <AgentBadge />
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            paid ? 'text-emerald-400' : 'text-[var(--c-muted)]'
                          }`}
                        >
                          {paid ? '✓ Paid' : 'Pending'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {circle.lifecycle?.canCancel && !circle.drawnAt && (
                <div className="surface-card rounded-2xl p-5 space-y-3 border border-amber-500/30">
                  <div className="space-y-1">
                    <h2 className="font-display text-base font-bold">
                      Cancel group
                    </h2>
                    <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                      Because the payout draw has not been done yet, you can still cancel this group as admin.
                    </p>
                  </div>
                  {!cancelConfirmOpen ? (
                    <button
                      type="button"
                      onClick={() => setCancelConfirmOpen(true)}
                      className="w-full min-h-[44px] rounded-xl border border-amber-400/50 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-amber-500/15"
                    >
                      <Ban className="w-4 h-4" />
                      Cancel group before draw
                    </button>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-xs text-amber-300">
                        Confirm cancelling &ldquo;{circle.name}&rdquo;? Joined members will be notified.
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={handleCancelGroup}
                          className="min-h-[44px] rounded-xl bg-amber-500 text-[#0a120d] text-xs font-bold"
                        >
                          {lifecycleBusy ? 'Cancelling...' : 'Confirm cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={() => setCancelConfirmOpen(false)}
                          className="min-h-[44px] rounded-xl surface-muted text-xs font-semibold"
                        >
                          Keep group
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {circle.drawnAt && circle.status === 'ACTIVE' && (
                <div className="surface-muted rounded-2xl p-4 text-xs text-[var(--c-muted)]">
                  Payout draw has been completed — this group can no longer be cancelled.
                </div>
              )}

              {circle.status === 'COMPLETED' &&
                circle.lifecycle?.completion?.eligibleForEndPrompt && (
                  <div className="surface-card rounded-2xl p-5 space-y-3">
                    <h2 className="font-display text-base font-bold">
                      Close &amp; archive group
                    </h2>
                    <p className="text-xs text-[var(--c-muted)] leading-relaxed">
                      Every member chooses Join again or Exit in the group chat first. The admin accepts last to close and save members&apos; info to the archive list.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubView('chat')}
                      className="btn-primary w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Open group chat decisions
                    </button>
                  </div>
                )}

              <button
                type="button"
                onClick={() => setSubView('former')}
                className="w-full surface-card rounded-2xl p-4 flex items-center justify-between text-sm font-semibold hover:bg-[var(--c-surface-2)]"
              >
                <span className="inline-flex items-center gap-2">
                  <ListOrdered className="w-4 h-4 text-[var(--c-lilac)]" />
                  Archived members ({former.length})
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--c-muted)]" />
              </button>
            </>
          )}
        </div>
      )}

      {subView === 'former' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goInnerBack}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)]"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-lg font-bold">Archived members</h1>
              <p className="text-xs text-[var(--c-muted)]">{circle.name}</p>
            </div>
          </div>

          <p className="text-xs text-[var(--c-muted)]">
            {former.length} archived member record{former.length === 1 ? '' : 's'}
          </p>

          {former.length === 0 ? (
            <div className="surface-card rounded-2xl p-5 text-xs text-[var(--c-muted)]">
              No archived member records yet. Records are saved here when the admin closes a completed group.
            </div>
          ) : (
            <div className="surface-card rounded-2xl divide-y divide-[var(--c-border)]">
              {former.map((f) => (
                <div
                  key={f.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full surface-muted flex items-center justify-center font-bold text-xs shrink-0">
                      {(f.displayName || f.username || 'M').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">
                        {f.displayName || f.username} (@{f.username})
                      </div>
                      <div className="text-xs text-[var(--c-muted)] num">
                        {f.payoutPosition ? `Turn #${f.payoutPosition} · ` : ''}
                        {f.decision === 'JOIN_AGAIN'
                          ? 'Joined again'
                          : f.decision === 'EXITED'
                            ? 'Exited group'
                            : f.decision === 'ADMIN_JOIN_AGAIN'
                              ? 'Admin · Joined again'
                              : f.decision === 'ADMIN_CLOSED'
                                ? 'Admin · Closed last'
                                : 'Archived'}{' '}
                        · {shortDate(f.removedAt)}
                      </div>
                      {typeof f.totalContributed === 'number' && (
                        <div className="text-[11px] text-[var(--c-muted)] num mt-0.5">
                          Contributed {naira(f.totalContributed)} · Collected{' '}
                          {naira(f.totalCollected || 0)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num text-base font-extrabold">
                      {f.finalScore}
                    </div>
                    <div className="text-[10px] text-[var(--c-muted)]">
                      Ajo Score
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
            Once all cycles finish, payouts are collected, and financial commitments are settled, the admin accepts last to close the group and save each member&apos;s username, payout turn, totals, decision, and final Ajo Score here.
          </div>
        </div>
      )}
    </div>
  );
};
