"use client";

// 주제 묶음 화면(6.3 · 4절 첫 실행 행).
import { useState } from "react";
import { PostIt } from "@/components/board/board";
import { cn } from "@/lib/utils";
import type { BundleView } from "@/server/profile";
import { StepTitle, type TitleRef } from "./step-title";
import { CHILD_STEP_TEXT as TEXT } from "./text";
import type { ChildForm } from "./use-child-form";

/** 묶음 대표 그림 하나. 그림이 없거나 읽지 못하면 그리지 않는다(제목이 이미 이름을 보인다, 화면 검토 I-2 · 정할 것 파). */
function TopicPicture({ label, src }: { label: string; src?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return (
    <span data-topic-picture="" className="flex flex-col items-center gap-1">
      {/* biome-ignore lint/performance/noImgElement: 파일이 없을 수 있는 그림의 읽기 실패를 받으려면 img 의 onError 가 필요하다 */}
      <img
        src={src}
        alt=""
        width={88}
        height={88}
        onError={() => setBroken(true)}
        className="size-22 object-contain"
      />
      <span className="rounded-lg bg-paper px-3 py-1">{label}</span>
    </span>
  );
}

/** 묶음 제목: 항목마다 줄을 끊지 않는다(가운뎃점이 줄 끝에 남지 않게, 화면 검토 M-8). */
function BundleTitle({ label, phone }: { label: string; phone: boolean }) {
  const items = label.split(" · ");
  return (
    <span
      className={cn("font-heading text-2xl", phone && "max-sm:text-[22px]")}
    >
      {items.map((item, i) => (
        <span key={item} className="whitespace-nowrap">
          {item}
          {i < items.length - 1 ? " · " : ""}
        </span>
      ))}
    </span>
  );
}

/** phone: 휴대폰 너비에서 묶음 제목이 쪽지 안에 들어가게 글자를 줄인다. 첫 실행은 전과 같게 두려고 넘기지 않는다. */
export function TopicStep({
  form,
  titleRef,
  bundles,
  phone = false,
}: {
  form: ChildForm;
  titleRef: TitleRef;
  bundles: readonly BundleView[];
  phone?: boolean;
}) {
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.topicTitle}</StepTitle>
      <div className="grid gap-8 sm:grid-cols-2">
        {bundles.map((b, i) => (
          // 묶음은 영역이 아니라 영역 색을 쓰지 않는다(종이 · 테, 화면 검토 M-5)
          <PostIt
            key={b.id}
            tone="paper"
            tilt={i === 0 ? "left" : "right"}
            pressed={form.topic === b.id}
            label={b.label}
            onClick={() => form.setTopic(b.id)}
            className="border-2 border-ink/30"
          >
            <BundleTitle label={b.label} phone={phone} />
            <span className="flex flex-wrap gap-3">
              {b.pictures.map((p) => (
                <TopicPicture key={p.label} label={p.label} src={p.src} />
              ))}
            </span>
          </PostIt>
        ))}
      </div>
    </>
  );
}
