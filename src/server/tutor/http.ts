import "server-only";

// AI 읽기 수업의 끝점 넷이 함께 쓰는 요청과 응답의 꼴(6.1 'AI 읽기 수업의 호출' (3) · (4)). 쿠키 확인은 끝점의 첫 문장이 하고,
// 여기에서는 같은 출처 · 본문의 크기와 꼴 · 지금 아이를 본 뒤 일을 맡긴다. 오류는 이름만 남긴다(아이 글 없음).
import { z } from "zod";
import type {
  TutorLine,
  TutorMoved,
  TutorOpen,
  TutorPulse,
  TutorRefused,
} from "@/core/tutor/reading/contract";
import { Refused } from "@/core/tutor/reading/shape";
import { isSameOrigin } from "@/server/access/guard";
import { dbErrorTag } from "@/server/db/safe-error";
import { readTutorChild } from "./child";
import {
  missing,
  type TutorAt,
  type TutorDeps,
  type TutorRefusal,
} from "./lesson";
import { moveTutor, openTutor, peekTutor, pulseTutor } from "./state";
import { acceptTurn, runRound } from "./turn";

/** 요청 본문 글자 수의 상한(기술 값 — 뜻을 편 기록까지 실은 입력보다 넉넉히). */
const BODY_MAX_CHARS = 64 * 1024;
const NO_CONTENT = 204;
const FORBIDDEN = 403;
const TOO_LARGE = 413;
const SERVER_ERROR = 500;
const STATUS_OF: Record<TutorRefused["code"], number> = {
  behind: 409,
  bad: 400,
  closed: 409,
  version: 409,
  missing: 404,
};
const NO_STORE = { "cache-control": "no-store" };

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: NO_STORE });
const refusedWith = ({ body }: TutorRefusal, status = STATUS_OF[body.code]) =>
  json(body, status);
const bad = (whyKo: string): TutorRefusal => ({
  type: "refused",
  body: { code: "bad", whyKo },
});

/**
 * 끝점 넷이 모두 이것을 지난다. 속에서 던진 오류를 내보내지 않고 이름만 남긴 뒤 500 을 준다. drizzle 의 질의 오류는 글에 매개변수(아이가 쓴 글 ·
 * 이름 · 수업의 상태)를 싣고, Next 는 던져진 오류를 그대로 로그에 찍는다.
 * code 가 null 인 답을 화면은 '서버 안의 오류'로 알고, 넣은 것을 그대로 둔 채 다시 할 수 있게 한다(components/tutor/tutor-http.ts).
 */
async function guarded<T>(
  what: string,
  run: () => Promise<T>,
): Promise<T | Response> {
  try {
    return await run();
  } catch (error) {
    console.error(`읽기 수업 끝점 실패(${what} · ${dbErrorTag(error)})`);
    return json({ code: null }, SERVER_ERROR);
  }
}

