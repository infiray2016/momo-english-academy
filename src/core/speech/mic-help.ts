// 마이크가 막혔을 때 그 기기에서 할 일 한 줄(13절 C364, 순수 함수). 막힘 판이 막힘 이름 아래에 보인다. 켜면 되는 기기에는 켜는 길을, 그
// 브라우저로는 되지 않는 기기에는 되는 브라우저를 알린다. 메뉴 이름은 부모 화면의 긴 길(core/parent/text/alerts 의 MIC_HELP)과 같다.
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

export type MicHelp = {
  line: string;
  /** 이 브라우저로는 되지 않아 다른 브라우저로 열어야 하는가(여는 단추를 함께 둔다). */
  elsewhere: boolean;
};

const here = (line: string): MicHelp => ({ line, elsewhere: false });

/**
 * 할 일 한 줄. kind 는 막힘 이름, code 는 이 브라우저에 남은 까닭(없으면 undefined), inApp 은 앱 안 브라우저인가. 할 일을 모르면 undefined.
 */
export function micHelpOf(
  { name, verdict }: Pick<DeviceVerdict, "name" | "verdict">,
  {
    kind,
    code,
    inApp,
  }: {
    kind: "needsMic" | "stalled" | "silent";
    code: string | undefined;
    inApp: boolean;
  },
): MicHelp | undefined {
  if (kind === "silent") return undefined;
  const ios = /^(iPad|iPhone)( |$)/.test(name);
  const elsewhere: MicHelp = {
    line: ios ? MIC_HELP_LINE.openSafari : MIC_HELP_LINE.openChrome,
    elsewhere: true,
  };
  // 음성 인식이 되는 것으로 알려진 브라우저. 여기서는 다른 브라우저를 권하지 않는다
  const known =
    !inApp && (ios ? / (Safari|Chrome)\b/ : / (Chrome|Edge)\b/).test(name);
  if (verdict !== "ok" || inApp) return elsewhere;
  if (kind === "stalled") return known ? undefined : elsewhere;
  switch (code) {
    case "not-allowed": {
      if (!ios) return here(MIC_HELP_LINE.address);
      const app = / (Chrome|Edge|Firefox|Whale|Opera)\b/.exec(name)?.[1];
      if (app !== undefined) return here(MIC_HELP_LINE.iosApp(app));
      return known ? here(MIC_HELP_LINE.safari) : elsewhere;
    }
    case "service-not-allowed":
    // Siri · 받아쓰기가 꺼진 iPad 에서 앱이 붙이는 코드
    case "dictation-disabled":
      if (!known) return elsewhere;
      return here(ios ? MIC_HELP_LINE.dictation : MIC_HELP_LINE.address);
    case "audio-capture":
      return here(MIC_HELP_LINE.connect);
    case "no-api":
    case "language-not-supported":
      return known ? undefined : elsewhere;
    default:
      return undefined;
  }
}
