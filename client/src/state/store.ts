import { aiSelection } from './preferences.js';
import { isAIEnabled } from './privacy.js';
import { requestGuard, sessionFetch, sessionStream, invalidateSession, invalidateComparison } from './session.js';
import { create } from 'zustand';
import { comparisonKey, prComparison, type Comparison } from '@shared/types';
import type { PRBundle, DiffFile, TLDR, BlameRange } from '@shared/types';
import type { PersonaId } from '@shared/personas';
import type { PRComments } from '@shared/reviewComments';
import { parseAIReview, resolveAIReviewComment, type AIReviewComment } from '@shared/aiReview';
import type { ChatMessage, AiChatEvent } from '@shared/aiChat';
import type { CheckRun } from '@shared/checks';
import { EMPTY_USAGE, addUsage, type TokenUsage } from '@shared/usage';
import { usePrefs } from './preferences.js';

export interface FullFileContent {
  comparisonKey?: string;
  status: 'loading' | 'ready' | 'error';
  oldContent: string | null;
  newContent: string | null;
  error?: string;
}

export interface BlameEntry {
  status: 'loading' | 'ready' | 'error';
  ranges: BlameRange[];
  error?: string;
}

export interface LineComment {
  body: string;
  /** When set and != line, the comment covers lines startLine..line on the modified side. */
  startLine?: number;
}

export type TLDRTab = 'ai-review' | 'ask' | PersonaId | 'activity';

/** Multi-turn PR chat state (in-memory only; resets when a new PR loads). */
export interface ChatState {
  messages: ChatMessage[];
  status: 'idle' | 'streaming' | 'error';
  error?: string;
}

export type ScopeKind = 'all' | 'commit' | 'since-review';

export interface SelectedScope {
  kind: ScopeKind;
  label: string;          // human-readable: "All commits", "abc1234 — fix foo", "Since your last review"
  commitSha?: string;     // for kind='commit'
  baseSha?: string;       // for kind='since-review' (the previous head we reviewed at)
}

interface State {
  bundle: PRBundle | null;
  activeFilePath: string | null;
  loading: boolean;
  error: { message: string; detail?: string } | null;
  showNoise: boolean;
  aiReview: TLDR;
  /**
   * Wall-clock start of the current AI Review run (epoch ms), or null when not
   * streaming. Lives in the store , not local component state , so the elapsed
   * timer keeps counting correctly across tab switches that unmount the pane.
   */
  aiReviewStartedAt: number | null;
  /** In-memory PR chat (the "Ask" tab). Not persisted. */
  chat: ChatState;
  /**
   * Whether the Ask chat scopes answers to the currently-open file (sent as
   * `focus`). Sticky for the session, default on. Turn off to ask general
   * questions about the whole PR.
   */
  chatUseFocus: boolean;
  headline: TLDR;
  diagram: TLDR;
  beforeAfter: TLDR;
  complexity: TLDR;
  fullContent: Record<string, FullFileContent>;
  blame: Record<string, BlameEntry>;
  activeTab: TLDRTab;
  personaResults: Partial<Record<PersonaId, TLDR>>;
  reviewed: Record<string, boolean>;
  comments: Record<string, string>;
  /**
   * Per-file inline comments keyed by end-line number (modified-side / RIGHT).
   * `startLine` is set when the comment covers a multi-line range.
   */
  lineComments: Record<string, Record<number, LineComment>>;
  /**
   * Currently-focused range for the inline composer; null when closed.
   * `prefill` seeds the composer's draft (used when jumping in from an AI
   * Review suggestion so the suggested text is already in the box).
   */
  composerTarget: { path: string; line: number; startLine: number; prefill?: string } | null;
  /**
   * A one-shot request to reveal a diff line and open the composer there,
   * set by `jumpToSuggestion` and consumed by DiffViewer once the target
   * file's editor is mounted. `nonce` lets repeat jumps to the same line
   * re-fire. null when nothing is pending.
   */
  pendingReveal: { path: string; line: number; startLine: number; prefill: string; nonce: number } | null;
  reviewSummary: string;
  postingReview: { status: 'idle' | 'posting' | 'done' | 'error' | 'uncertain'; message?: string; url?: string };
  /** Active scope filter. 'all' = show full PR. */
  scope: SelectedScope;
  /** When set, replaces bundle.files for display. null = use bundle.files. */
  scopedFiles: DiffFile[] | null;
  scopeLoading: boolean;
  scopeError: string | null;
  comparison: Comparison | null;
  acknowledgeUncertainReview: () => void;
  /** SHA we last successfully posted a review at, per (owner/repo#number). null when none. */
  lastReviewedSha: string | null;
  /** Existing review comments + summaries from other reviewers / bots. */
  reviewComments: PRComments | null;
  reviewCommentsStatus: 'idle' | 'loading' | 'ready' | 'error';
  reviewCommentsError?: string;
  /** Per-thread pending/error state for reply & resolve, keyed by thread id. */
  threadActions: Record<string, { status: 'idle' | 'pending' | 'error'; message?: string }>;
  /** Per-file, per-hunk context-line expansion ("↑ 10 more" / "↓ 10 more"). */
  hunkExpansions: Record<string, Record<number, HunkExpansion>>;
  /** GitHub Actions check status for the current PR. */
  checks: {
    status: 'idle' | 'loading' | 'ready' | 'error';
    runs: CheckRun[];
    error?: string;
  };
  fetchChecks: () => Promise<void>;
  /** Running total of Claude tokens used for the current PR session. Resets on loadPR. */
  tokenUsage: TokenUsage;
  /** Add a usage delta — for one-shot endpoints that can't use the SSE listener. */
  recordUsage: (u: TokenUsage) => void;
  /** Status of the external CLIs (gh, claude); used by the setup banner. */
  health: {
    status: 'idle' | 'loading' | 'ready';
    ok: boolean;
    dependencies: Array<{
      name: 'gh' | 'claude' | 'codex' | 'gemini';
      installed: boolean;
      authenticated?: boolean;
      version?: string;
      problem: 'missing' | 'unauthenticated' | null;
      hint?: string;
    }>;
  };
  loadPR: (ref: string) => Promise<void>;
  fetchHealth: (force?: boolean) => Promise<void>;
  selectScope: (scope: SelectedScope) => Promise<void>;
  fetchReviewComments: () => Promise<void>;
  replyToThread: (threadId: string, inReplyTo: string, body: string) => Promise<void>;
  setThreadResolved: (threadId: string, resolved: boolean) => Promise<void>;
  /** Expand context lines around a hunk by N lines, in the given direction. */
  expandHunk: (path: string, hunkIdx: number, direction: 'above' | 'below', amount: number) => void;
  /** Reset a single hunk's expansion to 0/0. */
  resetHunkExpansion: (path: string, hunkIdx: number) => void;
  selectFile: (path: string) => void;
  toggleNoise: () => void;
  retryAIReview: () => void;
  /** Ask a question in the PR chat; streams the answer into `chat`. */
  askChat: (question: string) => Promise<void>;
  /** Clear the PR chat conversation. */
  resetChat: () => void;
  /** Toggle whether the Ask chat scopes answers to the open file. */
  toggleChatFocus: () => void;
  /** Jump the diff to a suggested comment's line and open the composer pre-filled. */
  jumpToSuggestion: (c: AIReviewComment) => void;
  /** Clear a consumed pending-reveal request (called by DiffViewer). */
  clearPendingReveal: () => void;
  startDiagram: () => void;
  fetchFullContent: (path: string) => Promise<void>;
  fetchBlame: (path: string) => Promise<void>;
  selectTab: (tab: TLDRTab) => void;
  retryPersona: (id: PersonaId) => void;
  toggleReviewed: (path: string) => void;
  setComment: (path: string, body: string) => void;
  setLineComment: (path: string, line: number, body: string, startLine?: number) => void;
  removeLineComment: (path: string, line: number) => void;
  openComposer: (path: string, startLine: number, endLine: number, prefill?: string) => void;
  closeComposer: () => void;
  setReviewSummary: (text: string) => void;
  postReview: (event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT') => Promise<void>;
}

const emptyTLDR: TLDR = { text: '', status: 'idle' };
const emptyChat: ChatState = { messages: [], status: 'idle' };

// PR chat streams over POST (fetch), so it uses an AbortController rather than
// an EventSource. Kept at module scope so a new question / new PR aborts any
// in-flight answer.
let chatAbort: AbortController | null = null;
let aiReviewEventSource: EventSource | null = null;
let headlineEventSource: EventSource | null = null;
let diagramEventSource: EventSource | null = null;
let beforeAfterEventSource: EventSource | null = null;
let complexityEventSource: EventSource | null = null;
const personaEventSources = new Map<PersonaId, EventSource>();

function draftIdentity(bundle: PRBundle): string {
  const m = bundle.meta;
  return `${m.owner}/${m.repo}#${m.number}:${m.headSha}`;
}
function summaryStorageKey(bundle: PRBundle): string { return `pra.summary:${draftIdentity(bundle)}`; }
function submissionStorageKey(bundle: PRBundle): string { return `pra.submission:${draftIdentity(bundle)}`; }
function afterDraftEdit(posting: State['postingReview']): State['postingReview'] {
  return posting.status === 'posting' || posting.status === 'uncertain' ? posting : { status: 'idle' };
}

function reviewedStorageKey(headSha: string): string {
  return `pra.reviewed:${headSha}`;
}
function commentsStorageKey(headSha: string): string {
  return `pra.comments:${headSha}`;
}
function lineCommentsStorageKey(headSha: string): string {
  return `pra.lineComments:${headSha}`;
}
function lastReviewedShaKey(owner: string, repo: string, number: number): string {
  return `pra.lastReviewedSha:${owner}/${repo}#${number}`;
}
function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota — ignore */
  }
}