/** 같은 출처의 읽기인가. 브라우저는 같은 출처의 GET 에 Origin 을 싣지 않으므로, 실려 오면 견주고 없으면 Sec-Fetch-Site 를 본다. */
function isSameOriginRead(request: Request): boolean {
  if (request.headers.get("origin") !== null) return isSameOrigin(request);
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

/** 길의 세션과 지금 아이. 꼴이 어긋난 id 와 아이가 없는 집은 없는 수업과 같다. */
async function whereOf(
  deps: TutorDeps,
  sessionId: string,
): Promise<TutorAt | null> {
  if (!z.uuid().safeParse(sessionId).success) return null;
  const child = await readTutorChild(deps.db, deps.family);
  return child ? { child, sessionId } : null;
}

/** 본문을 읽어 엔진의 규격으로 푼다. 받지 않을 요청이면 그 답을 돌려준다. */
async function bodyOf<T>(
  request: Request,
  read: (body: unknown) => T,
): Promise<{ body: T } | Response> {
  if (!isSameOrigin(request))
    return refusedWith(bad("다른 곳에서 온 요청이다"), FORBIDDEN);
  const tooLarge = () => refusedWith(bad("본문이 너무 크다"), TOO_LARGE);
  if (Number(request.headers.get("content-length")) > BODY_MAX_CHARS)
    return tooLarge();
  const text = await request.text();
  if (text.length > BODY_MAX_CHARS) return tooLarge();
  try {
    return { body: read(JSON.parse(text)) };
  } catch (error) {
    if (error instanceof Refused)
      return refusedWith(bad(error.whyKo), STATUS_OF[error.code]);
    if (error instanceof SyntaxError)
      return refusedWith(bad("본문을 읽을 수 없다"));
    throw error;
  }
}

async function open(
  request: Request,
  sessionId: string,
  deps: TutorDeps,
): Promise<Response> {
  if (!isSameOriginRead(request))
    return refusedWith(bad("다른 곳에서 온 요청이다"), FORBIDDEN);
  const where = await whereOf(deps, sessionId);
  if (!where) return refusedWith(missing());
  const asked = new URL(request.url).searchParams;
  if (asked.get("pulse") === "1") {
    const read = await pulseTutor(deps, where);
    if (read.type === "refused") return refusedWith(read);
    const { phase, round } = read;
    return json({ phase, round } satisfies TutorPulse);
  }
  const read = await openTutor(deps, where, {
    isEntering: asked.get("enter") === "1",
  });
  if (read.type === "refused") return refusedWith(read);
  const { fixed, view, isResting } = read;
  return json({ fixed, view, isResting } satisfies TutorOpen);
}

type Turned = { response: Response; done: Promise<void> | null };
async function turn(
  request: Request,
  sessionId: string,
  deps: TutorDeps,
): Promise<Turned> {
  const receivedMs = deps.now().getTime();
  const only = (response: Response) => ({ response, done: null });
  const read = await bodyOf(request, deps.kit.engine.readTurn);
  if (read instanceof Response) return only(read);
  const where = await whereOf(deps, sessionId);
  if (!where) return only(refusedWith(missing()));
  const accepted = await acceptTurn(deps, where, read.body);
  if (accepted.type === "refused") return only(refusedWith(accepted));

  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  let isOpen = true;
  // 브라우저가 끊으면 쓰기가 실패한다. 삼키고, 응답을 받아 저장하는 데까지 간다
  const write = (line: TutorLine) => {
    if (!isOpen) return;
    writer.write(encoder.encode(`${JSON.stringify(line)}\n`)).catch(() => {
      isOpen = false;
    });
  };
  write({ t: "view", view: accepted.view });
  const done = (
    accepted.type === "seen"
      ? Promise.resolve()
      : runRound(deps, where, { ...accepted.round, receivedMs }, write)
  )
    .catch((error: unknown) => {
      console.error(`읽기 수업 끝점 실패(응답 · ${dbErrorTag(error)})`);
      write({ t: "error", view: null, isResting: false });
    })
    .finally(() => {
      isOpen = false;
      writer.close().catch(() => {
        // 이미 닫힘 · 끊김
      });
    });
  return {
    response: new Response(readable, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        ...NO_STORE,
      },
    }),
    done,
  };
}

async function move(
  request: Request,
  sessionId: string,
  deps: TutorDeps,
): Promise<Response> {
  const read = await bodyOf(request, deps.kit.engine.readMove);
  if (read instanceof Response) return read;
  const where = await whereOf(deps, sessionId);
  if (!where) return refusedWith(missing());
  const moved = await moveTutor(deps, where, read.body);
  return moved.type === "refused"
    ? refusedWith(moved)
    : json({ view: moved.view } satisfies TutorMoved);
}

async function peek(
  request: Request,
  sessionId: string,
  deps: TutorDeps,
): Promise<Response> {
  const read = await bodyOf(request, deps.kit.engine.readPeeks);
  if (read instanceof Response) return read;
  const where = await whereOf(deps, sessionId);
  if (!where) return refusedWith(missing());
  const noted = await peekTutor(deps, where, read.body);
  return noted.type === "refused"
    ? refusedWith(noted)
    : new Response(null, { status: NO_CONTENT, headers: NO_STORE });
}

type Answer<T> = (
  request: Request,
  sessionId: string,
  deps: TutorDeps,
) => Promise<T>;
/** GET. pulse=1 이면 신호만, enter=1 이면 수업 화면을 새로 여는 요청이다. */
export const answerOpen: Answer<Response> = (...asked) =>
  guarded("상태", () => open(...asked));
/**
 * POST turn. 받지 않은 입력에는 보통의 답을, 받은 입력에는 줄마다 JSON 하나씩(NDJSON) 흘려보낸다.
 * done 은 응답이 끊겨도 저장까지 가는 약속이다. 끝점이 after 에 넘긴다.
 */
export const answerTurn: Answer<Turned> = async (...asked) => {
  const got = await guarded("차례", () => turn(...asked));
  return got instanceof Response ? { response: got, done: null } : got;
};
/** POST move. */
export const answerMove: Answer<Response> = (...asked) =>
  guarded("단추", () => move(...asked));
/** POST peek. */
export const answerPeek: Answer<Response> = (...asked) =>
  guarded("뜻 열람", () => peek(...asked));
