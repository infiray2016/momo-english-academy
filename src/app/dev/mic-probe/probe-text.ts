// 마이크 점검 쪽(/dev/mic-probe)의 글(브리프 task-mic-probe 2026-11-06, fix 1 · fix 2 · fix 7 '자동 W 라운드' — 진짜 세션을 열 때만 크게
// '지금 apple 이라고 말해요', 그 밖에는 '기다려요'만, 분석 10.18.3 X-2). 어른(요청자)이 iPad 로 15분 안에 쓰는 관찰
// 도구라 아이 화면 원칙 밖이다(선생님 관찰 쪽과 같음). e2e 가 같은 글을 읽도록 React 없는 모듈로 둔다. 순수 모듈이다.
import type {
  DDirect,
  DEntry,
  DHold,
  DListen,
  DNatural,
  DNext,
  DNotes,
  DStuck,
  DVerdict,
  DWay,
} from "./d-round";
import type { LSummary, LWay, LWordCount } from "./l-count";
import type { LView } from "./l-round";
import type { LSayView } from "./l-sound";
import {
  type AHeard,
  type AVolume,
  type ResetStep,
  type Strategy,
  V_COMPARE_LABEL,
} from "./probe-log";
import {
  S_ALL_ARMS,
  type SArm,
  type SEnd,
  type SFirst,
  type SRung,
  type SSummary,
  type STripKind,
  type STripOff,
  type SView,
} from "./s-round";
import type { VHold, VSaid, VSilent, VVerdict } from "./v-round";

