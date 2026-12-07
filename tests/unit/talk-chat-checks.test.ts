// 회화 수업 다듬기의 확인 셋 도구(13절 C258 · intent 2026-12-07-회화-수업-다듬기 spec FR-13 · 설계 4, plan 묶음 E · 접점 아 · AC-29m).
// 도구의 DB 없는 몫을 본다: 아이 행 → 말한 차례 · 도움 없이 · 바로 다음 · 이어진 길이 · 침묵 묶음과 다시 참여 · 듣지 못한 듣기 · 끝난 길,
// DB 행 → 셈 입력, 출력 줄(수만 · 세션 id 앞 여덟 자), 끝난 길 분포, 인자, 고정 표본에 글 칸 · id 가 없음.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ChatChecks,
  ChatChecksFixtureSchema,
  type ChatChecksInput,
  chatChecksInputOfRecords,
  chatChecksLineOf,
  chatChecksOf,
  chatEndingTallyOf,
  parseChecksArgs,
} from "../../scripts/talk-chat-checks";

const FIXTURE_DIR = join(process.cwd(), "tests/fixtures/talk-chat-checks");
const rawOf = (name: string) => readFileSync(join(FIXTURE_DIR, name), "utf8");
const lessonsOf = (name: string) =>
  ChatChecksFixtureSchema.parse(JSON.parse(rawOf(name))).lessons;

const row = (
  turnNo: number,
  inputMode: ChatChecksInput["rows"][number]["inputMode"],
  extra: Partial<ChatChecksInput["rows"][number]> = {},
): ChatChecksInput["rows"][number] => ({
  turnNo,
  inputMode,
  nospeech: false,
  hintKind: null,
  koHelpBefore: false,
  listens: [],
  ...extra,
});
const inputOf = (
  rows: ChatChecksInput["rows"],
  extra: Partial<ChatChecksInput> = {},
): ChatChecksInput => ({
  rows,
  koListens: [],
  status: "completed",
  closingReason: null,
  ...extra,
});

describe("확인 셋 — 12-06 수업 고정 표본(AC-29m)", () => {
  it("AC-29m 12-06 수업 기록에서 말할 차례 17 · 말한 차례 7(도움 없이 5) · 바로 다음 3 · 가장 긴 길이 3 · 침묵 묶음 5 가운데 다시 참여 4(다시 말함 4) · 조용함 10 · 참여 완료(suggestion)를 낸다", () => {
    const [lesson] = lessonsOf("lesson-1206.json");
    expect(lesson).toBeDefined();
    const checks = chatChecksOf(lesson?.input as ChatChecksInput);
    expect(checks).toMatchObject({
      turns: 17,
      spoke: 7,
      spokeUnaided: 5,
      spokeRightAfter: 3,
      longestRun: 3,
      quietEpisodes: 5,
      rejoined: 4,
      respoke: 4,
      quiet: 10,
      dontKnow: 0,
      nospeech: 0,
      ending: { status: "completed", closingReason: "suggestion" },
    });
  });

  it("AC-29m 듣지 못한 듣기는 아이 행과 한국어 문답 행을 함께 센다(12-06 은 한국어 문답의 deaf 둘)", () => {
    const [lesson] = lessonsOf("lesson-1206.json");
    const checks = chatChecksOf(lesson?.input as ChatChecksInput);
    expect(checks.missedListens).toBe(2);
    expect(checks.missedByKind).toEqual({ deaf: 2 });
  });
});

