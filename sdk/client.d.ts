export interface ClientOptions {
  baseUrl?: string;
  bearerToken?: string;
  basicAuth?: string;
  fetchImpl?: typeof fetch;
}

export interface CueInput {
  videoId: string;
  type?: 'product' | 'chapter' | 'callout';
  atSec?: number;
  durationSec?: number;
  title: string;
  price?: string;
  code?: string;
  note?: string;
  cta?: string;
  url?: string;
  isAffiliate?: boolean;
  hotspot?: Record<string, unknown>;
}

export interface SponsorSlotInput {
  brand?: string;
  title: string;
  price?: string;
  code?: string;
  note?: string;
  cta?: string;
  url?: string;
  isAffiliate?: boolean;
}

export interface WorkflowRecipe {
  version: 1;
  channel: string;
  order: 'playlist' | 'recent' | 'shuffle' | 'rotation' | 'variety';
  limit: number;
  start: string;
  minutes: number;
  target: 'rehearsal' | 'broadcast';
  continuous?: true;
  days?: number[];
  creator?: string;
  resumePosition?: boolean;
}
export interface WorkflowState {
  recipe: WorkflowRecipe;
  enabled: boolean;
  status: string;
  poll: string;
  nextCheck: number;
  ownedUntil: number;
  slot: { start: number; end: number; active: boolean; next: number };
  canWatch: boolean;
  canDiscover: boolean;
  archiveLimit?: number;
  archive?: { id: string; airDate: string; reason: string } | null;
}
export interface DailyVisits {
  total: number;
  distinct: number;
  titles: string[];
}
export interface WorkflowPreview {
  variety?: { samples: number; minutes: number; passes: 1 | 7; playlist: DailyVisits; proposed: DailyVisits };
  recipe: WorkflowRecipe;
  slot: WorkflowState['slot'];
  outputs: string[];
  names: string[];
  review: string;
  first: string[];
  count: number;
  seconds: number;
  canWatch: boolean;
  canDiscover: boolean;
  live: boolean;
  ready: boolean;
}
export interface WorkflowApproval {
  review?: string;
  outputs?: string[];
  confirm?: boolean;
  authorized?: boolean;
  disclosed?: boolean;
}
export interface TimeRange { start: number; end: number; duration: number }
export interface AnalysisReport {
  silences: TimeRange[];
  freezes: TimeRange[];
  totalSilenceSeconds: number;
  keptRanges: TimeRange[];
  bestSegment: TimeRange | null;
  suggestions: Array<TimeRange & { reasons: Array<'silence' | 'freeze'> }>;
  suggestedKeeps: TimeRange[];
}
export interface GuideSnapshot extends Record<string, unknown> {
  mainChannelUrl: string;
  liveSource: boolean;
  encoreLive: boolean;
  disclosure: string;
  nowPlaying: (Record<string, unknown> & {
    id: string; name: string; duration: number; airDate?: string;
    estimated: boolean; elapsedSec: number; remainingMs: number | null;
  }) | null;
}
export interface TwitchVod {
  id: string; title: string; duration: string; createdAt: string;
  airDate: string; url: string; viewCount: number;
}