export const MIC_TEXT = {
  title: "마이크 점검(프리뷰 전용)",
  // A 라운드(브리프 task-probe 2026-11-10 — 받아 온 소리): 소리 내는 길 셋을 견준다. 큰 글씨는 W 라운드 글을 같이 쓴다
  roundAStart: "자동 A 라운드(받아 온 소리)",
  // 검토 I-1 · M-4(task-rev-probe 2026-11-10): 무음 모드이거나 음량이 낮으면 Web Audio 소리가 나지 않은 채 기록만 정상으로 남고,
  // 쪽 이동으로 들어오면 '시작 전 읽기 0번'이 맞지 않으므로 첫머리에 무음 모드 · 음량 · 새로 고침을 안내한다
  roundAGuide:
    "시작하기 전에 iPad 의 무음 모드(제어 센터의 종 모양 단추)를 끄고 음량을 반 넘게 올려요. 이 쪽은 주소를 직접 열거나 새로 고친 뒤에 시작해요. '자동 A 라운드' 단추를 한 번 누르고 iPad 를 앞에 둔 채 기다려요. 화면에 큰 글씨로 '지금 apple 이라고 말해요'가 나올 때만 'apple' 이라고 말해요. 영어 문장 소리가 나와도 따라 하지 않아요. 소리가 날 때마다 크기가 같은지도 들어 봐요. 도중에 '한 번 더 눌러 주세요' 단추가 나오면 그 단추를 한 번 눌러요. '쉬는 중'이 나오면 45초쯤 그대로 기다려요. 말하지 않아도 라운드는 끝까지 돌아요. 끝에 물음이 두 번 나오면 들은 대로 단추를 한 번씩 눌러요. '끝났어요'가 나오면 끝이에요.",
  roundACount: (count: number, minutes: number) =>
    `길마다 ${count}번(${minutes}분쯤)`,
  roundACountLabel: "도는 횟수",
  roundATap: "한 번 더 눌러 주세요",
  roundATapNote: (via: string) =>
    `다음 소리 길(${via})은 누른 뒤에만 소리가 나요. 단추를 누르면 이어서 돌아요.`,
  roundASynthUsed: (calls: number) =>
    `이 쪽에서 이미 읽기(speechSynthesis)를 ${calls}번 불렀어요. 새로 고침 뒤에 시작해 주세요.`,
  roundAReload: "새로 고침",
  roundAStartAnyway: "새로 고치지 않고 그대로 시작",
  // 읽기 뒤 다시 재생(M6): 두 소리를 차례로 내고 들렸는지 묻는다(첫 번째 Web Audio · 두 번째 오디오 요소 — 화면에는 차례만 보인다)
  roundAAfter: (n: number) =>
    n === 1 ? "첫 번째 소리가 나는 중이에요" : "두 번째 소리가 나는 중이에요",
  roundAAsk: "방금 두 소리가 들렸나요?",
  roundAHeard: {
    both: "둘 다 들렸어요",
    first: "첫 번째만 들렸어요",
    second: "두 번째만 들렸어요",
    none: "둘 다 안 들렸어요",
  } satisfies Record<AHeard, string>,
  roundAAskVolume: "듣기가 켜진 동안 소리가 작아졌나요?",
  roundAVolume: {
    same: "그대로였어요",
    quieter: "작아졌어요",
    unknown: "모르겠어요",
  } satisfies Record<AVolume, string>,
  roundADone: "끝났어요",
  // fix 8: '자동 W 라운드 2'(브리프 task-mic-probe-fix8 — 안내 글은 브리프 그대로)
  round2Start: "자동 W 라운드 2",
  round2Guide:
    "'자동 W 라운드 2' 단추를 한 번 누르고 iPad 를 앞에 둔 채 기다려요. 화면에 큰 글씨로 '지금 apple 이라고 말해요'가 나올 때만 'apple' 이라고 말해요. '이제 banana 라고 말해요'가 나오면 'banana' 라고 말해요. 선생님 목소리나 '띵' 소리가 나와도 따라 하지 않아요. 중간에 45초 동안 '쉬는 중'이 나오면 그대로 기다려요. '끝났어요'가 나오면 끝이에요.",
  round2Rest: (seconds: number) => `쉬는 중 · 남은 ${seconds}초`,
  round2Done: "끝났어요",
  roundStart: "자동 W 라운드",
  roundGuide:
    "'자동 W 라운드' 단추를 한 번 누르고, iPad 를 앞에 둔 채 기다려요. 화면에 큰 글씨로 '지금 apple 이라고 말해요'가 나올 때만 'apple' 이라고 말해요. 마지막에 '이제 banana 라고 말해요'가 한 번 나와요. 그 밖에는 말하지 않고, 선생님 목소리가 나와도 따라 하지 않아요. 화면에 '끝났어요'가 나오면 끝이에요.",
  roundWait: "기다려요",
  roundRest: (seconds: number) => `준비 중 · 남은 ${seconds}초`,
  roundSay: "지금 apple 이라고 말해요",
  roundSayNext: "이제 banana 라고 말해요",
  roundDone: (n: number, m: number) => `끝났어요 · 진짜 살아남 ${n}/${m}`,
  autoStart: "자동 측정 시작(혼자 4분쯤)",
  autoGuide:
    "한 번 누르면 쪽이 혼자 순서를 돌려요. 말하지 않아도 돼요. 화면을 켜 둔 채 이 쪽에 머물러 주세요(결과는 서버 기록으로 가요).",
  autoStep: (index: number, total: number, label: string) =>
    `자동 측정 ${index}/${total} · ${label}`,
  autoRunning: "도는 중이에요",
  autoWait: (seconds: number) => `다음까지 ${seconds}초`,
  autoWebAudioOff: "무음 WebAudio 끄기",
  autoDone: "끝났어요. 이제 한 낱말 확인",
  logStats: (sent: number, failed: number) =>
    `서버 기록: 보냄 ${sent} · 실패 ${failed}`,
  guide:
    "단추를 누를 때마다 'apple' 처럼 한 낱말만, 다른 말 없이 말해 주세요. E 는 '사과'.",
  pressGuide:
    "F · G · H · I 는 '지금 눌러 말하세요'가 보이면 '지금 눌러 말하기'를 눌러 말해 주세요(G 는 읽는 도중에 눌러요).",
  reloadGuide:
    "안 되면 새로 고침 뒤 '지금 한 일'을 고르고 A 를 다시 눌러 보세요(새로 고침으로 회복되는지도 알고 싶어요)",
  newTabMark: "새 탭",
  newTabGuide:
    "새 탭이에요. 'M 새 탭에서 듣기'를 세 번 눌러 주세요. 끝나면 이 탭을 닫고 처음 탭에서 '기록 복사'를 눌러 주세요.",
  envHeading: "이 기기",
  userAgent: "UA",
  device: "기기",
  touchPoints: "터치 점",
  platform: "platform",
  micPermission: "마이크 권한",
  tab: "탭 표지",
  tabFirst: "이 쪽에서 첫 듣기",
  tabNote:
    "새 탭 · 사파리 종료 뒤가 아니면 탭 상태는 몰라요(같은 탭에서 앱이 먼저 음성 인식을 썼는지는 가르지 못해요)",
  navigation: "연 방법",
  openedAt: "연 때",
  visibility: "화면",
  audioSession: "audioSession.type",
  webAudio: "무음 WebAudio",
  webAudioOff: "꺼짐",
  webAudioStop: "무음 WebAudio 끄기",
  recognition: "인식",
  load: "쪽 연 횟수",
  yes: "예",
  no: "아니요",
  none: "없음",
  resetLabel: "지금 한 일(다음 기록부터 붙어요)",
  reset: {
    "as-is": "그대로",
    reload: "새로 고침 뒤",
    "new-tab": "새 탭 뒤",
    "safari-quit": "사파리 종료 뒤",
    reboot: "재시동 뒤",
    dictation: "받아쓰기 확인 뒤",
    "pause-45": "45초 쉼 뒤",
    "pause-90": "90초 쉼 뒤",
  } satisfies Record<ResetStep, string>,
  strategy: {
    A: "A 그냥 듣기",
    B: "B 빠른 시작이면 다시 듣기",
    C: "C 누르자마자 듣기",
    D: "D 읽기 끝 뒤 자동 시작(누름 밖)",
    E: "E 한국어 듣기",
    F: "F 읽기 끝 뒤 누름",
    G: "G 읽는 중 누름",
    H: "H 무음 읽기 뒤 누름",
    I: "I 앱 첫 차례 재현(무음 읽기 · 선생님 인사 · 쉼 뒤 누름)",
    K: "K 무음 WebAudio 켜 둔 채 듣기",
    "L-transient": "L transient 로 두고 듣기",
    "L-transient-solo": "L transient-solo 로 두고 듣기",
    "L-ambient": "L ambient 로 두고 듣기",
    "L-playback": "L playback 으로 두고 듣기",
    M: "M 새 탭에서 첫 듣기(새 탭을 열어요)",
    S: "S 한 세션 계속 듣기(10초 간격으로 세 번 말하기)",
    S2: "S2 세션 중 읽기(한 번 말한 뒤 읽기, 두 번 더 말하기)",
    T: "T abort 로 끝낸 뒤 한 번 더",
    "T-next": "T 뒤 한 번 더(A 꼴)",
    W3: "W3 버림 3초 → 진짜",
    W10: "W10 버림 10초 → 진짜",
    W25: "W25 버림 25초 → 진짜",
    WR: "WR 자동 W 라운드",
    WR2: "WR2 자동 W 라운드 2",
    AR: "AR 자동 A 라운드(받아 온 소리)",
    VR: "VR V 라운드(소리 크기)",
  } satisfies Record<Strategy, string>,
  newTabListen: "M 새 탭에서 듣기",
  newTabOpened:
    "새 탭을 열었어요 · 새 탭에서 'M 새 탭에서 듣기'를 눌러 주세요. 안 열렸으면 팝업 차단을 끄거나, 새 탭에 이 주소 끝에 #newtab 을 붙여 열어 주세요",
  idle: "단추를 눌러 주세요",
  speaking: (strategy: Strategy) => `${strategy} 읽어 주는 중이에요`,
  speakingPressable: (strategy: Strategy) =>
    `${strategy} 읽어 주는 중이에요 · 읽는 동안 '지금 눌러 말하기'를 눌러 주세요`,
  pausing: (strategy: Strategy) => `${strategy} 잠깐 쉬는 중이에요`,
  awaitPress: "지금 눌러 말하세요",
  awaitFollowUp:
    "이어서 '지금 눌러 말하기'를 눌러 한 번 더 말해 주세요(T 뒤 A)",
  pauseNone: "아직 끝난 듣기가 없어요",
  pause: (seconds: number) => `앞 듣기 끝난 뒤 ${seconds}초`,
  pauseNote:
    "이 쪽에서 앞 듣기가 끝난 뒤 지난 시간이에요(기록의 '앞 끝 뒤'와 같은 기준). 45초 · 90초 쉼을 셀 때 써요",
  pressNow: "지금 눌러 말하기",
  speakInSession: "세션 중 읽기(줄을 비우고 읽어요, 듣기는 그대로)",
  unlock: "읽기 제약 풀기(무음 읽기만, 듣기 없음)",
  unlockLine: (started: boolean, ended: boolean, error: string | null) =>
    `읽기 제약 풀기: 시작 알림 ${started ? "예" : "아니요"} · 끝 알림 ${ended ? "예" : "아니요"}${error === null ? "" : ` · 오류 ${error}`}`,
  decoySpeakToggle: (on: boolean) =>
    `W 읽기: ${on ? "켬(버림 중 2초 때 읽어요)" : "끔"} · 눌러서 바꿔요`,
  decoyRunning: "기다려요",
  decoyReal: "지금 apple 이라고 말해요",
  beep: "WebAudio 소리 1초",
  beepLine: (state: string) => `WebAudio 소리: ${state}`,
  listening: (strategy: Strategy, attempt: number) =>
    `${strategy} 듣는 중이에요 · 시도 ${attempt}`,
  stop: "멈추기",
  lastHeard: (text: string) => `들은 글: ${text}`,
  lastNothing: "들은 글이 없어요",
  noRecognition: "이 브라우저에는 음성 인식이 없어요",
  summaryHeading: "전략별 성공률",
  recordsHeading: "기록",
  recordsNote:
    "ms 는 그 시도의 start 호출 기준이에요. as audiostart · ss soundstart · sp speechstart",
  noRecords: "아직 기록이 없어요",
  copy: "기록 복사",
  copied: "복사했어요 · 대화창에 붙여 넣어 주세요",
  copyFailed:
    "복사하지 못했어요 · 아래 글을 길게 눌러 전체 선택 뒤 복사해 주세요",
  clear: "기록 지우기",
  cleared: "기록을 지웠어요",
  saveFailed:
    "기록을 이 기기에 저장하지 못했어요 · 새로 고침 · 탭 닫기 전에 '기록 복사'를 먼저 눌러 주세요",
} as const;

