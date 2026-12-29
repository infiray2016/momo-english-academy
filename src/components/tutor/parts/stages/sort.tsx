import { useState } from "react";
import { useCardDrag } from "../use-card-drag";
import { Mark, Stamp, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

/** 카드를 눌러 고른 뒤 무더기를 누르거나, 끌어서 무더기에 놓는다. */
export function SortPaper({ paper, isLocked, patch }: StageProps) {
  const [held, setHeld] = useState<number | null>(null);
  const { stage, draft } = paper;
  const verdict = verdictOf(paper);
  const piles = stage.kind === "sort" ? stage.piles : [];
  const move = (card: number, pile: string | null) => {
    setHeld(null);
    patch({ piles: draft.piles.map((p, i) => (i === card ? pile : p)) });
  };
  const { dragged, spotRef, cardProps } = useCardDrag({
    isLocked,
    onTap: (card) => {
      // 카드를 고른 채 다른 무더기의 카드 위를 누르면 그 무더기에 놓는다
      const pile = draft.piles[card];
      if (held !== null && pile !== null && draft.piles[held] !== pile)
        move(held, pile);
      else setHeld(held === card ? null : card);
    },
    onDrop: (card, spot) => move(card, spot === null ? null : piles[spot].id),
  });
  if (stage.kind !== "sort") return null;
  const isWrong = (card: number) =>
    verdict === "wrong" && draft.piles[card] !== stage.cards[card].pile;

  const card = (i: number) => (
    <button
      key={i}
      type="button"
      lang="en"
      className={[
        "card tile",
        dragged === i && "is-dragged",
        isWrong(i) && "is-wrong",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-pressed={held === i}
      aria-disabled={isLocked}
      {...cardProps(i)}
    >
      {stage.cards[i].text}
      {held === i ? (
        <Mark label="고른 카드" />
      ) : isWrong(i) ? (
        <Mark verdict="wrong" />
      ) : null}
    </button>
  );
  const inPile = (pile: string | null) =>
    stage.cards.flatMap((_, i) => (draft.piles[i] === pile ? [card(i)] : []));
  const rest = inPile(null);

  return (
    <div className="sort">
      <div className="sort-tray">
        {rest.length > 0 ? rest : <Stamp paper={paper} />}
      </div>
      <div className="piles">
        {piles.map((pile, spot) => (
          <div
            key={pile.id}
            ref={spotRef(spot)}
            className={`pile pile-${spot} ${held === null ? "" : "is-open"}`}
          >
            <button
              type="button"
              className="hit"
              aria-label={`${pile.labelKo} 무더기에 놓기`}
              aria-disabled={held === null || isLocked}
              onClick={() => {
                if (held !== null && !isLocked) move(held, pile.id);
              }}
            />
            <p className="pile-name">
              {pile.labelKo}
              {pile.labelEn ? <span lang="en">{pile.labelEn}</span> : null}
            </p>
            <div className="pile-cards">{inPile(pile.id)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