type StoreSetter = (
  partial: Partial<State> | ((state: State) => Partial<State>),
) => void;

/**
 * Returns the `&mode=fast|smart` suffix to append to a stream URL. The server
 * maps the mode to a per-route model (Opus on heavy routes when smart;
 * Sonnet on light routes regardless). Captured at stream-open time so a
 * mid-flight stream keeps its mode even if the picker changes.
 */
function modeParam(): string {
  return '&' + new URLSearchParams(aiSelection()).toString() + '&aiConsent=1';
}

function attachUsageListener(es: EventSource, set: StoreSetter): void {
  es.addEventListener('usage', (e: MessageEvent) => {
    try {
      const u = JSON.parse(e.data) as TokenUsage;
      set((s) => ({ tokenUsage: addUsage(s.tokenUsage, u) }));
    } catch {
      // malformed usage payload — ignore; the run still completes
    }
  });
}

function finalStreamText(event: MessageEvent): string | undefined {
  try {
    const result = JSON.parse(event.data) as { text?: unknown };
    return typeof result?.text === 'string' ? result.text : undefined;
  } catch { return undefined; }
}

function openComplexityStream(bundle: PRBundle, set: StoreSetter) {
  if (!isAIEnabled()) return;
  if (complexityEventSource) {
    complexityEventSource.close();
    complexityEventSource = null;
  }
  const url = `/api/complexity/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    modeParam();
  const es = sessionStream(url);
  complexityEventSource = es;
  set({ complexity: { text: '', status: 'streaming' } });
  attachUsageListener(es, set);
  let acc = '';
  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };
  es.addEventListener('chunk', (e: MessageEvent) => {
    acc += decode(e.data);
    set({ complexity: { text: acc, status: 'streaming' } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    const text = finalStreamText(event);
    set({ complexity: text === undefined
      ? { text: acc, status: 'error', error: 'The stream ended without a complete final result.' }
      : { text: text.trim().toLowerCase(), status: 'done' } });
    es.close();
    complexityEventSource = null;
  });
  es.addEventListener('error', (e: MessageEvent) => {
    const msg = e?.data ? decode(e.data) : 'Complexity classification failed.';
    set({ complexity: { text: acc, status: 'error', error: msg } });
    es.close();
    complexityEventSource = null;
  });
}

function openBeforeAfterStream(bundle: PRBundle, set: StoreSetter) {
  if (!isAIEnabled()) return;
  if (beforeAfterEventSource) {
    beforeAfterEventSource.close();
    beforeAfterEventSource = null;
  }
  const url = `/api/before-after/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    modeParam();
  const es = sessionStream(url);
  beforeAfterEventSource = es;
  set({ beforeAfter: { text: '', status: 'streaming' } });
  attachUsageListener(es, set);
  let acc = '';
  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };
  es.addEventListener('chunk', (e: MessageEvent) => {
    acc += decode(e.data);
    set({ beforeAfter: { text: acc, status: 'streaming' } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    const text = finalStreamText(event);
    set({ beforeAfter: text === undefined
      ? { text: acc, status: 'error', error: 'The stream ended without a complete final result.' }
      : { text: text.trim(), status: 'done' } });
    es.close();
    beforeAfterEventSource = null;
  });
  es.addEventListener('error', (e: MessageEvent) => {
    const msg = e?.data ? decode(e.data) : 'Before/After failed.';
    set({ beforeAfter: { text: acc, status: 'error', error: msg } });
    es.close();
    beforeAfterEventSource = null;
  });
}

function openDiagramStream(bundle: PRBundle, set: StoreSetter) {
  if (!isAIEnabled()) return;
  if (diagramEventSource) {
    diagramEventSource.close();
    diagramEventSource = null;
  }
  const url = `/api/diagram/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    modeParam();
  const es = sessionStream(url);
  diagramEventSource = es;
  set({ diagram: { text: '', status: 'streaming' } });
  attachUsageListener(es, set);
  let acc = '';
  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };
  es.addEventListener('chunk', (e: MessageEvent) => {
    acc += decode(e.data);
    set({ diagram: { text: acc, status: 'streaming' } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    const text = finalStreamText(event);
    set({ diagram: text === undefined
      ? { text: acc, status: 'error', error: 'The stream ended without a complete final result.' }
      : { text: text.trim(), status: 'done' } });
    es.close();
    diagramEventSource = null;
  });
  es.addEventListener('error', (e: MessageEvent) => {
    const msg = e?.data ? decode(e.data) : 'Diagram failed.';
    set({ diagram: { text: acc, status: 'error', error: msg } });
    es.close();
    diagramEventSource = null;
  });
}

function openHeadlineStream(bundle: PRBundle, set: StoreSetter) {
  if (!isAIEnabled()) return;
  if (headlineEventSource) {
    headlineEventSource.close();
    headlineEventSource = null;
  }
  const url = `/api/headline/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    modeParam();
  const es = sessionStream(url);
  headlineEventSource = es;
  set({ headline: { text: '', status: 'streaming' } });
  attachUsageListener(es, set);
  let acc = '';

  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };

  es.addEventListener('chunk', (e: MessageEvent) => {
    acc += decode(e.data);
    set({ headline: { text: acc, status: 'streaming' } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    const text = finalStreamText(event);
    set({ headline: text === undefined
      ? { text: acc, status: 'error', error: 'The stream ended without a complete final result.' }
      : { text: text.trim(), status: 'done' } });
    es.close();
    headlineEventSource = null;
  });
  es.addEventListener('error', (e: MessageEvent) => {
    const msg = e?.data ? decode(e.data) : 'Headline failed.';
    set({ headline: { text: acc, status: 'error', error: msg } });
    es.close();
    headlineEventSource = null;
  });
}

function openAIReviewStream(bundle: PRBundle, set: StoreSetter, refresh = false) {
  if (!isAIEnabled()) return;
  if (aiReviewEventSource) {
    aiReviewEventSource.close();
    aiReviewEventSource = null;
  }
  const url = `/api/ai-review/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    modeParam() + (refresh ? '&refresh=1' : '');
  const es = sessionStream(url);
  aiReviewEventSource = es;
  set({ aiReview: { text: '', status: 'streaming' }, aiReviewStartedAt: Date.now() });
  const current = () => aiReviewEventSource === es;
  const guardedSet: StoreSetter = (value) => { if (current()) set(value); };
  attachUsageListener(es, guardedSet);
  let acc = '';

  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };

  es.addEventListener('chunk', (e: MessageEvent) => {
    if (!current()) return;
    acc += decode(e.data);
    set({ aiReview: { text: acc, status: 'streaming' } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    if (!current()) return;
    let final: unknown;
    try { final = JSON.parse(event.data)?.text; } catch { /* invalid terminal payload */ }
    if (typeof final === 'string' && parseAIReview(final)) {
      set({ aiReview: { text: final, status: 'done' } });
    } else {
      set({ aiReview: { text: '', status: 'error', error: 'AI review ended without a valid final result. Re-run to try again.' } });
    }
    es.close();
    aiReviewEventSource = null;
  });
  es.addEventListener('error', (e: MessageEvent) => {
    if (!current()) return;
    // EventSource fires plain 'error' for network drops (no e.data). Custom
    // 'error' SSE events arrive here too with a decodable payload.
    const msg = e?.data ? decode(e.data) : 'AI Review stream failed.';
    set({ aiReview: { text: acc, status: 'error', error: msg } });
    es.close();
    aiReviewEventSource = null;
  });
}

/**
 * Returns the files currently visible — either the full PR (bundle.files)
 * or a scoped subset selected by the commit picker.
 */
export function selectDisplayFiles(s: State): DiffFile[] {
  return s.scopedFiles ?? s.bundle?.files ?? [];
}

export const useStore = create<State>((set, get) => ({
  bundle: null,
  activeFilePath: null,
  loading: false,
  error: null,
  showNoise: false,
  aiReview: emptyTLDR,
  aiReviewStartedAt: null,
  chat: emptyChat,
  chatUseFocus: true,
  headline: emptyTLDR,
  diagram: emptyTLDR,
  beforeAfter: emptyTLDR,
  complexity: emptyTLDR,
  fullContent: {},
  blame: {},
  reviewed: {},
  comments: {},
  lineComments: {},
  composerTarget: null,
  pendingReveal: null,
  reviewSummary: '',
  postingReview: { status: 'idle' },
  scope: { kind: 'all', label: 'All commits' },
  scopedFiles: null,
  scopeLoading: false,
  scopeError: null,
  comparison: null,
  lastReviewedSha: null,
  reviewComments: null,
  reviewCommentsStatus: 'idle',
  threadActions: {},
  hunkExpansions: {},
  health: { status: 'idle', ok: true, dependencies: [] },
  checks: { status: 'idle', runs: [] },
  tokenUsage: EMPTY_USAGE,

  async loadPR(ref) {
    aiReviewEventSource?.close();
    aiReviewEventSource = null;
    chatAbort?.abort();
    chatAbort = null;
    invalidateSession();
    const current = requestGuard('loadPR');
    set({
      bundle: null, activeFilePath: null, comparison: null,
      lineComments: {}, reviewSummary: '',
      loading: true,
      error: null,
      aiReview: emptyTLDR,
      aiReviewStartedAt: null,
      chat: emptyChat,
      headline: emptyTLDR,
      diagram: emptyTLDR,
      beforeAfter: emptyTLDR,
      complexity: emptyTLDR,
      fullContent: {},
      blame: {},
      reviewed: {},
      comments: {},
      postingReview: { status: 'idle' },
      personaResults: {},
      activeTab: 'explain',
      composerTarget: null,
      pendingReveal: null,
      scope: { kind: 'all', label: 'All commits' },
      scopedFiles: null,
      scopeLoading: false,
      scopeError: null,
      lastReviewedSha: null,
      reviewComments: null,
      reviewCommentsStatus: 'idle',
      reviewCommentsError: undefined,
      threadActions: {},
      hunkExpansions: {},
      checks: { status: 'idle', runs: [] },
      tokenUsage: EMPTY_USAGE,
    });
    try {
      const res = await sessionFetch(`/api/pr?ref=${encodeURIComponent(ref)}`);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({ loading: false, error: { message: data.error ?? 'Failed', detail: data.detail } });
        return;
      }
      const bundle = data as PRBundle;
      const firstVisible = bundle.files.find((f) => get().showNoise || !f.noise);
      // Restore reviewed + comments scoped to this headSha (resets if PR has new commits).
      const reviewed = readJSON<Record<string, boolean>>(reviewedStorageKey(draftIdentity(bundle)), {});
      const comments = readJSON<Record<string, string>>(commentsStorageKey(draftIdentity(bundle)), {});
      const lineComments = readJSON<Record<string, Record<number, LineComment>>>(
        lineCommentsStorageKey(draftIdentity(bundle)),
        {},
      );
      const lastReviewedSha = readJSON<string | null>(
        lastReviewedShaKey(bundle.meta.owner, bundle.meta.repo, bundle.meta.number),
        null,
      );
      set({
        bundle,
        activeFilePath: firstVisible?.path ?? null,
        loading: false,
        reviewed,
        comments,
        lineComments,
        reviewSummary: readJSON<string>(summaryStorageKey(bundle), ''),
        postingReview: readJSON<State['postingReview']>(submissionStorageKey(bundle), { status: 'idle' }),
        comparison: prComparison(bundle),
        lastReviewedSha,
      });
      // Reflect the loaded PR in the URL so refresh / share-link both work.
      // Uses replaceState (no back-button history entry) for simplicity —
      // entering a new PR just overwrites the previous one in the URL.
      if (typeof window !== 'undefined') {
        const shorthand = `${bundle.meta.owner}/${bundle.meta.repo}#${bundle.meta.number}`;
        window.history.replaceState(null, '', `/?pr=${encodeURIComponent(shorthand)}`);
      }
      // Header insights start only with consent. Other panels start when opened.
      openHeadlineStream(bundle, set);
      openBeforeAfterStream(bundle, set);
      openComplexityStream(bundle, set);
      // Reviewer/bot comments — non-blocking; UI shows once they arrive.
      get().fetchReviewComments();
      // CI status — non-blocking; header pill shows once it arrives.
      get().fetchChecks();
      if (firstVisible) {
        get().fetchFullContent(firstVisible.path);
        get().fetchBlame(firstVisible.path);
      }
    } catch (err) {
      if (!current()) return;
      set({ loading: false, error: { message: (err as Error).message } });
    }
  },

  async selectScope(scope) {
    invalidateComparison();
    const current = requestGuard('selectScope', true);
    const { bundle } = get();
    if (!bundle) return;

    set({ fullContent: {}, blame: {}, hunkExpansions: {}, composerTarget: null, pendingReveal: null,
      activeFilePath: null, comparison: null, error: null, scopeError: null });
    if (scope.kind === 'all') {
      set({ scope, scopedFiles: null, scopeLoading: false, comparison: prComparison(bundle) });
      const firstVisible = bundle.files.find((f) => get().showNoise || !f.noise);
      if (firstVisible) get().selectFile(firstVisible.path);
      return;
    }

    set({ scope, scopeLoading: true, scopedFiles: [] });
    try {
      const params = new URLSearchParams({
        owner: bundle.meta.owner,
        repo: bundle.meta.repo,
        number: String(bundle.meta.number),
        headSha: bundle.meta.headSha,
      });
      if (scope.kind === 'commit') {
        if (!scope.commitSha) throw new Error('commitSha required');
        params.set('kind', 'commit');
        params.set('commit', scope.commitSha);
      } else {
        // 'since-review' uses range from lastReviewedSha → headSha
        if (!scope.baseSha) throw new Error('baseSha required for since-review');
        params.set('kind', 'range');
        params.set('base', scope.baseSha);
      }
      const res = await sessionFetch(`/api/pr/scoped-diff?${params}`);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({
          scopeLoading: false,
          scopeError: data.error ?? 'Failed to load comparison. Select All commits to continue.',
        });
        return;
      }
      const files = data.files as DiffFile[];
      const firstVisible = files.find((f) => get().showNoise || !f.noise);
      set({
        scopedFiles: files,
        comparison: data.comparison as Comparison,
        scopeLoading: false,
        activeFilePath: firstVisible?.path ?? null,
      });
      if (firstVisible) get().selectFile(firstVisible.path);
    } catch (err) {
      if (!current()) return;
      set({ scopeLoading: false, scopeError: (err as Error).message });
    }
  },

  async fetchHealth(force = false) {
    set({ health: { ...get().health, status: 'loading' } });
    try {
      const res = await fetch(`/api/health${force ? '?force=1' : ''}`);
      const data = (await res.json()) as { ok: boolean; dependencies: State['health']['dependencies'] };
      set({ health: { status: 'ready', ok: data.ok, dependencies: data.dependencies } });
    } catch (err) {
      // Don't block the app on a health-check failure; just leave the banner
      // hidden so the user can keep using whatever works.
      set({ health: { status: 'ready', ok: true, dependencies: [] } });
    }
  },

  expandHunk(path, hunkIdx, direction, amount) {
    const cur = get().hunkExpansions[path]?.[hunkIdx] ?? { above: 0, below: 0 };
    const nextForFile = {
      ...(get().hunkExpansions[path] ?? {}),
      [hunkIdx]: {
        ...cur,
        [direction]: Math.max(0, cur[direction] + amount),
      },
    };
    set({
      hunkExpansions: { ...get().hunkExpansions, [path]: nextForFile },
    });
  },

  resetHunkExpansion(path, hunkIdx) {
    const forFile = { ...(get().hunkExpansions[path] ?? {}) };
    delete forFile[hunkIdx];
    set({
      hunkExpansions: { ...get().hunkExpansions, [path]: forFile },
    });
  },

  async fetchReviewComments() {
    const current = requestGuard('fetchReviewComments', false);
    const { bundle } = get();
    if (!bundle) return;
    set({ reviewCommentsStatus: 'loading', reviewCommentsError: undefined });
    try {
      const url = `/api/pr/review-comments?owner=${encodeURIComponent(bundle.meta.owner)}` +
        `&repo=${encodeURIComponent(bundle.meta.repo)}` +
        `&number=${bundle.meta.number}` +
        `&headSha=${bundle.meta.headSha}&refresh=1`;
      const res = await sessionFetch(url);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({
          reviewCommentsStatus: 'error',
          reviewCommentsError: data.error ?? 'Failed to load review comments.',
        });
        return;
      }
      set({ reviewComments: data as PRComments, reviewCommentsStatus: 'ready' });
    } catch (err) {
      if (!current()) return;
      set({
        reviewCommentsStatus: 'error',
        reviewCommentsError: (err as Error).message,
      });
    }
  },

  async replyToThread(threadId, inReplyTo, body) {
    const current = requestGuard('replyToThread' + ':' + threadId, false);
    const { bundle } = get();
    if (!bundle) return;
    set((s) => ({ threadActions: { ...s.threadActions, [threadId]: { status: 'pending' } } }));
    try {
      const res = await sessionFetch('/api/pr/review-comments/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: bundle.meta.owner, repo: bundle.meta.repo,
          number: bundle.meta.number, headSha: bundle.meta.headSha,
          inReplyTo, body,
        }),
      });
      const data = await res.json();
      if (!current()) return;
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Reply failed.');
      set((s) => ({
        reviewComments: data.comments as PRComments,
        threadActions: { ...s.threadActions, [threadId]: { status: 'idle' } },
      }));
    } catch (err) {
      if (!current()) return;
      set((s) => ({
        threadActions: { ...s.threadActions, [threadId]: { status: 'error', message: (err as Error).message } },
      }));
    }
  },

  async setThreadResolved(threadId, resolved) {
    const current = requestGuard('setThreadResolved' + ':' + threadId, false);
    const { bundle } = get();
    if (!bundle) return;
    set((s) => ({ threadActions: { ...s.threadActions, [threadId]: { status: 'pending' } } }));
    try {
      const res = await sessionFetch('/api/pr/review-comments/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: bundle.meta.owner, repo: bundle.meta.repo,
          number: bundle.meta.number, headSha: bundle.meta.headSha,
          threadId, resolved,
        }),
      });
      const data = await res.json();
      if (!current()) return;
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Resolve failed.');
      set((s) => ({
        reviewComments: data.comments as PRComments,
        threadActions: { ...s.threadActions, [threadId]: { status: 'idle' } },
      }));
    } catch (err) {
      if (!current()) return;
      set((s) => ({
        threadActions: { ...s.threadActions, [threadId]: { status: 'error', message: (err as Error).message } },
      }));
    }
  },

  recordUsage(u) {
    set((s) => ({ tokenUsage: addUsage(s.tokenUsage, u) }));
  },

  async fetchChecks() {
    const current = requestGuard('fetchChecks', false);
    const { bundle } = get();
    if (!bundle) return;
    set({ checks: { status: 'loading', runs: [] } });
    try {
      const url = `/api/pr/checks?owner=${encodeURIComponent(bundle.meta.owner)}` +
        `&repo=${encodeURIComponent(bundle.meta.repo)}` +
        `&number=${bundle.meta.number}`;
      const res = await sessionFetch(url);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({ checks: { status: 'error', runs: [], error: data.error ?? 'Failed to load checks.' } });
        return;
      }
      set({ checks: { status: 'ready', runs: (data.runs ?? []) as CheckRun[] } });
    } catch (err) {
      if (!current()) return;
      set({ checks: { status: 'error', runs: [], error: (err as Error).message } });
    }
  },

  selectFile(path) {
    if (!selectDisplayFiles(get()).some((f) => f.path === path && (get().showNoise || !f.noise))) return;
    set({ activeFilePath: path });
    if (!get().fullContent[path]) get().fetchFullContent(path);
    if (!get().blame[path]) get().fetchBlame(path);
  },

  async fetchBlame(path) {
    const { bundle, blame } = get();
    if (!bundle || !get().comparison || get().scopeLoading) return;
    const identity = comparisonKey(get().comparison!);
    if (blame[path]?.status === 'ready' || blame[path]?.status === 'loading') return;
    const current = requestGuard('fetchBlame' + ':' + path, true);
    set({ blame: { ...get().blame, [path]: { status: 'loading', ranges: [] } } });
    try {
      const url = `/api/blame?owner=${encodeURIComponent(bundle.meta.owner)}` +
        `&repo=${encodeURIComponent(bundle.meta.repo)}` +
        `&number=${bundle.meta.number}` +
        `&headSha=${bundle.meta.headSha}` +
        `&path=${encodeURIComponent(path)}&comparison=${encodeURIComponent(identity)}`;
      const res = await sessionFetch(url);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({ blame: { ...get().blame, [path]: { status: 'error', ranges: [], error: data.error } } });
        return;
      }
      set({ blame: { ...get().blame, [path]: { status: 'ready', ranges: data.ranges ?? [] } } });
    } catch (err) {
      if (!current()) return;
      set({ blame: { ...get().blame, [path]: { status: 'error', ranges: [], error: (err as Error).message } } });
    }
  },

  async fetchFullContent(path) {
    const { bundle, fullContent } = get();
    if (!bundle || !get().comparison || get().scopeLoading) return;
    const identity = comparisonKey(get().comparison!);
    if (fullContent[path]?.status === 'ready' || fullContent[path]?.status === 'loading') return;
    const current = requestGuard('fetchFullContent' + ':' + path, true);

    set({
      fullContent: {
        ...get().fullContent,
        [path]: { status: 'loading', oldContent: null, newContent: null },
      },
    });

    try {
      const url = `/api/pr/file?owner=${encodeURIComponent(bundle.meta.owner)}` +
        `&repo=${encodeURIComponent(bundle.meta.repo)}` +
        `&number=${bundle.meta.number}` +
        `&headSha=${bundle.meta.headSha}` +
        `&path=${encodeURIComponent(path)}&comparison=${encodeURIComponent(identity)}`;
      const res = await sessionFetch(url);
      const data = await res.json();
      if (!current()) return;
      if (!res.ok) {
        set({
          fullContent: {
            ...get().fullContent,
            [path]: { status: 'error', oldContent: null, newContent: null, error: data.error },
          },
        });
        return;
      }
      set({
        fullContent: {
          ...get().fullContent,
          [path]: { status: 'ready', comparisonKey: identity, oldContent: data.oldContent, newContent: data.newContent },
        },
      });
    } catch (err) {
      if (!current()) return;
      set({
        fullContent: {
          ...get().fullContent,
          [path]: { status: 'error', oldContent: null, newContent: null, error: (err as Error).message },
        },
      });
    }
  },

  toggleNoise() {
    const showNoise = !get().showNoise;
    set({ showNoise });
    const visible = selectDisplayFiles(get()).filter((f) => showNoise || !f.noise);
    if (!visible.some((f) => f.path === get().activeFilePath)) {
      set({ activeFilePath: null, composerTarget: null });
      if (visible[0]) get().selectFile(visible[0].path);
    }
  },

  retryAIReview() {
    const b = get().bundle;
    if (b) openAIReviewStream(b, set, true);
  },

  async askChat(question) {
    if (!isAIEnabled()) return;
    const q = question.trim();
    const { bundle, chat } = get();
    if (!bundle || !q || chat.status === 'streaming') return;

    // Optimistically append the user's turn plus an empty assistant turn we
    // stream deltas into. History sent to the server excludes that placeholder.
    const messages: ChatMessage[] = [
      ...chat.messages,
      { role: 'user', content: q },
      { role: 'assistant', content: '' },
    ];
    set({ chat: { messages, status: 'streaming' } });
    const history = messages.slice(0, -1);
    const focusPath = get().chatUseFocus ? get().activeFilePath : null;

    chatAbort?.abort();
    chatAbort = new AbortController();
    const controller = chatAbort;
    const { signal } = controller;
    const current = () => chatAbort === controller && !signal.aborted && get().bundle === bundle;

    const appendDelta = (delta: string): void => {
      if (!current()) return;
      set((s) => {
        const msgs = s.chat.messages.slice();
        const last = msgs[msgs.length - 1];
        if (last && last.role === 'assistant') {
          msgs[msgs.length - 1] = { ...last, content: last.content + delta };
        }
        return { chat: { ...s.chat, messages: msgs } };
      });
    };

    try {
      const res = await fetch('/api/ai-chat/stream?aiConsent=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          owner: bundle.meta.owner,
          repo: bundle.meta.repo,
          number: bundle.meta.number,
          headSha: bundle.meta.headSha,
          messages: history,
          focus: focusPath ? { path: focusPath } : undefined,
          ...aiSelection(),
        }),
      });
      if (!res.ok || !res.body) {
        const msg = await res
          .json()
          .then((d) => d.error as string | undefined)
          .catch(() => undefined);
        throw new Error(msg || `Chat request failed (${res.status}).`);
      }

      if (!current()) { await res.body.cancel(); return; }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let completed = false;
      const processLine = (line: string) => {
        if (!line.trim()) return;
        if (completed) throw new Error('Chat returned data after its final answer.');
        const evt = JSON.parse(line) as AiChatEvent;
        if (evt.type === 'chunk' && typeof evt.delta === 'string') appendDelta(evt.delta);
        else if (evt.type === 'usage') get().recordUsage(evt.usage);
        else if (evt.type === 'error') throw new Error(evt.message);
        else if (evt.type === 'done' && typeof evt.text === 'string') {
          set((state) => ({ chat: { ...state.chat, messages: state.chat.messages.map((message, i) =>
            i === state.chat.messages.length - 1 && message.role === 'assistant' ? { ...message, content: evt.text } : message) } }));
          completed = true;
        }
        else throw new Error('Chat returned an invalid stream event.');
      };
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (!current()) { await reader.cancel(); return; }
          if (done) { buf += decoder.decode(); break; }
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() ?? '';
          for (const line of lines) processLine(line);
        }
        processLine(buf);
        if (!completed) throw new Error('Chat ended before a complete answer was received.');
        set((s) => ({ chat: { ...s.chat, status: 'idle' } }));
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    } catch (err) {
      if (!current() || (err as Error).name === 'AbortError') return;
      set((s) => {
        // Drop the empty assistant placeholder if nothing streamed; keep the
        // user's question visible so the error reads in context.
        const msgs = s.chat.messages.slice();
        const last = msgs[msgs.length - 1];
        if (last && last.role === 'assistant' && !last.content) msgs.pop();
        return { chat: { messages: msgs, status: 'error', error: (err as Error).message } };
      });
    } finally {
      if (chatAbort === controller) chatAbort = null;
    }
  },

  resetChat() {
    chatAbort?.abort();
    chatAbort = null;
    set({ chat: emptyChat });
  },

  toggleChatFocus() {
    set((s) => ({ chatUseFocus: !s.chatUseFocus }));
  },

  startDiagram() {
    const bundle = get().bundle;
    if (bundle) openDiagramStream(bundle, set);
  },

  activeTab: 'explain',
  personaResults: {},

  selectTab(tab) {
    set({ activeTab: tab });
    // 'activity' reads existing data; 'ask' starts a stream only when the user
    // actually asks a question , neither needs a lazy kickoff here.
    if (tab === 'activity' || tab === 'ask' || !isAIEnabled()) return;
    const bundle = get().bundle;
    if (!bundle) return;
    if (tab === 'ai-review') {
      // Lazy: kick off the review the first time the tab is opened (or after an
      // error). If it's already streaming or done, leave the result in place.
      const cur = get().aiReview;
      if (cur.status === 'idle' || cur.status === 'error') openAIReviewStream(bundle, set);
      return;
    }
    const existing = get().personaResults[tab];
    if (existing && (existing.status === 'streaming' || existing.status === 'done')) return;
    openPersonaStream(bundle, tab, set, get);
  },

  retryPersona(id) {
    const bundle = get().bundle;
    if (!bundle) return;
    openPersonaStream(bundle, id, set, get, true);
  },

  toggleReviewed(path) {
    const { bundle, reviewed } = get();
    if (!bundle) return;
    const next = { ...reviewed, [path]: !reviewed[path] };
    if (!next[path]) delete next[path];
    set({ reviewed: next });
    writeJSON(reviewedStorageKey(draftIdentity(bundle)), next);
  },

  setComment(path, body) {
    const { bundle, comments } = get();
    if (!bundle) return;
    const next = { ...comments };
    if (body.trim()) next[path] = body;
    else delete next[path];
    set({ comments: next, postingReview: afterDraftEdit(get().postingReview) });
    writeJSON(commentsStorageKey(draftIdentity(bundle)), next);
  },

  setLineComment(path, line, body, startLine) {
    const { bundle } = get();
    if (!bundle) return;
    const lineComments = { ...get().lineComments };
    const forFile = { ...(lineComments[path] ?? {}) };
    if (body.trim()) {
      forFile[line] = {
        body,
        ...(startLine && startLine !== line ? { startLine } : {}),
      };
    } else {
      delete forFile[line];
    }
    if (Object.keys(forFile).length === 0) delete lineComments[path];
    else lineComments[path] = forFile;
    set({ lineComments, postingReview: afterDraftEdit(get().postingReview) });
    writeJSON(lineCommentsStorageKey(draftIdentity(bundle)), lineComments);
  },

  removeLineComment(path, line) {
    get().setLineComment(path, line, '');
  },

  openComposer(path, startLine, endLine, prefill) {
    if (get().scope.kind !== 'all' || get().scopeLoading) return;
    set({
      composerTarget: {
        path,
        line: endLine,
        startLine,
        ...(prefill ? { prefill } : {}),
      },
    });
  },

  closeComposer() {
    set({ composerTarget: null });
  },

  jumpToSuggestion(c) {
    const { bundle, scope, scopeLoading } = get();
    if (!bundle || scope.kind !== 'all' || scopeLoading || resolveAIReviewComment(bundle, c).anchorWarning) return;
    // Switch to the file first (kicks off its content/blame fetch), then hand
    // the reveal + composer-open off to DiffViewer via `pendingReveal`. Doing
    // the open there , after the editor for the target file has mounted ,
    // avoids racing DiffViewer's own "close composer when the file changes"
    // effect, which would otherwise clobber a composer opened here.
    const targetFile = bundle.files.find((file) => file.path === c.file);
    if (targetFile?.hunks.some((hunk) => hunk.noise && c.line >= hunk.newStart && c.line < hunk.newStart + hunk.newLines)) {
      set({ showNoise: true });
    }
    get().selectFile(c.file);
    const startLine = c.startLine && c.startLine <= c.line ? c.startLine : c.line;
    set((s) => ({
      pendingReveal: {
        path: c.file,
        line: c.line,
        startLine,
        prefill: c.body,
        nonce: (s.pendingReveal?.nonce ?? 0) + 1,
      },
    }));
  },

  clearPendingReveal() {
    set({ pendingReveal: null });
  },

  setReviewSummary(text) {
    const bundle = get().bundle;
    if (!bundle) return;
    set({ reviewSummary: text, postingReview: afterDraftEdit(get().postingReview) });
    writeJSON(summaryStorageKey(bundle), text);
  },

  acknowledgeUncertainReview() {
    const bundle = get().bundle;
    if (!bundle || get().postingReview.status !== 'uncertain') return;
    writeJSON(submissionStorageKey(bundle), { status: 'idle' });
    set({ postingReview: { status: 'idle' } });
    get().fetchReviewComments();
  },

  async postReview(event) {
    const { bundle, comments, lineComments, reviewSummary } = get();
    if (!bundle || get().postingReview.status === 'posting' || get().postingReview.status === 'uncertain') return;
    if (get().scope.kind !== 'all' || get().scopeLoading) {
      set({ postingReview: { status: 'error', message: 'Return to All commits to submit a review of the current PR.' } });
      return;
    }
    const current = requestGuard('postReview');

    // Build inline comments list from lineComments map.
    const inline: {
      path: string; line: number; body: string; side: 'RIGHT'; startLine?: number;
    }[] = [];
    for (const [path, perLine] of Object.entries(lineComments)) {
      for (const [lineStr, entry] of Object.entries(perLine)) {
        if (entry?.body?.trim()) {
          inline.push({
            path,
            line: Number(lineStr),
            body: entry.body,
            side: 'RIGHT',
            ...(entry.startLine ? { startLine: entry.startLine } : {}),
          });
        }
      }
    }
    // Also fold per-file general comments into a single summary block, for backwards compat.
    const fileNotes = Object.entries(comments)
      .filter(([, v]) => v.trim())
      .map(([path, body]) => `**\`${path}\`**\n${body.trim()}`)
      .join('\n\n');
    const summary = [reviewSummary.trim(), fileNotes].filter(Boolean).join('\n\n');

    if (inline.length === 0 && !summary && event === 'COMMENT') {
      set({ postingReview: { status: 'error', message: 'Write something or add a comment first.' } });
      return;
    }

    const uncertain: State['postingReview'] = { status: 'uncertain',
      message: 'Submission could not be confirmed. Check this PR on GitHub before submitting again.', url: bundle.meta.url };
    writeJSON(submissionStorageKey(bundle), uncertain);
    set({ postingReview: { status: 'posting' } });
    try {
      const res = await sessionFetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: bundle.meta.owner,
          repo: bundle.meta.repo,
          number: bundle.meta.number,
          headSha: bundle.meta.headSha,
          event,
          summary,
          inlineComments: inline,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const status: State['postingReview'] = res.status >= 400 && res.status < 500
          ? { status: 'error', message: data.error ?? 'Review rejected.' } : uncertain;
        writeJSON(submissionStorageKey(bundle), status);
        if (current()) set({ postingReview: status });
        return;
      }
      if (typeof data.id !== 'number') throw new Error('Missing submission confirmation.');
      // Read persisted values so navigation and edits during flight are preserved.
      const id = draftIdentity(bundle);
      const remainingComments = { ...(current() ? get().comments : readJSON<Record<string, string>>(commentsStorageKey(id), {})) };
      for (const [path, body] of Object.entries(comments)) {
        if (remainingComments[path] === body) delete remainingComments[path];
      }
      const remainingLines = structuredClone(current() ? get().lineComments : readJSON<State['lineComments']>(lineCommentsStorageKey(id), {}));
      for (const [path, lines] of Object.entries(lineComments)) {
        for (const [line, entry] of Object.entries(lines)) {
          if (JSON.stringify(remainingLines[path]?.[Number(line)]) === JSON.stringify(entry)) delete remainingLines[path][Number(line)];
        }
        if (remainingLines[path] && !Object.keys(remainingLines[path]).length) delete remainingLines[path];
      }
      const savedSummary = current() ? get().reviewSummary : readJSON<string>(summaryStorageKey(bundle), '');
      const remainingSummary = savedSummary === reviewSummary ? '' : savedSummary;
      writeJSON(commentsStorageKey(id), remainingComments);
      writeJSON(lineCommentsStorageKey(id), remainingLines);
      writeJSON(summaryStorageKey(bundle), remainingSummary);
      writeJSON(submissionStorageKey(bundle), { status: 'idle' });
      writeJSON(
        lastReviewedShaKey(bundle.meta.owner, bundle.meta.repo, bundle.meta.number),
        bundle.meta.headSha,
      );
      if (!current()) {
        // A user may have revisited this exact draft while the old response
        // was queued. Reflect the confirmed clearing without touching a
        // different PR or a newer submission's status.
        const active = get().bundle;
        if (active && draftIdentity(active) === id) {
          set({ comments: remainingComments, lineComments: remainingLines, reviewSummary: remainingSummary,
            ...(get().postingReview.status === 'uncertain' ? { postingReview: { status: 'idle' as const } } : {}) });
        }
        return;
      }
      const hasEdits = Object.keys(remainingComments).length || Object.keys(remainingLines).length || remainingSummary;
      set({
        comments: remainingComments, lineComments: remainingLines, reviewSummary: remainingSummary,
        postingReview: hasEdits ? { status: 'idle', message: 'Review posted. New edits remain pending.' } : { status: 'done', message: 'Posted.', url: data.url },
        lastReviewedSha: bundle.meta.headSha,
      });
      get().fetchReviewComments();
    } catch (err) {
      if (!current()) return;
      set({ postingReview: uncertain });
    }
  },
}));