/** V 라운드(브리프 2026-12-23 통화 음량 — 요청자가 iPad 로 혼자 한다)의 글. 한 화면에 할 일 하나, 쉬운 말로만 쓴다. */
export const V_TEXT = {
  start: "소리 크기 점검 시작(V 라운드)",
  guide:
    "선생님 목소리가 왜 작아지는지 알아보는 점검이에요. 5분쯤 걸려요. 먼저 iPad 의 무음 모드를 끄고, 이어폰은 빼 주세요. 화면이 시키는 대로 볼륨을 맞춘 다음, 영어 소리가 날 때마다 '크게 · 작게 · 안 들림' 가운데 하나를 눌러요. '지금 apple 이라고 말해요'가 크게 나오면 'apple' 이라고 한 번 말해요. 마이크를 써도 되는지 물으면 '허용'을 눌러요. 볼륨은 준비할 때만 만지고, 그 뒤로는 그대로 두세요.",
  usedBefore:
    "이 쪽에서 다른 점검을 먼저 했어요. 쪽을 새로 연 다음에 시작해 주세요.",
  refresh: "쪽 새로 열기",
  low: "볼륨을 1 ~ 2칸으로 내려 주세요",
  lowNote:
    "영어 소리가 되풀이돼요. iPad 옆의 볼륨 단추로 작게 들릴 때까지 내려요.",
  lowDone: "내렸어요",
  high: "볼륨을 끝까지 올려 주세요",
  highNote:
    "소리가 되풀이되는 동안 볼륨 단추로 올려요. 소리가 커질 수 있으니 iPad 를 귀에서 조금 떼어 놓아요.",
  highDone: "올렸어요",
  listen: "소리를 들어 보세요",
  ask: "조금 전 영어 소리가 어떻게 들렸나요?",
  redo: "이번 소리는 크게 들려야 해요. 볼륨을 다시 맞춰 볼까요?",
  redoNote: "그대로 이어 하면 끝에 판정이 나오지 않아요.",
  redoAgain: "다시 맞추기",
  redoSkip: "그대로 이어 하기",
  compare: "마지막 두 소리를 견주어 보세요. 둘째 소리는 어땠나요?",
  reload: "거의 다 왔어요. 쪽을 새로 열게요",
  reloadNote:
    "단추를 누르면 화면이 한 번 새로 열려요. 볼륨은 만지지 말고 그대로 두세요.",
  reloadGo: "새로 열기",
  resume: "이제 소리를 두 번만 더 들어요",
  resumeGo: "소리 듣기",
  failed: "소리나 마이크를 열지 못했어요. 쪽을 새로 연 다음 다시 해 주세요.",
  denied: "마이크를 허용해 주세요",
  deniedNote:
    "마이크를 쓸 수 없어서 점검을 멈췄어요. 단추를 눌러 쪽을 새로 연 다음 다시 시작하고, 마이크를 써도 되는지 물으면 '허용'을 눌러요. 묻지 않으면 사파리 주소 칸의 웹사이트 설정에서 마이크를 '허용'으로 바꿔 주세요.",
  silent: "점검하는 동안 무음 모드가 꺼져 있었나요?",
  silentAnswer: {
    off: "예, 꺼져 있었어요",
    on: "아니요, 켜져 있었어요",
    unknown: "모르겠어요",
  } satisfies Record<VSilent, string>,
  said: "'지금 apple 이라고 말해요'가 나올 때마다 'apple' 이라고 말했나요?",
  saidAnswer: {
    yes: "예, 매번 말했어요",
    no: "아니요, 말하지 않은 때가 있어요",
    unknown: "모르겠어요",
  } satisfies Record<VSaid, string>,
  version: "iPadOS 버전을 적어 주세요",
  versionNote:
    "설정 앱의 '일반 → 정보'에 있어요(예: 27.0.1). 모르면 비워 두고 '다음'을 눌러도 돼요.",
  versionNext: "다음",
  done: "끝났어요. 고마워요!",
  noVerdict:
    "앞에서 누른 답이 이 iPad 에 남아 있지 않아 판정을 보여 드리지 못해요.",
} as const;

/** 보류의 까닭과 다시 할 일(한 줄). */
const V_HOLD_TEXT: Record<VHold, string> = {
  "silent-on":
    "무음 모드가 켜져 있었어요. 무음 모드를 끄고 처음부터 다시 해 주세요.",
  "silent-unknown":
    "무음 모드가 꺼져 있었는지 알 수 없어요. 무음 모드가 꺼졌는지 보고 처음부터 다시 해 주세요.",
  unmeasured:
    "마이크나 소리가 제대로 바뀌지 않아 재지 못한 차례가 있어요. 쪽을 새로 열고 처음부터 다시 해 주세요.",
  "not-ready":
    "준비 뒤 첫 소리가 '크게'로 확인되지 않았어요. 둘째 준비에서 볼륨을 끝까지 올리고 처음부터 다시 해 주세요.",
  "no-quiet":
    "'작게' 들린 소리가 한 번도 없었어요. 첫 준비에서 볼륨을 1 ~ 2칸까지 내리고 처음부터 다시 해 주세요.",
  mixed:
    "똑같이 낸 소리 세 번의 답이 서로 달랐어요. 볼륨을 도중에 만지지 말고 처음부터 다시 해 주세요.",
  "not-said":
    "'apple' 을 말하지 않은 때가 있어 마이크가 들었는지 알 수 없어요. 말하라고 나올 때마다 말하면서 처음부터 다시 해 주세요.",
};

/** 끝 화면의 한 줄 판정(요청자가 그대로 읽어 알려 준다). */
export function vVerdictText(verdict: VVerdict): string {
  switch (verdict.path) {
    case "ga": {
      const cut =
        verdict.cutTried === 0
          ? "소리를 도중에 끊은 뒤에 마이크가 듣는지는 재지 못했어요"
          : `소리를 도중에 끊은 뒤에는 마이크가 ${verdict.cutTried}번 가운데 ${verdict.cutHeard}번 들었어요`;
      const type =
        verdict.typeTried === 0
          ? " 소리가 나가는 길을 바꾸는 점검은 재지 못했지만, 이 판정에는 필요 없어요."
          : "";
      return `판정 가: 선생님이 말하는 동안 마이크를 닫으면 돼요(${cut}).${type}`;
    }
    case "na":
      return "판정 나: 마이크를 닫고, 소리가 나가는 길도 함께 바꿔야 해요.";
    case "da": {
      const type = verdict.typeRefused
        ? " 이 iPad 는 소리가 나가는 길을 바꾸는 기능을 받지 않았어요."
        : "";
      return `판정 다: 마이크는 지금처럼 두고, 소리를 더 크게 내야 해요(소리를 키워 보니: ${verdict.compare === null ? "재지 못했어요" : V_COMPARE_LABEL[verdict.compare]}).${type}`;
    }
    case "hold":
      return `판정 보류: ${V_HOLD_TEXT[verdict.why]}`;
  }
}

