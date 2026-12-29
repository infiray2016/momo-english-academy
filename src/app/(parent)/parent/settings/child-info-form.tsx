"use client";
// 아이 한 명의 이름과 아바타 고치기(여러 자녀 spec 설계 8 · 그림 4 — AC-K9). '고치기'를 누르면 그 줄 아래에 칸이 열린다. 거부하는 값의 판정은 서버가 하고,
// 까닭은 걸린 칸 아래에 보인다. 칸 이름과 거부한 이름의 글은 첫 실행 · 아이 더하기와 같다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { ADD_CHILD_TEXT } from "@/app/(setup)/parent/children/new/text";
import {
  AvatarCircle,
  FOCUS_RING,
  SELECTED_RING,
  SelectedMark,
  StatusLine,
} from "@/components/board/board";
import { CHILD_STEP_TEXT } from "@/components/family/text";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { AVATARS, type AvatarId, NAME_MAX_LENGTH } from "@/core/profile/start";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { cn } from "@/lib/utils";
import { editParentChild } from "@/server/actions/parent-child";
import type { EditChildOutcome } from "@/server/parent/child-info";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);
const FIELD = cn(
  "min-h-11 w-full max-w-md rounded-md border-2 border-ink bg-paper px-3 aria-[invalid=true]:border-4",
  FOCUS_RING,
);
/** 아바타 지름(px): 줄(그림 4) · 고르는 칸. */
const ROW_AVATAR_PX = 52;
const PICK_AVATAR_PX = 56;

export type EditableChild = {
  id: string;
  name: string;
  englishName: string;
  avatar: AvatarId;
};
type Draft = Pick<EditableChild, "name" | "englishName" | "avatar">;
type Failure = Extract<EditChildOutcome, { ok: false }>["reason"];

