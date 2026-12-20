export type Kind = "song" | "film";

export const LANGUAGES = ["English", "Telugu", "Hindi"] as const;
export type Language = (typeof LANGUAGES)[number];

export interface Idea {
  title: string;
  description: string;
  hashtags: string[];
}

export interface Credit {
  role: string;
  name: string;
}

export interface Link {
  label: string;
  url: string;
}

export interface Video {
  id: string;
  title: string;
  /** Missing when the video was added by link, because YouTube's link lookup has no description. */
  description?: string;
  publishedAt: string;
  isShort: boolean;
  cover: string;
}

export interface Theme {
  sheet: string;
  ink: string;
  soft: string;
  belt: string;
  beltInk: string;
}

export type ReleaseStatus = "waiting" | "review" | "live";
export type TelegramState = "none" | "queued" | "sending" | "sent" | "failed";

export interface Release extends Idea {
  slug: string;
  kind: Kind;
  credits: Credit[];
  links: Link[];
  status: ReleaseStatus;
  video: Video | null;
  /** An upload that looks right but doesn't carry the page link, waiting for a yes or no. */
  candidate: Video | null;
  theme: Theme | null;
  telegramState: TelegramState;
  telegramError: string | null;
  createdAt: string;
  liveAt: string | null;
}

/** The parts of a release that anyone may see. */
export type PublicRelease = Pick<Release, "slug" | "kind" | "title" | "status" | "video" | "liveAt">;

export interface Channel {
  id: string;
  title: string;
}

export interface TelegramGroup {
  id: number;
  title: string;
}

export interface StudioSettings {
  studioName: string;
  channel: Channel | null;
  telegram: TelegramGroup | null;
  credits: Credit[];
  links: Link[];
}

export interface WatchReport {
  checkedAt: string;
  error: string | null;
  /** When Monid was last asked as well. Its free calls are limited, so they're spaced out. */
  secondLookAt?: string | null;
}

export interface Session {
  unlocked: boolean;
  siteUrl: string;
  settings: StudioSettings | null;
  watch: WatchReport | null;
  telegramReady: boolean;
}
