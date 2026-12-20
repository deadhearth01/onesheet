import type { AccentName, FeelingName } from "visi-react";

export type Move = "hop" | "wobble" | "tap" | "sway" | "bow";

/** A quick reaction from the guide: a hovered button, a telling word, a poke. */
export interface Aside {
  line?: string;
  feeling?: FeelingName;
  hold?: number;
  accent?: AccentName;
  move?: Move;
}
