"use client";
// '가족' 탭의 화면(다른 가족 spec 설계 5 그림 1 ~ 5, 13절 C366 ~ C370): 목록 · 초대하기 · 보낼 글 · 한 집. 요청자의 집에만 있다.
// 링크가 든 보낼 글은 이 화면의 메모리에만 있다. 다른 화면으로 가거나 다시 열면 사라지고, 서버도 다시 주지 않는다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { StatusLine } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { FAMILY_LABEL_MAX, familyLabelOf } from "@/core/family/label";
import type { FamilyState } from "@/core/family/state";
import {
  FAMILY_STATE_NAME,
  messageTitle,
  FAMILY_TEXT as TEXT,
} from "@/core/family/text";
import { cn } from "@/lib/utils";
import {
  eraseOtherFamily,
  inviteFamily,
  makeFamilyPinLink,
  pauseFamily,
  renewFamilyLink,
  resumeFamily,
  revokeFamilyInvite,
  saveFamilyLabel,
} from "@/server/actions/parent-family";
import {
  FamilyButton,
  FamilyField,
  FamilyLine,
  NO_STATUS,
  type Status,
} from "./parts";

/** 한 집에 관해 브라우저가 받는 것 모두. 아이의 이름과 수업 내용은 없다. */
export type FamilyHome = {
  id: string;
  isHome: boolean;
  name: string;
  state: FamilyState;
  info: string;
  cost: string;
  lessons: string;
  lastUsed: string;
  consent: { text: string; message: string } | null;
  /** PIN 링크를 만들 수 있는 집이면 그 안내. */
  pinNote: string | null;
};

type Message = {
  title: string;
  text: string;
  /** 시작해야 하는 날. */
  until: string | null;
  /** 링크가 들어 있어 지금만 보이는 글인가. */
  once: boolean;
  familyId: string;
};
type View =
  | { at: "list" }
  | { at: "invite" }
  | { at: "home"; id: string }
  | { at: "message"; message: Message };

const FAILURE: Record<string, string> = {
  invalid: TEXT.labelInvalid,
  closed: TEXT.invitesClosed,
  mismatch: TEXT.eraseMismatch,
  state: TEXT.stateChanged,
  not_found: TEXT.stateChanged,
};
const failureText = (reason?: string) => FAILURE[reason ?? ""] ?? TEXT.failed;

const STATE_TONE: Record<FamilyState, string> = {
  active: "bg-postit-talk",
  invited: "bg-postit-reading",
  invite_expired: "bg-paper",
  paused: "bg-kraft",
};
const isNotStarted = (state: FamilyState) =>
  state === "invited" || state === "invite_expired";

/** 서버 액션 하나를 부른다. 도는 동안 다시 부르지 않고, 끝나면 목록을 다시 읽는다. */
function useFamilyAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  /** 누른 줄의 이름과 그 결과. */
  const [result, setResult] = useState<{ line: string; status: Status }>({
    line: "",
    status: NO_STATUS,
  });
  function run<T extends { ok: true } | { ok: false; reason: string }>(
    line: string,
    call: () => Promise<T>,
    /** 성공했을 때. 줄 아래에 보일 글이 있으면 돌려준다. */
    done: (made: Extract<T, { ok: true }>) => string | undefined,
  ) {
    if (sending.current) return;
    sending.current = true;
    setResult({ line, status: NO_STATUS });
    startTransition(async () => {
      try {
        const outcome = await call().catch((error: unknown) => {
          // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
          unstable_rethrow(error);
          return null;
        });
        const status: Status =
          outcome === null || !outcome.ok
            ? { tone: "error", text: failureText(outcome?.reason) }
            : {
                tone: "ok",
                text: done(outcome as Extract<T, { ok: true }>) ?? "",
              };
        setResult({ line, status });
        router.refresh();
      } finally {
        sending.current = false;
      }
    });
  }
  const statusOf = (line: string) =>
    result.line === line ? result.status : NO_STATUS;
  const say = (line: string, status: Status) => setResult({ line, status });
  return { pending, run, statusOf, say };
}
type FamilyAction = ReturnType<typeof useFamilyAction>;