function openPersonaStream(
  bundle: PRBundle,
  id: PersonaId,
  set: StoreSetter,
  get: () => State,
  retry = false,
) {
  if (!isAIEnabled()) return;
  const existing = personaEventSources.get(id);
  if (existing) {
    existing.close();
    personaEventSources.delete(id);
  }

  const url = `/api/explain/stream?owner=${encodeURIComponent(bundle.meta.owner)}` +
    `&repo=${encodeURIComponent(bundle.meta.repo)}` +
    `&number=${bundle.meta.number}` +
    `&headSha=${bundle.meta.headSha}` +
    `&persona=${encodeURIComponent(id)}` +
    modeParam() + (retry ? '&retry=1' : '');
  const es = sessionStream(url);
  personaEventSources.set(id, es);
  set({ personaResults: { ...get().personaResults, [id]: { text: '', status: 'streaming' } } });
  attachUsageListener(es, set);
  let acc = '';

  const decode = (raw: string): string => {
    try { return JSON.parse(raw) as string; } catch { return raw; }
  };

  es.addEventListener('chunk', (e: MessageEvent) => {
    acc += decode(e.data);
    set({ personaResults: { ...get().personaResults, [id]: { text: acc, status: 'streaming' } } });
  });
  es.addEventListener('done', (event: MessageEvent) => {
    const text = finalStreamText(event);
    set({ personaResults: { ...get().personaResults, [id]: text === undefined
      ? { text: acc, status: 'error', error: 'The stream ended without a complete final result.' }
      : { text, status: 'done' } } });
    es.close();
    personaEventSources.delete(id);
  });
  es.addEventListener('error', (e: MessageEvent) => {
    const msg = e?.data ? decode(e.data) : 'Explanation failed.';
    set({
      personaResults: {
        ...get().personaResults,
        [id]: { text: acc, status: 'error', error: msg },
      },
    });
    es.close();
    personaEventSources.delete(id);
  });
}

