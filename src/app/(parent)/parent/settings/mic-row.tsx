"use client";
// 마이크 행을 따로 불러온다(부모 화면 1차 묶음 사). 탭 틀이 모든 조각을 가져오므로, 그대로 두면 음성 코드가 부모 화면의 모든 탭에 실린다.
// next/dynamic 을 쓰지 않는 까닭: 실패하면 설정 탭 전체가 오류 화면이 되고, 그 실패를 기억해 다시 눌러도 불러오지 않는다. 여기서는 실패를 이 행에만
// 보이고, 누를 때마다 import() 를 새로 부른다. 마이크 상태는 이 브라우저에서만 읽을 수 있어 서버에서는 '불러오는 중'만 그린다.
import { type ComponentProps, useCallback, useEffect, useState } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { DEVICE_TEXT, DEVICES_ID } from "@/core/parent/text/alerts";
import { cn } from "@/lib/utils";

type MicCheck = typeof import("./mic-check").MicCheck;

/** 마이크 행의 코드. 불러오지 못하면 null. */
export async function loadMicCheck<T>(
  load: () => Promise<{ MicCheck: T }>,
): Promise<T | null> {
  try {
    return (await load()).MicCheck;
  } catch {
    return null;
  }
}

/** 주소가 기기 칸이면 그 칸으로 내린다. 칸이 화면보다 늦게 와서 브라우저와 Next 의 이동이 자리를 찾지 못한다. */
export function scrollToDevices(
  hash: string,
  doc: Pick<Document, "getElementById">,
) {
  if (hash === `#${DEVICES_ID}`)
    doc.getElementById(DEVICES_ID)?.scrollIntoView();
}

export function MicRow(props: ComponentProps<MicCheck>) {
  // 불러온 행은 함수라서 상자에 담아 둔다
  const [row, setRow] = useState<{ Check: MicCheck | null } | "loading">(
    "loading",
  );
  const load = useCallback(async () => {
    setRow("loading");
    setRow({ Check: await loadMicCheck(() => import("./mic-check")) });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // 칸이 뜰 때 한 번, 행이 들어와 높이가 정해진 뒤 한 번
  // biome-ignore lint/correctness/useExhaustiveDependencies: 행이 바뀔 때마다 자리를 다시 맞춘다
  useEffect(() => scrollToDevices(window.location.hash, document), [row]);

  if (row === "loading")
    return (
      <div data-mic-row="loading" className="min-h-40">
        <StatusLine>{DEVICE_TEXT.loading}</StatusLine>
      </div>
    );
  return row.Check === null ? (
    <MicRowTrouble onRetry={() => void load()} />
  ) : (
    <row.Check {...props} />
  );
}

export function MicRowTrouble({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-mic-row="failed" className="flex min-h-40 flex-col gap-3">
      <StatusLine tone="error">{DEVICE_TEXT.loadFailed}</StatusLine>
      <button
        type="button"
        onClick={onRetry}
        className={cn(
          "inline-flex min-h-11 w-fit items-center justify-center rounded-md border-2 border-ink bg-paper px-4",
          FOCUS_RING,
        )}
      >
        {DEVICE_TEXT.reload}
      </button>
    </div>
  );
}
