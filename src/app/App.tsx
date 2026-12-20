import { useCallback, useEffect, useRef, useState } from "react";
import type { Idea, Kind, Release, Session } from "../shared/types";
import { api } from "./api";
import { Companion, useGuide, useWideScreen } from "./guide";
import { AskForm, Ideas, Scene, useIdeaMaker } from "./IdeaMaker";
import { Releases } from "./Releases";
import { SettingsDialog } from "./SettingsDialog";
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
  const waitingSlugs = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const [nextSession, list] = await Promise.all([
      api<Session>("/session"),
      api<{ releases: Release[] }>("/releases"),
    ]);
    setSession(nextSession);
    setReleases(list.releases);

    const justWentLive = list.releases.some(({ slug, status }) => status === "live" && waitingSlugs.current.has(slug));
    if (justWentLive) react("live");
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
  const hasLane = wide && (maker.asked !== null || (unlocked && releases.length > 0));
  return (
    <>
      <div className="hero" ref={hero}>
      <header className="top">
        <a className="wordmark" href="/">
          Onesheet
        </a>
        {session && (
          <nav aria-label="Studio">
            {unlocked ? (
              <>
                <button type="button" className="text-button" onClick={() => setOpen({ name: "settings" })}>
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
              <button type="button" className="text-button" onClick={() => setOpen({ name: "unlock" })}>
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
          onOpenSettings={() => setOpen({ name: "settings" })}
        />
        </div>
        {hasLane && <Companion hero={hero} hidden={open !== null} />}
      </main>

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
        <UseIdeaDialog pick={open.pick} session={session} onClose={() => setOpen(null)} onChange={refresh} />
      )}
    </>
  );
}
