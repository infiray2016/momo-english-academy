// 마이크 점검 쪽(/dev/mic-probe)의 글(브리프 task-mic-probe 2026-11-06, fix 1 · fix 2 · fix 7 '자동 W 라운드' — 진짜 세션을 열 때만 크게
// '지금 apple 이라고 말해요', 그 밖에는 '기다려요'만, 분석 10.18.3 X-2). 어른(요청자)이 iPad 로 15분 안에 쓰는 관찰
// 도구라 아이 화면 원칙 밖이다(선생님 관찰 쪽과 같음). e2e 가 같은 글을 읽도록 React 없는 모듈로 둔다. 순수 모듈이다.
import {
  type AHeard,
  type AVolume,
  type ResetStep,
  type Strategy,
  V_COMPARE_LABEL,
} from "./probe-log";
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