export function ChildInfoForm({
  child,
  siblings,
}: {
  child: EditableChild;
  /** 그 아이를 뺀 집의 아이들. */
  siblings: readonly EditableChild[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  /** '고치기'를 누른 때의 값. 이것과 달라진 칸만 보낸다. */
  const [opened, setOpened] = useState<Draft>(child);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 칸을 열면 첫 칸으로, 닫으면 '고치기'로 초점을 옮긴다(누르던 단추가 사라진다)
  const editing = draft !== null;
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) nameRef.current?.focus();
    else if (wasEditing.current) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function show(next: Draft | null) {
    setDraft(next);
    setFailure(null);
    setSaved(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || draft === null) return;
    const changed = <K extends keyof Draft>(key: K) =>
      draft[key] === opened[key] ? undefined : draft[key];
    setFailure(null);
    startTransition(async () => {
      const outcome = await editParentChild({
        childId: child.id,
        displayName: changed("name"),
        englishName: changed("englishName"),
        avatar: changed("avatar"),
      }).catch((error: unknown) => {
        // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
        unstable_rethrow(error);
        return null;
      });
      if (!outcome?.ok) {
        setFailure(outcome?.reason ?? "unavailable");
        // 다른 창에서 형제의 색이 바뀐 때다. 다시 읽어 그 색을 흐리게 한다
        if (outcome?.reason === "avatar_taken") router.refresh();
        return;
      }
      setDraft(null);
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={submit}
      data-child-info={child.id}
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center gap-4">
        <span aria-hidden className="[&>span]:border-3">
          <AvatarCircle
            avatar={child.avatar}
            name={child.name}
            size={ROW_AVATAR_PX}
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-heading text-2xl break-words">
            {child.name}
          </span>
          <span lang="en" className="text-lg break-words text-ink-soft">
            {child.englishName}
          </span>
        </span>
        {editing ? null : (
          <button
            ref={editRef}
            type="button"
            aria-label={`${child.name} ${CHILD_TEXT.edit}`}
            onClick={() => {
              setOpened(child);
              show(child);
            }}
            className={cn(BUTTON, "ml-auto shrink-0 bg-paper")}
          >
            {CHILD_TEXT.edit}
          </button>
        )}
      </div>
      {draft === null ? null : (
        <ChildFields
          draft={draft}
          siblings={siblings}
          failure={failure}
          nameRef={nameRef}
          onChange={(part) => {
            setDraft({ ...draft, ...part });
            setFailure(null);
          }}
        />
      )}
      {draft === null ? null : (
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={
              pending ||
              draft.name.trim() === "" ||
              draft.englishName.trim() === ""
            }
            className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
          >
            {CHILD_TEXT.save}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => show(null)}
            className={cn(BUTTON, "bg-paper")}
          >
            {CHILD_TEXT.cancel}
          </button>
        </div>
      )}
      <StatusLine tone={saved ? "ok" : "error"} collapse>
        {saved
          ? CHILD_TEXT.saved
          : failure === "unavailable" || failure === "invalid"
            ? CHILD_STEP_TEXT.saveFailed
            : ""}
      </StatusLine>
    </form>
  );
}

function ChildFields({
  draft,
  siblings,
  failure,
  nameRef,
  onChange,
}: {
  draft: Draft;
  siblings: readonly EditableChild[];
  failure: Failure | null;
  nameRef: React.Ref<HTMLInputElement>;
  onChange: (part: Partial<Draft>) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-2.5">
          <span>{CHILD_STEP_TEXT.displayNameLabel}</span>
          <input
            ref={nameRef}
            type="text"
            // 한글을 조합하는 동안 값을 되돌려 쓰지 않게 비제어로 둔다(첫 실행 이름 칸과 같은 까닭)
            defaultValue={draft.name}
            onChange={(event) => onChange({ name: event.target.value })}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={failure === "same_name" || undefined}
            aria-describedby={`${id}-name-status`}
            className={FIELD}
          />
        </label>
        <StatusLine id={`${id}-name-status`} tone="error" collapse>
          {failure === "same_name" ? ADD_CHILD_TEXT.sameName : ""}
        </StatusLine>
      </div>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-2.5">
          <span>{TEACHER_TEXT.firstRunEnglishName}</span>
          <input
            type="text"
            lang="en"
            value={draft.englishName}
            onChange={(event) => onChange({ englishName: event.target.value })}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={failure === "name_rejected" || undefined}
            aria-describedby={`${id}-english-note ${id}-english-status`}
            className={FIELD}
          />
        </label>
        <p id={`${id}-english-note`} className="text-ink-soft">
          {TEACHER_TEXT.firstRunEnglishNameNote}
        </p>
        <StatusLine id={`${id}-english-status`} tone="error" collapse>
          {failure === "name_rejected" ? TEACHER_TEXT.firstRunNameRejected : ""}
        </StatusLine>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend>{CHILD_STEP_TEXT.avatarTitle}</legend>
        <div className="flex flex-wrap gap-4 pt-4 pb-2">
          {AVATARS.map(({ id: avatar, label }) => {
            const owner = siblings.find((s) => s.avatar === avatar);
            const chosen = draft.avatar === avatar;
            return (
              <button
                key={avatar}
                type="button"
                aria-pressed={chosen}
                aria-label={owner ? `${label} · ${owner.name}` : label}
                disabled={owner !== undefined}
                onClick={() => onChange({ avatar })}
                className={cn(
                  "relative rounded-full",
                  FOCUS_RING,
                  chosen && SELECTED_RING,
                  owner && "cursor-not-allowed opacity-35",
                )}
              >
                {chosen ? (
                  <SelectedMark className="size-6 [&>svg]:size-4" />
                ) : null}
                <AvatarCircle
                  avatar={avatar}
                  name={owner?.name ?? draft.name}
                  size={PICK_AVATAR_PX}
                />
              </button>
            );
          })}
        </div>
        {siblings.length > 0 && failure !== "avatar_taken" ? (
          <p className="text-ink-soft">{ADD_CHILD_TEXT.avatarTaken}</p>
        ) : null}
        <StatusLine tone="error" collapse>
          {failure === "avatar_taken" ? ADD_CHILD_TEXT.avatarTaken : ""}
        </StatusLine>
      </fieldset>
    </>
  );
}
