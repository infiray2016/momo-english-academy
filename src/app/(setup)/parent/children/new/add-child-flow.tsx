"use client";

// 아이 더하기(여러 자녀 spec 설계 5 · 그림 2, 13절 C356): 이름 → 아바타 → 알파벳 → 주제 묶음 → 시작 단계 → 끝. 다섯 화면은 첫 실행과 같은 조각이다.
// 시작 단계 화면의 '아이 더하기'가 한 번 저장한다. 화면이 처음 열릴 때 만든 id 를 열쇠로 보내므로 두 번 눌리거나 답이 끊겨도 아이는 한 명이다.
import { unstable_rethrow } from "next/navigation";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { flushAttempts } from "@/app/(child)/[area]/lessons/use-lesson-start";
import {
  BigButton,
  BigLink,
  SmallButton,
  SmallLink,
  StatusLine,
} from "@/components/board/board";
import { AlphabetStep } from "@/components/family/alphabet-step";
import { AvatarStep } from "@/components/family/avatar-step";
import { LevelStep } from "@/components/family/level-step";
import { NameStep } from "@/components/family/name-step";
import { StepTitle } from "@/components/family/step-title";
import { CHILD_STEP_TEXT } from "@/components/family/text";
import { TopicStep } from "@/components/family/topic-step";
import { useChildForm } from "@/components/family/use-child-form";
import { FamilyBoard } from "@/components/session/family-board";
import { hasSameName } from "@/core/profile/siblings";
import { writeChildMark } from "@/lib/child-mark";
import { cn } from "@/lib/utils";
import { addChildToHousehold } from "@/server/actions/parent-child-add";
import type { AddChildView } from "@/server/parent/children";
import { ADD_CHILD_TEXT as TEXT } from "./text";

const SETTINGS_PATH = "/parent/settings";
const DOOR_PATH = "/parent";
const START_PATH = "/parent/children/start";
const HOME_PATH = "/";
const HTTP_NO_CONTENT = 204;

const STEPS = ["name", "avatar", "alphabet", "topic", "level", "done"] as const;
type Step = (typeof STEPS)[number];
const NO_LEVELS = { reading: [], writing: [], speaking: [], talk: [] };
const NAV_CLASS = "flex items-center justify-between gap-4 pt-2";
/** 끝 화면의 단추 둘은 휴대폰 너비에서 한 줄에 들어가지 않아 위아래로 놓고, 큰 단추를 위에 둔다. */
const END_NAV_CLASS = "max-sm:flex-col-reverse max-sm:items-stretch";

