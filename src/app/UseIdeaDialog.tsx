import { type FormEvent, useState } from "react";
import { parseHashtags, releaseUrl, TITLE_LIMIT, youtubeDescription } from "../shared/text";
import type { Release, Session } from "../shared/types";
import type { Pick } from "./App";
import { api, copyText } from "./api";
import { useGuide } from "./guide";
import { CopyButton, Dialog, ErrorNote, useAction } from "./ui";
import { UnlockForm } from "./UnlockDialog";

interface UseIdeaDialogProps {
  pick: Pick;
  session: Session;
  onClose: () => void;
  onChange: () => Promise<void>;
  onOpenSettings: () => void;
}

export function UseIdeaDialog({ pick, session, onClose, onChange, onOpenSettings }: UseIdeaDialogProps) {
  const [title, setTitle] = useState(pick.idea.title);
  const [description, setDescription] = useState(pick.idea.description);
  const [hashtags, setHashtags] = useState(pick.idea.hashtags.join(" "));
  const [release, setRelease] = useState<Release | null>(null);
  const guide = useGuide();
  const { busy, error, run } = useAction();

  if (release) {
    return (
      <Dialog title="Now upload it to YouTube" onClose={onClose}>
        <YouTubeText release={release} siteUrl={session.siteUrl} />
        <p>
          {session.settings?.channel
            ? `We're watching ${session.settings.channel.title}. When the video is public, its page opens by itself.`
            : "Add your YouTube channel in Settings so we can watch for the video."}
        </p>
        <div className="actions">
          {!session.settings?.channel && (
            <button type="button" className="button button--main" onClick={onOpenSettings}>
              Add my channel
            </button>
          )}
          <button type="button" className={session.settings?.channel ? "button button--main" : "button"} onClick={onClose}>
            Done
          </button>
        </div>
      </Dialog>
    );
  }

  const confirm = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      // Copy first: browsers only allow it right after the click.
      await copyText(title);
      const reply = await api<{ release: Release }>("/releases", {
        method: "POST",
        body: { kind: pick.kind, topic: pick.topic, title, description, hashtags: parseHashtags(hashtags) },
      });
      setRelease(reply.release);
      guide.react(session.settings?.channel ? "saved" : "needs-channel");
      await onChange();
    });
  };

  return (
    <Dialog title="Use this one?" onClose={onClose}>
      <form className="stack" onSubmit={confirm} id="use-idea">
        <label className="field">
          <span className="field__row">
            Title
            <small>
              {title.length} of {TITLE_LIMIT}
            </small>
          </span>
          <input name="title" autoComplete="off" required maxLength={TITLE_LIMIT} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          Description
          <textarea
            name="description"
            required
            rows={7}
            maxLength={4000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="field">
          Hashtags
          <input name="hashtags" autoComplete="off" spellCheck={false} value={hashtags} onChange={(event) => setHashtags(event.target.value)} />
        </label>
      </form>
      {session.unlocked ? (
        <>
          <p className="hint">
            We add a link to the release page at the end of the description. That's how we know the upload is yours.
          </p>
          <ErrorNote>{error}</ErrorNote>
          <div className="actions">
            <button type="submit" form="use-idea" className="button button--main" disabled={busy}>
              {busy ? "Saving…" : "Confirm and copy"}
            </button>
            <button type="button" className="button" onClick={onClose}>
              Back to ideas
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="actions">
            <CopyButton label="Copy title" text={title} />
            <CopyButton
              label="Copy description"
              text={[description.trim(), parseHashtags(hashtags).join(" ")].filter(Boolean).join("\n\n")}
            />
          </div>
          <details className="unlock">
            <summary>Studio team: sign in to publish a release page</summary>
            <UnlockForm label="Sign in" onUnlocked={onChange} />
          </details>
        </>
      )}
    </Dialog>
  );
}

/** The two texts YouTube asks for, each with its own copy button, because YouTube has a box for each. */
export function YouTubeText({ release, siteUrl }: { release: Release; siteUrl: string }) {
  const description = youtubeDescription(release, releaseUrl(siteUrl, release.slug));
  return (
    <div className="stack">
      <div className="paste">
        <div className="field__row">
          <h3>Title</h3>
          <CopyButton label="Copy title" text={release.title} />
        </div>
        <p>{release.title}</p>
      </div>
      <div className="paste">
        <div className="field__row">
          <h3>Description</h3>
          <CopyButton label="Copy description" text={description} />
        </div>
        <p className="paste__long">{description}</p>
      </div>
      <p>
        Paste both in{" "}
        <a href="https://studio.youtube.com" target="_blank" rel="noreferrer">
          YouTube Studio
        </a>
        , keep the link in the description, and set the video to <strong>Public</strong>.
      </p>
    </div>
  );
}
