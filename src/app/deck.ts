/** Idea cards behave like a deck: Shuffle gathers them into one pile, and new ones are dealt from it. */

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const cardsIn = (table: HTMLElement) => Array.from(table.children) as HTMLElement[];

/** Where a card sits when it's on the pile, in the middle of the first row. */
function pilePosition(table: HTMLElement, card: HTMLElement, index: number): string {
  const first = table.firstElementChild as HTMLElement;
  const x = table.clientWidth / 2 - (card.offsetLeft - table.offsetLeft + card.offsetWidth / 2);
  const y = first.offsetTop + first.offsetHeight / 2 - (card.offsetTop + card.offsetHeight / 2);
  return `translate(${x}px, ${y}px) rotate(${(index - 2.5) * 2.2}deg) scale(0.86)`;
}

/** Pulls the cards into a pile that melts into the colour behind the guide. Returns a way to undo it. */
export function gather(table: HTMLElement): () => void {
  const moves = cardsIn(table).map((card, index) =>
    card.animate(
      { transform: ["none", pilePosition(table, card, index)], opacity: [1, 1, 0] },
      { duration: stillness() ? 1 : 520, delay: index * 30, easing: EASE, fill: "forwards" },
    ),
  );
  return () => {
    for (const move of moves) move.cancel();
  };
}

export function deal(table: HTMLElement): void {
  if (stillness()) return;
  cardsIn(table).forEach((card, index) => {
    card.animate(
      { transform: [pilePosition(table, card, index), "none"], opacity: [0, 1, 1] },
      { duration: 620, delay: 180 + index * 70, easing: EASE, fill: "backwards" },
    );
  });
}
