import { type FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { useGuide } from "./guide";
import { Dialog, ErrorNote, useAction } from "./ui";

interface UnlockFormProps {
  label: string;
  onUnlocked: () => Promise<void>;
}

export function UnlockForm({ label, onUnlocked }: UnlockFormProps) {
  const [passcode, setPasscode] = useState("");
  const guide = useGuide();
  // Closing the popup doesn't always count as leaving the field.
  useEffect(() => guide.uncoverEyes, [guide]);
  const { busy, error, run } = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api("/session", { method: "POST", body: { passcode } });
      await onUnlocked();
      guide.react("welcome");
    });
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Studio passcode
        <input
          type="password"
          autoComplete="current-password"
          required
          value={passcode}
          onFocus={(event) => guide.coverEyes(event.currentTarget)}
          onBlur={guide.uncoverEyes}
          onChange={(event) => setPasscode(event.target.value)}
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="button button--main" disabled={busy}>
        {label}
      </button>
    </form>
  );
}

export function UnlockDialog({ onClose, onUnlocked }: { onClose: () => void; onUnlocked: () => Promise<void> }) {
  return (
    <Dialog title="Studio sign in" onClose={onClose}>
      <p>Signing in lets you watch for uploads, publish pages and post to Telegram. Anyone can get ideas without it.</p>
      <UnlockForm label="Sign in" onUnlocked={onUnlocked} />
    </Dialog>
  );
}
