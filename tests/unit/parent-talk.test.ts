// '대화 기록' · '회화 선생님' 칸과 대화 전문의 그림 · 글(부모 화면 1차 묶음 마 — AC-16c · AC-P7 · AC-28q). DB 몫은 tests/integration/parent-talk 이다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TalksView } from "@/app/(parent)/parent/panels/talks";
import { TeacherSettingsView } from "@/app/(parent)/parent/panels/teacher";
import {
  EraseConfirm,
  EraseForm,
} from "@/app/(parent)/parent/records/talk/[sessionId]/erase-form";
import { TalkRecordView } from "@/app/(parent)/parent/records/talk/[sessionId]/page";
import type { TalkLogEntry } from "@/core/conversation/log";
import { eraseBlockText, TALK_TEXT } from "@/core/parent/text/talk";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { teacherViewOf } from "@/core/teacher/roster";
import type { TalkListItem, TalkRecord } from "@/server/parent/talk-log";
import type { TeacherSettings } from "@/server/parent/teacher";
import { rosterOf } from "@/server/teacher";

vi.mock("next/navigation", () => ({
  notFound: () => {},
  redirect: () => {},
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/server/actions/parent-talk", () => ({
  eraseParentTalk: async () => ({ ok: false, reason: "unavailable" }),
  changeParentTeacher: async () => ({ ok: false, reason: "unavailable" }),
  saveParentCallName: async () => ({ ok: false, reason: "unavailable" }),
}));

const html = renderToStaticMarkup;
const talk = (over: Partial<TalkListItem> = {}): TalkListItem => ({
  sessionId: "s1",
  title: "주말 이야기",
  kind: "regular",
  day: "2026-12-23",
  teacherName: "미나",
  summary: "사과를 좋아한다고 말함",
  ...over,
});

describe("대화 기록 칸", () => {
  it("줄마다 날짜 · 수업 · 선생님 · 기억한 것이 있고 전문의 주소로 간다", () => {
    const out = html(
      createElement(TalksView, { talks: { recent: [talk()], earlier: [] } }),
    );
    for (const text of ["12월 23일 (수)", "주말 이야기", "미나", "사과를"])
      expect(out).toContain(text);
    // 최근 기록 칸(panels/recent)이 잇는 주소와 같은 꼴이다
    expect(out).toContain('href="/parent/records/talk/s1"');
    expect(out).toContain('aria-label="12월 23일 (수) 주말 이야기 대화 보기"');
    expect(out).not.toContain("<details");
  });

  it("오래된 대화는 접어 두고 수를 적으며, 대화가 없으면 '기록 없음'이다", () => {
    const out = html(
      createElement(TalksView, {
        talks: {
          recent: [talk()],
          earlier: [talk({ sessionId: "s2" }), talk({ sessionId: "s3" })],
        },
      }),
    );
    expect(out).toContain("이전 대화 2개");
    expect(out).toContain("/parent/records/talk/s3");
    expect(
      html(createElement(TalksView, { talks: { recent: [], earlier: [] } })),
    ).toContain(TALK_TEXT.noRecord);
  });
});

const ENTRIES: TalkLogEntry[] = [
  {
    who: "teacher",
    key: "teacher:1",
    turnNo: 1,
    lines: [{ en: "Do you like apples?", ko: "사과 좋아해요?", app: false }],
  },
  {
    who: "ko",
    key: "ko:1:1",
    turnNo: 1,
    seq: 1,
    question: "좋아한다가 뭐예요?",
    sayKo: "이렇게 말해요.",
    shownEn: "I like apples.",
    shownKo: "나는 사과를 좋아해요.",
  },
  {
    who: "child",
    key: "child:1",
    turnNo: 1,
    said: { kind: "speech", text: "I like apples" },
  },
  { who: "child", key: "child:2", turnNo: 2, said: { kind: "dont_know" } },
  { who: "child", key: "child:3", turnNo: 3, said: { kind: "not_heard" } },
];
const record = (over: Partial<TalkRecord> = {}): TalkRecord => ({
  activity: {
    sessionId: "s1",
    area: "talk",
    kind: "regular",
    status: "completed",
    day: "2026-12-23",
    minutes: 14,
    minutesByHour: [],
    spoken: 22,
    result: null,
    title: "주말 이야기",
  } as unknown as TalkRecord["activity"],
  teacherName: "리오",
  summary: "사과를 좋아한다고 말함",
  entries: ENTRIES,
  erased: false,
  eraseBlock: null,
  ...over,
});
const recordHtml = (over: Partial<TalkRecord> = {}) =>
  html(createElement(TalkRecordView, { record: record(over) }));

