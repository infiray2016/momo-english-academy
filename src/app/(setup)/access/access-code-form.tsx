"use client";

// 접근 코드 화면: 코드 넣기 · 초대 링크 받기 · 집 이름 확인(4절 접근 코드 행 · C57 · 끊김은 7절 네트워크 행 문구, plan-p03b 파일별 값 7 · 8,
// 다른 가족 spec 설계 2 의 C367). 한 화면 한 행동. 꼴은 바로 뒤의 처음 시작 화면(welcome)과 같은 종이 부품을 쓴다.
// 서버 액션을 쓰지 않는다. 다시 쓴 화면의 주소가 / 라서 서버 액션 POST 는 proxy 가 막는다(위험 3).
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BigButton,
  ChildScreen,
  FOCUS_RING,
  PaperBand,
  SmallButton,
  StatusLine,
} from "@/components/board/board";
import { FIELD_CLASS } from "@/components/family/name-step";
import { FamilyBoard } from "@/components/session/family-board";
import { parseFamilyCode } from "@/core/family/code";
import { JOIN_PATH, PIN_RESET_PATH } from "@/core/family/link";
import { APP_NAME } from "@/core/family/text";
import { dropLinkCode, takeLinkCode } from "@/lib/link-code";

const SUBMIT_PATH = "/access/submit";
const HOME_PATH = "/";

/** 화면 문구(4절 · C57 그대로, 끊김은 7절 네트워크 행). */
const MESSAGES = {
  wrong: "코드가 맞지 않아요. 다시 넣어 주세요",
  locked: "잠시 뒤에 다시 넣어 주세요",
  offline: "인터넷이 끊겼어요. 연결되면 다시 해요",
  other: "지금은 들어갈 수 없어요. 잠시 뒤에 다시 해 주세요",
  /** '아니요'를 누른 뒤. */
  declined: "들어가지 않았어요. 코드를 다시 확인해 주세요",
} as const;

/** 링크로 온 때의 문구. 넣을 코드를 모르므로 링크로 할 일을 알린다. */
const LINK_MESSAGES: Record<keyof typeof MESSAGES, string> = {
  /** 가족 코드를 정한 뒤 다른 기기에서 같은 링크를 다시 연 때가 가장 흔하다. 어느 집의 링크였는지는 알리지 않는다(C372). */
  wrong:
    "이 링크는 이제 쓸 수 없어요. 가족 코드를 정했다면 아래 칸에 넣어 주세요. 정한 적이 없으면 보낸 분에게 새 링크를 부탁해 주세요",
  locked: "잠시 뒤에 링크를 다시 열어 주세요",
  offline: "인터넷이 끊겼어요. 연결되면 링크를 다시 열어 주세요",
  other: "지금은 들어갈 수 없어요. 잠시 뒤에 링크를 다시 열어 주세요",
  declined: "들어가지 않았어요. 링크를 보낸 분에게 확인해 주세요",
};

const CHECKING = "확인하고 있어요";
/** 집 이름을 물을 때의 글. 링크로 온 부모는 그 이름을 보낸 글에서 처음 보았다(C372). */
const INVITED = "모모 잉글리시 아카데미에 초대받았어요";
const ASK = {
  link: "이 이름으로 초대받으셨나요?",
  code: "이 집이 맞나요?",
} as const;

type Answer =
  | { kind: "in" }
  | { kind: "confirm"; home: string }
  | { kind: "wrong" | "locked" | "offline" | "other" };

/** 코드를 보낸다. confirmed 는 집 이름을 보고 '네'를 누른 때다. */
async function send(code: string, confirmed: boolean): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(SUBMIT_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, confirmed }),
    });
  } catch {
    return { kind: "offline" };
  }
  if (response.status === 204) return { kind: "in" };
  if (response.status === 401) return { kind: "wrong" };
  if (response.status === 429) return { kind: "locked" };
  if (response.status !== 200) return { kind: "other" };
  try {
    const { home } = (await response.json()) as { home: string };
    return { kind: "confirm", home };
  } catch {
    return { kind: "offline" };
  }
}

/** 들어온 뒤 PIN 다시 정하기 링크를 다시 연다. 쪽을 새로 불러오면 메모리가 비므로 값을 주소의 # 뒤로 돌려놓는다. 열린 쪽이 바로 지운다. */
function reopenPinLink(value: string): void {
  window.history.replaceState(
    window.history.state,
    "",
    `${PIN_RESET_PATH}#${value}`,
  );
  window.location.reload();
}

const TITLE = "font-heading text-[32px] leading-tight break-keep";

