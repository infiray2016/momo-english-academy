// 초대받은 집의 안내와 동의(다른 가족 spec 설계 5 · 8, 그림 7, 13절 C366).
// 지금 앱이 실제로 하는 일만 적는다. 12개월이 지난 글을 지우는 일과 사본을 지우는 기한은 아직 기능이 없어 적지 않았다. 생기면 글을 고치고 판을 올린다.
import { monthDayText } from "@/core/family/text";
import { DOOR_TEXT, TAB_TEXT } from "@/core/parent/text/door";

/** 안내의 판. 칸이나 동의의 글을 바꾸면 1 올린다. 앞 판에 동의한 집은 부모 화면에서 다시 동의한다. */
export const CONSENT_VERSION = 1;

/** 동의를 (다시) 받아야 하는가. agreedVersion 은 그 가족이 동의한 가장 새 판이고 없으면 null. */
export const needsConsent = (agreedVersion: number | null) =>
  agreedVersion === null || agreedVersion < CONSENT_VERSION;

const SETTINGS_PLACE = `${DOOR_TEXT.screen}의 ${TAB_TEXT.tabs.settings}`;

export const CONSENT_TEXT = {
  title: "아이의 기록을 이렇게 다뤄요",
  start: "동의하고 시작하기",
  /** 판이 올라 부모 화면에서 다시 받을 때(제안). */
  again: "안내가 바뀌었어요. 읽고 다시 동의해 주세요",
  agree: "동의하기",
  /** 저장하지 못한 때(제안). */
  failed: "지금은 시작할 수 없어요. 잠시 뒤에 다시 해 주세요",
} as const;

export type ConsentLine = {
  text: string;
  /** 앞 줄에 딸린 작은 글. */
  note?: true;
};

export const CONSENT_SECTIONS: readonly {
  title: string;
  lines: readonly ConsentLine[];
}[] = [
  {
    title: "선생님",
    lines: [{ text: "사람이 아니라 AI예요. 틀린 말을 할 때도 있어요" }],
  },
  {
    title: "남기는 것",
    lines: [
      { text: "아이 이름, 쓴 글, 선생님과 나눈 대화, 점수와 배운 단어" },
      { text: "목소리는 녹음하지 않아요", note: true },
    ],
  },
  {
    title: "밖으로 보내는 것",
    lines: [
      {
        text: "AI 선생님(미국 회사 Anthropic): 아이가 쓴 글과 한 말의 글. 아이 이름은 빼고 보내요",
      },
      { text: "미국이나 다른 나라의 서버에서 처리해요", note: true },
      {
        text: "선생님 목소리(Google): 선생님이 읽을 글. 아이 이름이나 닉네임이 들어갈 수 있어요",
      },
      {
        text: "말소리 알아듣기(쓰는 브라우저): 마이크가 켜진 동안의 소리",
      },
      {
        text: "Chrome 은 Google 서버로 보내요. 다른 브라우저는 어디에서 처리하는지 앱이 정할 수 없어요",
        note: true,
      },
      {
        text: "아이가 말한 형제나 친구의 이름은 빼지 못할 수 있어요",
        note: true,
      },
    ],
  },
  {
    title: "볼 수 있는 사람",
    lines: [
      {
        text: "이 집의 부모. 앱을 돌보는 사람은 부모가 부탁한 때와 고장을 고칠 때만 봐요",
      },
    ],
  },
  {
    title: "두는 곳",
    lines: [
      {
        text: "서울에 있는 서버(Supabase · Vercel). 고장에 대비한 사본은 따로 둬요",
      },
    ],
  },
  { title: "남기는 기간", lines: [{ text: "지울 때까지 남아요" }] },
  {
    title: "지우기",
    lines: [
      { text: `${SETTINGS_PLACE}에서 언제든 모두 지울 수 있어요` },
      { text: "따로 둔 사본에는 얼마 동안 더 남을 수 있어요", note: true },
    ],
  },
];

/** 동의 칸 둘(보호자의 동의 · 나라 밖으로 보내는 동의). confirmed 는 확인 문자에 적는 이름이다. */
export const CONSENT_CHECKS = [
  {
    id: "guardian",
    label: "아이의 보호자이고, 아이의 기록을 남기는 것에 동의해요",
    confirmed: "아이의 기록을 남기는 것",
  },
  {
    id: "abroad",
    label: "글을 나라 밖의 AI 회사로 보내는 것에 동의해요",
    confirmed: "글을 나라 밖의 AI 회사로 보내는 것",
  },
] as const;

/** 동의를 확인했다고 부모에게 보낼 문자(제안). 앱은 연락처를 받지 않으므로 요청자가 복사해 보낸다. */
export function consentConfirmMessage({
  agreedAt,
  timeZone,
}: {
  agreedAt: Date;
  timeZone: string;
}): string {
  return [
    `모모 잉글리시 아카데미예요. ${monthDayText(agreedAt, timeZone)}에 아이의 보호자로 동의해 주신 것을 확인했어요.`,
    CONSENT_CHECKS.map(({ confirmed }) => `- ${confirmed}`).join("\n"),
    "직접 동의하지 않으셨다면 이 문자에 답해 주세요.",
    `안내는 ${SETTINGS_PLACE}에서 다시 볼 수 있어요. 기록도 거기에서 모두 지울 수 있어요.`,
  ].join("\n\n");
}
