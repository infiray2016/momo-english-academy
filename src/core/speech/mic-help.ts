// 마이크가 꺼져 있을 때 그 기기에서 켜는 길 한 줄(13절 C364, 순수 함수). 막힘 판이 '마이크가 필요해요' 아래에 보인다. 부모 화면의 긴 길
// (core/parent/text/alerts 의 MIC_HELP)과 같은 메뉴 이름을 쓴다.
import type { DeviceVerdict } from "./device";

export const MIC_HELP_LINE = {
  safari:
    "주소창의 단추를 누르고 '웹사이트 설정'에서 마이크를 '허용'으로 바꿔 주세요",
  iosApp: (browser: string) =>
    `기기의 '설정'에서 ${browser}를 찾아 마이크와 음성 인식을 켜 주세요`,
  address: "주소창 왼쪽 단추를 누르고 마이크를 '허용'으로 바꿔 주세요",
  dictation: "기기의 '설정 → 일반 → 키보드'에서 받아쓰기를 켜 주세요",
  openSafari: "Safari 에서 열면 말할 수 있어요",
  openChrome: "Chrome 에서 열면 말할 수 있어요",
  connect: "마이크가 연결되어 있는지 봐 주세요",
} as const;

/** Siri · 받아쓰기가 꺼져 있을 때의 코드(뒤엣것은 앱이 붙인다). */
const DICTATION_CODES = ["service-not-allowed", "dictation-disabled"];

/**
 * 켜는 길 한 줄. code 는 이 브라우저에 남은 까닭(없으면 undefined), inApp 은 앱 안 브라우저인가. 까닭을 모르면 undefined(줄을 두지 않는다).
 */
export function micHelpLineOf(
  verdict: Pick<DeviceVerdict, "name" | "verdict">,
  code: string | undefined,
  inApp: boolean,
): string | undefined {
  const ios = /^(iPad|iPhone)( |$)/.test(verdict.name);
  if (verdict.verdict !== "ok" || inApp || code === "no-api") {
    return ios ? MIC_HELP_LINE.openSafari : MIC_HELP_LINE.openChrome;
  }
  if (code === undefined) return undefined;
  if (code === "audio-capture") return MIC_HELP_LINE.connect;
  // 앱 안 화면이나 홈 화면에 더한 앱은 브라우저 이름을 밝히지 않는다. 여기서는 받아쓰기를 켜도 되지 않는다
  if (ios && verdict.name.includes("기타 브라우저")) {
    return MIC_HELP_LINE.openSafari;
  }
  if (ios && DICTATION_CODES.includes(code)) return MIC_HELP_LINE.dictation;
  if (code !== "not-allowed" && code !== "service-not-allowed") {
    return undefined;
  }
  if (!ios) return MIC_HELP_LINE.address;
  const app = /^(?:iPad|iPhone) (Chrome|Edge|Firefox|Whale|Opera)\b/.exec(
    verdict.name,
  )?.[1];
  return app === undefined ? MIC_HELP_LINE.safari : MIC_HELP_LINE.iosApp(app);
}
