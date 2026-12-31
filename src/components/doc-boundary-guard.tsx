"use client";

// 문서 경계의 지킴 조각(iPad AI 음성 켜기 spec 설계 6 (나) (3), plan 묶음 바 · 위험 7 · 11, 13절 C262 · C263). 루트 틀에 하나, 그림이 없다.
// 이 문서가 범위 설정에서 회화를 그렸고(scopeTalkOpened — 회화 틀이 세움) 그 회화 세션 길(/session/<id>)을 떠나면(홈 · 수업 목록 · 결과 ·
// 다른 세션 · 부모 쪽, 뒤로 가기 포함 — 앱 길잡이가 바꾼 쪽 길로 본다) 문서 표지 '떠나는 중'(markLeaving)을 세우고 닿은 쪽을 한 번 새로
// 불러온다. 같은 세션 길 안(마무리 카드)에서는 부르지 않는다(spec 7-7). Google 소리로 연 말하기 · 쓰기 세션(13절 C378 (2))의 결과는 그 세션에
// 이어진 화면으로 보아, 결과를 떠날 때 부르고 결과에서 누른 다음 세션으로 갈 때는 부르지 않는다. 표지가 없으면(범위 설정이 아니거나 회화를 그리지 않은 문서) 아무것도
// 하지 않아 non_ios · off · iPad 밖 기기의 쪽 불러오기 수가 지금과 같다(위험 7). 새로 불러오면 모듈 메모리가 비어 표지도 없어진다.
// 루트 틀은 children 앞에 둔다 — 같은 커밋에서 이 조각의 효과가 새 쪽의 효과보다 먼저 돌아, 새 쪽(회화 틀)이 '떠나는 중'을 보고 떠나는
// 문서에서 일을 벌이지 않을 수 있다(검토 review-ba 조건 1). 모든 쪽 묶음에 실리므로 문서 표지 · next/navigation · React 만 가져온다(M-1).
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import {
  googleSessionOf,
  markLeaving,
  scopeTalkOpened,
  takeNextOnGoogle,
} from "@/lib/tts/doc-marks";

const SESSION_PATH = /^\/session\/[^/]+/;
const RESULT_PATH = /^\/result\/([^/]+)/;

/** 쪽 길의 회화 세션 길 몫(/session/<id>, 끝 빗금 무시). 세션 길이 아니면 null. */
export function sessionPathOf(pathname: string): string | null {
  return SESSION_PATH.exec(pathname)?.[0] ?? null;
}

/**
 * 떠남을 볼 자리: 세션 길이면 그 길이고, 이 문서에서 Google 소리로 연 말하기 · 쓰기 세션의 결과이면 그 세션의 길이다(같은 소리로 되짚기를
 * 읽는 이어진 화면, 13절 C378 (2)). 그 밖은 null.
 */
function placeOf(pathname: string): string | null {
  const session = sessionPathOf(pathname);
  if (session !== null) return session;
  const resultOf = RESULT_PATH.exec(pathname)?.[1];
  return resultOf !== undefined && resultOf === googleSessionOf()
    ? `/session/${resultOf}`
    : null;
}

/**
 * 쪽 길 차례를 보고 새로 불러오기를 정한다. 앞 쪽 길이 떠남을 볼 자리(placeOf)이고 다음 쪽 길이 그 자리가 아니며 이 문서가 범위 설정에서 회화를
 * 그렸으면 '떠나는 중'을 세운 뒤 reload 를 한 번 부른다(그 뒤로는 부르지 않는다 — 문서가 닫히는 중). 결과에서 소리 출력을 깨운 누름으로 다음
 * 세션에 갈 때에는 부르지 않는다: 새로 불러오면 누름이 사라져 첫 줄의 소리가 나지 않는다.
 */
export function createDocBoundaryWatch({
  opened = scopeTalkOpened,
  leave = markLeaving,
  reload,
}: {
  opened?: () => boolean;
  leave?: () => void;
  reload: () => void;
}): { visit(pathname: string): void } {
  let previous: string | null = null;
  let reloading = false;
  return {
    visit(pathname) {
      const from = previous === null ? null : placeOf(previous);
      const fromResult = previous !== null && sessionPathOf(previous) === null;
      previous = pathname;
      const pressed = sessionPathOf(pathname) !== null && takeNextOnGoogle();
      if (reloading || from === null) return;
      if (placeOf(pathname) === from || (fromResult && pressed)) return;
      if (!opened()) return;
      reloading = true;
      leave();
      reload();
    },
  };
}

function DocBoundaryWatch() {
  const pathname = usePathname();
  const watch = useRef<ReturnType<typeof createDocBoundaryWatch> | null>(null);
  useEffect(() => {
    watch.current ??= createDocBoundaryWatch({
      reload: () => window.location.reload(),
    });
    watch.current.visit(pathname);
  }, [pathname]);
  return null;
}

/** 루트 틀에 하나(쪽 길을 읽는 훅은 Suspense 안 — 그림 없음). */
export function DocBoundaryGuard() {
  return (
    <Suspense fallback={null}>
      <DocBoundaryWatch />
    </Suspense>
  );
}
