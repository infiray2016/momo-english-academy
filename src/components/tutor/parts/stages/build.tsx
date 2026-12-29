import { framePartsOf, same, slotCountsOf } from "../text";
import { useCardDrag } from "../use-card-drag";
import { Stamp, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

/** 카드를 누르거나 끌어 칸에 놓는다. */
export function BuildPaper({ paper, point, isLocked, patch }: StageProps) {
  const { stage, draft } = paper;
  const build = stage.kind === "build" ? stage.build : null;
  const { slots, slotAt } = draft;
  const verdict = verdictOf(paper);

  const put = (tile: number, slot: number) => {
    const from = slots.indexOf(tile);
    const next = [...slots];
    // 이미 카드가 있는 칸이면 두 카드가 자리를 바꾼다
    if (from >= 0) next[from] = slots[slot];
    next[slot] = tile;
    patch({ slots: next, slotAt: null });
  };
  const takeBack = (tile: number) =>
    patch({ slots: slots.map((t) => (t === tile ? null : t)), slotAt: null });
  const { dragged, spotRef, cardProps } = useCardDrag({
    isLocked,
    onTap: (tile) => {
      if (slots.includes(tile)) return takeBack(tile);
      const target = slotAt ?? slots.indexOf(null);
      if (target >= 0) put(tile, target);
    },
    onDrop: (tile, slot) => {
      if (slot !== null) put(tile, slot);
      else if (slots.includes(tile)) takeBack(tile);
    },
  });
  if (!build) return null;

  const card = (tile: number) => (
    <button
      type="button"
      className={[
        "card tile",
        dragged === tile && "is-dragged",
        point?.word && same(point.word, build.tiles[tile]) && "is-pointed",
      ]
        .filter(Boolean)
        .join(" ")}
      lang="en"
      aria-disabled={isLocked}
      aria-label={
        slots.includes(tile)
          ? `${build.tiles[tile]} 카드 되돌리기`
          : `${build.tiles[tile]} 카드 놓기`
      }
      {...cardProps(tile)}
    >
      {build.tiles[tile]}
    </button>
  );
  const parts = framePartsOf(build);
  const counts = slotCountsOf(build);
  // 문장 틀이 없으면 답의 끝 부호를 칸 뒤에 적어 둔다. 묻는 문장인지 카드 줄에서 보인다
  const mark = build.frameEn ? "" : (/[.?!]$/.exec(build.answerEn)?.[0] ?? "");
  const lastSlot = slots.length - 1;
  const startOf = (blank: number) =>
    counts.slice(0, blank).reduce((a, b) => a + b, 0);

  return (
    <div className="build">
      <div className={`line en ${verdict ? `is-${verdict}` : ""}`} lang="en">
        {parts.map((part, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 틀의 조각은 차례가 바뀌지 않는다
          <span key={i} className="line-part">
            {i > 0
              ? Array.from({ length: counts[i - 1] }, (_, k) => {
                  const slot = startOf(i - 1) + k;
                  const tile = slots[slot];
                  const seat = (
                    <span
                      key={slot}
                      ref={spotRef(slot)}
                      className={`slot ${slotAt === slot ? "is-chosen" : ""} ${tile === null ? "" : "is-filled"}`}
                    >
                      {tile === null ? (
                        <button
                          type="button"
                          className="slot-hit"
                          aria-label={`${slot + 1}번째 칸 고르기`}
                          aria-pressed={slotAt === slot}
                          onClick={() =>
                            isLocked ||
                            patch({ slotAt: slotAt === slot ? null : slot })
                          }
                        >
                          {slotAt === slot ? (
                            <span className="slot-here" aria-hidden="true">
                              여기
                            </span>
                          ) : null}
                        </button>
                      ) : (
                        card(tile)
                      )}
                    </span>
                  );
                  return mark && slot === lastSlot ? (
                    <span key={slot} className="slot-end">
                      {seat}
                      <span className="end-mark">{mark}</span>
                    </span>
                  ) : (
                    seat
                  );
                })
              : null}
            {part.trim() ? <span className="given">{part.trim()}</span> : null}
          </span>
        ))}
        <Stamp paper={paper} />
      </div>
      <div className="tray">
        {build.tiles.map((text, tile) =>
          slots.includes(tile) ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: 같은 글의 카드가 둘일 수 있어 번호로 가른다
            <span key={tile} className="card tile ghost" aria-hidden="true">
              {text}
            </span>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: 같은 글의 카드가 둘일 수 있어 번호로 가른다
            <span key={tile} className="tile-seat">
              {card(tile)}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