describe("확인 셋 — 지어낸 표본(AC-29m)", () => {
  it("AC-29m 모름 단추 · 눌렀으나 듣지 못함 행은 이어진 길이를 끊지도 세지도 않고, 침묵 묶음 뒤에 오면 다시 참여이지만 다시 말함은 아니다", () => {
    const lessons = lessonsOf("mixed.json");
    const checks = chatChecksOf(lessons[0]?.input as ChatChecksInput);
    expect(checks).toEqual({
      turns: 13,
      spoke: 5,
      spokeUnaided: 3,
      spokeRightAfter: 4,
      longestRun: 3,
      quietEpisodes: 3,
      rejoined: 3,
      respoke: 1,
      quiet: 4,
      dontKnow: 2,
      nospeech: 2,
      missedListens: 4,
      missedByKind: {
        "no-result": 1,
        stalled: 1,
        deaf: 1,
        "error:network": 1,
      },
      ending: { status: "in_progress", closingReason: null },
    } satisfies ChatChecks);
  });

  it("AC-29m 말 없이 중단된 수업은 말한 차례 0 · 침묵 묶음 1 · 다시 참여 0 · 끝난 길 중단", () => {
    const lessons = lessonsOf("mixed.json");
    const checks = chatChecksOf(lessons[1]?.input as ChatChecksInput);
    expect(checks).toMatchObject({
      turns: 3,
      spoke: 0,
      spokeUnaided: 0,
      spokeRightAfter: 0,
      longestRun: 0,
      quietEpisodes: 1,
      rejoined: 0,
      respoke: 0,
      quiet: 3,
      missedListens: 1,
      ending: { status: "aborted", closingReason: null },
    });
  });
});

describe("확인 셋 — 셈 정의의 경계(AC-29m)", () => {
  it("AC-29m 수업 첫 아이 행이 말이면 선생님 말 바로 다음에 말한 차례로 센다", () => {
    const checks = chatChecksOf(inputOf([row(1, "speech")]));
    expect(checks.spokeRightAfter).toBe(1);
    expect(checks.longestRun).toBe(1);
  });

  it("AC-29m 힌트 종류 none 은 힌트 없음과 같고, 그 차례 한국어 도움이 있으면 도움 없이에 들지 않는다", () => {
    const checks = chatChecksOf(
      inputOf([
        row(1, "speech", { hintKind: "none" }),
        row(2, "speech", { hintKind: "meaning_only" }),
        row(3, "speech", { koHelpBefore: true }),
        row(4, "speech"),
      ]),
    );
    expect(checks.spoke).toBe(4);
    expect(checks.spokeUnaided).toBe(2);
  });

  it("AC-29m 입력 방식이 빈 아이 행은 말도 조용함도 아니어서 길이를 끊지도 세지도 않는다", () => {
    const checks = chatChecksOf(
      inputOf([row(1, "speech"), row(2, null), row(3, "speech")]),
    );
    expect(checks).toMatchObject({
      turns: 3,
      spoke: 2,
      longestRun: 2,
      spokeRightAfter: 2,
      quietEpisodes: 0,
    });
  });

  it("AC-29m 침묵 묶음 바로 뒤의 입력 방식이 빈 아이 행은 다시 참여로 세지 않고, 그 뒤의 말이 다시 참여다", () => {
    const checks = chatChecksOf(
      inputOf([row(1, "quiet"), row(2, null), row(3, "speech")]),
    );
    expect(checks).toMatchObject({
      turns: 3,
      quietEpisodes: 1,
      rejoined: 1,
      respoke: 1,
      spokeRightAfter: 0,
    });
    expect(
      chatChecksOf(inputOf([row(1, "quiet"), row(2, null)])),
    ).toMatchObject({ quietEpisodes: 1, rejoined: 0, respoke: 0 });
  });

  it("AC-29m 사이에 모름 단추가 낀 조용함 둘은 침묵 묶음 둘이다", () => {
    const checks = chatChecksOf(
      inputOf([row(1, "quiet"), row(2, "dont_know"), row(3, "quiet")]),
    );
    expect(checks).toMatchObject({
      quietEpisodes: 2,
      rejoined: 1,
      respoke: 0,
      dontKnow: 1,
    });
  });

  it("AC-29m 아이 행이 없으면 모든 수가 0 이고 끝난 길만 낸다", () => {
    const checks = chatChecksOf(
      inputOf([], { status: "in_progress", closingReason: null }),
    );
    expect(checks).toMatchObject({
      turns: 0,
      spoke: 0,
      longestRun: 0,
      quietEpisodes: 0,
      missedListens: 0,
      missedByKind: {},
      ending: { status: "in_progress", closingReason: null },
    });
  });
});

