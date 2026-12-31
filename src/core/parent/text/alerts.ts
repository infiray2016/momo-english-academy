// '알림 내역' · '기기와 알림' 칸의 글(부모 화면 1차 묶음 사, 13절 C280 · C287 — 목업 판 3 의 꼴). 이름표와 숫자, 짧은 안내만 둔다.
// 알림의 값은 만드는 코드가 적은 꼴 그대로 읽고, 모르는 종류나 꼴이 다른 값이면 이름표만 보인다. 단계를 바꾸라고 안내하지 않는다(정본 4절 '알림 목록' 행).
import type { AiPurpose } from "@/core/ai/combo";
import { alertFamilyOf } from "@/core/ai/cost-alert";
import type { AiRestReason } from "@/core/ai/down";
import { areaName } from "@/core/parent/text/home";
import {
  AI_REST_TEXT,
  dollars,
  instantText,
  purposeName,
  restReasonName,
  times,
} from "@/core/parent/text/usage-ai";
import { rangeEndKeyOf } from "@/core/profile/start";
import { AREAS, type Area } from "@/core/seed/structure";
import type { DeviceVerdict } from "@/core/speech/device";
import {
  type DiscardMode,
  discardNoticeShown,
} from "@/core/speech/discard-settings";
import type { TtsRestReason } from "@/core/tts/down";

export const ALERT_TEXT = {
  title: "알림 내역",
  none: "알림 없음",
  acknowledge: "확인",
  acknowledged: "확인함",
  failed: "저장하지 못함 · 잠시 뒤 다시 시도",
  /** 모르는 종류의 이름표. */
  other: "그 밖의 알림",
  lessonsGoOn: "수업은 계속할 수 있습니다.",
  /** 지운 집의 비용 알림에서 별명이 있던 자리. */
  erasedFamily: "지운 집",
} as const;

export const DEVICE_TEXT = {
  title: "기기와 알림",
  mic: "마이크",
  ai: "AI 상태",
  voice: "선생님 목소리",
  ok: "정상",
  // 마이크
  thisDevice: "이 기기",
  lastAlert: "최근 알림",
  /** 아이가 둘 이상인 집(제안). */
  childLastAlert: "이 아이의 최근 알림",
  blocked: "사용 불가",
  /** 막힌 기록이 없다는 것은 마이크가 된다는 확인이 아니다. */
  noTrouble: "사용 불가 기록 없음",
  unsupported: "이 브라우저에서 사용 불가",
  supported:
    "iPad · iPhone 은 Safari, 그 밖의 기기는 Chrome 이나 Edge 에서 사용 가능",
  recheck: "마이크 다시 확인",
  speakNow: "아무 말이나 한마디 해 주세요",
  recheckOk: "마이크 확인됨",
  recheckFailed: "확인하지 못함 · 해결 방법을 본 뒤 다시 시도",
  recheckCut: "확인이 끊김 · 다시 누르기",
  howTo: "해결 방법",
  // 마이크 행을 따로 불러오는 동안과 못 불러온 때
  loading: "불러오는 중",
  loadFailed: "마이크 상태를 불러오지 못함 · 인터넷 연결 확인",
  reload: "다시 불러오기",
  // 선생님 목소리
  deviceVoice: "기기 음성 사용",
  voiceRest: "쉬는 중 · 기기 음성으로 읽음",
  voiceAccount: "Google Cloud 콘솔에서 키와 결제 정보 확인",
  // AI 상태
  aiRest: "쉬는 중",
} as const;

/** 기기 칸의 자리 이름. 알림 내역의 '해결 방법'이 이 자리로 온다. */
export const DEVICES_ID = "devices";

/** 마이크를 켜는 길. iPad 의 메뉴 이름은 첫 실행 음성 인식 안내와 같다. */
export const MIC_HELP: readonly {
  name: string;
  paths: readonly (readonly string[])[];
}[] = [
  {
    name: "iPad · iPhone",
    paths: [
      ["설정", "일반", "키보드", "받아쓰기"],
      ["설정", "Siri 및 검색"],
      [
        "설정",
        "스크린 타임",
        "콘텐츠 및 개인정보 보호 제한",
        "Siri 및 받아쓰기",
        "허용",
      ],
      ["Safari 주소창의 단추", "웹사이트 설정", "마이크", "허용"],
      ["제어 센터", "무음 모드 끄기"],
    ],
  },
  {
    name: "컴퓨터 · Android",
    paths: [["주소창 왼쪽 단추", "마이크", "허용"]],
  },
];

