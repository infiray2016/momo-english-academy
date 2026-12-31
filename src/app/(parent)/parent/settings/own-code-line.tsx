"use client";
// '우리 가족' 칸의 가족 코드 바꾸기(다른 가족 spec 설계 2, 13절 C367 · C371). 저장하기 전에 다른 기기가 나간다는 것을 알린다.
// 누른 기기에는 서버가 새 쿠키를 주어 이 화면은 닫히지 않는다. 넣는 글자는 보인다.
import { unstable_rethrow } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { parseFamilyCode } from "@/core/family/code";
import { SELF_TEXT } from "@/core/family/setup-text";
import { FAMILY_SELF_TEXT } from "@/core/family/text";
import { SETTINGS_TEXT } from "@/core/parent/text/settings";
import { changeOwnCode } from "@/server/actions/parent-family-self";
import {
  FamilyButton,
  FamilyField,
  FamilyLine,
  NO_STATUS,
  type Status,
} from "../family/parts";

export function OwnCodeLine({ familyId }: { familyId: string }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<Status>(NO_STATUS);
  /** 보내는 중. pending 은 다시 그려진 뒤에야 바뀌어, 잇달아 누른 둘째 번을 이것으로 막는다. */
  const sending = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 칸을 열면 그 칸으로, 닫으면 '변경'으로 초점을 옮긴다(누르던 단추가 사라진다)
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) fieldRef.current?.focus();
    else if (wasEditing.current) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function show(open: boolean, next: Status) {
    setEditing(open);
    setCode("");
    setStatus(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (parseFamilyCode(code) === null) {
      setStatus({ tone: "error", text: SELF_TEXT.codeFailed.invalid });
      fieldRef.current?.focus();
      return;
    }
    sending.current = true;
    setStatus(NO_STATUS);
    startTransition(async () => {
      try {
        const outcome = await changeOwnCode(code, familyId).catch(
          (error: unknown) => {
            // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 이미 바뀌었을 수 있어 따로 알린다
            unstable_rethrow(error);
            return null;
          },
        );
        if (outcome?.ok) {
          show(false, { tone: "ok", text: SELF_TEXT.codeChanged });
          return;
        }
        const text = outcome
          ? SELF_TEXT.codeFailed[outcome.reason]
          : SELF_TEXT.codeNoAnswer;
        setStatus({ tone: "error", text });
        fieldRef.current?.focus();
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    <div data-own-code="" data-hydrated={hydrated ? "" : undefined}>
      <FamilyLine
        id="code"
        title={FAMILY_SELF_TEXT.code}
        note={editing ? undefined : FAMILY_SELF_TEXT.codeNote}
        status={status}
        button={
          editing ? null : (
            <FamilyButton
              ref={openRef}
              aria-label={`${FAMILY_SELF_TEXT.code} ${SETTINGS_TEXT.change}`}
              onClick={() => show(true, NO_STATUS)}
            >
              {SETTINGS_TEXT.change}
            </FamilyButton>
          )
        }
      >
        {editing ? (
          <form noValidate onSubmit={submit} className="flex flex-col gap-3">
            <FamilyField
              ref={fieldRef}
              label={SELF_TEXT.codeField}
              name="code"
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <p className="text-ink-soft">{SELF_TEXT.codeHint}</p>
            <p className="font-bold">{SELF_TEXT.codeWarn}</p>
            <div className="flex flex-wrap gap-2">
              <FamilyButton type="submit" strong disabled={pending}>
                {SELF_TEXT.codeSave}
              </FamilyButton>
              <FamilyButton
                disabled={pending}
                onClick={() => show(false, NO_STATUS)}
              >
                {SETTINGS_TEXT.cancel}
              </FamilyButton>
            </div>
          </form>
        ) : null}
      </FamilyLine>
    </div>
  );
}