export declare function createClient(options?: ClientOptions): {
  health(): Promise<{ app: string; ready: boolean; twitch: boolean }>;
  diagnostics(): Promise<Record<string, unknown>>;
  receiverChecks(): Promise<{ saved: boolean; rows: Array<{ slot: number; at: number; elapsedMs: number; confirmed: boolean; issues: string[] }> }>;
  crashReport(): Promise<Record<string, unknown>>;
  state(): Promise<Record<string, unknown>>;
  openapi(): Promise<Record<string, unknown>>;
  providers(): Promise<Record<string, unknown>>;
  guide(): Promise<GuideSnapshot>;
  epg(): Promise<Record<string, unknown>>;
  epgXml(): Promise<string>;
  captions(videoId: string): Promise<{ videoId: string; vttUrl?: string; cues: Array<{ startSec: number; endSec: number; text: string }> }>;
  captionsVtt(videoId: string): Promise<string>;
  startTest(review?: string): Promise<{ ok: boolean }>;
  startLive(review: string): Promise<{ ok: boolean }>;
  stop(): Promise<{ ok: boolean }>;
  verifyReceiver(id: string): Promise<{ ok: boolean }>;
  retryOutput(id: string): Promise<{ ok: boolean }>;
  archive(command?: { action: 'batch' | 'prepareBatch' | 'scan' | 'prepare' | 'approve' | 'hide' | 'watch' | 'discover' | 'pull' } & Record<string, unknown>): Promise<Record<string, unknown>>;
  program(command?: { action: 'save' | 'remove' | 'load' | 'automation' | 'offer' } & Record<string, unknown>): Promise<Record<string, unknown>>;
  desk(command?: { action: 'output' | 'prepare' | 'listen' | 'mute' | 'clear' } & Record<string, unknown>): Promise<Record<string, unknown>>;
  chat(command?: { action: 'tiktok'; enabled: boolean } | { action: 'reply'; id: number; target?: number; platform: 'tiktok' | 'twitch' | 'kick' | 'youtube'; text: string; requestId: string; session: string; confirm: true }): Promise<Record<string, unknown>>;
  youtube(command: { action: 'schedule' | 'update' | 'bind' | 'refresh' | 'cancel' | 'end' | 'detach'; id: string; review: string; revision?: string; confirm?: boolean; title?: string; description?: string; privacy?: 'private' | 'unlisted' | 'public'; start?: string; end?: string; kids?: boolean; repeat?: 0 | 1 | 7 }): Promise<Record<string, unknown>>;
  workflow(): Promise<WorkflowState>;
  previewWorkflow(recipe: WorkflowRecipe): Promise<WorkflowPreview>;
  saveWorkflow(recipe: WorkflowRecipe): Promise<WorkflowState>;
  armWorkflow(recipe: WorkflowRecipe, approval?: WorkflowApproval): Promise<WorkflowState>;
  pauseWorkflow(): Promise<WorkflowState>;
  connectPreset(platform: 'twitch' | 'youtube' | 'kick', streamKey: string, name?: string): Promise<{ ok: boolean }>;
  generateBumper(opts?: { headline?: string; title?: string; subtitle?: string; duration?: number }): Promise<Record<string, unknown>>;
  browseTwitchVods(login: string): Promise<{ user: { id: string; login: string; displayName: string }; videos: TwitchVod[] }>;
  importTwitchVod(url: string, authorized: boolean, airDate?: string): Promise<{ ok: boolean }>;
  /** An empty string removes the original broadcast date. */
  setAirDate(id: string, airDate: string): Promise<{ ok: boolean; airDate: string }>;
  analyzeClip(id: string, options?: { noiseDb?: number; minDuration?: number }): Promise<AnalysisReport>;
  previewTrim(id: string, start: number, end: number): Promise<{ from: number; to: number; token: string }>;
  saveTrim(id: string, start: number, end: number, token: string): Promise<{ ok: boolean; id: string }>;
  softRemoveClip(id: string): Promise<{ ok: boolean; undoId?: string }>;
  restoreClip(id: string): Promise<{ ok: boolean }>;
  updateSettings(settings: Record<string, unknown>): Promise<{ ok: boolean; settings: Record<string, unknown> }>;
  exportManifest(): Promise<Record<string, unknown>>;
  importManifest(manifest: Record<string, unknown>): Promise<{ ok: boolean }>;
  previewAffiliate(payload: { url?: string; title?: string; note?: string; isAffiliate?: boolean }): Promise<Record<string, unknown>>;
  trackHotspot(payload: { videoId: string; concept?: string; point?: { x: number; y: number }; atSec?: number; durationSec?: number }): Promise<Record<string, unknown>>;
  addCue(cue: CueInput): Promise<Record<string, unknown>>;
  pinCue(cueId: string, seconds?: number): Promise<Record<string, unknown>>;
  clearPinnedCue(): Promise<Record<string, unknown>>;
  deleteCue(videoId: string, cueId: string): Promise<Record<string, unknown>>;
  restoreCue(videoId: string, cue: Record<string, unknown>): Promise<Record<string, unknown>>;
  addSponsorSlot(slot: SponsorSlotInput): Promise<Record<string, unknown>>;
  configureRotator(cfg: { enabled?: boolean; intervalMinutes?: number; durationSec?: number }): Promise<Record<string, unknown>>;
  triggerSponsor(slotId?: string | null, seconds?: number | null): Promise<Record<string, unknown>>;
  clearSponsor(): Promise<{ ok: boolean }>;
  deleteSponsorSlot(id: string): Promise<Record<string, unknown>>;
  restoreSponsorSlot(slot: Record<string, unknown>): Promise<Record<string, unknown>>;
  brandReportCsv(): Promise<string>;
  uploadCaptions(videoId: string, vttOrSrtText: string): Promise<{ ok: boolean; count: number; vttUrl: string }>;
  startPoll(options?: string[] | null, question?: string): Promise<Record<string, unknown>>;
  applyPoll(when?: 'end' | 'now'): Promise<Record<string, unknown>>;
  closePoll(): Promise<Record<string, unknown>>;
  vote(choice: 1 | 2): Promise<Record<string, unknown>>;
  rate(stars: 1 | 2 | 3 | 4 | 5, videoId?: string): Promise<Record<string, unknown>>;
  react(kind: 'fire' | 'hype' | 'love' | 'laugh'): Promise<Record<string, unknown>>;
  createPairInvite(topology?: string): Promise<Record<string, unknown>>;
  submitFeedback(payload: { kind?: 'Feedback' | 'Idea' | 'Bug' | 'Sponsorship'; message: string; email?: string }): Promise<{ id: string }>;
};