describe("확인 셋 — DB 행 → 셈 입력(AC-29m 도구 몫)", () => {
  it("AC-29m '모름' 행의 듣기 요약 출처가 nospeech 면 눌렀으나 듣지 못함, 듣기 결과 종류와 한국어 도움 차례를 행마다 옮긴다", () => {
    const input = chatChecksInputOfRecords({
      childRows: [
        {
          turnNo: 1,
          inputMode: "speech",
          hintKind: "none",
          clientListen: { mf: 0, listens: [{ o: "result", d: 900 }] },
        },
        {
          turnNo: 2,
          inputMode: "dont_know",
          hintKind: null,
          clientListen: { src: "nospeech", listens: [{ o: "no-result" }] },
        },
        {
          turnNo: 3,
          inputMode: "dont_know",
          hintKind: null,
          clientListen: { src: "button" },
        },
        { turnNo: 4, inputMode: "quiet", hintKind: null, clientListen: null },
        {
          turnNo: 5,
          inputMode: "speech",
          hintKind: "english",
          clientListen: { listens: "깨진 값" },
        },
      ],
      koRows: [
        {
          turnNo: 5,
          clientListen: { listens: [{ o: "deaf" }, { o: "result" }] },
        },
        { turnNo: 5, clientListen: null },
      ],
      status: "completed",
      closingReason: "floor",
    });
    expect(input).toEqual({
      rows: [
        {
          turnNo: 1,
          inputMode: "speech",
          nospeech: false,
          hintKind: "none",
          koHelpBefore: false,
          listens: ["result"],
        },
        {
          turnNo: 2,
          inputMode: "dont_know",
          nospeech: true,
          hintKind: null,
          koHelpBefore: false,
          listens: ["no-result"],
        },
        {
          turnNo: 3,
          inputMode: "dont_know",
          nospeech: false,
          hintKind: null,
          koHelpBefore: false,
          listens: [],
        },
        {
          turnNo: 4,
          inputMode: "quiet",
          nospeech: false,
          hintKind: null,
          koHelpBefore: false,
          listens: [],
        },
        {
          turnNo: 5,
          inputMode: "speech",
          nospeech: false,
          hintKind: "english",
          koHelpBefore: true,
          listens: [],
        },
      ],
      koListens: ["deaf", "result"],
      status: "completed",
      closingReason: "floor",
    } satisfies ChatChecksInput);
  });

  it("AC-29m 말 입력 행의 출처 칸은 nospeech 로 읽지 않는다(모름 행만)", () => {
    const input = chatChecksInputOfRecords({
      childRows: [
        {
          turnNo: 1,
          inputMode: "speech",
          hintKind: null,
          clientListen: { src: "nospeech" },
        },
      ],
      koRows: [],
      status: "completed",
      closingReason: null,
    });
    expect(input.rows[0]?.nospeech).toBe(false);
  });
});

describe("확인 셋 — 출력과 분포(AC-29m 도구 몫)", () => {
  it("AC-29m 출력 줄은 세션 id 앞 여덟 자와 수만 담는다", () => {
    const [lesson] = lessonsOf("lesson-1206.json");
    const checks = chatChecksOf(lesson?.input as ChatChecksInput);
    const line = chatChecksLineOf(
      {
        sessionId: "1a2b3c4d-0000-4000-8000-000000000000",
        level: 3,
        unit: 1,
      },
      checks,
    );
    expect(line).toContain("수업 1a2b3c4d ");
    expect(line).not.toContain("1a2b3c4d-");
    expect(line).toContain("말할 차례 17");
    expect(line).toContain("말한 차례 7(도움 없이 5)");
    expect(line).toContain("선생님 말 바로 다음에 말함 3");
    expect(line).toContain("가장 길게 이어진 말 3");
    expect(line).toContain("침묵 묶음 5 가운데 다시 참여 4(다시 말함 4)");
    expect(line).toContain("조용함 차례 10");
    expect(line).toContain("듣지 못한 듣기 2(deaf 2)");
    expect(line).toContain("끝난 길 completed(suggestion)");
  });

  it("AC-29m 끝맺음 기록이 없으면 끝난 길에 그렇다고 적는다", () => {
    const checks = chatChecksOf(
      inputOf([], { status: "aborted", closingReason: null }),
    );
    const line = chatChecksLineOf(
      { sessionId: "abcdef12-3456", level: 2, unit: 5 },
      checks,
    );
    expect(line).toContain("끝난 길 aborted(끝맺음 기록 없음)");
  });

  it("AC-29m 끝난 길 분포는 상태와 까닭의 짝마다 수업 수를 센다", () => {
    const all = [
      ...lessonsOf("lesson-1206.json"),
      ...lessonsOf("mixed.json"),
    ].map((l) => chatChecksOf(l.input));
    all.push(
      chatChecksOf(
        inputOf([], { status: "completed", closingReason: "suggestion" }),
      ),
    );
    expect(chatEndingTallyOf(all)).toEqual([
      { status: "completed", closingReason: "suggestion", lessons: 2 },
      { status: "in_progress", closingReason: null, lessons: 1 },
      { status: "aborted", closingReason: null, lessons: 1 },
    ]);
  });
});