/** Per-hunk context-line expansion (GitHub-style "↑/↓ N more"). */
export interface HunkExpansion {
  above: number;
  below: number;
}

/** Monaco-line boundaries + remaining-context info for a single hunk after layout. */
export interface HunkBoundary {
  hunkIdx: number;
  /** Monaco line where this hunk's first row sits in the rendered editor. */
  monacoStartLine: number;
  /** Monaco line where this hunk's last row sits. */
  monacoEndLine: number;
  /** Real file (new-side) line just before this hunk's top (for widget label). */
  contextAboveLine: number;
  /** Real file (new-side) line just after this hunk's bottom. */
  contextBelowLine: number;
  /** How many more new-side lines are still available to expand above. */
  canExpandAbove: number;
  /** How many more new-side lines are still available to expand below. */
  canExpandBelow: number;
}

/**
 * Derives Monaco-ready content + line-number maps. Each map array is indexed
 * by (monacoLine - 1) and gives the real file line for that row, or 0 for
 * separator rows (which we render as blank in the gutter).
 *
 * When `expansions` and `fullContent` are provided, additional context lines
 * are spliced in around each hunk (GitHub-style "↑ 10 more" / "↓ 10 more").
 * Without `fullContent`, expansions are ignored (we have nothing to splice in).
 */