export function AddChildFlow({ view }: { view: AddChildView }) {
  // 처음 열린 때의 값을 쓴다. 더한 뒤 쪽이 다시 그려져도(이제 다 찼을 수 있다) 이 화면은 그대로다
  const [{ maxCount, steps, current, siblings: atOpen }] = useState(view);
  const [childId] = useState(() => crypto.randomUUID());
  const form = useChildForm(steps?.nameForbidden ?? []);
  const [step, setStep] = useState<Step>("name");
  const [siblings, setSiblings] = useState(atOpen ?? []);
  const [full, setFull] = useState(steps === undefined);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  /** 다른 문서로 가는 중. 그 문서가 열릴 때까지 단추를 다시 풀지 않는다. */
  const leaving = useRef(false);
  const [message, setMessage] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  // 하이드레이션 끝 표시(e2e 가 채우기 전에 기다린다)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const shown = full ? "full" : step;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 화면이 바뀔 때마다 새 제목으로 초점을 옮긴다
  useEffect(() => titleRef.current?.focus(), [shown]);

  const go = (to: Step) => {
    setMessage("");
    setStep(to);
  };
  const move = (by: number) => {
    const to = STEPS[STEPS.indexOf(step) + by];
    if (to) go(to);
  };

  /** 한 번에 하나만 돌린다. work 는 실패했을 때의 문구를 돌려준다(없으면 됐다). */
  async function run(work: () => Promise<string | undefined>, failed: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      setMessage((await work()) ?? "");
    } catch (error) {
      // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다
      unstable_rethrow(error);
      setMessage(navigator.onLine ? failed : CHILD_STEP_TEXT.offline);
    } finally {
      inFlight.current = leaving.current;
      setBusy(leaving.current);
    }
  }
  const leaveTo = (path: string) => {
    leaving.current = true;
    window.location.replace(path);
  };

  const save = () =>
    run(async () => {
      const outcome = await addChildToHousehold(childId, form.answers());
      if (outcome.ok) {
        go("done");
        return;
      }
      switch (outcome.reason) {
        case "full":
          setFull(true);
          return;
        // 그 사이 다른 기기에서 더한 아이와 겹쳤다. 지금 아이들로 다시 고르게 한다
        case "same_name":
          setSiblings(outcome.siblings);
          go("name");
          return;
        case "avatar_taken":
          setSiblings(outcome.siblings);
          go("avatar");
          return;
        case "name_rejected":
          go("name");
          return;
        default:
          return CHILD_STEP_TEXT.saveFailed;
      }
    }, CHILD_STEP_TEXT.saveFailed);

  /** 앞 아이의 남은 답을 보내고(닿지 않아도 막지 않는다) → 이 기기의 아이를 바꾸고 → 기기 표지를 바꾸고 → 홈을 문서째 새로 연다. */
  const startHere = () =>
    run(async () => {
      if (current)
        await flushAttempts({ ...current, several: true }).catch(() => {});
      const response = await fetch(START_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ childId }),
        redirect: "manual",
      });
      if (response.type === "opaqueredirect") {
        leaveTo(DOOR_PATH);
        return;
      }
      if (response.status !== HTTP_NO_CONTENT) return TEXT.startFailed;
      writeChildMark(childId);
      leaveTo(HOME_PATH);
    }, TEXT.startFailed);

  const sameName = hasSameName(form.displayName, siblings);
  const avatarTaken = siblings.some((s) => s.avatar === form.avatar);
  const stepProps = { form, titleRef };
  let body: ReactNode;
  let canNext = true;
  switch (shown) {
    case "name":
      canNext = form.nameState.ready && !sameName;
      body = (
        <NameStep
          {...stepProps}
          compact
          sameName={sameName ? TEXT.sameName : ""}
        />
      );
      break;
    case "avatar":
      canNext = form.avatar !== undefined && !avatarTaken;
      body = (
        <>
          <AvatarStep {...stepProps} siblings={siblings} />
          <p>{TEXT.avatarTaken}</p>
        </>
      );
      break;
    case "alphabet":
      canNext = form.alphabetUnknown !== undefined;
      body = <AlphabetStep {...stepProps} />;
      break;
    case "topic":
      canNext = form.topic !== undefined;
      body = <TopicStep {...stepProps} bundles={steps?.bundles ?? []} phone />;
      break;
    case "level":
      body = (
        <LevelStep {...stepProps} levels={steps?.levels ?? NO_LEVELS} phone />
      );
      break;
    case "done":
      body = <StepTitle ref={titleRef}>{TEXT.done}</StepTitle>;
      break;
    case "full":
      body = <StepTitle ref={titleRef}>{TEXT.full(maxCount)}</StepTitle>;
      break;
  }

  const ended = shown === "full" || shown === "done";
  let nav: ReactNode;
  if (ended) {
    nav = (
      <>
        {shown === "done" ? (
          <SmallButton onClick={() => void startHere()} disabled={busy}>
            {TEXT.startHere}
          </SmallButton>
        ) : (
          <span />
        )}
        <BigLink href={SETTINGS_PATH}>{TEXT.toSettings}</BigLink>
      </>
    );
  } else {
    nav = (
      <>
        {step === "name" ? (
          <SmallLink href={SETTINGS_PATH}>{TEXT.cancel}</SmallLink>
        ) : (
          <SmallButton onClick={() => move(-1)} disabled={busy}>
            {CHILD_STEP_TEXT.back}
          </SmallButton>
        )}
        {step === "level" ? (
          <BigButton onClick={() => void save()} disabled={busy}>
            {TEXT.title}
          </BigButton>
        ) : (
          <BigButton onClick={() => move(1)} disabled={!canNext}>
            {CHILD_STEP_TEXT.next}
          </BigButton>
        )}
      </>
    );
  }

  return (
    <FamilyBoard
      as="section"
      kind="first-run"
      paperKey="first-run"
      data-add-child={shown}
      data-hydrated={hydrated ? "" : undefined}
      className="gap-5 p-6 max-sm:gap-3.5 max-sm:px-5 sm:p-8 max-sm:[&_h1]:text-[28px]"
    >
      {/* 단계마다 입력 요소를 새로 만든다(첫 실행과 같음) */}
      <Fragment key={shown}>{body}</Fragment>
      <StatusLine tone="error" collapse>
        {message}
      </StatusLine>
      <nav className={cn(NAV_CLASS, ended && END_NAV_CLASS)}>{nav}</nav>
    </FamilyBoard>
  );
}