/** 마이크를 쓸 수 없는 까닭(음성 인식의 오류 코드). 모르는 코드는 적지 않는다. */
const MIC_OFF = "마이크 권한이 꺼져 있음";
const NO_MIC = "마이크를 찾지 못함";
const SPEECH_OFF =
  "음성 인식이 꺼져 있음 · iPad 는 Siri 또는 받아쓰기를 켜야 함";
const NO_SOUND = "소리가 들어오지 않음";
const MIC_REASON = new Map([
  ["not-allowed", MIC_OFF],
  ["service-not-allowed", SPEECH_OFF],
  // iPad 에서 Siri · 받아쓰기가 꺼진 때 앱이 붙이는 코드
  ["dictation-disabled", SPEECH_OFF],
  ["language-not-supported", "이 기기에서 영어 음성 인식을 쓸 수 없음"],
  ["audio-capture", NO_MIC],
  ["no-api", "음성 인식을 지원하지 않는 브라우저"],
  ["no-speech", NO_SOUND],
  // 마이크 확인이 소리를 받지 못하고 끝난 때
  ["timeout", NO_SOUND],
  ["ended-without-audio", NO_SOUND],
]);
/** 다시 확인이 안 된 까닭에 이어 적는 할 일(까닭의 글마다). */
const RECHECK_NEXT = new Map([
  [MIC_OFF, "해결 방법대로 켠 뒤 다시 확인"],
  [NO_MIC, "연결을 확인"],
  [NO_SOUND, "단추를 누르고 한마디 말하기"],
]);
const VOICE_REASON: Record<TtsRestReason, string> = {
  safety_chars: "하루 글자 수 안전 상한",
  outage: "연결 장애",
  account: "계정 확인 필요",
};
export const voiceReasonName = (reason: TtsRestReason) => VOICE_REASON[reason];

// ── 알림 한 줄 ───────────────────────────────────────────────────

/** parent_alerts 한 행에서 화면이 쓰는 칸. */
export type AlertRecord = {
  id: string;
  kind: string;
  thresholdKey: string | null;
  value: unknown;
  createdAt: Date;
  acknowledgedAt: Date | null;
};
export type AlertView = {
  id: string;
  /** 알림이 생긴 시각의 글. */
  at: string;
  title: string;
  lines: string[];
  /** 이어지는 곳: 마이크 해결 방법 · AI 사용량. */
  link: "mic" | "usage" | null;
  acknowledged: boolean;
};

type Body = Pick<AlertView, "title"> & Partial<Pick<AlertView, "lines">>;
type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};
const textIn = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : null;
const numberIn = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const areaIn = (value: unknown) =>
  AREAS.find((area: Area) => area === value) ?? null;
/** 저장된 ISO 시각의 글. 읽을 수 없으면 null. */
function whenIn(value: unknown, timeZone: string): string | null {
  const at = new Date(textIn(value) ?? Number.NaN);
  return Number.isNaN(at.getTime()) ? null : instantText(at, timeZone);
}
const present = (parts: readonly (string | null | undefined)[]) =>
  parts.filter((part) => part !== null && part !== undefined);
/** '이름 · 덧붙임'. 덧붙일 것이 없으면 이름만. */
const named = (...parts: (string | null | undefined)[]) =>
  present(parts).join(" · ");

