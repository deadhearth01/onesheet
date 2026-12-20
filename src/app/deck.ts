/** Idea cards behave like a deck: Shuffle gathers them into one pile, and new ones are dealt from it. */

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const cardsIn = (table: HTMLElement) => Array.from(table.children) as HTMLElement[];

/** Where a card sits when it's on the pile, in the middle of the first row. */
function pilePosition(table: HTMLElement, card: HTMLElement, index: number, lean = 0): string {
  const first = table.firstElementChild as HTMLElement;
  const x = table.clientWidth / 2 - (card.offsetLeft - table.offsetLeft + card.offsetWidth / 2);
  const y = first.offsetTop + first.offsetHeight / 2 - (card.offsetTop + card.offsetHeight / 2);
  return `translate(${x}px, ${y}px) rotate(${(index - 2.5) * 2.2 + lean}deg) scale(0.86)`;
}

/** Piles the cards up and keeps them moving while new ideas are written. Returns a way to undo it. */
export function gather(table: HTMLElement): () => void {
  if (stillness()) return () => undefined;
  table.dataset.gathered = "";
  const moves = cardsIn(table).flatMap((card, index) => {
    const pile = pilePosition(table, card, index);
    const restless = pilePosition(table, card, index, index % 2 === 0 ? 7 : -7);
    return [
      card.animate({ transform: ["none", pile] }, { duration: 420, delay: index * 35, easing: EASE, fill: "forwards" }),
      card.animate(
        { transform: [pile, restless] },
        { duration: 520, delay: 640 + index * 60, easing: "ease-in-out", direction: "alternate", iterations: Infinity },
      ),
    ];
  });
  return () => {
    delete table.dataset.gathered;
    for (const move of moves) move.cancel();
  };
}

export function deal(table: HTMLElement): void {
  delete table.dataset.gathered;
  if (stillness()) return;
  cardsIn(table).forEach((card, index) => {
    card.animate(
      { transform: [pilePosition(table, card, index), "none"], opacity: [0, 1, 1] },
      { duration: 560, delay: index * 60, easing: EASE, fill: "backwards" },
    );
  });
}
