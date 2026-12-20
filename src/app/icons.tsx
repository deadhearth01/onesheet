import copy from "@phosphor-icons/core/assets/bold/copy-bold.svg?raw";
import dice from "@phosphor-icons/core/assets/bold/dice-five-bold.svg?raw";
import shuffle from "@phosphor-icons/core/assets/bold/shuffle-bold.svg?raw";

/** The drawings come from the Phosphor package at build time, never from a visitor. */
const icon = (svg: string) => () => <span className="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;

export const CopyIcon = icon(copy);
export const DiceIcon = icon(dice);
export const ShuffleIcon = icon(shuffle);