describe("확인 셋 — 인자(AC-29m 도구 몫)", () => {
  it("AC-29m --db 와 --since · --session(여럿)을 읽는다", () => {
    expect(
      parseChecksArgs([
        "--db",
        "--since",
        "2026-12-06",
        "--session",
        "1a2b3c4d",
        "--session",
        "0a1b2c3d",
      ]),
    ).toEqual({
      ok: true,
      args: {
        source: "db",
        fixture: null,
        dbEnv: "DATABASE_URL",
        since: "2026-12-06",
        sessions: ["1a2b3c4d", "0a1b2c3d"],
      },
    });
  });

  it("AC-29m 고정 표본 파일을 DB 대신 읽을 수 있다(--fixture)", () => {
    const parsed = parseChecksArgs(["--fixture", "tests/fixtures/x.json"]);
    expect(parsed).toMatchObject({
      ok: true,
      args: { source: "fixture", fixture: "tests/fixtures/x.json" },
    });
  });

  it("AC-29m 읽을 곳이 없거나 둘이면 · 날짜 꼴이 틀리면 · 세션 앞부분이 id 글자가 아니면 · 모르는 인자면 거부한다", () => {
    expect(parseChecksArgs([]).ok).toBe(false);
    expect(parseChecksArgs(["--db", "--fixture", "a.json"]).ok).toBe(false);
    expect(parseChecksArgs(["--db", "--since", "12-06"]).ok).toBe(false);
    expect(parseChecksArgs(["--db", "--session", "이름"]).ok).toBe(false);
    expect(parseChecksArgs(["--db", "--since"]).ok).toBe(false);
    expect(parseChecksArgs(["--db", "--out", "x"]).ok).toBe(false);
  });
});

describe("확인 셋 — 고정 표본에는 구조만(AC-29m)", () => {
  it("AC-29m 표본 파일에 글 칸 · 세션 id · 프로필 id 가 없고 아이 행 칸은 정한 여섯뿐이다", () => {
    for (const name of ["lesson-1206.json", "mixed.json"]) {
      const raw = rawOf(name);
      expect(raw).not.toMatch(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      );
      expect(raw).not.toMatch(
        /"(text|heard|question|sessionId|profileId|name)"\s*:/,
      );
      for (const lesson of lessonsOf(name))
        for (const r of lesson.input.rows)
          expect(Object.keys(r).sort()).toEqual([
            "hintKind",
            "inputMode",
            "koHelpBefore",
            "listens",
            "nospeech",
            "turnNo",
          ]);
    }
  });

  it("AC-29m 12-06 표본의 아이 행은 17 이고 차례 번호가 커지는 차례다", () => {
    const [lesson] = lessonsOf("lesson-1206.json");
    const turns = lesson?.input.rows.map((r) => r.turnNo) ?? [];
    expect(turns).toHaveLength(17);
    expect([...turns].sort((a, b) => a - b)).toEqual(turns);
  });
});
