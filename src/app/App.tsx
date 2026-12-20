import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Idea, Kind, Release, Session } from "../shared/types";
import { api } from "./api";
import { Aurora, Companion, Dock, type Spot } from "./Companion";
import { useGuide, useSectionTalk, useWaitingTalk, useWideScreen, useWritingTalk } from "./guide";
import { ShuffleIcon } from "./icons";
import { AskForm, Ideas, Scene, useIdeaMaker } from "./IdeaMaker";
import { Releases } from "./Releases";
import { SettingsDialog } from "./SettingsDialog";
import { aboutSection } from "./talk";
import { UnlockDialog } from "./UnlockDialog";
import { UseIdeaDialog } from "./UseIdeaDialog";

export interface Pick {
  idea: Idea;
  kind: Kind;
  topic: string;
}

type Open = { name: "settings" } | { name: "unlock" } | { name: "use"; pick: Pick } | null;

const REFRESH_MS = 10_000;

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [releases, setReleases] = useState<Release[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const maker = useIdeaMaker();
  const { react } = useGuide();
  const wide = useWideScreen();
  const hero = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const places = useMemo(() => ({ hero, lane, dock, stage: maker.stage }), [maker.stage]);
  const [heroInView, setHeroInView] = useState(true);
  useEffect(() => {
    if (!hero.current) return;
    const watcher = new IntersectionObserver((entries) => setHeroInView((entries.at(-1)?.intersectionRatio ?? 1) >= 0.4), {
      threshold: [0, 0.4, 1],
    });
    watcher.observe(hero.current);
    return () => watcher.disconnect();
  }, []);
  const waitingSlugs = useRef<Set<string>>(new Set());
  const unposted = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const [nextSession, list] = await Promise.all([
      api<Session>("/session"),
      api<{ releases: Release[] }>("/releases"),
    ]);
    setSession(nextSession);
    setReleases(list.releases);

    const justWentLive = list.releases.some(({ slug, status }) => status === "live" && waitingSlugs.current.has(slug));
    if (justWentLive) react("live");
    const justPosted = list.releases.some(({ slug, telegramState }) => telegramState === "sent" && unposted.current.has(slug));
    if (justPosted) setTimeout(() => react("posted"), justWentLive ? 3500 : 0);
    // Visitors don't get the Telegram state, so signing in must not look like news.
    const isUnposted = ({ telegramState }: Partial<Release>) => telegramState !== undefined && telegramState !== "sent";
    unposted.current = new Set(list.releases.filter(isUnposted).map(({ slug }) => slug));
    waitingSlugs.current = new Set(list.releases.filter(({ status }) => status !== "live").map(({ slug }) => slug));
  }, [react]);

  useEffect(() => {
    // A missed refresh is harmless: the next one catches up.
    refresh().catch(() => undefined);
  }, [refresh]);

  const isMoving = releases.some(
    ({ status, telegramState }) => status !== "live" || telegramState === "queued" || telegramState === "sending",
  );
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh().catch(() => undefined);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [isMoving, refresh]);

  const unlocked = session?.unlocked ?? false;
  const isWaiting = unlocked && session?.settings?.channel != null && releases.some(({ status }) => status === "waiting");
  useSectionTalk((section) => aboutSection(section, releases, unlocked), `${session !== null} ${maker.asked !== null}`);
  useWaitingTalk(isWaiting, session?.watch?.checkedAt);
  const hasLane = wide && (maker.asked !== null || (unlocked && releases.length > 0));
  const openSettings = () => {
    react("settings");
    setOpen({ name: "settings" });
  };
  useWritingTalk(maker.busy);
  const spot: Spot = maker.busy ? "stage" : heroInView || open ? "home" : wide ? (hasLane ? "lane" : "home") : "dock";
  return (
    <>
      <div className={`hero${spot === "home" ? "" : " is-empty"}`} ref={hero} data-section="ask">
      <header className="top">
        <a className="wordmark" href="/">
          Onesheet
        </a>
        {session && (
          <nav aria-label="Studio">
            {unlocked ? (
              <>
                <button type="button" className="text-button" onClick={openSettings}>
                  Settings
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={async () => {
                    await api("/session", { method: "DELETE" });
                    await refresh();
                  }}
                >
                  Lock
                </button>
              </>
            ) : (
              <button type="button" className="text-button" onClick={() => {
                  react("sign-in");
                  setOpen({ name: "unlock" });
                }}>
                Studio sign in
              </button>
            )}
          </nav>
        )}
      </header>
        <div className="hero__inner">
          <AskForm maker={maker} />
          <Scene kind={maker.kind} />
        </div>
      </div>

      <main className={hasLane ? "has-lane" : ""}>
        <Aurora isOn={maker.busy} stage={maker.stage} />
        <div className="content">
        <Ideas
          maker={maker}
          onPick={(pick) => {
            react("picked");
            setOpen({ name: "use", pick });
          }}
        />
        <Releases
          releases={releases}
          session={session}
          onChange={refresh}
          onOpenSettings={openSettings}
        />
        </div>
        {hasLane && <div className="lane" ref={lane} />}
      </main>
      <Companion spot={spot} places={places} />
      {spot === "dock" && (
        <Dock slot={dock}>
          {maker.ideas.length > 0 && (
            <button type="button" className="button button--main" onClick={maker.shuffle}>
              <ShuffleIcon />
              Shuffle
            </button>
          )}
        </Dock>
      )}

      {open?.name === "unlock" && (
        <UnlockDialog
          onClose={() => setOpen(null)}
          onUnlocked={async () => {
            await refresh();
            setOpen(null);
          }}
        />
      )}
      {open?.name === "settings" && session?.settings && (
        <SettingsDialog session={session} settings={session.settings} onClose={() => setOpen(null)} onChange={refresh} />
      )}
      {open?.name === "use" && session && (
        <UseIdeaDialog
          pick={open.pick}
          session={session}
          onClose={() => setOpen(null)}
          onChange={refresh}
          onOpenSettings={openSettings}
        />
      )}
    </>
  );
}