/** D 라운드(브리프 2026-12-23 밤 수업 마이크 — 요청자가 iPad 로 혼자 한다)의 글. 할 일은 한 번에 하나만 크게 보인다. */
export const D_TEXT = {
  title: "직접 입력 점검(D 라운드)",
  guide:
    "마이크가 소리를 못 받을 때, 다른 길로는 소리가 들어오는지 알아보는 점검이에요. 5 ~ 10분 걸려요. 이어폰을 빼고, 새 탭에서 시작해 주세요. '지금 할 일'의 검은 단추만 차례로 누르고, '지금 apple 이라고 말해요'가 나올 때마다 'apple' 이라고 말해요. 끝날 때까지 쪽을 새로 고치지 않아요. 녹음하지 않고 소리 크기 숫자만 재요.",
  nowHeading: "지금 할 일",
  directOn: "직접 입력: 반향 제거 켬",
  directOff: "직접 입력: 반향 제거 끔",
  cut: "무음 만들기(듣기 되풀이)",
  once: "브라우저 인식 한 번",
  natural: "끊지 않는 듣기 되풀이",
  silentNow: "무음 상태예요. 새로 고치지 말고 이어서 해요.",
  read: "영어를 듣고 기다려요",
  tap: "말하기",
  wait: "기다려요",
  say: "지금 apple 이라고 말해요",
  finish: "다 말했어요",
  ending: "이번 듣기가 저절로 끝나면 멈춰요",
  said: "소리가 안 들어왔어요. 방금 'apple' 이라고 말했나요?",
  saidYes: "예, 말했어요",
  saidNo: "아니요 · 모르겠어요",
  stop: "멈추기",
  denied:
    "마이크를 허용해 주세요. 마이크를 써도 되는지 물으면 '허용'을 눌러요. 묻지 않으면 사파리 주소 칸의 웹사이트 설정에서 마이크를 '허용'으로 바꿔요.",
  stuck: "듣기가 저절로 끝나지 않아서 이 탭에서는 더 할 수 없어요.",
  freeHeading: "따로 누르는 단추",
  freeNote:
    "차례가 섞이면 판정이 보류돼요. 새 탭에서 '끊지 않는 듣기'만 할 때 써요.",
  linesHeading: "잰 것(새것이 위)",
} as const;

/** 끊지 않는 듣기가 끝나지 않은 탭에서 할 일. 한 문장에 하나씩 차례로 보인다. */
export const D_STUCK_STEPS: Record<DStuck, readonly string[]> = {
  judged: [
    "위의 판정 줄이 보이게 화면을 캡처해요.",
    "이 탭을 닫아요.",
    "새 탭에서 이 쪽을 다시 열어요.",
    "아래쪽 '따로 누르는 단추'에서 '끊지 않는 듣기 되풀이'만 눌러요.",
  ],
  alone: [
    "이 화면을 캡처해요.",
    "이 탭을 닫아요.",
    "캡처한 화면을 알려 주세요. 여기서 끝이에요.",
  ],
  early: [
    "이 화면을 캡처해요.",
    "이 탭을 닫아요.",
    "새 탭에서 이 쪽을 다시 열어요.",
    "검은 단추를 처음부터 차례로 눌러요.",
  ],
};

/** 지금 할 일(한 줄). */
export function dNextText(next: DNext): string {
  switch (next.step) {
    case "base":
      return next.echo === "on"
        ? "먼저 마이크가 멀쩡할 때의 소리 크기를 재요(반향 제거 켬). 단추를 누르고 iPad 가까이에서 'apple' 이라고 말해요."
        : "한 번 더 재요(반향 제거 끔). 단추를 누르고 iPad 가까이에서 'apple' 이라고 말해요.";
    case "make":
      return "'무음 상태예요'가 나올 때까지 듣기를 되풀이해요. '말하기'를 누르고 'apple' 이라고 말한 다음 '다 말했어요'를 눌러요.";
    case "no-silence":
      return "열두 번 넘게 들어 봤는데 무음 상태가 되지 않았어요. 여기서 그만하고 알려 주셔도 되고, 한 번 더 해 봐도 돼요.";
    case "compare":
      return `새로 고치지 않고 바로 재요(반향 제거 ${next.echo === "on" ? "켬" : "끔"}). 단추를 누르고 iPad 가까이에서 'apple' 이라고 말해요.`;
    case "once":
      return "쉬지 말고 바로 브라우저 인식을 한 번만 해요. '말하기'를 누르고 'apple' 이라고 말한 다음 '다 말했어요'를 눌러요.";
    case "natural":
      return "두 판을 다 했어요. 이번에는 단추로 끊지 않고 들어요. 다섯 번 나오는 동안 '지금 apple 이라고 말해요'가 보일 때마다 'apple' 이라고 말하고, 저절로 끝나기를 기다려요.";
    case "new-tab":
      return "이 탭에서는 더 잴 수 없어요. 이 탭을 닫고 새 탭에서 이 쪽을 다시 열어 처음부터 해 주세요.";
    case "fresh":
      return "이 탭에서 할 일은 다 했어요. 판정 줄을 화면에 담아 두고 이 탭을 닫아요. 새 탭에서 이 쪽을 다시 열고 아래의 '끊지 않는 듣기 되풀이'만 눌러 주세요.";
    case "done":
      return "끝났어요. 고마워요! 위의 '끊지 않는 듣기' 줄을 알려 주세요.";
    case "report":
      return `세 번 이어서 재지 못했거나 소리가 너무 작았어요. 여기서 그만해요. 이 줄을 그대로 알려 주세요: ${dEntryText(next.last)}`;
  }
}

const LEVEL_TEXT = {
  sound: "소리 있음",
  faint: "소리가 너무 작아요",
  silent: "무음",
} as const;
const D_HOLD_TEXT: Record<DHold, string> = {
  "no-base":
    "마이크가 멀쩡할 때의 소리 크기를 먼저 재지 않았어요. 이 탭을 닫고 새 탭에서 처음부터 다시 해 주세요.",
  "base-silent":
    "처음 잴 때부터 소리가 안 들어왔어요. 이 탭을 닫고 새 탭에서 처음부터 다시 해 주세요.",
  "not-applied":
    "이 iPad 가 반향 제거를 켜고 끄라는 말을 따르지 않아 둘을 견줄 수 없어요. 이 줄을 그대로 알려 주세요.",
  mixed: "차례가 섞였어요. '무음 만들기'부터 다시 해 주세요.",
  odd: "반향 제거를 켰을 때만 소리가 들어왔어요. 미리 생각하지 못한 결과라 이 줄을 그대로 알려 주세요.",
  rested:
    "브라우저 인식이 다시 들렸지만, 오래 쉬어서 저절로 풀렸을 수 있어요. 이 줄을 그대로 알려 주세요.",
  "rested-direct":
    "직접 입력을 재기 전에 오래 쉬어서, 무음이 풀린 뒤에 잰 것일 수 있어요. 이 줄을 그대로 알려 주세요.",
};