/** 달마다 하나인 알림의 기준 키 끝('…:2026-12') → '12월'. */
function monthOf(thresholdKey: string | null): string | null {
  const month = /:\d{4}-(\d{2})$/.exec(thresholdKey ?? "")?.[1];
  return month === undefined ? null : `${Number(month)}월`;
}
/** 이름과 알림 때의 값, 그때의 기준(core/ai/cost-alert 의 value). */
function measured(
  name: string,
  { actual, threshold }: Fields,
  unit: (n: number) => string,
  line: string,
  lead?: string,
): Body {
  const [now, at] = [numberIn(actual), numberIn(threshold)];
  return {
    title: now === null ? name : `${name} ${unit(now)}`,
    lines: present([
      named(lead, at === null ? null : `알림 기준 ${unit(at)}`) || null,
      line,
    ]),
  };
}
function costBody(thresholdKey: string | null, value: Fields): Body {
  const go = ALERT_TEXT.lessonsGoOn;
  // 호출 수 알림의 키 끝에는 기준 수가 붙는다. 앞 버전의 행에는 없다
  if (thresholdKey?.split(":")[0] === "ai.daily_call_alert")
    return measured("하루 AI 호출", value, times, go);
  if (thresholdKey === "ai.daily_cost_alert_usd")
    return measured("하루 AI 비용", value, dollars, go);
  const month = monthOf(thresholdKey);
  return month === null
    ? { title: "AI 비용 알림", lines: [go] }
    : measured(`${month} AI 비용`, value, dollars, go);
}
function restBody(value: Fields, timeZone: string): Body {
  const until = whenIn(value.until, timeZone);
  const cleared = whenIn(value.clearedAt, timeZone);
  const waiting = until === null ? null : `${AI_REST_TEXT.resumesAt} ${until}`;
  return {
    title: named(
      AI_REST_TEXT.title,
      restReasonName(value.reason as AiRestReason),
    ),
    lines: present([cleared === null ? waiting : `${cleared}에 풀렸습니다.`]),
  };
}
const micBody = (title: string, value: Fields, line?: string): Body => ({
  title,
  lines: present([
    textIn(value.browser),
    MIC_REASON.get(textIn(value.code) ?? ""),
    line,
  ]),
});
function rangeEndBody(thresholdKey: string | null, value: Fields): Body {
  const key = rangeEndKeyOf(thresholdKey);
  const through = numberIn(value.through);
  const name = key === undefined ? "수업" : `${areaName(key.area)} 수업`;
  return {
    title: `${name} 준비 범위`,
    lines: present([
      through === null
        ? null
        : key?.byLevel
          ? `${name}은 지금 ${through}단계가 가장 높은 단계입니다.`
          : `${name}은 ${through}단계까지 준비되어 있습니다.`,
    ]),
  };
}

const LINK = new Map<string, AlertView["link"]>([
  ["mic_unavailable", "mic"],
  ["mic_stalled", "mic"],
  ["speech_silent", "mic"],
  ["cost", "usage"],
  ["console_near_limit", "usage"],
  ["ai_rest", "usage"],
]);

function bodyOf(
  { kind, thresholdKey, value: raw }: AlertRecord,
  timeZone: string,
): Body {
  const value = fieldsOf(raw);
  const area = areaIn(value.area);
  const areaPart = area === null ? null : areaName(area);
  switch (kind) {
    case "cost":
      return costBody(thresholdKey, value);
    case "console_near_limit":
      // 더 만들지 않는 알림이다(C343). 지난 행만 보인다
      return measured(
        present([monthOf(thresholdKey), "Claude 비용"]).join(" "),
        value,
        dollars,
        "한도에 닿으면 회화와 첨삭이 멈춥니다.",
        "Anthropic 콘솔에 정해 둔 한 달 한도에 가까움",
      );
    case "call_config_check": {
      const model = textIn(value.model);
      // '갈래:HTTP 상태'에서 상태만 적는다(core/ai/failure)
      const status = textIn(value.errorCode)?.split(":").at(-1);
      return {
        title: present([
          purposeName(value.purpose as AiPurpose),
          "AI 설정 확인 필요",
        ]).join(" "),
        lines: present([
          named(
            model === null ? null : `모델 ${model}`,
            status ? `오류 ${status}` : null,
          ) || null,
        ]),
      };
    }
    case "ai_rest":
      return restBody(value, timeZone);
    case "tts_rest":
      return {
        title: named(
          "선생님 목소리 쉬는 중",
          VOICE_REASON[value.reason as TtsRestReason],
        ),
        lines: ["기기 음성으로 읽습니다."],
      };
    case "talk_safety_cap":
      return {
        title: "긴 회화를 앱이 마무리함",
        lines: ["대화가 너무 길어져 앱이 끝맺었습니다."],
      };
    case "feedback_failed":
      return {
        title: "글 하나를 첨삭하지 못함",
        lines: ["그 수업을 다시 고르면 새로 쓸 수 있습니다."],
      };
    case "mic_unavailable":
      return micBody("마이크 사용 불가", value);
    case "mic_stalled":
      return micBody("마이크 멈춤", value, "앱을 닫았다 다시 열어 주세요");
    case "speech_silent":
      // 이름이 곧 까닭이라 까닭 줄은 두지 않는다
      return micBody(
        "말소리가 들어오지 않음",
        { browser: value.browser },
        "아이가 말하지 않았을 수도 있습니다.",
      );
    case "seed_range_end_near":
      return rangeEndBody(thresholdKey, value);
    case "alphabet_sound":
      return { title: named(areaPart, "알파벳과 소리부터 시작") };
    case "speaking_placement_listening":
      return { title: "말하기 배치 평가의 일부를 듣기로 봄" };
    default:
      return { title: ALERT_TEXT.other };
  }
}

