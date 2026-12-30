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

export declare function createClient(options?: ClientOptions): {
  health(): Promise<{ app: string; ready: boolean; twitch: boolean }>;
  diagnostics(): Promise<Record<string, unknown>>;
  crashReport(): Promise<Record<string, unknown>>;
  state(): Promise<Record<string, unknown>>;
  openapi(): Promise<Record<string, unknown>>;
  providers(): Promise<Record<string, unknown>>;
  guide(): Promise<Record<string, unknown>>;
  epg(): Promise<Record<string, unknown>>;
  epgXml(): Promise<string>;
  captions(videoId: string): Promise<{ videoId: string; vttUrl?: string; cues: Array<{ startSec: number; endSec: number; text: string }> }>;
  captionsVtt(videoId: string): Promise<string>;
  startTest(review?: string): Promise<{ ok: boolean }>;
  startLive(review: string): Promise<{ ok: boolean }>;
  stop(): Promise<{ ok: boolean }>;
  connectPreset(platform: 'twitch' | 'youtube' | 'kick', streamKey: string, name?: string): Promise<{ ok: boolean }>;
  generateBumper(opts?: { headline?: string; title?: string; subtitle?: string; duration?: number }): Promise<Record<string, unknown>>;
  importTwitchVod(url: string, authorized?: boolean): Promise<{ ok: boolean }>;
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