const TRACK_TEXT = { ended: "트랙이 끝남", muted: "음소거" } as const;
function notesText(notes: DNotes): string {
  const trackOf = (label: string, list: DNotes["on"]) =>
    list.length === 0
      ? []
      : [`${label} ${list.map((one) => TRACK_TEXT[one]).join(" · ")}`];
  const parts = [
    ...trackOf("켬은", notes.on),
    ...trackOf("끔은", notes.off),
    ...(notes.appliedUnknown ? ["반향 제거의 실제 적용은 모름"] : []),
  ];
  return parts.length === 0 ? "" : ` (덧붙임: ${parts.join(", ")})`;
}

/** 견주기 한 판의 한 줄 판정(요청자가 그대로 읽어 알려 준다). 트랙의 상태와 모르는 것을 끝에 붙인다. */
export const dVerdictText = (verdict: DVerdict, notes: DNotes): string =>
  verdictText(verdict) + notesText(notes);

function verdictText(verdict: DVerdict): string {
  switch (verdict.path) {
    case "ga":
      return "판정 가: 브라우저 인식은 그대로 무음인데, 마이크를 직접 열면 소리가 들어와요. 서버형 음성 인식은 이 문제를 비켜 갈 수 있어요.";
    case "na":
      return "판정 나: 반향 제거를 끄고 직접 열 때만 소리가 들어와요. 서버형은 반향 제거를 끄고 써야 하고, 선생님 목소리 크기도 함께 봐야 해요.";
    case "da":
      return "판정 다: 마이크를 직접 열어도 소리가 안 들어와요. 서버형으로 바꿔도 비켜 가지 못해요.";
    case "ra":
      return `판정 라: 직접 입력을 연 뒤에 브라우저 인식이 되살아났어요. 되살리는 방법이 될 수도 있고, 저절로 풀렸을 수도 있어요(직접 입력: 켬 ${LEVEL_TEXT[verdict.on]} · 끔 ${LEVEL_TEXT[verdict.off]}).`;
    case "hold":
      return `판정 보류: ${D_HOLD_TEXT[verdict.why]}`;
  }
}

/** 몇째 판인지와 잰 차례. */
export const dRoundLabel = (n: number, first: "on" | "off" | null) =>
  `${["첫째", "둘째", "셋째"][n - 1] ?? `${n}번째`} 판${first === null ? "" : first === "on" ? "(켬 → 끔)" : "(끔 → 켬)"}`;

/** 끊지 않는 듣기의 셈 한 줄. 한 적이 없으면 null. */
export function dNaturalText(natural: DNatural): string | null {
  const part = (label: string, n: DNatural["fresh"]) =>
    n.tried === 0 ? [] : [`${label} ${n.tried}번 가운데 ${n.heard}번 들렸어요`];
  const parts = [
    ...part("무음 상태에서 시작해", natural.silent),
    ...part("무음이 아닐 때 시작해", natural.fresh),
  ];
  return parts.length === 0 ? null : `끊지 않는 듣기: ${parts.join(" · ")}`;
}

const yesNoText = (value: boolean | null) =>
  value === null ? "모름" : value ? "예" : "아니요";
const D_WAY_TEXT: Record<DWay, string> = {
  cut: "듣기(단추로 끊기)",
  once: "브라우저 인식 한 번",
  natural: "듣기(끊지 않기)",
};
const D_BY_TEXT: Record<DListen["by"], string> = {
  button: "단추로 끝냄",
  cap: "10초가 지나 끊음",
  self: "저절로 끝남",
  user: "멈추기로 끊음",
  missing: "끝 알림 없음",
  "start-failed": "열지 못함",
};

function directText(entry: DDirect): string {
  const state = `트랙 ${entry.readyState ?? "없음"} · 음소거 ${yesNoText(entry.muted)} · 실제 반향 제거 ${entry.applied === null ? "모름" : entry.applied ? "켬" : "끔"}`;
  const level =
    entry.heard === null
      ? `재지 못했어요(${entry.error ?? "-"})`
      : `최댓값 ${entry.peak} · 평균 ${entry.avg} → ${LEVEL_TEXT[entry.heard]}`;
  return `직접 입력(반향 제거 ${entry.echo === "on" ? "켬" : "끔"}): ${level} · ${state}`;
}

function listenText(entry: DListen): string {
  const ms = (label: string, value: number | null) =>
    `${label} ${value === null ? "없음" : `${value}ms`}`;
  const heard =
    entry.heard === "heard"
      ? "들렸어요"
      : entry.heard === "other"
        ? "가를 수 없어요"
        : entry.said === "yes"
          ? "무음"
          : "소리 없음";
  return [
    `${D_WAY_TEXT[entry.way]}: ${ms("시작 알림", entry.asMs)}`,
    ms("말소리", entry.soundMs),
    ms("결과", entry.resultMs),
    `${D_BY_TEXT[entry.by]}${entry.error === null ? "" : `(${entry.error})`} → ${heard}`,
  ].join(" · ");
}

/** 잰 것 한 줄(화면). 세지 않는 까닭이 있으면 끝에 붙인다. */
export function dEntryText(entry: DEntry): string {
  const line = entry.kind === "direct" ? directText(entry) : listenText(entry);
  if (entry.hidden) return `${line} · 화면을 떠나서 세지 않아요`;
  return entry.heard === "silent" && entry.said !== "yes"
    ? `${line} · 말하지 않아서 세지 않아요`
    : line;
}

