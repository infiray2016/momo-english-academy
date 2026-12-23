// '오늘의 대화 거리' 조각(부모 화면 1차 묶음 나 · 정본 4절 · C11 · C41, AC-12g). 표현이 없으면 칸을 그리지 않는다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import {
  dateText,
  HOME_TEXT as TEXT,
  topicTitle,
} from "@/core/parent/text/home";
import type { ParentContext } from "@/server/parent/context";
import { readTopic, type TopicData } from "@/server/parent/topic";

export async function TopicPanel(ctx: ParentContext): Promise<ReactNode> {
  const data = await readTopic(ctx);
  return data === null ? null : <TopicView data={data} />;
}

export function TopicView({ data }: { data: TopicData }) {
  return (
    <ParentCard
      title={topicTitle(data.when)}
      right={<span className="text-ink-soft">{dateText(data.day)}</span>}
    >
      <ul className="flex flex-col gap-3">
        {data.phrases.map((phrase) => (
          <li
            key={phrase.en}
            data-topic-phrase=""
            className="flex flex-col gap-1"
          >
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span lang="en" className="text-xl">
                {phrase.en}
              </span>
              <span>{phrase.ko}</span>
            </p>
            {phrase.example === null ? null : (
              <p lang="en" className="text-ink-soft">
                {phrase.example}
              </p>
            )}
          </li>
        ))}
      </ul>
      <p>{TEXT.ask}</p>
    </ParentCard>
  );
}
