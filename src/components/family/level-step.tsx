// 시작 단계 화면: 영역마다 한 칸씩(영역 이름 단추로 고름) — 단계 선택지마다 예시 한 줄(4절, 컨트롤러 확정 · 화면 검토 M-1).
import { AREA_LABEL, ChoiceButton, FOCUS_RING } from "@/components/board/board";
import { AREAS, type Area } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { LevelExample } from "@/server/profile";
import { StepTitle, type TitleRef } from "./step-title";
import { CHILD_STEP_TEXT as TEXT } from "./text";
import { ALPHABET_AREAS, type ChildForm } from "./use-child-form";

/** 시작 단계 줄: 단추 열 너비(화면 꼴 값 — '고르지 않음' + 체크 표가 22px 글자로 들어가는 너비) · 예시 줄. */
const LEVEL_ROW = "grid grid-cols-[14rem_1fr] items-center gap-4";
const PHONE_ROW = "max-sm:grid-cols-1 max-sm:gap-1";
const LEVEL_BUTTON = "w-full justify-start";

/** phone: 휴대폰 너비에서 예시 줄을 단추 아래에 둔다. 첫 실행은 전과 같게 두려고 넘기지 않는다. */
export function LevelStep({
  form,
  titleRef,
  levels,
  phone = false,
}: {
  form: ChildForm;
  titleRef: TitleRef;
  levels: Record<Area, LevelExample[]>;
  phone?: boolean;
}) {
  const row = cn(LEVEL_ROW, phone && PHONE_ROW);
  const { startLevels, levelArea: area } = form;
  const locked = form.alphabetUnknown === true && ALPHABET_AREAS.includes(area);
  const chosen = startLevels[area];
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.levelTitle}</StepTitle>
      <p>{TEXT.levelGuide}</p>
      <div role="tablist" className="flex flex-wrap gap-2">
        {AREAS.map((a) => {
          const level = startLevels[a];
          const viewing = area === a;
          // '보는 중' 표시는 아래 굵은 줄 — 체크는 '고름'에만 쓴다(화면 검토 review-p10-3-design N-1)
          return (
            <button
              key={a}
              type="button"
              role="tab"
              data-touch=""
              aria-selected={viewing}
              aria-controls={`level-panel-${a}`}
              id={`level-tab-${a}`}
              onClick={() => form.setLevelArea(a)}
              className={cn(
                FOCUS_RING,
                "inline-flex min-h-14 min-w-14 items-center justify-center rounded-xl border-2 border-ink bg-paper px-5 font-heading text-[22px] text-ink",
                viewing && "border-b-8",
              )}
            >
              {level === undefined
                ? AREA_LABEL[a]
                : `${AREA_LABEL[a]} · ${level}단계`}
            </button>
          );
        })}
      </div>
      <section
        role="tabpanel"
        id={`level-panel-${area}`}
        aria-labelledby={`level-tab-${area}`}
        data-level-area={area}
        // 가로 화면은 두 열 — 열 우선(왼쪽 고르지 않음 · 1 · 2 · 3, 오른쪽 4 · 5 · 6, 화면 검토 N-2). 세로는 한 열
        className="grid gap-2 landscape:grid-flow-col landscape:grid-cols-2 landscape:gap-x-6"
        style={{
          gridTemplateRows: `repeat(${Math.ceil((levels[area].length + 1) / 2)}, auto)`,
        }}
      >
        {locked ? (
          <p className="min-h-14 content-center">{TEXT.levelAlphabet}</p>
        ) : (
          <>
            {/* 단추 열은 같은 너비 — 예시 줄이 같은 자리에서 시작한다(화면 검토 review-p10-fix2-design N-4) */}
            <div className={row}>
              <ChoiceButton
                className={LEVEL_BUTTON}
                selected={chosen === undefined}
                onClick={() => form.pickLevel(area, undefined)}
              >
                {TEXT.levelNone}
              </ChoiceButton>
              <p>{area === "talk" ? TEXT.levelTalkNote : ""}</p>
            </div>
            {levels[area].map((l) => (
              <div key={l.level} className={row}>
                <ChoiceButton
                  className={LEVEL_BUTTON}
                  selected={chosen === l.level}
                  onClick={() => form.pickLevel(area, l.level)}
                >
                  {`${l.level}단계`}
                </ChoiceButton>
                <p>{l.example}</p>
              </div>
            ))}
          </>
        )}
      </section>
    </>
  );
}