/** S 라운드(혼자 도는 점검, 브리프 2026-12-23 밤 수업 마이크)의 글. 요청자는 한 번만 누르므로 상태는 한 줄이다. */
export const S_TEXT = {
  title: "혼자 도는 점검",
  guide:
    "한 번만 누르면 30분쯤 혼자 듣기를 되풀이해요. 먼저 옆에 있는 다른 기기로 영어 말소리를 보통 말하는 크기로 계속 틀어 주세요. '시작'을 누르고, 마이크를 써도 되는지 물으면 '허용'을 눌러요. 그다음에는 화면을 켜 둔 채 그대로 두면 돼요. 기기 음성과 AI 음성은 섞지 않고 두 판으로 나눠서 재요. 녹음하지 않고, 들은 말도 남기지 않아요.",
  start: "시작",
  stop: "멈춤",
  sendTogether: "지난 기록도 함께 보내고 있어요.",
  playOutside:
    "옆에서 영어 말소리를 틀어 주세요. 소리가 들리면 저절로 시작해요.",
  quietOutside:
    "말소리가 작거나 들리지 않아요. 옆 기기의 소리를 키워 주세요. 소리가 들리면 저절로 이어서 해요.",
  unsteady:
    "말소리가 들리다 말다 해요. 옆 기기의 소리를 조금 키워 주세요. 잘 들리면 저절로 시작해요.",
  allowMic:
    "마이크를 쓰려면 허용이 필요해요. 이 사이트의 마이크를 '허용'으로 바꿔 주세요.",
  askMic:
    "점검하는 동안 마이크를 묻는 창이 다시 뜰 수 있어요. 사파리의 이 사이트 설정에서 마이크를 '허용'으로 바꾼 뒤 이 쪽을 다시 열어 주세요.",
  maybeFaint: "재지 못한 것은 말소리가 작았던 것일 수 있어요",
  selfOff: "이 기기가 스스로 내는 소리는 안 들려서 쓰지 않아요.",
  self: "이 기기가 스스로 내는 소리가 들리는지 재고 있어요.",
  check: "소리를 못 듣는 것 같아서 확인하고 있어요.",
  dead: "마이크 인식이 살아나지 않았어요.",
  deadWatch: "저절로 살아나는지 2분마다 한 번씩 들어 보고 있어요.",
  sent: "기록은 보냈어요.",
  directClash:
    "직접 입력을 연 뒤의 듣기가 이어서 못 들어서, 그 뒤로는 직접 입력을 쓰지 않았어요.",
  away: "다른 화면에 잠깐 와 있어요. 곧 점검 화면으로 돌아가요.",
  last: "마지막으로 직접 입력을 한 번 재고 있어요.",
  neverHeard:
    "말소리가 들린 적이 없어서, 처음부터 소리가 없었던 것일 수도 있어요.",
  mixed:
    "한 판에서 기기 음성과 AI 음성을 함께 내서, 두 음성의 결과를 견줄 수 없어요.",
  voiceOff: "AI 음성은 소리 출력이 깨지 않아 뺐어요",
  selfCompare:
    "이 기기가 스스로 내는 소리로 돌아서, 읽지 않는 갈래와 견줄 수 없어요.",
  pressHere: "여기를 한 번 눌러 주세요",
  paused: "화면이 가려져서 쉬고 있어요. 이 화면을 다시 보면 이어서 해요.",
} as const;

export const S_ARM_TEXT: Record<SArm, string> = {
  no: "읽기 없는 듣기",
  ga: "보호 없는 수업",
  na: "고친 수업",
  da: "회화",
  ra: "끊지 않는 듣기",
  ma: "AI 음성 뒤 듣기",
  ba: "AI 음성 회화",
};
const S_TRIP_TEXT: Record<STripKind, string> = {
  fresh: "쪽을 새로 열고 첫 듣기를 재고 있어요",
  hop: "다른 화면에 갔다 와서 첫 듣기를 재고 있어요",
};
/** 첫 마이크의 상황(끝 요약의 차례 그대로). */
const S_FIRST_TEXT: Record<SFirst, string> = {
  fresh: "수업 시작",
  tts: "기기 음성 직후",
  ai: "AI 음성 직후",
  hop: "화면 전환 직후",
  back: "사파리에 돌아온 직후",
};
const S_RUNG_TEXT: Record<SRung, string> = {
  same: "그냥 다시 열기",
  new: "인식 새로 만들기",
  direct: "직접 입력 열었다 닫기",
  hold: "직접 입력을 연 채 듣기",
  natural: "읽기 뒤 끊지 않는 듣기",
  audio: "오디오 맥락 다시 만들기",
  rest45: "45초 쉬기",
  rest90: "90초 쉬기",
  reload: "쪽 새로 불러오기",
};
const S_BACK_TEXT = {
  ...S_RUNG_TEXT,
  watch: "그대로 두고 기다리기",
  later: "소리를 다시 기다리기",
  unknown: "알 수 없음",
};
const S_END_TEXT: Record<SEnd, string> = {
  done: "끝났어요.",
  stop: "멈췄어요.",
  left: "쪽을 떠나서 멈췄어요.",
  dead: S_TEXT.dead,
  "no-sound": "영어 말소리가 끝내 안 들려서 멈췄어요.",
  unheard:
    "영어 말소리를 끝내 듣지 못해서 멈췄어요. 소리가 없었는지 인식이 안 된 것인지는 몰라요.",
  "no-mic": "마이크를 쓸 수 없어서 멈췄어요. 마이크를 허용해 주세요.",
  "no-voice": "AI 음성 소리를 낼 수 없어서 멈췄어요.",
  error: "점검 도구에 문제가 생겨서 멈췄어요.",
};

/** 소리 재기에서 옆 기기의 소리를 청하는 글. */
const S_PLAY_TEXT = {
  none: S_TEXT.playOutside,
  quiet: S_TEXT.quietOutside,
  unsteady: S_TEXT.unsteady,
};

/** 지금 상태 한 줄. */
export function sStatusText(view: SView): string {
  const count = `듣기 ${view.listens}번 · 못 들음 ${view.missed}번 · 결과 없음 ${view.empty}번 · 무음 상태 ${view.states}번 · ${view.minutes}/${view.total}분`;
  switch (view.step) {
    case "gate":
      if (view.micRefused) return S_TEXT.allowMic;
      return view.selfOff
        ? `${S_PLAY_TEXT[view.outside ?? "none"]} ${S_TEXT.selfOff}`
        : S_PLAY_TEXT[view.outside ?? "none"];
    case "self":
      return S_TEXT.self;
    case "trip":
      return view.trip === null
        ? count
        : `${S_TRIP_TEXT[view.trip.kind]}(${view.trip.k}/${view.trip.of}).`;
    case "last":
      return S_TEXT.last;
    case "loop":
      return `${view.arm === null ? "" : `${S_ARM_TEXT[view.arm]} · `}${count}`;
    case "check":
      return `${S_TEXT.check} ${count}`;
    case "recover":
      return `다시 들리는지 보는 중${view.rung === null ? "" : `(${S_RUNG_TEXT[view.rung]})`} · ${count}`;
    case "dead":
      return [
        S_TEXT.dead,
        ...(view.failed > 0 ? [] : [S_TEXT.sent]),
        `${S_TEXT.deadWatch} ${count}`,
      ].join(" ");
    case "press":
      return S_TEXT.pressHere;
    case "paused":
      return S_TEXT.paused;
    case "done":
      return view.summary === null ? count : sSummaryText(view.summary);
  }
}

/** 지난 판의 기록을 스스로 다시 보냈다는 한 줄. */
export const sAgainText = (count: number) =>
  `지난 점검 기록을 다시 보냈어요(${count}줄)`;

/** 마지막 오류의 이름과 시각 한 줄. 없으면 null. */
export function sErrorText({ lastError }: SView): string | null {
  if (lastError === null) return null;
  const at = new Date(lastError.at);
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return `마지막 오류: ${lastError.code} (${time})`;
}

/** 소리 알림만 오고 결과는 없던 수. 없으면 붙이지 않는다. */
const emptyText = (count = 0) => (count > 0 ? `(결과는 없음 ${count}번)` : "");

type Counts = readonly [
  tried: number,
  silent: number,
  other: number,
  empty: number,
];
/** 듣기의 셈 한 마디. 가를 수 없던 것(시작 알림 없음 · 오류)은 있을 때만 붙인다. */
function countsText([tried, silent, other, empty]: Counts): string {
  const heard = tried - silent - other - empty;
  const rest = other > 0 ? `, 알 수 없음 ${other}번` : "";
  return `${tried}번 중 들림 ${heard}번, 못 들음 ${silent}번, 결과 없음 ${empty}번${rest}`;
}