export function AccessCodeForm({
  entered = false,
}: {
  /** 이미 어느 집으로 들어와 있는 기기인가. */
  entered?: boolean;
}) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  /** 링크를 확인하는 중. 코드를 모르는 부모에게 코드 칸을 보이지 않는다. */
  const [checking, setChecking] = useState(false);
  /** 집 이름을 묻는 중이면 그 이름과 보낼 코드. */
  const [asking, setAsking] = useState<{
    home: string;
    code: string;
    byLink: boolean;
  }>();
  /** PIN 다시 정하기 링크의 값. 가족 코드를 넣고 들어온 뒤에 쓴다. 메모리에만 둔다. */
  const pinLink = useRef("");
  const inputRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLHeadingElement>(null);

  const submit = useCallback(
    async (
      value: string,
      { byLink, confirmed }: { byLink: boolean; confirmed: boolean },
    ) => {
      const messages = byLink ? LINK_MESSAGES : MESSAGES;
      setPending(true);
      setMessage("");
      setChecking(byLink && !confirmed);
      const answer = await send(value, confirmed);
      if (answer.kind === "in") {
        if (pinLink.current === "") window.location.assign(HOME_PATH);
        else reopenPinLink(pinLink.current);
        return;
      }
      setPending(false);
      setChecking(false);
      if (answer.kind === "confirm") {
        setMessage("");
        setAsking({ home: answer.home, code: value, byLink });
        return;
      }
      // '네'를 누른 뒤의 끊김은 그 자리에서 다시 누르면 된다
      if (confirmed && (answer.kind === "offline" || answer.kind === "other")) {
        setMessage(MESSAGES[answer.kind]);
        return;
      }
      setMessage(messages[answer.kind]);
      setAsking(undefined);
      if (answer.kind === "wrong") setCode("");
      // 204 가 아닌 모든 결과 뒤 입력칸으로 초점을 돌린다(화면 검토 M3)
      inputRef.current?.focus();
    },
    [],
  );

  // 초대 링크로 왔으면 코드를 읽어(주소에서는 바로 지운다) 넣은 것처럼 보낸다
  useEffect(() => {
    const readLink = () => {
      if (window.location.pathname === PIN_RESET_PATH) {
        pinLink.current = takeLinkCode(PIN_RESET_PATH);
        return false;
      }
      const linked = takeLinkCode(JOIN_PATH);
      if (linked === "") return false;
      if (parseFamilyCode(linked))
        void submit(linked, { byLink: true, confirmed: false });
      else setMessage(LINK_MESSAGES.wrong);
      return true;
    };
    if (!readLink() && entered) window.location.replace(HOME_PATH);
    // 이 화면을 열어 둔 채 같은 탭에서 다른 링크를 연 때
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, [entered, submit]);

  // 판이 바뀌면 새 판으로 초점을 옮긴다: 집 이름을 물을 때는 그 이름, 코드 칸으로 돌아오면 입력칸
  const panel = asking ? "ask" : checking ? "check" : "form";
  const shownPanel = useRef(panel);
  useEffect(() => {
    if (panel === shownPanel.current) return;
    shownPanel.current = panel;
    if (panel === "ask") askRef.current?.focus();
    else if (panel === "form") inputRef.current?.focus();
  }, [panel]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // 빈 칸이면 요청 없이 입력칸으로 초점만 돌린다(브라우저 말풍선 문구를 띄우지 않는다, 화면 검토 M2)
    if (code.trim() === "") {
      inputRef.current?.focus();
      return;
    }
    void submit(code, { byLink: false, confirmed: false });
  }

  function onDecline(byLink: boolean) {
    // 코드를 잘못 넣어 다른 집이 나온 때에도 PIN 다시 정하기는 이어진다
    if (pinLink.current === "") dropLinkCode();
    if (entered) {
      window.location.replace(HOME_PATH);
      return;
    }
    setAsking(undefined);
    setCode("");
    setMessage((byLink ? LINK_MESSAGES : MESSAGES).declined);
  }

  // '아니요'를 누른 것은 잘못이 아니라 경고 표를 붙이지 않는다
  const isDeclined =
    message === MESSAGES.declined || message === LINK_MESSAGES.declined;
  const status = (
    <StatusLine
      id="access-status"
      tone={isDeclined ? "info" : "error"}
      className="break-keep"
    >
      {message}
    </StatusLine>
  );
  // 이 글만 '아래 칸'을 가리켜 칸 위에 둔다
  const isStatusAbove = message === LINK_MESSAGES.wrong;
  let body: ReactNode;
  if (asking) {
    body = (
      <>
        <h1 ref={askRef} tabIndex={-1} className={`${TITLE} outline-none`}>
          {asking.byLink ? (
            <span className="block font-sans text-xl">{INVITED}</span>
          ) : null}
          <span className="my-2 block text-4xl break-words">{asking.home}</span>
          <span className="block">{ASK[asking.byLink ? "link" : "code"]}</span>
        </h1>
        <div className="flex flex-wrap gap-4">
          <BigButton
            disabled={pending}
            onClick={() =>
              submit(asking.code, { byLink: asking.byLink, confirmed: true })
            }
          >
            네
          </BigButton>
          <SmallButton
            disabled={pending}
            onClick={() => onDecline(asking.byLink)}
          >
            아니요
          </SmallButton>
        </div>
        {status}
      </>
    );
  } else if (checking) {
    body = <h1 className={TITLE}>{CHECKING}</h1>;
  } else {
    body = (
      <>
        <h1 className={TITLE}>부모님이 가족 코드를 넣어 주세요</h1>
        {isStatusAbove ? status : null}
        <form onSubmit={onSubmit} className="flex flex-col gap-5">
          <label className="flex flex-col gap-2">
            <span>가족 코드</span>
            {/* 넣는 글자를 보이고, 기기가 비밀번호로 저장할 수 있게 알린다(C367) */}
            <input
              type="text"
              name="code"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby="access-status"
              ref={inputRef}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={FIELD_CLASS}
            />
          </label>
          {isStatusAbove ? null : status}
          <BigButton type="submit" className="self-end" disabled={pending}>
            들어가기
          </BigButton>
        </form>
        {entered ? (
          <a
            href={HOME_PATH}
            className={`inline-flex min-h-14 items-center self-center ${FOCUS_RING}`}
          >
            처음 화면으로
          </a>
        ) : null}
      </>
    );
  }
  return (
    <ChildScreen>
      <PaperBand title={APP_NAME} />
      <FamilyBoard
        as="section"
        kind="first-run"
        paperKey="first-run"
        className="gap-5 p-6 sm:p-8"
      >
        {body}
      </FamilyBoard>
    </ChildScreen>
  );
}
