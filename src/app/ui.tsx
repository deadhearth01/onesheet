import { type ReactNode, useEffect, useRef, useState } from "react";
import { copyText, messageOf } from "./api";
import { GuideHeading, useGuide } from "./guide";

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({ title, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog__head">
        <GuideHeading>
          <h2>{title}</h2>
        </GuideHeading>
        <button type="button" className="text-button" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}

/** Runs one async action at a time and keeps its error message for display. */
export function useAction() {
  const guide = useGuide();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(messageOf(problem));
      guide.react("problem");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function ErrorNote({ children }: { children: string }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const guide = useGuide();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className="button"
      onClick={async () => {
        const copied = await copyText(text);
        setState(copied ? "copied" : "failed");
        if (copied) guide.aside({ line: "Copied! Go paste it.", feeling: "delighted", move: "hop" });
        setTimeout(() => setState("idle"), 2500);
      }}
    >
      {state === "idle" ? label : state === "copied" ? "Copied" : "Select the text and copy it"}
    </button>
  );
}

interface Pair {
  id: number;
  first: string;
  second: string;
}

let nextPairId = 0;
export const toPairs = (items: [string, string][]): Pair[] =>
  items.map(([first, second]) => ({ id: nextPairId++, first, second }));

interface PairEditorProps {
  legend: string;
  labels: [string, string];
  placeholders: [string, string];
  addLabel: string;
  pairs: Pair[];
  onChange: (pairs: Pair[]) => void;
}

/** Editable rows of two fields, used for credits (role, name) and links (label, address). */
export function PairEditor({ legend, labels, placeholders, addLabel, pairs, onChange }: PairEditorProps) {
  const update = (id: number, change: Partial<Pair>) =>
    onChange(pairs.map((pair) => (pair.id === id ? { ...pair, ...change } : pair)));
  return (
    <fieldset className="pairs">
      <legend>{legend}</legend>
      {pairs.map((pair) => (
        <div className="pairs__row" key={pair.id}>
          <input
            aria-label={labels[0]}
            autoComplete="off"
            placeholder={placeholders[0]}
            value={pair.first}
            onChange={(event) => update(pair.id, { first: event.target.value })}
          />
          <input
            aria-label={labels[1]}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholders[1]}
            value={pair.second}
            onChange={(event) => update(pair.id, { second: event.target.value })}
          />
          <button
            type="button"
            className="text-button"
            aria-label={`Remove ${pair.first || "this row"}`}
            onClick={() => onChange(pairs.filter(({ id }) => id !== pair.id))}
          >
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="text-button" onClick={() => onChange([...pairs, ...toPairs([["", ""]])])}>
        {addLabel}
      </button>
    </fieldset>
  );
}

export const filledPairs = (pairs: Pair[]) => pairs.filter(({ first, second }) => first.trim() || second.trim());
