// AI 읽기 수업 하나의 전체 보기(정본 4절 '최근 기록' · AC-R21). 읽은 글 · 푼 문제 · 아이가 물은 것과 선생님의 답을 차례대로 보인다.
// 하다가 나간 수업은 그때까지 한 것을 보인다. 이 아이의 수업이 아닌 id 는 없는 주소로 답한다.
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SmallLink } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { Dotted } from "@/components/parent/dotted";
import { ParentTable } from "@/components/parent/table";
import type { ReadingQuestion } from "@/core/parent/reading-record";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { dateText, titleText } from "@/core/parent/text/home";
import {
  langOf,
  outcomeText,
  readingResultText,
  READING_RECORD_TEXT as TEXT,
} from "@/core/parent/text/reading-record";
import { USAGE_LEARNING_TEXT } from "@/core/parent/text/usage-learning";
import { requireAccess } from "@/server/access/guard";
import { readParentContext } from "@/server/parent/context";
import { type ReadingItem, readReadingItem } from "@/server/parent/recent";
import { requireParent } from "@/server/parent/session";
import { AreaChip } from "../../../panels/today";
import { FIRST_RUN_PATH } from "../../../tabs";

export default async function ParentReadingRecordPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  await requireAccess();
  await requireParent();
  const { sessionId } = await params;
  const ctx = await readParentContext();
  if (!ctx) redirect(FIRST_RUN_PATH);
  const item = await readReadingItem(ctx, sessionId);
  if (!item) notFound();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">
          {DOOR_TEXT.screen}
        </h1>
        <SmallLink href="/parent/records">{USAGE_LEARNING_TEXT.back}</SmallLink>
      </header>
      <ReadingRecordView item={item} />
    </>
  );
}

export function ReadingRecordView({ item }: { item: ReadingItem }) {
  const { activity, counts, erased, stories, problems, questions } = item;
  // 넘긴 글이 없는데 푼 문제가 있으면(선생님이 만든 문제 등) 글을 보다가 멈춘 것이 아니라서 이 토막을 두지 않는다
  const hasStories =
    stories !== null && (stories.length > 0 || problems.length === 0);
  return (
    <ParentCard
      title={titleText(activity)}
      right={<span className="text-ink-soft">{dateText(activity.day)}</span>}
    >
      <p className="flex flex-wrap items-center gap-3">
        <AreaChip area={activity.area} />
        <Dotted text={readingResultText(activity, counts)} />
      </p>
      {erased ? (
        <p>{USAGE_LEARNING_TEXT.erased}</p>
      ) : (
        <>
          {hasStories ? (
            <Part name={TEXT.stories}>
              {stories.length === 0 ? (
                <p>{TEXT.noStory}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {stories.map((title) => (
                    <li key={title} lang={langOf(title)}>
                      {title}
                    </li>
                  ))}
                </ul>
              )}
            </Part>
          ) : null}
          <Part name={TEXT.problems}>
            {problems.length === 0 ? (
              <p>{TEXT.noProblem}</p>
            ) : (
              <Problems problems={problems} />
            )}
          </Part>
          <Part name={TEXT.questions}>
            {questions.length === 0 ? (
              <p>{TEXT.noQuestion}</p>
            ) : (
              <ul className="flex flex-col gap-5">
                {questions.map((question) => (
                  <li key={question.key} data-reading-question="">
                    <Question question={question} />
                  </li>
                ))}
              </ul>
            )}
          </Part>
        </>
      )}
      <p className="text-ink-soft">{TEXT.practice}</p>
    </ParentCard>
  );
}

const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="font-heading text-xl leading-tight">{name}</h3>
    {children}
  </section>
);

function Problems({ problems }: Pick<ReadingItem, "problems">) {
  return (
    <ParentTable
      caption={TEXT.problems}
      head={[TEXT.prompt, TEXT.answer, TEXT.result]}
      stack="plain"
      rows={problems.map(({ key, prompt, answers, outcome }) => ({
        key,
        cells: [
          <span key="prompt" lang={langOf(prompt ?? TEXT.noPrompt)}>
            {prompt ?? TEXT.noPrompt}
          </span>,
          <span key="answer" className="flex min-w-0 flex-col gap-1">
            {answers.map((text, at) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: 답한 차례가 곧 이름이다
                key={at}
                lang={text === null ? undefined : langOf(text)}
                className="whitespace-pre-wrap"
              >
                {text ?? TEXT.stuck}
              </span>
            ))}
          </span>,
          <span key="result" className="md:whitespace-nowrap">
            {outcomeText(outcome)}
          </span>,
        ],
      }))}
    />
  );
}

function Question({
  question: { text, answer },
}: {
  question: ReadingQuestion;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Said who={TEXT.child}>
        <span className="whitespace-pre-wrap">{text}</span>
      </Said>
      <Said who={TEXT.teacher}>
        {answer.length === 0 ? (
          <span className="text-ink-soft">{TEXT.noAnswer}</span>
        ) : (
          answer.map((line, at) =>
            line.type === "talk" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: 말한 차례가 곧 이름이다
              <span key={at}>{line.ko}</span>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: 말한 차례가 곧 이름이다
              <span key={at} className="flex flex-col">
                <span lang="en">{line.en}</span>
                <span className="text-ink-soft">{line.meaningKo}</span>
              </span>
            ),
          )
        )}
      </Said>
    </div>
  );
}

const Said = ({ who, children }: { who: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
    <span className="shrink-0 font-bold sm:w-28">{who}</span>
    <span className="flex min-w-0 flex-col gap-1 break-words">{children}</span>
  </div>
);
