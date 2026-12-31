// 세션 자리(5절 · 3.3, plan-p10b 파일별 값 6 · 7 · 정할 것 ㅌ · plan-p11a 값 5 · plan-p13b 값 12 · 회16 — 주소 /session/<id>).
// 그 프로필의 진행 세션만 연다. 회화는 대화가 열려 있으면(진행 · 또는 완료이고 정리 전 — 목표 턴 뒤 '더 이야기하기') 회화 틀로, 닫혔으면
// 회화 수업 목록으로(결과 쪽 없음 — 마무리 세 장). 그 밖 끝난 세션은 결과(/result/<id>)로, 닫힌 세션은 그 영역 수업 목록으로.
// 그 프로필에서 찾지 못한 세션(없는 id · 꼴이 틀린 id · 다른 프로필의 세션)은 없는 주소 판(notFound — UI · UX 묶음 0-나 · spec 설계 4
// N-16 · 8절 '앱 오류' 행 R-52, 전에는 홈으로 보냈다). 갈 곳은 순수 함수 sessionDestinationOf 가 고르고 이 쪽은 notFound · redirect 만 한다.
// 회화는 선생님 그림 층 보관 조각(세션 id 키)으로 감싼다 — 판(version)이 바뀌어 회화 틀을 새로 그려도 3D 그림 층은 세션에 하나다(선생님
// 화면 plan 값 14 · 위험 3). 읽기 · 쓰기 · 말하기 세션은 감싸지 않는다(3D 코드를 받지 않음).
// 회화는 새 꼴 카드 세션만 연다(회화 plan 정한 것 1 · 2 — 묶음 12 가 옛 갈래를 지움): 화면 자료(loadTalkLessonView)와 틀(TalkLessonFrame).
// 옛 꼴 카드 세션은 자료 읽기가 끝맺음 없이 중단으로 닫고 undefined 를 돌려주어 갈 곳(수업 목록)으로 간다. 자료 읽기가 던지면(DB · 시드 결함)
// 오류 이름을 남기고 오류 쪽으로 간다(묶음 11 재검토 N-5 — 소리 없이 삼키지 않는다).
// AI 음성(읽어 주기 AI 음성 plan 접점 사 · 어긋남 10, 묶음 마): 회화 틀에 세션 쪽 AI 음성 자료(server/tts/config loadTalkTtsView)를 따로 넘긴다.
// tts.mode off 이면 null 이라 틀이 고치기 전과 같다. 키가 없으면 자료 읽기처럼 오류 이름을 남기고 던진다.
// AI 읽기 수업(진행 중이거나 끝낸 것)은 그 수업의 화면을 연다. 고정 수업을 여는 길에 질의가 늘지 않게, 고정 수업이 아닌 것을 안 뒤에 가른다.
import { notFound, redirect } from "next/navigation";
import { after, connection } from "next/server";
import { TalkLessonFrame } from "@/components/conversation/talk-frame";
import { TeacherLayerHost } from "@/components/teacher/teacher-layer";
import {
  type Destination,
  sessionDestinationOf,
} from "@/core/session/destination";
import type { LessonVoice } from "@/core/tts/choice";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import {
  loadTalkLessonView,
  readTalkSessionArea,
  type TalkLessonView,
} from "@/server/conversation";
import { readScreenChild } from "@/server/profile";
import { loadSessionView, readSessionPlace } from "@/server/session";
import {
  loadSessionTtsView,
  loadTalkTtsView,
  type TalkTtsView,
} from "@/server/tts/config";
import { probeTtsIfDue } from "@/server/tts/probe";
import { readTutorFrame } from "@/server/tutor/settings";
import { SessionFrame } from "./session-frame";
import { TutorLessonFrame } from "./tutor-lesson-frame";

export default async function SessionPage(props: PageProps<"/session/[id]">) {
  // 관문(proxy)에만 기대지 않고 DB 를 읽기 전에 접근 쿠키를 확인한다(13절 C247 보완 1)
  await requireAccess();
  const { id } = await props.params;
  await connection();
  const child = await readScreenChild();
  if (!child) redirect("/first-run");
  const area = await readTalkSessionArea({ sessionId: id });
  if (area?.area === "talk") {
    // 회화 자료와 AI 음성 자료를 나란히 읽는다(off 에서도 DB 왕복이 늘지 않게 — 검토 rev-ma M-7)
    const [talk, tts] = await Promise.all([
      area.open ? talkViewOf(id) : Promise.resolve(undefined),
      talkTtsOf(area.voice),
    ]);
    if (!talk) go(sessionDestinationOf(id, { area: "talk", completed: false }));
    // 목소리가 쉬는 중이면 홈에 가지 않아도 풀리게 한다(8절 '확인 호출', 13절 C363)
    if (tts?.resting) after(() => probeTtsIfDue());
    return (
      <TeacherLayerHost
        key={id}
        teacher={talk.teacher}
        settings={talk.teacherSettings}
      >
        <TalkLessonFrame key={talk.version} view={talk} tts={tts} />
      </TeacherLayerHost>
    );
  }
  const view = await loadSessionView({ sessionId: id }, { now });
  if (!view) {
    const place = await readSessionPlace({ sessionId: id });
    if (place?.isTutorOpen)
      return (
        <TutorLessonFrame
          key={id}
          sessionId={id}
          listHref={`/${place.area}/lessons`}
          {...(await readTutorFrame())}
        />
      );
    go(sessionDestinationOf(id, place));
  }
  // 4단계부터 말하기 · 쓰기의 선생님 소리도 회화의 길로(13절 C378 (2)). 걸지 않는 수업이면 null 이라 틀이 고치기 전과 같다
  const tts = await loadSessionTtsView({
    area: view.area,
    level: view.level,
    profileId: child.id,
  });
  if (tts?.resting) after(() => probeTtsIfDue());
  return <SessionFrame view={view} child={child} tts={tts} />;
}

/**
 * 열린 회화 세션의 자료(새 꼴 카드 — 옛 꼴 카드 세션은 자료 읽기가 닫고 undefined). 그 사이 닫혔으면 undefined 로 갈 곳에 간다. 자료 읽기가
 * 던지면 오류 이름만 남기고 다시 던져 오류 쪽으로 간다(묶음 11 재검토 N-5 — 아이 글은 남기지 않는다).
 */
async function talkViewOf(
  sessionId: string,
): Promise<TalkLessonView | undefined> {
  try {
    return await loadTalkLessonView({ sessionId }, { now });
  } catch (error) {
    console.error(
      `회화 화면 자료 읽기 실패(${error instanceof Error ? error.name : "Error"})`,
    );
    throw error;
  }
}

/** 회화 틀의 AI 음성 자료(tts.mode off 이면 null). 던지면 오류 이름만 남기고 다시 던진다(글은 남기지 않는다). */
async function talkTtsOf(
  voice: LessonVoice | null,
): Promise<TalkTtsView | null> {
  try {
    return await loadTalkTtsView({ voice });
  } catch (error) {
    console.error(
      `회화 AI 음성 자료 읽기 실패(${error instanceof Error ? error.name : "Error"})`,
    );
    throw error;
  }
}

/** 갈 곳대로: 없는 주소 판 또는 그 주소로(둘 다 던져 끝난다). */
function go(destination: Destination): never {
  if (destination.kind === "missing") notFound();
  redirect(destination.to);
}
