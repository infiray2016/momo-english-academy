// '대화 기록' 조각(부모 화면 1차 묶음 마 · 정본 03 '회화 대화 기록' 행). 원문이 남은 대화를 새것부터 한 줄씩, 선생님이 기억한 것과 함께 보인다.
// 지우기는 전문을 연 쪽에 있다. 저장된 대화는 모두 지울 수 있어야 하므로 오래된 것도 접어서 함께 둔다.
import Link from "next/link";
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { ParentTable } from "@/components/parent/table";
import { dateText, titleText } from "@/core/parent/text/home";
import { earlierText, openTalkName, TALK_TEXT } from "@/core/parent/text/talk";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import {
  readTalkList,
  type TalkList,
  type TalkListItem,
} from "@/server/parent/talk-log";

export async function TalksPanel(ctx: ParentContext): Promise<ReactNode> {
  return <TalksView talks={await readTalkList(ctx)} />;
}

export function TalksView({ talks }: { talks: TalkList }) {
  const { recent, earlier } = talks;
  return (
    <ParentCard title={TALK_TEXT.talks}>
      {recent.length === 0 ? (
        <p>{TALK_TEXT.noRecord}</p>
      ) : (
        <TalkTable caption={TALK_TEXT.talks} talks={recent} />
      )}
      {earlier.length === 0 ? null : (
        <details>
          <summary
            className={cn(
              "flex min-h-11 w-fit cursor-pointer items-center rounded-md border-2 border-ink bg-paper px-4",
              FOCUS_RING,
            )}
          >
            {earlierText(earlier.length)}
          </summary>
          <TalkTable caption={earlierText(earlier.length)} talks={earlier} />
        </details>
      )}
    </ParentCard>
  );
}

function TalkTable({
  caption,
  talks,
}: {
  caption: string;
  talks: readonly TalkListItem[];
}) {
  return (
    <ParentTable
      caption={caption}
      head={[
        TALK_TEXT.date,
        TALK_TEXT.lesson,
        TALK_TEXT.teacher,
        TALK_TEXT.memory,
        TALK_TEXT.open,
      ]}
      stack="action"
      rows={talks.map((talk) => ({
        key: talk.sessionId,
        cells: [
          <span key="day" className="whitespace-nowrap">
            {dateText(talk.day)}
          </span>,
          <span key="lesson" className="block md:min-w-32">
            {titleText(talk)}
          </span>,
          <span key="teacher" className="whitespace-nowrap">
            {talk.teacherName}
          </span>,
          <span key="memory" className="block md:min-w-60">
            {talk.summary}
          </span>,
          <Link
            key="open"
            href={`/parent/records/talk/${talk.sessionId}`}
            aria-label={openTalkName(talk)}
            className={cn(
              "inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-paper px-4 whitespace-nowrap",
              FOCUS_RING,
            )}
          >
            {TALK_TEXT.open}
          </Link>,
        ],
      }))}
    />
  );
}