export function FamilyTab({
  homes,
  total,
  using,
  erased,
  invitesOpen,
}: {
  homes: readonly FamilyHome[];
  total: string;
  using: string;
  /** 지운 집들의 비용. 없으면 null. */
  erased: string | null;
  invitesOpen: boolean;
}) {
  const [view, setView] = useState<View>({ at: "list" });
  const topRef = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 화면이 바뀌면 누르던 단추가 사라지므로 새 화면의 처음으로 초점을 옮긴다
  function show(next: View) {
    setView(next);
    requestAnimationFrame(() => topRef.current?.focus());
  }
  const list = () => show({ at: "list" });
  const home =
    view.at === "home"
      ? homes.find(({ id, isHome }) => id === view.id && !isHome)
      : undefined;
  return (
    <div
      ref={topRef}
      tabIndex={-1}
      data-family-view={home || view.at !== "home" ? view.at : "list"}
      data-hydrated={hydrated ? "" : undefined}
      className="scroll-mt-4 outline-none"
    >
      {view.at === "invite" ? (
        <InviteCard onBack={list} onMade={show} />
      ) : view.at === "message" ? (
        <MessageCard message={view.message} onBack={list} />
      ) : home ? (
        <HomeCard key={home.id} home={home} onBack={list} onShow={show} />
      ) : (
        <ListCard
          homes={homes}
          total={total}
          using={using}
          erased={erased}
          invitesOpen={invitesOpen}
          onShow={show}
        />
      )}
    </div>
  );
}

// ── 목록 ──

const LIST_ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-ink-off-edge py-3 md:min-h-18 md:grid-cols-[minmax(0,1.3fr)_7rem_minmax(0,2fr)_6rem_5.5rem]";

function ListCard({
  homes,
  total,
  using,
  erased,
  invitesOpen,
  onShow,
}: {
  homes: readonly FamilyHome[];
  total: string;
  using: string;
  erased: string | null;
  invitesOpen: boolean;
  onShow: (view: View) => void;
}) {
  return (
    <ParentCard
      title={TEXT.title}
      right={
        invitesOpen ? (
          <FamilyButton strong onClick={() => onShow({ at: "invite" })}>
            {TEXT.invite}
          </FamilyButton>
        ) : (
          <span data-invites-closed="" className="text-ink-soft">
            {TEXT.invitesClosed}
          </span>
        )
      }
    >
      <Numbers
        items={[
          [TEXT.monthAll, total],
          [TEXT.usingHomes, using],
        ]}
      />
      <ul className="flex flex-col">
        {homes.map((home) => (
          <li key={home.id} data-family-row={home.id} className={LIST_ROW}>
            <span className="font-heading text-xl leading-tight break-words">
              {home.name}
            </span>
            <span className="justify-self-end md:justify-self-start">
              <StateChip state={home.state} />
            </span>
            <span className="text-ink-soft max-md:col-span-2">{home.info}</span>
            <span className="tabular-nums md:justify-self-end">
              {home.cost}
            </span>
            {home.isHome ? null : (
              <FamilyButton
                aria-label={`${home.name} ${TEXT.open}`}
                onClick={() => onShow({ at: "home", id: home.id })}
              >
                {TEXT.open}
              </FamilyButton>
            )}
          </li>
        ))}
        {erased === null ? null : (
          <li data-family-row="erased" className={LIST_ROW}>
            <span className="text-ink-soft md:col-span-3">{TEXT.erased}</span>
            <span className="tabular-nums md:justify-self-end">{erased}</span>
          </li>
        )}
      </ul>
    </ParentCard>
  );
}

function StateChip({ state }: { state: FamilyState }) {
  return (
    <span
      data-family-state={state}
      className={cn(
        "inline-flex items-center rounded-full border-2 border-ink px-3 py-0.5 whitespace-nowrap",
        STATE_TONE[state],
      )}
    >
      {FAMILY_STATE_NAME[state]}
    </span>
  );
}

