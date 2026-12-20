import { type FormEvent, useState } from "react";
import type { Release, Session, StudioSettings } from "../shared/types";
import { api } from "./api";
import { useGuide } from "./guide";
import { aboutRelease, stepsOf } from "./talk";
import { Dialog, ErrorNote, filledPairs, PairEditor, toPairs, useAction } from "./ui";
import { YouTubeText } from "./UseIdeaDialog";

interface ReleasesProps {
  releases: Release[];
  session: Session | null;
  onChange: () => Promise<void>;
  onOpenSettings: () => void;
}

export function Releases({ releases, session, onChange, onOpenSettings }: ReleasesProps) {
  const guide = useGuide();
  const { busy, error, run } = useAction();
  if (!session) return null;
  const { unlocked, settings, watch } = session;
  const waiting = releases.some(({ status }) => status !== "live");

  return (
    <section className="releases" data-section="releases" aria-labelledby="releases-title">
      <div className="section-head">
        <h2 id="releases-title">Releases</h2>
        {unlocked && waiting && settings?.channel && (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                guide.react("checking");
                await api("/releases/check", { method: "POST", body: {} });
                // If the check found the upload, refreshing announces that instead.
                guide.react("nothing-yet");
                await onChange();
              })
            }
          >
            {busy ? "Checking…" : "Check now"}
          </button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {unlocked && location.origin !== new URL(session.siteUrl).origin && (
        <p className="notice">
          This is your test copy. Pages made here don’t open on the live site, so make real releases on{" "}
          <a href={session.siteUrl}>{new URL(session.siteUrl).host}</a>.
        </p>
      )}
      {unlocked && settings && (!settings.channel || !settings.telegram) && (
        <p className="notice">
          {!settings.channel
            ? "Add your YouTube channel so we can spot new uploads."
            : "Pick a Telegram group so new pages get posted."}{" "}
          <button type="button" className="text-button" onClick={onOpenSettings}>
            Open Settings
          </button>
        </p>
      )}
      {unlocked && waiting && settings?.channel && (
        <p className="hint">
          Checking {settings.channel.title} every few seconds.{" "}
          {watch ? (watch.error ? `${watch.error} We'll keep trying.` : `Last checked ${timeAgo(watch.checkedAt)}.`) : ""}
        </p>
      )}
      {releases.length === 0 ? (
        <p className="hint">
          {unlocked ? "Copy an idea above and it shows up here while we wait for the upload." : "The first release page will show up here."}
        </p>
      ) : (
        <ul className="release-list">
          {releases.map((release) => (
            <li
              key={release.slug}
              onPointerEnter={() => guide.aside(aboutRelease(release, settings))}
              onFocus={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) guide.aside(aboutRelease(release, settings));
              }}
            >
              {unlocked ? (
                <StudioRow release={release} session={session} onChange={onChange} />
              ) : (
                <PublicRow release={release} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PublicRow({ release }: { release: Release }) {
  return (
    <a className="release release--link" href={`/r/${release.slug}`}>
      <Cover release={release} />
      <div>
        <h3>{release.title}</h3>
        <p className="hint">{release.kind === "song" ? "Song" : "Short film"}</p>
      </div>
    </a>
  );
}

function Cover({ release }: { release: Release }) {
  const video = release.video ?? release.candidate;
  return video ? (
    <img className="release__cover" src={video.cover} alt="" width="160" height="90" loading="lazy" />
  ) : (
    <div className="release__cover" />
  );
}

type RowPanel = "link" | "text" | "extras" | "stop" | null;

function StudioRow({ release, session, onChange }: { release: Release; session: Session; onChange: () => Promise<void> }) {
  const [panel, setPanel] = useState<RowPanel>(null);
  const [videoLink, setVideoLink] = useState("");
  const { busy, error, run } = useAction();

  const send = (path: string, body: unknown = {}, method = "POST") =>
    run(async () => {
      await api(`/releases/${release.slug}${path}`, { method, body });
      setPanel(null);
      await onChange();
    });

  const submitLink = (event: FormEvent) => {
    event.preventDefault();
    void send("/video", { url: videoLink });
  };

  return (
    <article className="release">
      <Cover release={release} />
      <div className="release__body">
        <h3>{release.title}</h3>
        <Progress release={release} settings={session.settings} />

        {release.status === "review" && release.candidate && (
          <div className="notice">
            <p>
              We found an upload called <strong>{release.candidate.title}</strong>, but it doesn't have the page link in its
              description. Is this the one?
            </p>
            <div className="actions">
              <button type="button" className="button button--main" disabled={busy} onClick={() => send("/candidate", { accept: true })}>
                Yes, publish the page
              </button>
              <button type="button" className="button" disabled={busy} onClick={() => send("/candidate", { accept: false })}>
                No, keep watching
              </button>
            </div>
          </div>
        )}

        {release.telegramState === "failed" && <ErrorNote>{release.telegramError ?? "The Telegram post didn't go through."}</ErrorNote>}
        <ErrorNote>{error}</ErrorNote>

        <div className="release__links">
          <a href={`/r/${release.slug}`} target="_blank" rel="noreferrer">
            {release.status === "live" ? "Open release page" : "See the coming soon page"}
          </a>
          {release.status === "live" ? (
            session.settings?.telegram && (
              <button type="button" className="text-button" disabled={busy || release.telegramState === "sending"} onClick={() => send("/post")}>
                {release.telegramState === "sent" ? "Post to Telegram again" : "Post to Telegram"}
              </button>
            )
          ) : (
            <>
              <button type="button" className="text-button" onClick={() => setPanel("text")}>
                Copy YouTube text
              </button>
              <button type="button" className="text-button" aria-expanded={panel === "link"} onClick={() => setPanel(panel === "link" ? null : "link")}>
                I have the video link
              </button>
            </>
          )}
          <button type="button" className="text-button" onClick={() => setPanel("extras")}>
            Credits and links
          </button>
          <button type="button" className="text-button" onClick={() => setPanel("stop")}>
            {release.status === "live" ? "Delete page" : "Stop watching"}
          </button>
        </div>

        {panel === "link" && (
          <form className="inline-form" onSubmit={submitLink}>
            <label className="field">
              YouTube video link
              <input
                name="video"
                required
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
                placeholder="https://youtu.be/…"
                value={videoLink}
                onChange={(event) => setVideoLink(event.target.value)}
              />
            </label>
            <button type="submit" className="button button--main" disabled={busy}>
              {busy ? "Publishing…" : "Publish the page"}
            </button>
          </form>
        )}
        {panel === "text" && (
          <Dialog title="Text for YouTube" onClose={() => setPanel(null)}>
            <YouTubeText release={release} siteUrl={session.siteUrl} />
          </Dialog>
        )}
        {panel === "extras" && (
          <ExtrasDialog release={release} onClose={() => setPanel(null)} onSaved={onChange} />
        )}
        {panel === "stop" && (
          <Dialog title={release.status === "live" ? "Delete this page?" : "Stop watching for this one?"} onClose={() => setPanel(null)}>
            <p>
              The page for <strong>{release.title}</strong> will be removed, and its link will stop working. The video on YouTube
              isn't touched.
            </p>
            <div className="actions">
              <button type="button" className="button button--danger" disabled={busy} onClick={() => send("", {}, "DELETE")}>
                {release.status === "live" ? "Delete page" : "Stop watching"}
              </button>
              <button type="button" className="button" onClick={() => setPanel(null)}>
                Keep it
              </button>
            </div>
          </Dialog>
        )}
      </div>
    </article>
  );
}

function Progress({ release, settings }: { release: Release; settings: StudioSettings | null }) {
  const guide = useGuide();
  return (
    <ol className="progress" aria-label="Progress">
      {stepsOf(release, settings).map(({ label, state, talk }, index) => (
        <li
          key={index}
          className={`is-${state}`}
          aria-current={state === "now" ? "step" : undefined}
          onPointerEnter={(event) => {
            guide.lookAt(event.currentTarget, 500);
            guide.aside({ hold: 4, accent: "soft-nod", ...talk });
          }}
        >
          {label}
          {state === "done" && <span className="visually-hidden"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}

function ExtrasDialog({ release, onClose, onSaved }: { release: Release; onClose: () => void; onSaved: () => Promise<void> }) {
  const [credits, setCredits] = useState(() => toPairs(release.credits.map(({ role, name }) => [role, name])));
  const [links, setLinks] = useState(() => toPairs(release.links.map(({ label, url }) => [label, url])));
  const { busy, error, run } = useAction();
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api(`/releases/${release.slug}`, { method: "PATCH", body: { credits: asCredits(credits), links: asLinks(links) } });
      await onSaved();
      onClose();
    });
  };
  return (
    <Dialog title="Credits and links" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <CreditsAndLinks credits={credits} links={links} onCredits={setCredits} onLinks={setLinks} />
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" className="button button--main" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
    </Dialog>
  );
}

type Pairs = ReturnType<typeof toPairs>;
export const asCredits = (pairs: Pairs) => filledPairs(pairs).map(({ first, second }) => ({ role: first, name: second }));
export const asLinks = (pairs: Pairs) => filledPairs(pairs).map(({ first, second }) => ({ label: first, url: second }));

interface CreditsAndLinksProps {
  credits: Pairs;
  links: Pairs;
  onCredits: (pairs: Pairs) => void;
  onLinks: (pairs: Pairs) => void;
}

export function CreditsAndLinks({ credits, links, onCredits, onLinks }: CreditsAndLinksProps) {
  return (
    <>
      <PairEditor
        legend="Credits"
        labels={["Role", "Name"]}
        placeholders={["Lyrics by…", "Name…"]}
        addLabel="Add a credit"
        pairs={credits}
        onChange={onCredits}
      />
      <PairEditor
        legend="Links"
        labels={["Label", "Address"]}
        placeholders={["Spotify…", "https://…"]}
        addLabel="Add a link"
        pairs={links}
        onChange={onLinks}
      />
    </>
  );
}

function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}
