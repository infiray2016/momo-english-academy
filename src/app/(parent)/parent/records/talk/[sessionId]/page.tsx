// 대화 하나의 전문(부모 화면 1차 묶음 마 · 정본 03 '회화 대화 기록' 행, AC-16c): 주고받은 말 모두, 선생님이 기억한 것, '이 대화 지우기'.
// 화자 이름은 그 대화의 선생님이다(뒤에 선생님을 바꿔도 그대로). 이 아이의 대화가 아닌 id 는 없는 주소로 답한다.
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SmallLink } from "@/components/board/board";
import { ScreenChildProvider } from "@/components/child/screen-child";
import { ParentCard } from "@/components/parent/card";
import { Dotted } from "@/components/parent/dotted";
import type { TalkLogEntry } from "@/core/conversation/log";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { dateText, titleText } from "@/core/parent/text/home";
import { eraseBlockText, TALK_TEXT } from "@/core/parent/text/talk";
import { recordResultText } from "@/core/parent/text/usage-learning";
import { requireAccess } from "@/server/access/guard";
import { readParentContext, screenChildOf } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";
import { readTalkRecord, type TalkRecord } from "@/server/parent/talk-log";
import { AreaChip } from "../../../panels/today";
import { FIRST_RUN_PATH } from "../../../tabs";
import { EraseForm } from "./erase-form";

export default async function ParentTalkRecordPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  await requireAccess();
  await requireParent();
  const { sessionId } = await params;
  const ctx = await readParentContext();
  if (!ctx) redirect(FIRST_RUN_PATH);
  const record = await readTalkRecord(ctx, sessionId);
  if (!record) notFound();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">
          {DOOR_TEXT.screen}
        </h1>
        <SmallLink href="/parent/records">{TALK_TEXT.back}</SmallLink>
      </header>
      <ScreenChildProvider value={screenChildOf(ctx)}>
        <TalkRecordView record={record} />
      </ScreenChildProvider>
    </>
  );
}

export function TalkRecordView({ record }: { record: TalkRecord }) {
  const { activity, entries, summary, erased, eraseBlock } = record;
  const teacher = record.teacherName ?? TALK_TEXT.teacher;
  return (
    <ParentCard
      title={titleText(activity)}
      right={<span className="text-ink-soft">{dateText(activity.day)}</span>}
    >
      <p className="flex flex-wrap items-center gap-3">
        <AreaChip area={activity.area} />
        <Dotted text={recordResultText(activity)} />
      </p>
      {erased ? (
        <p>{TALK_TEXT.erased}</p>
      ) : (
        <>
          <dl data-talk-memory="" className="flex flex-col gap-1">
            <dt className="font-bold">{TALK_TEXT.memory}</dt>
            <dd>{summary ?? TALK_TEXT.noRecord}</dd>
          </dl>
          {entries.length === 0 ? (
            <p>{TALK_TEXT.noRecord}</p>
          ) : (
            <ol data-talk-log="" className="flex flex-col">
              {entries.map((entry) => (
                <li
                  key={entry.key}
                  data-who={entry.who}
                  className="flex flex-col gap-2 border-t border-ink-off-edge py-3"
                >
                  <Entry entry={entry} teacher={teacher} />
                </li>
              ))}
            </ol>
          )}
          {eraseBlock === null ? (
            <EraseForm sessionId={activity.sessionId} />
          ) : (
            <p data-erase-block={eraseBlock} className="text-ink-soft">
              {eraseBlockText(eraseBlock)}
            </p>
          )}
        </>
      )}
    </ParentCard>
  );
}

function Entry({ entry, teacher }: { entry: TalkLogEntry; teacher: string }) {
  if (entry.who === "teacher")
    return (
      <Said who={teacher}>
        {entry.lines.map(({ en, ko }, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 말한 차례가 곧 이름이다
          <Line key={at} en={en} ko={ko} />
        ))}
      </Said>
    );
  if (entry.who === "child") {
    const { said } = entry;
    return (
      <Said who={TALK_TEXT.child}>
        {said.kind === "speech" ? (
          <span lang="en">{said.text}</span>
        ) : (
          <span className="text-ink-soft">
            {said.kind === "dont_know"
              ? TALK_TEXT.dontKnow
              : TALK_TEXT.notHeard}
          </span>
        )}
      </Said>
    );
  }
  return (
    <>
      <Said who={TALK_TEXT.child} note={TALK_TEXT.koAsk}>
        <span>{entry.question}</span>
      </Said>
      {entry.sayKo === undefined ? null : (
        <Said who={teacher} note={TALK_TEXT.koAnswer}>
          <span>{entry.sayKo}</span>
          {entry.shownEn ? (
            <Line en={entry.shownEn} ko={entry.shownKo} />
          ) : null}
        </Said>
      )}
    </>
  );
}

function Said({
  who,
  note,
  children,
}: {
  who: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <span className="flex shrink-0 flex-col sm:w-28">
        <span className="font-bold">{who}</span>
        {note === undefined ? null : (
          <span className="text-sm text-ink-soft">{note}</span>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-1 break-words">
        {children}
      </span>
    </div>
  );
}

function Line({ en, ko }: { en: string; ko?: string | undefined }) {
  return (
    <span className="flex flex-col">
      <span lang="en">{en}</span>
      {ko ? <span className="text-ink-soft">{ko}</span> : null}
    </span>
  );
}