describe("대화 하나", () => {
  it("AC-16c 전문에 그 대화의 선생님 이름 · 뜻 · 한국어 문답이 있고 '선생님이 기억한 것'이 있다", () => {
    const out = recordHtml();
    for (const text of [
      "리오",
      TALK_TEXT.child,
      "Do you like apples?",
      "사과 좋아해요?",
      "좋아한다가 뭐예요?",
      "이렇게 말해요.",
      "I like apples.",
      "나는 사과를 좋아해요.",
      TALK_TEXT.notHeard,
      TALK_TEXT.memory,
      "사과를 좋아한다고 말함",
    ])
      expect(out).toContain(text);
    expect(out).toContain(TALK_TEXT.erase);
  });

  it("AC-16c 첫 그림에는 지우는 단추가 없고, 읽는 자리에 지워지는 것 · 남는 것 · 되돌릴 수 없다는 글이 먼저 있다", () => {
    const first = html(createElement(EraseForm, { sessionId: "s1" }));
    expect(first).toContain(TALK_TEXT.erase);
    expect(first).not.toContain(`>${TALK_TEXT.eraseSubmit}<`);
    const confirm = html(
      createElement(EraseConfirm, {
        pending: false,
        onSubmit: () => {},
        onCancel: () => {},
      }),
    );
    const at = [
      TALK_TEXT.eraseWarn,
      TALK_TEXT.eraseGone,
      TALK_TEXT.eraseKept,
      `>${TALK_TEXT.cancel}<`,
      `>${TALK_TEXT.eraseSubmit}<`,
    ].map((text) => confirm.indexOf(text));
    expect(at[0]).toBeGreaterThan(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("AC-16c 진행 중이거나 정리 중인 대화에는 지우기 단추 대신 까닭이 있고, 지운 대화는 '삭제된 기록'만 있다", () => {
    for (const eraseBlock of ["open", "closing"] as const) {
      const out = recordHtml({ eraseBlock });
      expect(out).toContain(eraseBlockText(eraseBlock));
      expect(out).not.toContain(TALK_TEXT.erase);
    }
    const erased = recordHtml({ erased: true, entries: [], summary: null });
    expect(erased).toContain(TALK_TEXT.erased);
    expect(erased).not.toContain(TALK_TEXT.erase);
    expect(erased).not.toContain(TALK_TEXT.memory);
  });
});

describe("회화 선생님 칸", () => {
  const settings = (over: Partial<TeacherSettings> = {}): TeacherSettings => ({
    teachers: rosterOf().map(teacherViewOf),
    currentKey: "mina",
    englishName: "Momo",
    nickname: null,
    voiceNotice: false,
    ...over,
  });
  const teacherHtml = (over: Partial<TeacherSettings> = {}) =>
    html(createElement(TeacherSettingsView, { settings: settings(over) }));

  it("AC-P7 지금 선생님은 '사용 중', 다른 선생님은 '선택 가능'이고, 고르기 전의 '변경'은 눌리지 않는다", () => {
    const out = teacherHtml();
    expect(out).toMatch(/aria-pressed="true".*?미나.*?사용 중/);
    expect(out).toMatch(/aria-pressed="false".*?리오.*?선택 가능/);
    expect(out).toContain(TALK_TEXT.teacherNote);
    expect(out).toMatch(/<button type="button" disabled=""[^>]*>변경</);
  });

  it("아이가 아직 고르지 않았으면 바꾸는 단추를 두지 않는다", () => {
    const out = teacherHtml({ currentKey: null });
    expect(out).toContain(TALK_TEXT.notChosen);
    expect(out).not.toContain(`>${TALK_TEXT.change}<`);
  });

  it("AC-28q 부르는 이름은 닉네임, 없으면 영어 이름이다", () => {
    expect(teacherHtml()).toMatch(/data-call-name-now="">Momo</);
    expect(teacherHtml({ nickname: "Sky" })).toMatch(
      /data-call-name-now="">Sky</,
    );
  });

  it("C228 안내문은 받은 때만 글자 그대로 있다", () => {
    expect(teacherHtml()).not.toContain(TEACHER_TEXT.voiceNotice);
    expect(teacherHtml({ voiceNotice: true })).toContain(
      `>${TEACHER_TEXT.voiceNotice}<`,
    );
  });
});
