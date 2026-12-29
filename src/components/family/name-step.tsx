// 이름 화면(4절 첫 실행 행). 닉네임 칸은 늘 보이는 선택 칸이고, 거부된 칸 아래 상태 줄에만 거부 문구를 보인다(AI 음성 spec 설계 6 · 13절 C237).
import { StatusLine } from "@/components/board/board";
import { NAME_MAX_LENGTH } from "@/core/profile/start";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { cn } from "@/lib/utils";
import { StepTitle, type TitleRef } from "./step-title";
import { CHILD_STEP_TEXT as TEXT } from "./text";
import type { ChildForm } from "./use-child-form";

export const FIELD_CLASS =
  "min-h-14 w-full max-w-md rounded-xl border-2 border-ink bg-paper px-4 text-2xl text-ink focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** 점선은 키보드 초점에만 — 거절된 칸은 굵은 실선 테(화면 검토 N-3). */
const REJECTED_CLASS = "aria-[invalid=true]:border-4";

/**
 * 이름 칸 아래 상태 줄(거부한 값일 때 문구 — spec 설계 6 문구 표). 칸의 aria-describedby 가 가리키는 id 는 감싸개에 둔다: 상태 줄 안에
 * 요소를 넣으면 빈 줄에도 경고 그림이 보이기 때문이다.
 */
function NameStatus({
  id,
  compact,
  className = "-mt-2",
  children,
}: {
  id: string;
  compact: boolean;
  className?: string;
  children: string;
}) {
  return (
    <div id={id} className={className}>
      <StatusLine tone="error" collapse={compact}>
        {children}
      </StatusLine>
    </div>
  );
}

/**
 * sameName: 형제와 이름이 같을 때의 문구(같지 않으면 빈 글). 형제가 있는 아이 더하기만 넘기고, 첫 실행에는 그 줄이 없다.
 * compact: 빈 상태 줄의 자리를 접는다(여러 자녀 그림 2).
 */
export function NameStep({
  form,
  titleRef,
  sameName,
  compact = false,
}: {
  form: ChildForm;
  titleRef: TitleRef;
  sameName?: string;
  compact?: boolean;
}) {
  const { nameState } = form;
  const displayField = (
    <label className="flex flex-col gap-2">
      <span>{TEXT.displayNameLabel}</span>
      <input
        type="text"
        autoComplete="off"
        maxLength={NAME_MAX_LENGTH}
        // 한글 조합(IME) 중 React 가 값을 되돌려 쓰면 글자가 완성되지 않는 브라우저가 있어 비제어로 둔다(컨트롤러 핫픽스 2026-10-17 23:4x, 요청자 재현)
        defaultValue={form.displayName}
        onChange={(e) => form.setDisplayName(e.target.value)}
        aria-invalid={sameName ? true : undefined}
        aria-describedby={
          sameName === undefined ? undefined : "display-name-status"
        }
        className={cn(FIELD_CLASS, sameName !== undefined && REJECTED_CLASS)}
      />
    </label>
  );
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.nameTitle}</StepTitle>
      {sameName === undefined ? (
        displayField
      ) : (
        <div className="flex flex-col gap-2">
          {displayField}
          {/* 위에 칸이 바로 있어, 글이 보일 때는 칸의 초점 테에 붙지 않게 당기지 않는다 */}
          <NameStatus
            id="display-name-status"
            compact={compact}
            className={sameName ? "" : "-mt-2"}
          >
            {sameName}
          </NameStatus>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-2">
          <span>{TEACHER_TEXT.firstRunEnglishName}</span>
          <input
            type="text"
            lang="en"
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            maxLength={NAME_MAX_LENGTH}
            value={form.englishShown}
            aria-invalid={nameState.englishRejected || undefined}
            aria-describedby="english-name-note english-name-status"
            onChange={(e) => form.changeEnglish(e.target.value)}
            className={cn(FIELD_CLASS, "font-en", REJECTED_CLASS)}
          />
        </label>
        <p id="english-name-note">{TEACHER_TEXT.firstRunEnglishNameNote}</p>
        <NameStatus id="english-name-status" compact={compact}>
          {nameState.englishRejected ? TEACHER_TEXT.firstRunNameRejected : ""}
        </NameStatus>
      </div>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-2">
          <span>{TEACHER_TEXT.firstRunNickname}</span>
          <input
            type="text"
            lang="en"
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            maxLength={NAME_MAX_LENGTH}
            value={form.nickname}
            aria-invalid={nameState.nicknameRejected || undefined}
            aria-describedby="nickname-note nickname-status"
            onChange={(e) => form.setNickname(e.target.value)}
            className={cn(FIELD_CLASS, "font-en", REJECTED_CLASS)}
          />
        </label>
        <p id="nickname-note">{TEACHER_TEXT.firstRunNicknameNote}</p>
        <NameStatus id="nickname-status" compact={compact}>
          {nameState.nicknameRejected ? TEACHER_TEXT.firstRunNameRejected : ""}
        </NameStatus>
      </div>
    </>
  );
}
