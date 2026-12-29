// 기록 하나의 전체 보기(부모 화면 1차 묶음 바 · spec 설계 2-5 '최근 기록'). 주소의 id 는 시도이고, 그 시도가 든 수업에서 아이가 쓰고 말하고 고른 것을
// 모두 보이고, 쓴 글에는 첨삭을 붙인다. 이 아이의 기록이 아닌 id 는 없는 주소로 답한다.
import { notFound, redirect } from "next/navigation";
import { SmallLink } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { Dotted } from "@/components/parent/dotted";
import { ParentTable } from "@/components/parent/table";
import type { RecordFeedback } from "@/core/parent/records";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { dateText, titleText } from "@/core/parent/text/home";
import {
  feedbackFailedText,
  feedbackTitle,
  recordResultText,
  rightCellText,
  USAGE_LEARNING_TEXT as TEXT,
} from "@/core/parent/text/usage-learning";
import { requireAccess } from "@/server/access/guard";
import { readParentContext } from "@/server/parent/context";
import { type RecordItem, readRecordItem } from "@/server/parent/recent";
import { requireParent } from "@/server/parent/session";
import { AreaChip } from "../../../panels/today";
import { FIRST_RUN_PATH } from "../../../tabs";

export default async function ParentRecordItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAccess();
  await requireParent();
  const { id } = await params;
  const ctx = await readParentContext();
  if (!ctx) redirect(FIRST_RUN_PATH);
  const item = await readRecordItem(ctx, id);
  if (!item) notFound();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">
          {DOOR_TEXT.screen}
        </h1>
        <SmallLink href="/parent/records">{TEXT.back}</SmallLink>
      </header>
      <RecordView item={item} />
    </>
  );
}

export function RecordView({ item }: { item: RecordItem }) {
  const { activity, lines, feedback, erased } = item;
  // 말하기에는 채점하는 듣기와 채점하지 않는 말이 함께 있다. 정답 칸이 대부분 비지 않게 표를 나눈다
  const parts = [
    { name: TEXT.graded, lines: lines.filter((line) => line.graded) },
    { name: TEXT.ungraded, lines: lines.filter((line) => !line.graded) },
  ].filter((part) => part.lines.length > 0);
  return (
    <ParentCard
      title={titleText(activity)}
      right={<span className="text-ink-soft">{dateText(activity.day)}</span>}
    >
      <p className="flex flex-wrap items-center gap-3">
        <AreaChip area={activity.area} />
        <Dotted text={recordResultText(activity)} />
      </p>
      {lines.length === 0 ? (
        <p>{erased ? TEXT.erased : TEXT.noRecord}</p>
      ) : null}
      {parts.map((part) =>
        parts.length === 1 ? (
          <LinesTable
            key={part.name}
            caption={titleText(activity)}
            lines={part.lines}
          />
        ) : (
          <section key={part.name} className="flex flex-col gap-2">
            <h3 className="font-heading text-xl leading-tight">{part.name}</h3>
            <LinesTable caption={part.name} lines={part.lines} />
          </section>
        ),
      )}
      {feedback.map((one) => (
        <FeedbackView key={one.key} feedback={one} />
      ))}
    </ParentCard>
  );
}

/** 줄은 모두 채점한 것이거나 모두 채점하지 않은 것이다. */
function LinesTable({
  caption,
  lines,
}: {
  caption: string;
  lines: RecordItem["lines"];
}) {
  const anyPrompt = lines.some((line) => line.prompt !== null);
  const isGraded = lines.some((line) => line.graded);
  return (
    <ParentTable
      caption={caption}
      head={[
        ...(anyPrompt ? [TEXT.prompt] : []),
        TEXT.answer,
        ...(isGraded ? [TEXT.right] : []),
      ]}
      rows={lines.map(({ key, prompt, answers, right, spare }) => ({
        key,
        cells: [
          ...(anyPrompt
            ? [
                <span key="prompt" className="flex flex-col gap-1">
                  {spare ? <SpareMark /> : null}
                  {prompt}
                </span>,
              ]
            : []),
          <span key="answer" className="flex flex-col gap-1">
            {spare && !anyPrompt ? <SpareMark /> : null}
            {answers.map((text, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 시도의 차례가 곧 이름이다
              <span key={at} className="whitespace-pre-wrap">
                {text}
              </span>
            ))}
          </span>,
          ...(isGraded ? [rightCellText(right)] : []),
        ],
      }))}
    />
  );
}

const SpareMark = () => (
  <span className="text-sm text-ink-soft">{TEXT.spare}</span>
);

/** 첨삭 하나: 칭찬 · 고칠 곳 · (고쳐 쓴 뒤에만) 모범 답안. */
function FeedbackView({ feedback }: { feedback: RecordFeedback }) {
  const { spare, failed, praise, fixes, modelAnswer } = feedback;
  return (
    <section data-record-feedback="" className="flex flex-col gap-3">
      <h3 className="font-heading text-xl leading-tight">
        {feedbackTitle(spare)}
      </h3>
      {failed ? <p>{feedbackFailedText()}</p> : null}
      {praise.trim() === "" ? null : <Part name={TEXT.praise} text={praise} />}
      {fixes.length === 0 ? null : (
        <ParentTable
          caption={TEXT.fixes}
          head={[TEXT.original, TEXT.corrected, TEXT.reason]}
          stack="plain"
          rows={fixes.map(({ original, corrected, reason }, at) => ({
            key: `${at}`,
            cells: [original, corrected, reason],
          }))}
        />
      )}
      {modelAnswer === null ? null : (
        <Part name={TEXT.modelAnswer} text={modelAnswer} />
      )}
    </section>
  );
}

const Part = ({ name, text }: { name: string; text: string }) => (
  <div className="flex flex-col gap-1">
    <p className="text-ink-soft">{name}</p>
    <p className="whitespace-pre-wrap">{text}</p>
  </div>
);
