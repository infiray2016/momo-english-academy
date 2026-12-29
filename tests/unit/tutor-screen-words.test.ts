// 화면의 부품을 글(HTML)로 그려, 서버가 준 값에 따라 보이는 글이 맞는지 본다. 자리와 크기는 걷기(tools/)가 본다.

import {
  type ComponentProps,
  createElement,
  type FunctionComponent,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { CloseSlip } from "@/components/tutor/close-slip";
import { type Given, initialState } from "@/components/tutor/lesson-state";
import { NO_PAPERS, playOf } from "@/components/tutor/papers";
import { TeacherSeat } from "@/components/tutor/parts/teacher-seat";
import { Recap, RecapRoom } from "@/components/tutor/recap";
import type { Lesson } from "@/components/tutor/use-lesson";
import type {
  LiveHelp,
  LiveRecap,
  LiveRecapItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  didDeskOf,
  itemOf,
  keptDeskOf,
  recapOf,
  stalledOf,
  stepOf,
  talkOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

const nothing = () => undefined;
const sound = { isOn: false, toggle: nothing };
const htmlOf = <P extends object>(part: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(part, props));
/** 태그를 걷어 낸 글. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .replace(/ ([·)?.])/g, "$1");
/** class 에 그 이름이 있는 첫 요소부터 뒤의 글. 없으면 빈 글. */
const from = (html: string, name: string) => {
  const at = html.search(new RegExp(`<\\w+ class="[^"]*\\b${name}\\b`));
  return at < 0 ? "" : html.slice(at);
};

const roomOf = (over: Partial<LiveView>, state: object = {}) => {
  const view = viewOf({ desk: deskOf("m2"), ...over });
  const lesson = {
    state: { ...initialState, view, ...state },
    dispatch: nothing,
    act: nothing,
    hold: nothing,
    end: nothing,
    seconds: () => 0,
  } as unknown as Lesson;
  return htmlOf(Classroom, { view, lesson, sound });
};

describe("하던 활동 쪽지", () => {
  const kept = [
    keptDeskOf({ whyKo: "선생님의 까닭" }),
    keptDeskOf({ deskId: "m4", askKo: "뒤의 물음" }),
  ];
  it("지키는 활동이 있으면 맨 앞 활동의 물음과 다시 나온다는 말을 보인다", () => {
    const html = roomOf({ desk: deskOf("m5"), kept });
    const slip = textOf(from(html, "kept-slip").split("</p>")[0] ?? "");
    expect(slip).toContain("하던 활동");
    expect(slip).toContain("형은 학교에 어떻게 가나요?");
    expect(slip).toContain("이걸 마치면 다시 나와요");
    expect(html).not.toContain("뒤의 물음");
    expect(slip).not.toContain("button");
  });
  it("선생님이 적은 까닭은 아이의 화면에 없다", () => {
    expect(roomOf({ desk: deskOf("m5"), kept })).not.toContain("선생님의 까닭");
  });
  it("보던 이야기가 덮였으면 물음 대신 이야기의 제목을 보인다", () => {
    const askKo = "이야기 읽기: My Brother's Morning";
    const view = {
      trail: [stepOf(1, deskOf("m1"), talkOf("왜요?"))],
      desk: deskOf("m5"),
      kept: [keptDeskOf({ deskId: "m1", askKo })],
    };
    const slip = textOf(from(roomOf(view), "kept-slip").split("</p>")[0] ?? "");
    expect(slip).toContain("보던 이야기 My Brother's Morning");
    expect(slip).toContain("이걸 마치면 다시 나와요");
    expect(slip).not.toMatch(/읽|하던 활동/);
    const back = roomOf({ desk: deskOf("m1"), deskIsBack: true });
    expect(textOf(back)).toContain("아까 보던 이야기예요");
    expect(textOf(back)).not.toContain("아까 하던 거예요");
  });
  it("지키는 활동이 없으면 쪽지가 없다", () => {
    expect(roomOf({})).not.toContain("kept-slip");
    expect(roomOf({})).not.toContain("하던 활동");
  });
});

describe("종이 머리의 꼬리표", () => {
  const BACK_KO = "아까 하던 거예요";
  const SHOWN_KO = "선생님 말을 다시 읽고 해 봐요";
  it("돌아온 활동이면 '아까 하던 거예요'가 보인다", () => {
    expect(roomOf({ deskIsBack: true })).toContain(BACK_KO);
    expect(roomOf({})).not.toContain(BACK_KO);
  });
  it("답이 말에 보였고 아직 하지 않은 활동이면 '선생님 말을 다시 읽고 해 봐요'가 보인다", () => {
    const shown = deskOf("m2", { answerShown: true });
    expect(roomOf({ desk: shown })).toContain(SHOWN_KO);
    const done = didDeskOf("m2", { answerShown: true });
    expect(roomOf({ desk: done })).not.toContain(SHOWN_KO);
    // 틀린 채 남은 문제는 답을 낸 것이어도 다시 풀 것이다
    const wrong = deskOf("m2", { answerShown: true, done: true });
    expect(roomOf({ desk: wrong })).toContain(SHOWN_KO);
    expect(roomOf({})).not.toContain(SHOWN_KO);
  });
  it("둘 다이면 둘 다 보인다", () => {
    const desk = deskOf("m2", { answerShown: true });
    const text = textOf(roomOf({ desk, deskIsBack: true }));
    expect(text).toContain(`${BACK_KO}· ${SHOWN_KO}`);
  });
});

describe("'질문하기'", () => {
  it("단추와 칸의 이름이 '질문하기'이고, 안내는 물어보라고 한다", () => {
    expect(textOf(roomOf({}))).toContain("질문하기");
    const open = roomOf({}, { isTalkOpen: true });
    expect(textOf(open)).toContain("닫기");
    expect(textOf(open)).not.toMatch(/쓰기/);
    expect(open).toContain('aria-label="질문하기"');
    expect(textOf(open)).toContain(
      "궁금한 것을 물어봐요. 우리말로 적어도 돼요.",
    );
  });
  it("소리 내어 하라는 말이 없다", () => {
    const recap = recapOf({ talks: ["왜요?"] });
    const trail = [
      stepOf(1, deskOf("m2"), talkOf("왜요?"), { noReply: "cancelled" }),
    ];
    const all = [
      roomOf({}, { isTalkOpen: true }),
      roomOf({ trail }),
      ...["m1", "m4", "m5", "m6", "m7"].map((id) =>
        roomOf({ desk: deskOf(id) }),
      ),
      endOf({ recap, trail }),
      htmlOf(Recap, { recap }),
    ].map(textOf);
    for (const text of all)
      expect(text).not.toMatch(
        /말하기|말해|한 말|들려[ 주줘줄]|소리 내|따라 (말|읽)/,
      );
  });
  it("쓴 말에는 '내가 보낸 말', 누른 단추에는 '내가 누른 단추'가 붙는다", () => {
    const seatOf = (over: Partial<LiveView>) =>
      textOf(roomOf({ ...over, say: [{ type: "talk", ko: "네." }] }));
    const desk = deskOf("m2");
    expect(seatOf({ trail: [stepOf(1, desk, talkOf("왜요?"))] })).toContain(
      "내가 보낸 말 왜요?",
    );
    expect(seatOf({ trail: [stepOf(1, desk, { kind: "stuck" })] })).toContain(
      "내가 누른 단추 모르겠어요",
    );
  });
  it("시안의 선생님 자리도 같은 이름을 쓴다", () => {
    const props = {
      nameKo: "미나",
      play: playOf({
        papers: NO_PAPERS,
        no: 1,
        say: [],
        point: null,
        said: { nameKo: "내가 보낸 말", text: "왜요?" },
        isThinking: false,
      }),
      state: "wait",
      need: 0,
      saying: { count: 0, isDone: true, skip: nothing },
      isTaskOnPaper: false,
      isEarlyKept: false,
    } satisfies ComponentProps<typeof TeacherSeat>;
    expect(textOf(htmlOf(TeacherSeat, props))).toContain("내가 보낸 말 왜요?");
  });
});

describe("낸 직후(서버가 받았다고 하기 전)", () => {
  const SENT_KO = "선생님이 보고 있어요";
  const say = [{ type: "talk" as const, ko: "앞에서 한 말이에요." }];
  /** 앱의 상태 글만 보이고, 낼 수 있는 단추가 없고, 선생님의 말풍선에 글이 없다. */
  const expectSent = (html: string) => {
    expect(textOf(html)).toContain(SENT_KO);
    expect(html).not.toContain("data-main");
    for (const ko of ["모르겠어요", "질문하기", "보내기", "다시 물어보기"])
      for (const [tag] of html.matchAll(
        new RegExp(`<button[^>]*>(?=(?:<svg.*?</svg>)?${ko}</button>)`, "g"),
      ))
        expect(tag).toContain("disabled");
    expect(textOf(html)).not.toContain("앞에서 한 말이에요.");
  };
  const sentOf = (id: string, given: Given, state: object = {}) =>
    roomOf(
      { desk: deskOf(id), say },
      { isSending: true, sent: { turn: 1, given }, ...state },
    );
  it("답 · 쓰기 · '계속해요' · '모르겠어요'에서 기다리는 줄이 바로 보인다", () => {
    const answer = { answer: "걸어서", text: "걸어서", seconds: 1 };
    expectSent(sentOf("m2", { kind: "answer", ...answer }));
    expectSent(sentOf("m7", { kind: "write", text: "버스", seconds: 1 }));
    expectSent(sentOf("m1", { kind: "seen", words: [], seconds: 1 }));
    expectSent(sentOf("m2", { kind: "stuck" }));
    expect(textOf(roomOf({}))).not.toContain(SENT_KO);
  });
  it("'질문하기'에서는 칸을 접어 줄이 보이게 하고, 쓴 말은 선생님 옆에 보인다", () => {
    const talk = { isTalkOpen: true, talkText: "왜 버스예요?" };
    const html = sentOf("m2", { kind: "talk", text: talk.talkText }, talk);
    expectSent(html);
    expect(html).not.toContain("talk-panel");
    expect(textOf(html)).toContain("내가 보낸 말 왜 버스예요?");
  });
  it("'다시 물어보기'에서도 고르는 쪽지가 바로 기다리는 줄로 바뀐다", () => {
    const pending = stalledOf(1, talkOf("왜요?"));
    const view = { phase: "stalled", pending, say } as const;
    const html = roomOf(view, { isSending: true, isRetrying: true });
    expectSent(html);
    expect(html).not.toContain('class="stalled"');
    expect(textOf(html)).toContain("내가 보낸 말 왜요?");
    // 그냥 이어서 하기는 선생님을 부르지 않는다
    const skip = roomOf(view, { isSending: true, isRetrying: false });
    expect(textOf(skip)).not.toContain(SENT_KO);
  });
});

describe("'그만할래요'와 고르는 쪽지", () => {
  const ASK = "더 물어볼래요";
  const GO_ON = "하던 것 이어서 할래요";
  const END = "여기서 끝낼래요";
  const buttonOf = (html: string) =>
    /<button[^>]*close-button[^>]*>/.exec(html)?.[0];
  it("아이의 차례에도 선생님의 응답을 기다리는 동안에도 누를 수 있다", () => {
    for (const id of ["m1", "m2", "m7"]) {
      const html = roomOf({ desk: deskOf(id) });
      expect(textOf(html)).toContain("그만할래요");
      expect(buttonOf(html)).toContain('aria-expanded="false"');
      expect(buttonOf(html)).not.toContain("disabled");
    }
    expect(buttonOf(roomOf({ phase: "teacher" }))).not.toContain("disabled");
    // 낸 것이 서버에 닿기 전의 짧은 사이에만 잠긴다
    expect(
      buttonOf(roomOf({ phase: "teacher" }, { isSending: true })),
    ).toContain("disabled");
    expect(buttonOf(roomOf({}, { isTalkOpen: true }))).toBeDefined();
  });
  it("응답을 받지 못한 쪽지가 있을 때와 끝 화면에는 없다", () => {
    const pending = stalledOf(1, answerOf("걸어서"));
    const html = roomOf({ phase: "stalled", pending, closeOffer: true });
    expect(html).not.toMatch(/그만할래요|close-slip/);
    expect(textOf(html)).toContain("수업 끝내기");
    expect(endOf({ recap: recapOf() })).not.toContain("그만할래요");
  });
  it("선생님이 마치자고 하지 않았으면 쪽지가 저절로 펴지지 않는다", () => {
    expect(roomOf({})).not.toContain("close-slip");
  });
  it("선생님이 마치자고 했으면 까닭과 세 길을 보이고, 활동의 단추는 보이지 않는다", () => {
    const html = roomOf({ closeOffer: true });
    const text = textOf(html);
    expect(text).toContain("여기서 마칠까요?");
    expect(text).not.toContain("선생님이 여기서 마치자고");
    for (const ko of [ASK, GO_ON, END]) expect(text).toContain(ko);
    expect(text).not.toMatch(/모르겠어요|질문하기/);
    expect(html).not.toContain("data-main");
    expect(buttonOf(html)).toContain('aria-expanded="true"');
  });
  it("선생님의 말이 나오는 동안에는 아직 펴지지 않는다", () => {
    const say = [{ type: "talk", ko: "오늘은 여기까지 할게요." }] as const;
    expect(roomOf({ closeOffer: true, say: [...say] })).not.toContain(
      "close-slip",
    );
  });
  it("이어서 할 것이 없으면 '하던 것 이어서 할래요'가 없다", () => {
    const desk = deskOf("m2", { done: true });
    const text = textOf(roomOf({ closeOffer: true, desk }));
    expect(text).not.toContain(GO_ON);
    expect(text).toContain(ASK);
    expect(text).toContain(END);
  });
  it("선생님의 응답을 기다리는 동안 편 쪽지에는 기다리기와 끝내기만 있다", () => {
    const text = textOf(
      htmlOf(CloseSlip, {
        isOffered: false,
        isTeacherTurn: true,
        hasMore: true,
        isLocked: false,
        onAsk: nothing,
        onGoOn: nothing,
        onEnd: nothing,
      }),
    );
    expect(text).toContain("어떻게 할까요?");
    expect(text).toContain("선생님 말을 기다릴래요");
    expect(text).toContain(END);
    expect(text).not.toContain(ASK);
    expect(text).not.toContain(GO_ON);
  });
  it("되살린 수업에 쓰던 글이 있어도 쪽지가 먼저 보인다", () => {
    const html = roomOf(
      { closeOffer: true },
      { isTalkOpen: true, talkText: "쓰던 글" },
    );
    expect(html).toContain("close-slip");
    expect(html).not.toContain("talk-panel");
  });
});

function endOf(over: Partial<LiveView>) {
  const view = viewOf({ phase: "closed", ...over });
  return htmlOf(RecapRoom, {
    view,
    sound,
    onAgain: nothing,
  });
}

describe("끝 화면", () => {
  it("위 줄은 '수업 끝'을 글자로만 알린다. 하다가 끝낸 수업이 해낸 것처럼 보이지 않게 체크 표시를 두지 않는다", () => {
    const now =
      from(endOf({ recap: recapOf() }), "now").split("</span>")[0] ?? "";
    expect(textOf(now)).toContain("수업 끝");
    expect(now).not.toContain("<svg");
  });
  it("하다가 만 활동은 지키던 것과 바꾼 것을 가려 적고, 선생님의 까닭은 적지 않는다", () => {
    const recap = recapOf({
      unfinished: [
        {
          deskId: "m2",
          askKo: "형은 학교에 어떻게 가나요?",
          state: "letGo",
          whyKo: "더 쉬운 물음으로 바꿨어요",
        },
        { deskId: "m4", askKo: "찾아봐요", state: "kept", whyKo: "먼저 봄" },
      ],
    });
    const first = endOf({ recap });
    const part = textOf(from(first, "part-again"));
    expect(part).toContain("하다가 만 활동 형은 학교에 어떻게 가나요?");
    expect(first).not.toContain("더 쉬운 물음으로");
    const detail = textOf(htmlOf(Recap, { recap }));
    expect(detail).toContain("하다가 만 활동");
    expect(detail).toContain(
      "형은 학교에 어떻게 가나요? 다른 것으로 바꾼 활동이에요",
    );
    expect(detail).toContain("찾아봐요 이어서 할 수 있었던 활동이에요");
    expect(detail).not.toMatch(/더 쉬운 물음으로|먼저 봄|까닭/);
  });
  it("누르기 전에 바뀐 쪽지는 아이의 끝 화면과 개수에 없다", () => {
    const note = {
      deskId: "m18",
      askKo: "쪽지의 글",
      state: "letGo",
      whyKo: "까닭의 글",
      isSwapped: true,
    } as const;
    const ask = { deskId: "m2", askKo: "찾아봐요", state: "letGo" } as const;
    const unfinished = [note, { ...ask, whyKo: null, isSwapped: false }];
    const recap = recapOf({ unfinished });
    const first = endOf({ recap });
    expect(first).toContain("찾아봐요");
    expect(first).not.toContain("쪽지의 글");
    const detailOf = (own: typeof recap) =>
      textOf(from(htmlOf(Recap, { recap: own }), "part-unfinished"));
    expect(detailOf(recap)).toContain("하다가 만 활동 모두 1개");
    expect(detailOf(recap)).not.toContain("쪽지의 글");
    // 바뀐 쪽지뿐이면 묶음도 없다
    expect(detailOf(recapOf({ unfinished: [note] }))).toBe("");
    // 칸이 없는 지난 기록도 그린다
    const { isSwapped: _, ...old } = note;
    expect(detailOf(recapOf({ unfinished: [old] }))).toContain("쪽지의 글");
  });
  it("자세한 기록의 맨 위에 셈을 단위와 함께 한 줄씩 적는다", () => {
    const recap = recapOf({
      // 한 활동에서 두 번 냈다. 누른 횟수가 아니라 활동의 수를 적는다
      items: [1, 2].map((turn) =>
        itemOf(turn, "choose", "물음", { deskId: "m2", childText: "답" }),
      ),
      totals: { unaided: 3, aided: 1, wrong: 4, dontKnow: 5 },
      left: ["가", "나"],
      unfinished: [
        { deskId: "m4", askKo: "다", state: "kept", whyKo: null },
        // 누르기 전에 바뀐 쪽지는 어디에서도 세지 않는다
        {
          deskId: "m18",
          askKo: "쪽지",
          state: "letGo",
          whyKo: null,
          isSwapped: true,
        },
      ],
    });
    const html = htmlOf(Recap, { recap });
    const text = textOf(html);
    const lines = [
      "앱이 맞고 틀림을 본 활동",
      "스스로 답한 활동 3개",
      "도움을 받고 맞힌 활동 1개",
      "틀린 답을 낸 횟수 4번",
      "그 내용을 다 익혔다는 뜻은 아니에요.",
      "수업 전체에서",
      "끝내지 못한 활동 3개",
      // 만든 연습과 쓰기에서 누른 것도 센 수다
      "'모르겠어요'를 누른 횟수 5번",
      "한 활동 모두 1개",
      "아직 못 푼 활동 모두 2개",
      "하다가 만 활동 모두 1개",
    ];
    const at = lines.map((line) => text.indexOf(line));
    expect(at).not.toContain(-1);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
    expect(html).toContain("<p>스스로 답한 활동 <b>3개</b></p>");
    // 처음 보는 끝 종이에는 셈도, 숙달로 읽힐 말도 없다
    const first = textOf(endOf({ recap }));
    expect(first).not.toMatch(/스스로|횟수|익혔|다 알|완벽|잘했/);
  });
  it("펴 본 뜻을 문제를 푸는 동안의 것과 문제가 나오기 전의 것으로 갈라 적는다", () => {
    const trail = [stepOf(1, deskOf("m7"), { kind: "stuck" })];
    const detailOf = (
      over: Pick<LiveRecapItem, "peeked" | "peekedBefore" | "outcome">,
    ) =>
      textOf(
        htmlOf(Recap, {
          recap: recapOf({ items: [itemOf(1, "choose", "물음", over)] }),
          trail,
        }),
      );
    const line = deskOf("m7").story?.sentences[4]?.en;
    const s5 = { deskId: "m7", sentenceId: "s5" };
    const word = { ...s5, word: "takes" };
    const both = { peeked: [s5, word], peekedBefore: [word] };
    const text = detailOf({ ...both, outcome: "aided" });
    expect(text).toContain(`문제를 푸는 동안 펴 본 뜻: ${line} / takes`);
    expect(text).toContain("문제가 나오기 전에 펴 본 뜻: takes");
    // 문제가 나오기 전에 편 것은 결과를 바꾸지 않는다
    const before = detailOf({ peekedBefore: [s5], outcome: "unaided" });
    expect(before).toContain(`문제가 나오기 전에 펴 본 뜻: ${line}`);
    expect(before).toContain("이 문제는 스스로 답했어요");
    expect(before).not.toContain("푸는 동안 펴 본 뜻");
    for (const none of [undefined, null, []])
      expect(
        detailOf({ peeked: none, peekedBefore: none, outcome: null }),
      ).not.toContain("펴 본 뜻");
  });
  const PEEKED_KO = "이 문제는 뜻을 펴 보고 답했어요";
  const helpOf = (kind: LiveHelp["kind"]): LiveHelp => ({
    turn: 1,
    deskId: "m1",
    kind,
    answerShown: kind === "peeked",
  });
  const aidedBy = (turn: number, ...kinds: LiveHelp["kind"][]) =>
    itemOf(turn, "choose", `물음 ${turn}`, {
      childText: "답",
      outcome: "aided",
      helps: kinds.map(helpOf),
    });
  const detailWith = (over: Parameters<typeof recapOf>[0]) =>
    textOf(htmlOf(Recap, { recap: recapOf(over) }));
  it("도움이 뜻을 펴 본 것뿐이면 그렇게 적고, 다른 도움이 섞였으면 도움을 받았다고 적는다", () => {
    const only = detailWith({ items: [aidedBy(1, "peeked", "peeked")] });
    expect(only).toContain(PEEKED_KO);
    expect(only).not.toContain("도움을 받고 답했어요");
    const { helps: _, ...old } = aidedBy(1);
    for (const item of [aidedBy(1, "peeked", "stuck"), aidedBy(1), old]) {
      const text = detailWith({ items: [item] });
      expect(text).toContain("이 문제는 도움을 받고 답했어요");
      expect(text).not.toContain(PEEKED_KO);
    }
  });
  it("셈에는 도움을 받고 맞힌 활동 가운데 뜻을 펴 보고 답한 것의 수를 붙인다", () => {
    const totals = { unaided: 0, aided: 2, wrong: 0, dontKnow: 0 };
    const again = { ...aidedBy(3, "peeked"), deskId: "d1" };
    const items = [aidedBy(1, "peeked"), aidedBy(2, "told"), again];
    // 배운 것만으로 맞힌 활동(2)은 앞의 줄에서 센다
    expect(detailWith({ items, totals })).toContain(
      "배우고 나서 맞힌 활동 1개 도움을 받고 맞힌 활동 1개 이 가운데 1개는 뜻을 펴 보고 답했어요.",
    );
    // 활동의 수는 처음 맞힌 결과로 센다
    const later = [aidedBy(1, "told"), again];
    for (const none of [later, [aidedBy(2, "told", "peeked")], []])
      expect(detailWith({ items: none, totals })).not.toContain(
        "뜻을 펴 보고 답했어요.",
      );
  });
  it("수업 전체에서 뜻을 편 횟수를 갈라 적고, 0 인 것은 빼며, 없으면 줄을 두지 않는다", () => {
    const zero = { direct: 0, before: 0, review: 0, other: 0 };
    const htmlWith = (peekCounts: LiveRecap["peekCounts"]) =>
      htmlOf(Recap, { recap: recapOf({ peekCounts }) });
    expect(htmlWith({ direct: 1, before: 2, review: 3, other: 4 })).toContain(
      "<p>수업 중에 뜻을 펴 본 횟수: 문제를 푸는 동안 답이 든 뜻 1번 · 문제가 나오기 전에 답이 든 뜻 2번 · 답한 뒤에 다시 본 뜻 3번 · 답과 관계없는 뜻 4번</p>",
    );
    expect(htmlWith({ ...zero, before: 1, other: 2 })).toContain(
      "<p>수업 중에 뜻을 펴 본 횟수: 문제가 나오기 전에 답이 든 뜻 1번 · 답과 관계없는 뜻 2번</p>",
    );
    for (const none of [zero, null, undefined])
      expect(htmlWith(none)).not.toContain("펴 본 횟수");
  });
  it("선생님이 만든 연습은 따로 묶고, 앱이 매기지 않았다고 적는다", () => {
    const made = { tried: 3, same: 1, other: 2, noKey: 1 };
    const items = (["same", "other", null] as const).map((madePick, i) =>
      itemOf(i + 1, "choose", "물음", { childText: "답", madePick }),
    );
    const text = detailWith({ made, retried: 2, items });
    for (const ko of [
      "선생님이 만든 연습 해 본 연습 3개",
      "선생님이 적은 답과 같은 답을 낸 횟수 1번",
      "다른 답을 낸 횟수 2번",
      "글로 쓴 연습 1개",
      "앱이 맞고 틀림을 매기지 않았어요.",
      "도움 뒤에 다시 해 본 횟수 2번",
      "선생님이 적은 답과 같은 답이에요",
      "선생님이 적은 답과 다른 답이에요",
    ])
      expect(text).toContain(ko);
    // 쓰기만 했으면 견줄 답이 없었다. 0번으로 적지 않는다
    const wrote = detailWith({
      made: { tried: 1, same: 0, other: 0, noKey: 1 },
    });
    expect(wrote).toContain("글로 쓴 연습 1개");
    expect(wrote).not.toMatch(/같은 답|다른 답/);
  });
  it("새 칸이 없는 지난 기록과 만든 연습이 없는 수업에는 그 줄이 없다", () => {
    const NEW = /선생님이 만든 연습|다시 해 본 횟수|선생님이 짚어 준 말/;
    const { made: _, retried: __, explained: ___, ...old } = recapOf();
    expect(textOf(htmlOf(Recap, { recap: old }))).not.toMatch(NEW);
    expect(textOf(endOf({ recap: old }))).not.toMatch(NEW);
    const none = { tried: 0, same: 0, other: 0, noKey: 0 };
    expect(detailWith({ made: none, explained: [] })).not.toMatch(NEW);
  });
  it("선생님이 짚어 준 말을 처음 보이는 종이에 낱말로 적고, 익혔다고 하지 않는다. '계속해요'의 횟수는 적지 않는다", () => {
    const recap = recapOf({ explained: ["wakes up", "the bus"], passes: 7 });
    const first = textOf(endOf({ recap }));
    expect(first).toContain("선생님이 짚어 준 말 wakes up the bus");
    expect(first).not.toMatch(/익혔|배웠|알아요|7번/);
    expect(textOf(htmlOf(Recap, { recap }))).not.toContain("7번");
  });
  it("답이 말에 보인 활동은 '스스로 답했어요'로 적지 않는다", () => {
    const detailOf = (over: Parameters<typeof itemOf>[3]) =>
      textOf(
        htmlOf(Recap, {
          recap: recapOf({
            items: [itemOf(1, "choose", "물음", { childText: "답", ...over })],
          }),
        }),
      );
    const SHOWN_KO = "선생님 말을 보고 했어요";
    const aided = detailOf({ outcome: "aided", answerShown: true });
    expect(aided).toContain(SHOWN_KO);
    expect(aided).not.toContain("도움을 받고 답했어요");
    // 새로 만든 활동은 맞고 틀림을 정하지 않아 outcome 이 없다
    expect(detailOf({ outcome: null, answerShown: true })).toContain(SHOWN_KO);
    const odd = detailOf({ outcome: "unaided", answerShown: true });
    expect(odd).toContain(SHOWN_KO);
    expect(odd).not.toContain("스스로 답했어요");
    const wrong = detailOf({ outcome: "wrong", answerShown: true });
    expect(wrong).toContain("아직 못 풀었어요");
    expect(wrong).not.toContain(SHOWN_KO);
    expect(detailOf({ outcome: "unaided" })).toContain(
      "이 문제는 스스로 답했어요",
    );
    expect(detailOf({ outcome: "aided" })).toContain(
      "이 문제는 도움을 받고 답했어요",
    );
    // 쓰는 활동은 쓴 글이 맞는지, 말을 보고 썼는지를 앱이 모른다. 답이 말에 나왔다는 사실만 적는다
    const written = textOf(
      htmlOf(Recap, {
        recap: recapOf({
          items: [
            itemOf(1, "write", "물음", {
              childText: "쓴 글",
              outcome: null,
              answerShown: true,
            }),
          ],
        }),
      }),
    );
    expect(written).toContain("이 물음의 답이 선생님 말에 나왔어요");
    expect(written).not.toContain(SHOWN_KO);
  });
  it("만든 활동의 답이 앞에서 다룬 문장에 있으면 그렇다고 적는다", () => {
    const PRIOR_KO = "앞에서 한 번 다룬 문장이에요";
    const recapWith = (over: Parameters<typeof itemOf>[3]) =>
      recapOf({ items: [itemOf(1, "find", "물음", over)] });
    const detailOf = (over: Parameters<typeof itemOf>[3]) =>
      textOf(htmlOf(Recap, { recap: recapWith(over) }));
    const did = { childText: "답" };
    expect(detailOf({ ...did, priorHelp: true })).toContain(PRIOR_KO);
    for (const priorHelp of [false, null, undefined])
      expect(detailOf({ ...did, priorHelp })).not.toContain(PRIOR_KO);
    // 결과가 있는 활동은 결과가 같은 뜻을 말하고, 답하지 않은 활동에는 붙이지 않는다
    for (const outcome of ["aided", "unaided", "wrong"] as const)
      expect(detailOf({ ...did, outcome, priorHelp: true })).not.toContain(
        PRIOR_KO,
      );
    expect(detailOf({ priorHelp: true })).not.toContain(PRIOR_KO);
    // 앞선 것이 뜻을 펴 본 것뿐이면 붙이지 않고, 다른 도움이 섞였으면 붙인다
    const peeked = {
      turn: 0,
      deskId: "m1",
      kind: "peeked" as const,
      answerShown: true,
    };
    const stuck = { ...peeked, kind: "stuck" as const, answerShown: false };
    expect(
      detailOf({ ...did, priorHelp: true, helps: [peeked] }),
    ).not.toContain(PRIOR_KO);
    expect(
      detailOf({ ...did, priorHelp: true, helps: [peeked, stuck] }),
    ).toContain(PRIOR_KO);
    // 처음 보이는 세 덩이에는 없다
    expect(
      endOf({ recap: recapWith({ ...did, priorHelp: true }) }),
    ).not.toContain(PRIOR_KO);
  });
  it("'오늘의 이야기'는 앱이 본 것만 적고 읽었다고 하지 않는다", () => {
    const partOf = (storyTitle: string | null) =>
      textOf(
        from(endOf({ recap: recapOf({ storyTitle }) }), "part-read").split(
          "</section>",
        )[0] ?? "",
      );
    expect(partOf("My Brother's Morning")).toContain(
      "My Brother's Morning 이야기를 펴 보고 다음으로 넘어갔어요.",
    );
    expect(partOf(null)).toContain("이번에는 이야기를 보다가 멈췄어요.");
    for (const title of ["My Brother's Morning", null]) {
      const text = partOf(title);
      expect(text).toContain("오늘의 이야기");
      expect(text).not.toMatch(/읽/);
    }
  });
  it("넘겨 보기만 한 종이는 답을 낸 활동과 다른 이름 아래에 적는다", () => {
    const recap = recapOf({
      items: [
        itemOf(1, "story", "이야기"),
        itemOf(2, "choose", "물음", { childText: "답" }),
      ],
    });
    const trail = [stepOf(1, deskOf("m1"), { kind: "seen", words: [] })];
    const part = textOf(
      from(endOf({ recap, trail }), "part-made").split("</section>")[0] ?? "",
    );
    expect(part).toContain("알맞은 답 고르기 1번 펴 본 것 이야기 1번");
    expect(part).not.toMatch(/읽/);
  });
  it("끝낸 까닭은 누구의 뜻인지 말하지 않는 글로 적는다(아이가 먼저 그만하자고 한 때에도 맞게)", () => {
    const endedOf = (endedBy: "teacher" | "person") =>
      textOf(endOf({ recap: recapOf({ endedBy }) }));
    expect(endedOf("teacher")).toContain("오늘은 여기까지 했어요.");
    expect(endedOf("teacher")).not.toContain("선생님이 마치자고");
    expect(endedOf("person")).toContain("오늘은 여기까지 했어요.");
    expect(endedOf("person")).not.toContain("선생님이 마치자고");
  });
});
