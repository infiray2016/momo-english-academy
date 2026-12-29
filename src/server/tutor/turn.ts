import "server-only";

// 한 차례(읽기 수업을 앱으로 spec 물음 2 '한 차례가 지나는 길'): 첫째 거래가 입력을 받고, 잠금 없이 선생님을 부르고, 둘째 거래가 상태를 다시 읽어
// 응답을 옮긴다. 첫째 거래에서 읽은 상태를 둘째 거래가 덮어쓰지 않는다. 부르는 동안 취소 · 끝내기 · 뜻 열람이 들어왔을 수 있다.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { fillName, fillNameDeep, type Masker } from "@/core/ai/mask";
import type { SlimView, TutorLine } from "@/core/tutor/reading/contract";
import {
  type ReceivedAct,
  type ReceivedTurn,
  Refused,
  type TutorRequest,
  type TutorSource,
  type TutorState,
} from "@/core/tutor/reading/shape";
import { tutorLessons, tutorTurns } from "@/db/schema/learning";
import type { Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { aiRestingToday } from "@/server/session/ai-gate";
import { callTutor, type TutorCallAsk, type TutorCallResult } from "./call";
import { readTutorMasker } from "./child";
import {
  closed,
  type Held,
  recapOf,
  saveNow,
  settleSession,
  type TutorAt,
  type TutorDeps,
  type TutorRefusal,
  viewOf,
  withTutorLesson,
} from "./lesson";
import { insertTutorTurn } from "./lesson-row";
import type { TutorSpeed } from "./settings";

/**
 * 아이가 쓴 글에서 이름 · 전화번호 · 주소를 가린다. 고른 답과 만든 문장은 앱이 준 낱말이라 그대로 둔다.
 * 선생님이 내어 준 말을 누른 것도 그대로 넘긴다. 엔진이 화면에 보인 글과 견준 뒤 저장된 글({NAME} 그대로)로 되돌리고, 다르면 거절한다.
 */
function maskedAct(act: ReceivedAct, masker: Masker): ReceivedAct {
  const hide = (text: string) => masker(text).text;
  if (act.kind === "write") return { ...act, text: hide(act.text) };
  if (act.kind !== "talk" || act.isOffer) return act;
  return {
    ...act,
    text: hide(act.text),
    ...(act.cardKo === undefined ? {} : { cardKo: hide(act.cardKo) }),
  };
}

type Round = {
  token: string;
  request: TutorRequest;
  source: TutorSource;
  speed: TutorSpeed;
  level: number;
};
type Accepted =
  /** 이미 받은 시도다. 지금 화면만 준다. */
  | { type: "seen"; view: SlimView }
  | { type: "accepted"; view: SlimView; round: Round };

/** 이 시도 id 를 받은 적이 있는가. 다른 수업의 것이면 받지 않는다. */
async function isSeen(
  tx: Tx,
  sessionId: string,
  { lastAttemptId }: { lastAttemptId: string | null },
  attemptId: string,
): Promise<boolean> {
  if (lastAttemptId === attemptId) return true;
  const [had] = await tx
    .select({ sessionId: tutorTurns.sessionId })
    .from(tutorTurns)
    .where(eq(tutorTurns.clientAttemptId, attemptId));
  if (had && had.sessionId !== sessionId)
    throw new Refused("bad", "다른 수업에서 쓴 시도 id 다");
  return had !== undefined;
}

/** 첫째 거래. */
export async function acceptTurn(
  deps: TutorDeps,
  where: TutorAt,
  body: ReceivedTurn,
): Promise<Accepted | TutorRefusal> {
  const { engine } = deps.kit;
  const { sessionId, child } = where;
  const lessonId = body.kind === "act" ? body.act.lessonId : body.hold.lessonId;
  if (lessonId !== sessionId)
    return {
      type: "refused",
      body: { code: "bad", whyKo: "길의 수업과 다른 수업의 입력이다" },
    };
  const masker = await readTutorMasker(deps.db, child.id);
  return withTutorLesson<Accepted>(
    deps,
    where,
    async (held) => {
      const { tx, row, source, session, at } = held;
      if (await isSeen(tx, sessionId, row, body.attemptId))
        return { type: "seen", view: viewOf(deps, held, row) };
      const wanted = body.kind === "act" ? "child" : "stalled";
      if (row.phase !== wanted)
        throw new Refused("behind", `지금은 받을 수 없다(${row.phase})`);
      const state = row.state as TutorState;
      const receivedAt = at.getTime();
      const { request, ...now } =
        body.kind === "act"
          ? engine.act(source, state, maskedAct(body.act, masker), {
              receivedAt,
              fillName: (text) => fillName(text, child.callName),
            })
          : engine.retry(source, state, body.hold, receivedAt);
      const token = randomUUID();
      const saved = await saveNow(held, now, {
        token,
        attemptId: body.attemptId,
      });
      return {
        type: "accepted",
        view: viewOf(deps, held, saved),
        round: {
          token,
          request,
          source,
          speed: row.speed as TutorSpeed,
          level: session.level as number,
        },
      };
    },
    async ({ tx, row, ...shut }) =>
      (await isSeen(tx, sessionId, row, body.attemptId))
        ? { type: "seen", view: recapOf(shut, row) }
        : closed(),
  );
}

type Settled =
  | { type: "saved"; view: SlimView; isAnswered: boolean; issues: string[] }
  /** 취소했거나 끝났거나 다시 물어본 뒤에 온 응답이다. 수업에 쓰지 않는다. */
  | { type: "dropped" };

/** 이 부름의 응답을 아직 기다리는가. 닫힌 세션(중단 · 보관)에는 적용하지 않는다. */
const isWaiting = ({ row, session }: Held, token: string): boolean =>
  row.roundToken === token &&
  row.phase === "teacher" &&
  (session.status === "in_progress" ||
    (session.status === "completed" && row.baseDoneAt !== null));

/** 둘째 거래. result 가 null 이면 응답은 왔지만 저장하지 못한 것이다. */
async function settleTurn(
  deps: TutorDeps,
  where: TutorAt,
  { token }: Round,
  result: TutorCallResult | null,
): Promise<Settled> {
  const { engine } = deps.kit;
  const settled = await withTutorLesson<Settled>(
    deps,
    where,
    async (held) => {
      if (!isWaiting(held, token)) return { type: "dropped" };
      const { tx, row, source, at } = held;
      const state = row.state as TutorState;
      const endedAt = at.getTime();
      if (!result?.ok) {
        const saved = await saveNow(
          held,
          engine.stall(source, state, "failed", endedAt),
          null,
        );
        return {
          type: "saved",
          view: viewOf(deps, held, saved),
          isAnswered: false,
          issues: [],
        };
      }
      const next = engine.answered(source, state, result.text, endedAt);
      const saved = await saveNow(held, next, null);
      if (next.type === "answered") {
        await insertTutorTurn(tx, row, next.turn, {
          at,
          timing: result.timing,
        });
        if (next.isBaseDone && row.baseDoneAt === null) {
          await settleSession(held, "completed");
          await tx
            .update(tutorLessons)
            .set({ baseDoneAt: at })
            .where(eq(tutorLessons.sessionId, where.sessionId));
        }
      }
      return {
        type: "saved",
        view: viewOf(deps, held, saved),
        isAnswered: next.type === "answered",
        issues: next.type === "invalid" ? next.issues : [],
      };
    },
    () => ({ type: "dropped" }),
  );
  // 부르는 동안 수업이 사라졌거나 닫힌 것이다
  return settled.type === "refused" ? { type: "dropped" } : settled;
}

/**
 * 받은 차례의 선생님을 부르고 응답을 옮긴다. write 는 응답 줄을 흘려보낸다. 던지지 않는다.
 * 응답을 받은 뒤 저장에 실패하면 같은 응답으로 한 번 더 저장하고, 그래도 안 되면 '응답을 받지 못함'만 적는다. 어느 때에도 다시 부르지 않는다.
 * 버린 응답이면 마지막 줄 없이 끝난다. 화면은 마지막 줄 없이 끝난 응답을 끊긴 것으로 보고 상태를 다시 읽는다.
 */
export async function runRound(
  deps: TutorDeps,
  where: TutorAt,
  round: Round & Pick<TutorCallAsk, "receivedMs">,
  write: (line: TutorLine) => void,
): Promise<void> {
  const { db, kit } = deps;
  const { sessionId, child } = where;
  const ofLesson = eq(tutorLessons.sessionId, sessionId);
  let sent = 0;
  const result = await callTutor(deps, {
    profileId: child.id,
    sessionId,
    level: round.level,
    request: round.request,
    speed: round.speed,
    receivedMs: round.receivedMs,
    onText: (textSoFar) => {
      const say = kit.engine.linesOf(round.source, textSoFar);
      if (say.length <= sent) return;
      sent = say.length;
      write({ t: "say", say: fillNameDeep(say, child.callName) });
    },
    onAgain: () => {
      sent = 0;
      write({ t: "again" });
    },
    onSlowed: () =>
      quietly("속도", async () => {
        await db
          .update(tutorLessons)
          .set({ speed: "standard" satisfies TutorSpeed })
          .where(ofLesson);
      }),
    isWanted: async () => {
      let isStill = true;
      await quietly("부름 확인", async () => {
        const [row] = await db
          .select({ token: tutorLessons.roundToken })
          .from(tutorLessons)
          .where(ofLesson);
        isStill = row?.token === round.token;
      });
      return isStill;
    },
  }).catch((error: unknown): TutorCallResult => {
    console.error(`읽기 수업 부르기 실패(${dbErrorTag(error)})`);
    return { ok: false, why: "failed" };
  });

  // 저장이 실패하면 같은 응답으로 한 번 더, 그다음에는 받지 못한 것으로 적는다
  let settled: Settled | null = null;
  for (const given of [result, result, null]) {
    try {
      settled = await settleTurn(deps, where, round, given);
      break;
    } catch (error) {
      console.error(`읽기 수업의 차례 저장 실패(${dbErrorTag(error)})`);
    }
  }
  if (result.ok && settled?.type === "saved" && settled.issues.length > 0)
    await result.markInvalid(settled.issues);
  if (settled?.type === "dropped") return;
  if (settled?.isAnswered) {
    write({ t: "view", view: settled.view });
    return;
  }
  let isResting = false;
  await quietly("쉬는 중 확인", async () => {
    isResting = await aiRestingToday(
      { profileId: child.id, at: deps.now() },
      { db },
    );
  });
  write({ t: "error", view: settled?.view ?? null, isResting });
}

/** 곁의 일이 실패해도 받은 응답을 버리지 않는다. */
async function quietly(what: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    console.error(`읽기 수업의 ${what} 실패(${dbErrorTag(error)})`);
  }
}