export function fileContentFor(
  file: DiffFile,
  includeNoise: boolean,
  expansions?: Record<number, HunkExpansion>,
  fullContent?: { oldContent: string | null; newContent: string | null },
): {
  oldContent: string;
  newContent: string;
  oldLineMap: number[];
  newLineMap: number[];
  hunkBoundaries: HunkBoundary[];
} {
  const hunks = includeNoise ? file.hunks : file.hunks.filter((h) => !h.noise);

  const oldParts: string[] = [];
  const newParts: string[] = [];
  const oldMap: number[] = [];
  const newMap: number[] = [];
  const boundaries: HunkBoundary[] = [];

  const fullNew = fullContent?.newContent ? fullContent.newContent.split('\n') : null;
  const fullOld = fullContent?.oldContent ? fullContent.oldContent.split('\n') : null;
  const exp = expansions ?? {};

  hunks.forEach((h, idx) => {
    if (idx > 0) {
      // Only insert a ⋯ separator when lines are actually hidden between this
      // hunk and the previous one. Adjacent hunks (no gap on either side) render
      // continuously — no fake ⋯ and no expand control where nothing's hidden.
      const prevH = hunks[idx - 1];
      const gapNew = h.newStart - (prevH.newStart + prevH.newLines - 1) - 1;
      const gapOld = h.oldStart - (prevH.oldStart + prevH.oldLines - 1) - 1;
      if (gapNew > 0 || gapOld > 0) {
        oldParts.push('');
        newParts.push('');
        oldMap.push(0);
        newMap.push(0);
      }
    }

    const e = exp[idx] ?? { above: 0, below: 0 };

    // Cap the above-expansion at the gap to the previous hunk (or file top) so
    // we never overlap with a neighboring hunk. The new-side floor is line 1
    // (or hunks[idx-1].newStart + hunks[idx-1].newLines if there's a prior hunk).
    const prev = hunks[idx - 1];
    const prevEndNew = prev ? prev.newStart + prev.newLines - 1 : 0;
    const aboveAvail = Math.max(0, h.newStart - 1 - prevEndNew);
    const actualAbove = Math.min(e.above, aboveAvail);
    if (actualAbove > 0 && fullNew && fullOld) {
      const newFloor = h.newStart - actualAbove; // 1-indexed
      const oldFloor = h.oldStart - actualAbove;
      for (let i = 0; i < actualAbove; i++) {
        const nLine = newFloor + i;
        const oLine = oldFloor + i;
        if (nLine >= 1 && nLine <= fullNew.length) {
          newParts.push(fullNew[nLine - 1]);
          newMap.push(nLine);
        }
        if (oLine >= 1 && oLine <= fullOld.length) {
          oldParts.push(fullOld[oLine - 1]);
          oldMap.push(oLine);
        }
      }
    }

    const monacoStartLine = newParts.length + 1; // 1-indexed Monaco line

    const oldLines = h.oldContent.split('\n');
    const newLines = h.newContent.split('\n');
    oldLines.forEach((line, i) => {
      oldParts.push(line);
      oldMap.push(h.oldStart + i);
    });
    newLines.forEach((line, i) => {
      newParts.push(line);
      newMap.push(h.newStart + i);
    });

    const newEnd = h.newStart + h.newLines - 1;
    const oldEnd = h.oldStart + h.oldLines - 1;
    // Cap below-expansion at the gap to the next hunk (or end of file).
    const next = hunks[idx + 1];
    const nextStartNew = next ? next.newStart : (fullNew?.length ?? newEnd) + 1;
    const belowAvail = Math.max(0, nextStartNew - 1 - newEnd);
    const actualBelow = Math.min(e.below, belowAvail);
    if (actualBelow > 0 && fullNew && fullOld) {
      for (let i = 1; i <= actualBelow; i++) {
        const nLine = newEnd + i;
        const oLine = oldEnd + i;
        if (nLine >= 1 && nLine <= fullNew.length) {
          newParts.push(fullNew[nLine - 1]);
          newMap.push(nLine);
        }
        if (oLine >= 1 && oLine <= fullOld.length) {
          oldParts.push(fullOld[oLine - 1]);
          oldMap.push(oLine);
        }
      }
    }

    const monacoEndLine = newParts.length;

    boundaries.push({
      hunkIdx: idx,
      monacoStartLine,
      monacoEndLine,
      contextAboveLine: Math.max(1, h.newStart - actualAbove - 1),
      contextBelowLine: newEnd + actualBelow + 1,
      canExpandAbove: Math.max(0, aboveAvail - actualAbove),
      canExpandBelow: Math.max(0, belowAvail - actualBelow),
    });
  });

  return {
    oldContent: oldParts.join('\n'),
    newContent: newParts.join('\n'),
    oldLineMap: oldMap,
    newLineMap: newMap,
    hunkBoundaries: boundaries,
  };
}