/** 갈래의 셈. 기기 음성과 AI 음성의 짝이 나란하게 정한 차례로 보인다. */
function armTexts(
  counts: SSummary["arms"],
  text: (arm: string, counts: string) => string,
): string[] {
  return S_ALL_ARMS.flatMap((arm) => {
    const row = counts[arm];
    return row === undefined ? [] : [text(S_ARM_TEXT[arm], countsText(row))];
  });
}

/** 첫 마이크의 상황마다 한 마디. 한 번도 없던 상황은 '없었음'이다. */
function firstTexts({ firsts, backs }: SSummary): string[] {
  return (Object.keys(S_FIRST_TEXT) as SFirst[]).map((kind) => {
    const row = firsts[kind];
    if (row === undefined) return `${S_FIRST_TEXT[kind]} 첫 마이크: 없었음`;
    const away =
      kind === "back" ? `(가려져 있던 시간 ${backs.join("초, ")}초)` : "";
    return `${S_FIRST_TEXT[kind]} 첫 마이크: ${countsText(row)}${away}`;
  });
}

/** 무음 뒤 다시 들린 것을 방법마다. 없으면 빈 목록이다. */
function againTexts(label: string, again: SSummary["again"]["before"]) {
  const each = Object.entries(again).map(
    ([back, [count, empty]]) =>
      `${S_BACK_TEXT[back as keyof typeof S_BACK_TEXT]} ${count}번${emptyText(empty)}`,
  );
  return each.length === 0 ? [] : [`${label}: ${each.join(", ")}`];
}

/** 직접 입력을 끄고(또는 무음 뒤에만 열고) 돈 판의 끝에 잰 것. */
function lastTexts({ last }: SSummary): string[] {
  if (last === null) return [];
  const level = last.direct?.level ?? null;
  const input =
    level === null
      ? "재지 못함"
      : level === "silent"
        ? "소리 없음"
        : level === "faint"
          ? "소리가 너무 작아 가르지 못함"
          : "소리 있음";
  const [before, after] = last.heard.map((heard) =>
    heard ? "들림" : "못 들음",
  );
  return [
    `끝에 한 번 더 잰 직접 입력: ${input}(앞 듣기 ${before}, 뒤 듣기 ${after})`,
  ];
}

const S_TRIP_OFF_TEXT: Record<STripOff["why"], string> = {
  "not-moved": "화면을 옮기지 못함",
  press: "마이크에 누름이 필요함",
  "no-start": "마이크가 시작했다는 알림이 없음",
};

/** 무음의 수. 그 문서에서 직접 입력을 이미 연 적이 있으면 그것이 상태를 바꿔 두었을 수 있어 갈라 적는다. */
function statesText({ states, unopened }: SSummary): string {
  if (states === 0) return `무음 상태 ${states}번`;
  return `무음 상태 ${states}번(그 문서에서 직접 입력을 이미 연 적이 있는 것 ${states - unopened}번, 한 번도 열지 않은 것 ${unopened}번)`;
}

/** 끝에 잰 직접 입력에 소리가 있었는가(작아서 가르지 못한 것은 없는 것으로 본다). 재지 못했으면 null. */
function lastSound({ last }: SSummary): boolean | null {
  const level = last?.direct?.level ?? null;
  return level === null ? null : level === "sound";
}

/** direct=late 의 무음의 수. 소리를 재지 못한 것은 말소리가 작았던 것일 수 있어 소리가 있던 것과 갈라 적는다. */
function lateStatesTexts(summary: SSummary): string[] {
  const { sure, unmeasured, quiets = 0 } = summary;
  const faint = quiets > 0 || lastSound(summary) === false;
  return [
    `소리가 있던 무음 ${sure}번`,
    `소리를 재지 못해 알 수 없는 것 ${unmeasured}번`,
    ...(unmeasured > 0 && faint ? [S_TEXT.maybeFaint] : []),
  ];
}

/** 끝난 까닭. direct=late 는 끝에 직접 입력을 재므로, 소리가 없었는지 모른다는 말을 잰 값에 맞춘다. */
function endText(summary: SSummary): string {
  const sound = lastSound(summary);
  if (summary.end !== "unheard" || summary.direct !== "late" || sound === null)
    return S_END_TEXT[summary.end];
  return `영어 말소리를 끝내 듣지 못해서 멈췄어요. 끝에 재 보니 ${sound ? "소리는 들어오고 있었어요." : "말소리가 작거나 들리지 않았어요."}`;
}

/** 끝 요약 한 줄. 직접 입력을 연 뒤에 다시 들린 것은 직접 입력이 바꾼 것일 수 있어 따로 적는다(13절 C301). */
export function sSummaryText(summary: SSummary): string {
  const { arms, unread, again } = summary;
  const late = summary.direct === "late";
  // 말소리를 들은 적이 있거나 본 되풀이까지 갔으면 '처음부터 소리가 없었다'고 하지 않는다
  const looped = Object.keys({ ...arms, ...unread }).length > 0;
  return [
    `${endText(summary)}${summary.end === "dead" && summary.failed === 0 ? ` ${S_TEXT.sent}` : ""} ${summary.minutes}분 동안 듣기 ${summary.listens}번`,
    ...armTexts(arms, (arm, counts) => `${arm} ${counts}`),
    ...armTexts(unread, (arm, counts) => `${arm}(읽기 없이 ${counts})`),
    ...firstTexts(summary),
    ...summary.tripsOff.map(
      ({ kind, done, of, why }) =>
        `${S_FIRST_TEXT[kind]} 첫 마이크는 ${of}번 가운데 ${done}번만 재고 그만둠(${S_TRIP_OFF_TEXT[why]})`,
    ),
    ...(summary.voiceOff ? [S_TEXT.voiceOff] : []),
    ...(late ? lateStatesTexts(summary) : [statesText(summary)]),
    ...(!late && summary.unmeasured > 0
      ? [`소리가 들어오는지 재지 않은 무음 ${summary.unmeasured}번`]
      : []),
    ...(summary.quiets
      ? [
          `말소리가 작거나 들리지 않아 무음으로 세지 않은 것 ${summary.quiets}번`,
        ]
      : []),
    ...(summary.gated > 0
      ? [
          `직접 입력을 연 뒤에 나서 저절로 난 것인지 알 수 없는 무음 ${summary.gated}번`,
        ]
      : []),
    ...(summary.falses > 0
      ? [`잘못 본 무음 ${summary.falses}번${emptyText(summary.falsesEmpty)}`]
      : []),
    ...againTexts(
      // direct=late 에서 직접 입력을 열기 전에 다시 들린 것은 모두 소리를 재지 못한 것이다
      late
        ? "알 수 없는 것이 다시 들린 때"
        : "이 무음 뒤 직접 입력을 열기 전에 다시 들림",
      again.before,
    ).map((text) =>
      !late && summary.unopenedAgain > 0
        ? `${text}(그 가운데 그 문서에서 직접 입력을 한 번도 열지 않은 무음 ${summary.unopenedAgain}번)`
        : text,
    ),
    ...againTexts("진단 뒤에 들림", again.after),
    ...(summary.direct === "clash" ? [S_TEXT.directClash] : []),
    ...lastTexts(summary),
    ...(summary.end === "dead" &&
    summary.direct === "on" &&
    summary.src === "out" &&
    summary.base === null &&
    !looped
      ? [S_TEXT.neverHeard]
      : []),
    ...(summary.mixed ? [S_TEXT.mixed] : []),
    ...(summary.src === "self" ? [S_TEXT.selfCompare] : []),
    ...(summary.failed > 0 ? [`기록 보내기 실패 ${summary.failed}번`] : []),
  ].join(" · ");
}