function Numbers({
  items,
}: {
  items: readonly (readonly [name: string, value: string])[];
}) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4 tabular-nums">
      {items.map(([name, value]) => (
        <div key={name} className="flex flex-col-reverse gap-1">
          <dt className="text-sm text-ink-soft">{name}</dt>
          <dd className="font-heading text-3xl leading-tight">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ── 초대하기 ──

type LinkMade = {
  ok: true;
  familyId: string;
  label: string;
  message: string;
  until: string | null;
};
const messageOf = (made: LinkMade): View => ({
  at: "message",
  message: {
    title: messageTitle(made.label),
    text: made.message,
    until: made.until,
    once: true,
    familyId: made.familyId,
  },
});

function InviteCard({
  onBack,
  onMade,
}: {
  onBack: () => void;
  onMade: (view: View) => void;
}) {
  const { pending, run, statusOf, say } = useFamilyAction();
  const [label, setLabel] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const status = statusOf("invite");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (familyLabelOf(label) === null) {
      say("invite", { tone: "error", text: TEXT.labelInvalid });
      inputRef.current?.focus();
      return;
    }
    run(
      "invite",
      () => inviteFamily(label),
      (made) => {
        onMade(messageOf(made));
        return undefined;
      },
    );
  }
  return (
    <ParentCard title={TEXT.invite}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <FamilyField
          ref={inputRef}
          label={TEXT.label}
          value={label}
          maxLength={FAMILY_LABEL_MAX}
          onChange={(event) => {
            say("invite", NO_STATUS);
            setLabel(event.target.value);
          }}
          aria-invalid={status.tone === "error" || undefined}
        />
        <p className="text-ink-soft">{TEXT.labelNote}</p>
        <div className="flex flex-wrap gap-2">
          <FamilyButton disabled={pending} onClick={onBack}>
            {TEXT.cancel}
          </FamilyButton>
          <FamilyButton type="submit" strong disabled={pending}>
            {TEXT.makeInvite}
          </FamilyButton>
        </div>
        <StatusLine tone={status.tone} collapse>
          {status.text}
        </StatusLine>
      </form>
    </ParentCard>
  );
}

// ── 보낼 글 ──

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function MessageCard({
  message,
  onBack,
}: {
  message: Message;
  onBack: () => void;
}) {
  const action = useFamilyAction();
  const { pending, statusOf, say } = action;
  const { title, text, until, once, familyId } = message;
  const status = statusOf("message");
  return (
    <ParentCard
      title={title}
      right={until && <span className="text-ink-soft">{until}</span>}
    >
      <p
        data-family-message=""
        className="rounded-md border-2 border-dashed border-ink bg-kraft p-5 text-lg leading-relaxed whitespace-pre-line select-text overflow-x-auto"
      >
        {/* 링크는 줄이 갈리지 않게 한다. 길게 눌러 복사할 때 잘리지 않고, 넘치면 이 칸 안에서 민다 */}
        {text.split(/(https?:\/\/\S+)/).map((part) =>
          /^https?:/.test(part) ? (
            <span key={part} className="whitespace-nowrap">
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </p>
      {once ? <p className="text-ink-soft">{TEXT.linkOnce}</p> : null}
      <div className="flex flex-wrap gap-2">
        <FamilyButton disabled={pending} onClick={onBack}>
          {TEXT.back}
        </FamilyButton>
        <FamilyButton
          strong
          className="ml-auto"
          onClick={async () =>
            say(
              "message",
              (await copyText(text))
                ? { tone: "ok", text: TEXT.copied }
                : { tone: "error", text: TEXT.copyFailed },
            )
          }
        >
          {TEXT.copy}
        </FamilyButton>
      </div>
      <StatusLine tone={status.tone} collapse>
        {status.text}
      </StatusLine>
      {until === null ? null : (
        <RevokeLine familyId={familyId} action={action} onRevoked={onBack} />
      )}
    </ParentCard>
  );
}

/** 초대 거두기. 이미 보낸 링크가 죽으므로 한 번 묻는다. */
function RevokeLine({
  familyId,
  action,
  onRevoked,
}: {
  familyId: string;
  action: FamilyAction;
  onRevoked: () => void;
}) {
  return (
    <ConfirmLine
      id="revoke"
      title={TEXT.revokeInvite}
      note={TEXT.revokeNote}
      open={TEXT.revoke}
      confirm={{ text: TEXT.revokeWarn, sure: TEXT.revoke }}
      action={action}
      onSure={() =>
        action.run(
          "revoke",
          () => revokeFamilyInvite(familyId),
          () => {
            onRevoked();
            return undefined;
          },
        )
      }
    />
  );
}

// ── 한 집 ──

function HomeCard({
  home,
  onBack,
  onShow,
}: {
  home: FamilyHome;
  onBack: () => void;
  onShow: (view: View) => void;
}) {
  const action = useFamilyAction();
  const { pending, run, statusOf } = action;
  const { id, state } = home;
  const showLink = (made: LinkMade) => {
    onShow(messageOf(made));
    return undefined;
  };
  /** 단추 하나로 끝나는 줄. */
  const line = (
    name: string,
    title: string,
    note: string,
    button: string,
    press: () => void,
  ): ReactNode => (
    <FamilyLine
      id={name}
      title={title}
      note={note}
      status={statusOf(name)}
      button={
        <FamilyButton disabled={pending} onClick={press}>
          {button}
        </FamilyButton>
      }
    />
  );
  return (
    <ParentCard title={home.name} right={<StateChip state={state} />}>
      {isNotStarted(state) ? (
        <>
          <p className="text-ink-soft">{home.info}</p>
          <NameLine home={home} action={action} />
          {line(
            "link",
            TEXT.newLink,
            TEXT.newLinkInviteNote,
            TEXT.newLink,
            () => run("link", () => renewFamilyLink(id), showLink),
          )}
          <RevokeLine familyId={id} action={action} onRevoked={onBack} />
        </>
      ) : (
        <>
          <Numbers
            items={[
              [TEXT.monthCost, home.cost],
              [TEXT.monthLessons, home.lessons],
              [TEXT.lastUsed, home.lastUsed],
            ]}
          />
          <NameLine home={home} action={action} />
          <ConsentLine home={home} action={action} onShow={onShow} />
          {state === "active" ? (
            <ConfirmLine
              id="link"
              title={TEXT.entry}
              note={TEXT.entryNote}
              open={TEXT.newLink}
              confirm={{ text: TEXT.entryWarn, sure: TEXT.makeSure }}
              action={action}
              onSure={() => run("link", () => renewFamilyLink(id), showLink)}
            />
          ) : null}
          {state === "active" && home.pinNote
            ? line("pin", TEXT.pin, home.pinNote, TEXT.makePinLink, () =>
                run("pin", () => makeFamilyPinLink(id), showLink),
              )
            : null}
          <ConfirmLine
            id="pause"
            {...(state === "active"
              ? {
                  title: TEXT.pause,
                  note: TEXT.pauseNote,
                  open: TEXT.pause,
                  confirm: { text: TEXT.pauseWarn, sure: TEXT.pause },
                }
              : {
                  title: TEXT.resume,
                  note: TEXT.resumeNote,
                  open: TEXT.resume,
                })}
            action={action}
            onSure={(close) =>
              run(
                "pause",
                () => (state === "active" ? pauseFamily(id) : resumeFamily(id)),
                () => {
                  close();
                  return undefined;
                },
              )
            }
          />
          <EraseLine home={home} action={action} onErased={onBack} />
        </>
      )}
      <FamilyButton className="w-fit" disabled={pending} onClick={onBack}>
        {TEXT.back}
      </FamilyButton>
    </ParentCard>
  );
}

/** 잘못 누르면 그 집이 바로 쓰지 못하게 되는 줄. 누르면 무슨 일이 생기는지 그 줄에서 알리고 다시 묻는다. confirm 이 없으면 바로 된다. */
function ConfirmLine({
  id,
  title,
  note,
  open,
  confirm,
  action: { pending, say, statusOf },
  onSure,
}: {
  id: string;
  title: string;
  note: string;
  open: string;
  confirm?: { text: string; sure: string };
  action: FamilyAction;
  onSure: (close: () => void) => void;
}) {
  const [asking, setAsking] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const warnId = useId();
  const asked = asking && confirm !== undefined;
  const wasAsked = useRef(false);
  // 누르던 단추가 사라지므로 새로 보인 단추로 초점을 옮긴다. 두 번 이어 눌러도 실행되지 않게 '취소'로 간다
  useEffect(() => {
    if (asked) cancelRef.current?.focus();
    else if (wasAsked.current) openRef.current?.focus();
    wasAsked.current = asked;
  }, [asked]);
  const close = () => setAsking(false);
  return (
    <FamilyLine
      id={id}
      title={title}
      note={note}
      status={statusOf(id)}
      button={
        asked ? null : (
          <FamilyButton
            ref={openRef}
            onClick={() => {
              say(id, NO_STATUS);
              if (confirm) setAsking(true);
              else onSure(close);
            }}
          >
            {open}
          </FamilyButton>
        )
      }
    >
      {asked ? (
        <div data-family-confirm={id} className="flex flex-col gap-3">
          <p id={warnId} className="font-bold">
            {confirm.text}
          </p>
          <div className="flex flex-wrap gap-2">
            <FamilyButton
              ref={cancelRef}
              aria-describedby={warnId}
              disabled={pending}
              onClick={() => {
                say(id, NO_STATUS);
                close();
              }}
            >
              {TEXT.cancel}
            </FamilyButton>
            <FamilyButton
              strong
              aria-describedby={warnId}
              disabled={pending}
              onClick={() => onSure(close)}
            >
              {confirm.sure}
            </FamilyButton>
          </div>
        </div>
      ) : null}
    </FamilyLine>
  );
}

function ConsentLine({
  home,
  action: { say, statusOf },
  onShow,
}: {
  home: FamilyHome;
  action: FamilyAction;
  onShow: (view: View) => void;
}) {
  const { consent } = home;
  if (!consent) return null;
  return (
    <FamilyLine
      id="consent"
      title={TEXT.consent}
      note={consent.text}
      status={statusOf("consent")}
      button={
        <FamilyButton
          onClick={async () => {
            if (await copyText(consent.message)) {
              say("consent", { tone: "ok", text: TEXT.copied });
              return;
            }
            // 복사가 막힌 브라우저에서는 글을 보여 손으로 복사하게 한다
            onShow({
              at: "message",
              message: {
                title: messageTitle(home.name),
                text: consent.message,
                until: null,
                once: false,
                familyId: home.id,
              },
            });
          }}
        >
          {TEXT.copyConfirm}
        </FamilyButton>
      }
    />
  );
}

/** 단추를 누르면 칸이 열리는 줄. 열면 칸으로, 닫으면 단추로 초점을 옮긴다(누르던 단추가 사라진다). */
function useOpenField() {
  const [draft, setDraft] = useState<string | null>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) inputRef.current?.focus();
    else if (wasEditing.current) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  return { draft, setDraft, openRef, inputRef };
}

function NameLine({
  home,
  action: { pending, run, say, statusOf },
}: {
  home: FamilyHome;
  action: FamilyAction;
}) {
  const { draft, setDraft, openRef, inputRef } = useOpenField();
  const status = statusOf("name");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (familyLabelOf(draft) === null) {
      say("name", { tone: "error", text: TEXT.labelInvalid });
      inputRef.current?.focus();
      return;
    }
    run(
      "name",
      () => saveFamilyLabel(home.id, draft),
      () => {
        setDraft(null);
        return TEXT.changed;
      },
    );
  }
  return (
    <FamilyLine
      id="name"
      title={TEXT.label}
      note={TEXT.labelNote}
      status={status}
      button={
        draft === null ? (
          <FamilyButton
            ref={openRef}
            aria-label={`${TEXT.label} ${TEXT.change}`}
            onClick={() => {
              say("name", NO_STATUS);
              setDraft(home.name);
            }}
          >
            {TEXT.change}
          </FamilyButton>
        ) : null
      }
    >
      {draft === null ? null : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-3">
          <FamilyField
            ref={inputRef}
            label={TEXT.label}
            value={draft}
            maxLength={FAMILY_LABEL_MAX}
            onChange={(event) => {
              say("name", NO_STATUS);
              setDraft(event.target.value);
            }}
            aria-invalid={status.tone === "error" || undefined}
          />
          <div className="flex flex-wrap gap-2">
            <FamilyButton
              disabled={pending}
              onClick={() => {
                say("name", NO_STATUS);
                setDraft(null);
              }}
            >
              {TEXT.cancel}
            </FamilyButton>
            <FamilyButton type="submit" strong disabled={pending}>
              {TEXT.save}
            </FamilyButton>
          </div>
        </form>
      )}
    </FamilyLine>
  );
}

/** 지우기. 그 집의 이름을 그대로 넣어야 '모두 지우기'가 통한다. 맞는지는 서버가 그 집의 줄을 잠그고 다시 본다. */
function EraseLine({
  home,
  action: { pending, run, say, statusOf },
  onErased,
}: {
  home: FamilyHome;
  action: FamilyAction;
  onErased: () => void;
}) {
  const { draft, setDraft, openRef, inputRef } = useOpenField();
  function submit(event: FormEvent) {
    event.preventDefault();
    run(
      "erase",
      () => eraseOtherFamily(home.id, draft),
      () => {
        onErased();
        return undefined;
      },
    );
  }
  return (
    <FamilyLine
      id="erase"
      title={TEXT.erase}
      note={TEXT.eraseNote}
      status={statusOf("erase")}
      button={
        draft === null ? (
          <FamilyButton
            ref={openRef}
            onClick={() => {
              say("erase", NO_STATUS);
              setDraft("");
            }}
          >
            {TEXT.eraseGo}
          </FamilyButton>
        ) : null
      }
    >
      {draft === null ? null : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-3">
          <FamilyField
            ref={inputRef}
            label={TEXT.eraseLabel}
            value={draft}
            onChange={(event) => {
              say("erase", NO_STATUS);
              setDraft(event.target.value);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <FamilyButton
              disabled={pending}
              onClick={() => {
                say("erase", NO_STATUS);
                setDraft(null);
              }}
            >
              {TEXT.cancel}
            </FamilyButton>
            <FamilyButton
              type="submit"
              strong
              disabled={pending || familyLabelOf(draft) === null}
            >
              {TEXT.eraseSure}
            </FamilyButton>
          </div>
        </form>
      )}
    </FamilyLine>
  );
}
