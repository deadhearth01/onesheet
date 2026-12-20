import { type FormEvent, useState } from "react";
import type { Session, StudioSettings, TelegramGroup } from "../shared/types";
import { api } from "./api";
import { asCredits, asLinks, CreditsAndLinks } from "./Releases";
import { Dialog, ErrorNote, toPairs, useAction } from "./ui";

interface SettingsDialogProps {
  session: Session;
  settings: StudioSettings;
  onClose: () => void;
  onChange: () => Promise<void>;
}

export function SettingsDialog({ session, settings, onClose, onChange }: SettingsDialogProps) {
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="settings">
        <ChannelForm settings={settings} onChange={onChange} />
        <TelegramForm settings={settings} ready={session.telegramReady} onChange={onChange} />
        <DefaultsForm settings={settings} onChange={onChange} />
      </div>
    </Dialog>
  );
}

function ChannelForm({ settings, onChange }: Pick<SettingsDialogProps, "settings" | "onChange">) {
  const [link, setLink] = useState("");
  const { busy, error, run } = useAction();
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api("/settings/channel", { method: "PUT", body: { link } });
      setLink("");
      await onChange();
    });
  };
  return (
    <form className="stack" onSubmit={save}>
      <h3>YouTube channel</h3>
      {settings.channel && (
        <p>
          Watching{" "}
          <a href={`https://www.youtube.com/channel/${settings.channel.id}`} target="_blank" rel="noreferrer">
            {settings.channel.title}
          </a>
        </p>
      )}
      <div className="inline-form">
        <label className="field">
          {settings.channel ? "Change to another channel" : "Channel link"}
          <input name="channel" inputMode="url" autoComplete="off" spellCheck={false} required placeholder="youtube.com/@yourname…" value={link} onChange={(event) => setLink(event.target.value)} />
        </label>
        <button type="submit" className="button" disabled={busy}>
          {busy ? "Looking it up…" : "Save channel"}
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

function TelegramForm({ settings, ready, onChange }: Pick<SettingsDialogProps, "settings" | "onChange"> & { ready: boolean }) {
  const [groups, setGroups] = useState<TelegramGroup[] | null>(null);
  const [tested, setTested] = useState(false);
  const { busy, error, run } = useAction();

  const find = () =>
    run(async () => {
      setGroups((await api<{ groups: TelegramGroup[] }>("/settings/telegram/groups")).groups);
    });
  const choose = (telegram: TelegramGroup) =>
    run(async () => {
      await api("/settings", { method: "PATCH", body: { telegram } });
      setGroups(null);
      setTested(false);
      await onChange();
    });
  const test = () =>
    run(async () => {
      await api("/settings/telegram/test", { method: "POST", body: {} });
      setTested(true);
    });

  return (
    <section className="stack">
      <h3>Telegram group</h3>
      {!ready && <p>Set TELEGRAM_BOT_TOKEN in .env.local and deploy again to turn this on.</p>}
      {ready && settings.telegram && (
        <p>
          Posting to <strong>{settings.telegram.title}</strong>
        </p>
      )}
      {ready && !settings.telegram && <p>Add your bot to the group as an admin, then find it here.</p>}
      {groups?.length === 0 && (
        <p className="notice">No groups yet. Add the bot to your group, send any message there, then try again.</p>
      )}
      {groups && groups.length > 0 && (
        <ul className="group-list">
          {groups.map((group) => (
            <li key={group.id}>
              <span>{group.title}</span>
              <button type="button" className="button" disabled={busy} onClick={() => choose(group)}>
                Use this group
              </button>
            </li>
          ))}
        </ul>
      )}
      {ready && (
        <div className="actions">
          <button type="button" className="button" disabled={busy} onClick={find}>
            {settings.telegram ? "Find another group" : "Find my group"}
          </button>
          {settings.telegram && (
            <button type="button" className="button" disabled={busy} onClick={test}>
              {tested ? "Test sent" : "Send a test message"}
            </button>
          )}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}

function DefaultsForm({ settings, onChange }: Pick<SettingsDialogProps, "settings" | "onChange">) {
  const [studioName, setStudioName] = useState(settings.studioName);
  const [credits, setCredits] = useState(() => toPairs(settings.credits.map(({ role, name }) => [role, name])));
  const [links, setLinks] = useState(() => toPairs(settings.links.map(({ label, url }) => [label, url])));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api("/settings", { method: "PATCH", body: { studioName, credits: asCredits(credits), links: asLinks(links) } });
      await onChange();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    });
  };
  return (
    <form className="stack" onSubmit={save}>
      <h3>On every new release page</h3>
      <p className="hint">New releases start with these. You can change them for each release.</p>
      <label className="field">
        Studio name
        <input name="studio" autoComplete="off" required maxLength={80} value={studioName} onChange={(event) => setStudioName(event.target.value)} />
      </label>
      <CreditsAndLinks credits={credits} links={links} onCredits={setCredits} onLinks={setLinks} />
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="button button--main" disabled={busy}>
        {busy ? "Saving…" : saved ? "Saved" : "Save"}
      </button>
    </form>
  );
}