// ---- 긴 듣기(L 라운드, 브리프 2026-12-31-마이크/brief-listen-long) ----

export const L_TEXT = {
  title: "긴 듣기",
  open: "말해 주는 화면",
  listen: "긴 듣기",
  say: "말해 주기",
  sayTitle: "말해 주는 화면",
  sayGuide:
    "소리를 보통 말하는 크기로 키우고 '말해 주기'를 눌러요. 그다음에는 이 화면을 켜 둔 채 iPad 옆에 그대로 두면 돼요. '그만하기'를 누를 때까지 계속 읽으니, iPad 가 끝난 뒤에 멈춰 주세요.",
  stop: "그만하기",
  back: "돌아가기",
  wake: "소리 다시 켜기",
  trouble:
    "바로 앞 차례에 소리를 내지 못했어요. '소리 다시 켜기'를 눌러 주세요.",
  again: "기록 다시 보내기",
  sending: "기록을 보내고 있어요. 조금만 그대로 두세요.",
  tableNote:
    "낱말의 수는 통째로 놓친 판을 빼고 셌어요. 말해 주는 화면이 멈춰 있던 판도 놓친 판으로 세니, 그쪽 화면도 끝까지 돌았는지 함께 봐 주세요. '만 빠짐'은 앞뒤 낱말은 적혔는데 그 낱말만 빠진 수이고, '이웃도 빠짐'은 앞이나 뒤의 낱말까지 함께 빠진 수예요.",
  appNote:
    "'나'는 15초마다 이어 붙이는 방법만 앱과 같아요. 앱은 듣기가 도중에 끝나면 답을 끝내지만 여기서는 다시 열어요. 앱에 있는 선생님 소리와 버리는 듣기도 여기에는 없어요. 그래서 이 값은 앱의 값이 아니고, 앱보다 좋게 나올 수 있어요.",
} as const;

/** 쓰는 법 세 줄. */
export const lGuideOf = (minutes: number): readonly string[] => [
  "Mac 이나 휴대전화에서 이 쪽을 열고, '말해 주는 화면'에 들어가 '말해 주기'를 먼저 눌러요.",
  "iPad 를 그 옆에 두고 여기에서 '긴 듣기'를 눌러요. 마이크를 써도 되는지 물으면 '허용'을 눌러요.",
  `두 화면을 켜 둔 채 iPad 가 끝날 때까지 두면 돼요(${minutes}분쯤). iPad 설정의 '자동 잠금'은 '안 함'으로 바꿔 둬요.`,
];

export const L_WAY_TEXT: Record<LWay, string> = {
  ga: "가. 하나를 끝까지",
  na: "나. 15초마다 이어 붙임",
  da: "다. 문장마다 새로",
};

const clockText = (wall: number) => {
  const at = new Date(wall);
  return [at.getHours(), at.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
};

export function lStatusText(view: LView): string {
  const count = `${view.played}/${view.total}`;
  switch (view.step) {
    case "ready":
      return "마이크를 준비하고 있어요.";
    case "wait":
      return `쉬고 있어요. 다음은 ${clockText(view.nextAt ?? 0)}에 시작해요(${count}).`;
    case "listen":
      return `듣고 있어요(${count}).`;
    case "sending":
      return L_TEXT.sending;
    case "denied":
      return `마이크를 열지 못했어요(${view.error ?? "-"}). 이 사이트의 마이크를 '허용'으로 바꾸고 다시 눌러 주세요.`;
    case "done":
      return view.error === null
        ? `끝났어요(${count}).`
        : `마이크를 쓸 수 없게 되어 멈췄어요(${view.error}, ${count}).`;
  }
}

export function lSayStatusText(view: LSayView): string {
  const count = `${view.played}번 지남`;
  switch (view.step) {
    case "loading":
      return "읽을 소리를 받고 있어요.";
    case "wait":
      return `다음은 ${clockText(view.nextAt ?? 0)}에 읽어요(${count}).`;
    case "say":
      return `읽고 있어요(${count}).`;
    case "done":
      return `끝났어요(${count}).`;
    case "failed":
      return "소리를 받지 못했어요. 조금 뒤에 '말해 주기'를 다시 눌러 주세요.";
  }
}

export const lAgainText = (sent: number, all: number) =>
  `기록을 다시 보냈어요(${sent}/${all}줄).`;

export const L_COLUMNS = [
  "방식",
  "돈 판",
  "버린 판",
  "통째로 놓침",
  "도중에 끝남",
  "적힌 낱말",
  "적힌 문장",
  "because",
  "because 만 빠짐",
  "because 이웃도 빠짐",
  "Don't",
  "Don't 만 빠짐",
  "Don't 이웃도 빠짐",
  "첫 낱말 빠짐",
  "첫 낱말만 빠짐",
  "첫 낱말 이웃도 빠짐",
  "마지막 글(초)",
  "스스로 끝남",
  "새로 엶",
  "오류",
] as const;

const PERCENT = 100;
const partText = (part: number, whole: number) =>
  whole === 0 ? "-" : `${part}/${whole}`;
/** '만 빠짐'과 '이웃도 빠짐'. */
const missedTexts = ({ only, near, inWritten }: LWordCount) => [
  partText(only, inWritten),
  partText(near, inWritten),
];

/** 한 방식의 값(L_COLUMNS 의 차례). */
export function lCellsOf(s: LSummary): string[] {
  const { words, sentences, because, dont, firsts } = s;
  const errors = Object.entries(s.errors)
    .map(([name, times]) => `${name} ${times}`)
    .join(", ");
  return [
    L_WAY_TEXT[s.way],
    String(s.plates),
    String(s.dropped),
    s.plates === 0 ? "-" : `${s.plates}번에 ${s.none}번`,
    s.way === "da" ? "-" : partText(s.cut, s.plates),
    words.said === 0
      ? "-"
      : `${Math.round((words.wrote / words.said) * PERCENT)}%`,
    partText(sentences.wrote, sentences.said),
    partText(because.wrote, because.said),
    ...missedTexts(because),
    partText(dont.wrote, dont.said),
    ...missedTexts(dont),
    partText(firsts.said - firsts.wrote, firsts.said),
    ...missedTexts(firsts),
    s.lastMs === null ? "-" : String(Math.round(s.lastMs / 1_000)),
    String(s.selfEnds),
    String(Math.max(0, s.opens - s.plates)),
    errors === "" ? "-" : errors,
  ];
}