/** 알림 한 줄의 글. 다른 집의 비용 알림이면 별명(familyNames)을 앞에 붙인다. AI 사용량 화면은 우리 집의 것만 보이므로 그리로 잇지 않는다. */
export function alertViewOf(
  row: AlertRecord,
  timeZone: string,
  familyNames: ReadonlyMap<string, string> = new Map(),
): AlertView {
  const { familyId, thresholdKey } = alertFamilyOf(row.thresholdKey);
  const { title, lines = [] } = bodyOf({ ...row, thresholdKey }, timeZone);
  return {
    id: row.id,
    at: instantText(row.createdAt, timeZone),
    title:
      familyId === null
        ? title
        : named(familyNames.get(familyId) ?? ALERT_TEXT.erasedFamily, title),
    lines,
    link: familyId === null ? (LINK.get(row.kind) ?? null) : null,
    acknowledged: row.acknowledgedAt !== null,
  };
}

/** AI 상태의 마지막 확인('정상 · 12월 28일 14:02 확인'). */
export const aiOkText = (at: Date | null, timeZone: string) =>
  named(
    DEVICE_TEXT.ok,
    at === null ? null : `${instantText(at, timeZone)} 확인`,
  );

export const openCountText = (n: number) => `확인 전 ${n}건`;
export const badgeText = (n: number) => `확인하지 않은 알림 ${n}건`;
/** 줄마다 다른 접근 이름(보이는 글이 끝에 그대로 든다). */
export const acknowledgeName = ({ at, title }: AlertView) =>
  `${at} ${title} ${ALERT_TEXT.acknowledge}`;

// ── 마이크 ───────────────────────────────────────────────────────

/** 이 브라우저의 마이크 상태 줄. stored 는 이 브라우저에 저장된 '쓸 수 없음'이다. */
export function micStateLines({
  verdict,
  stored,
  timeZone,
}: {
  verdict: DeviceVerdict["verdict"];
  stored: { code: string; at: string } | null;
  timeZone: string;
}): string[] {
  if (verdict !== "ok") return [DEVICE_TEXT.unsupported, DEVICE_TEXT.supported];
  if (stored === null) return [DEVICE_TEXT.noTrouble];
  return present([
    named(DEVICE_TEXT.blocked, whenIn(stored.at, timeZone)),
    MIC_REASON.get(stored.code),
  ]);
}

/** 확인이 끝나기 전에 앱이 끊음(쪽을 떠나거나 숨김). 마이크의 실패가 아니다. */
export const recheckCut = (code: string | null) =>
  code?.startsWith("interrupted-") === true;

/** 다시 확인이 안 된 까닭과 할 일. 까닭을 모르면 해결 방법을 보라고만 적는다. */
export function recheckFailedText(code: string | null): string {
  if (recheckCut(code)) return DEVICE_TEXT.recheckCut;
  const reason = MIC_REASON.get(code ?? "");
  return reason === undefined
    ? DEVICE_TEXT.recheckFailed
    : named(reason, RECHECK_NEXT.get(reason));
}

/** iPad 부모 줄(AC-24d). 첫 실행 음성 인식 안내의 글과 같고, 같은지는 tests/unit/parent-alert-text 가 본다. */
export function micDiscardLine(
  mode: DiscardMode,
  verdict: Pick<DeviceVerdict, "name">,
): string | undefined {
  if (!discardNoticeShown(mode, verdict)) return undefined;
  const device = /^iPhone( |$)/.test(verdict.name) ? "아이폰" : "아이패드";
  return `${device}에서는 선생님이 말하는 동안에도 마이크가 켜져 있어서 화면 위에 주황색 표시가 보여요. 그동안 들린 소리도 ${device}의 음성 인식이 처리하지만, 앱은 소리를 녹음하지 않고 그 말을 글로도 남기지 않아요`;
}
