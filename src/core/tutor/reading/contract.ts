// 미나의 읽기 수업의 화면과 서버 사이의 약속. 형만 있다(실행 코드 없음). 화면과 엔진과 끝점이 함께 읽으므로 한쪽만 보고 바꾸지 않는다.
// 이 파일은 아무것도 들여오지 않는다. 화면이 안내문과 정답 판정과 규격의 코드를 함께 끌어오지 않게 하려는 것이다.
//
// 길(모두 가족 접근 쿠키와 같은 출처를 확인한다. sessionId 는 LiveView.lessonId 와 같다):
//   GET  /api/tutor/[sessionId]          → TutorOpen. 다른 앱에 다녀온 때의 상태. 수업을 닫지 않는다
//   GET  /api/tutor/[sessionId]?enter=1  → TutorOpen. 수업 화면이 처음 붙을 때 한 번만 부른다(새로 고침 포함). 기본 수업을 맺은 뒤라면 수업을 닫는다. 두 번 와도 결과가 같다
//   GET  /api/tutor/[sessionId]?pulse=1  → TutorPulse. 돌아와서 응답을 기다리는 동안 1초마다 읽는다
//   POST /api/tutor/[sessionId]/turn     TutorTurnBody → TutorLine 이 한 줄에 하나씩(NDJSON)
//   POST /api/tutor/[sessionId]/move     TutorMoveBody → TutorMoved
//   POST /api/tutor/[sessionId]/peek     LivePeeks → 204. 수업이 열려 있으면 어느 phase 에서든 받고, 닫힌 수업이면 버린다
// 받지 않은 요청에는 TutorRefused 로 답한다. 이미 받은 시도 id 가 다시 오면 거절하지 않고 지금 화면을 돌려준다.
//
// 응답을 기다리는 차례(C310): 아이의 입력 하나는 한 번만 기록된다. 선생님의 응답이 오지 않은 입력은 지워지지 않고 보관된다.
//   teacher(도는 중) ─ 응답이 옴 ─────────────→ child
//   teacher ─ 아이가 그만 기다림 / 호출 실패 / 규격에 어긋난 응답 → stalled
//   stalled ─ 다시 물어보기 → teacher ・ 이어서 하기 → child ・ 끝내기 → closed
//   부르던 서버가 멈춰 응답이 오지 않는 차례는 시간이 지나면 stalled(why restarted)로 읽힌다
// 취소했거나 지난 차례의 응답이 뒤늦게 와도 수업의 상태(말 · 책상 · 차례 · 기록의 걸음)에 적용하지 않는다.
// 하던 활동(C312): 아이가 답해야 하는 활동을 하기 전에 선생님이 다른 활동을 놓으면, 앱이 그 활동을 지킨다(LiveView.kept).
//   위에 놓인 활동을 아이가 마치면 앱이 하던 활동을 다시 책상에 놓는다. 선생님이 까닭을 적고 내려놓은 것은 끝 종이의 unfinished 에 남는다.
// 작성 중이던 글(아직 보내지 않은 글)은 서버로 보내지 않는다. 화면이 브라우저 저장소에 lessonId · deskId · 칸 이름으로 둔다.
// 글에 {NAME} 이 있으면 서버가 아이의 호칭으로 채워 보낸다. 화면에는 {NAME} 이 오지 않는다.

// ── 책상의 꼴 ──
// 선생님의 응답을 읽는 규격(Zod)은 엔진에 있고, 여기에는 그 규격이 만드는 꼴만 적는다. 둘이 같은지는 엔진이 형으로 확인한다.

type Pair = { en: string; ko: string };
export type Story = {
  title: string;
  sentences: { id: string; en: string; ko: string }[];
  glossary: Pair[];
};
/** 활동이 아이에게 시키는 일의 갈래. */
export type Category = "comprehension" | "word" | "grammar" | "other";
/** 선생님이 적은 도움의 종류. */
export type Help =
  | "none"
  | "reread"
  | "word_meaning"
  | "compare_sentences"
  | "narrow"
  | "show_answer_next";
export type StageKind =
  | "story"
  | "find"
  | "choose"
  | "build"
  | "compare"
  | "speak"
  | "note";
/** 책상에 놓는 활동. 종류에 맞는 칸 하나만 채우고 나머지는 null 이다. */
export type Stage = {
  kind: StageKind;
  taskKo: string | null;
  story: Story | null;
  find: { questionKo: string; answerId: string } | null;
  /** 물음을 영어로 하는 고르기는 stemEn 에 물음을 넣고 stemKo 자리에 null 이 온다(글로 적은 것은 선생님의 응답을 읽는 규격과 맞춘 것이다). 화면은 비었는지 보고 쓴다. */
  choose: {
    stemEn: string | null;
    stemKo: string;
    options: string[];
    answer: string;
  } | null;
  build: {
    frameEn: string | null;
    tiles: string[];
    answerEn: string;
    alsoOk: string[];
  } | null;
  compare: {
    leftEn: string;
    leftKo: string;
    rightEn: string;
    rightKo: string;
    focus: string[];
    askKo: string | null;
    answerWord: string | null;
  } | null;
  speak: {
    mode: "repeat" | "answer" | "readAloud";
    modelEn: string | null;
    questionEn: string | null;
    questionKo: string | null;
    chunks: string[];
  } | null;
  note: { linesKo: string[]; examples: Pair[] } | null;
};
/** 아이가 자기 말로 글을 쓰는 종이. 맞고 틀림의 정답 칸이 없다. */
export type WriteStage = {
  kind: "write";
  taskKo: string | null;
  write: { promptKo: string };
};
export type Stage1 = Stage | WriteStage;
/** 선생님이 짚은 곳. */
export type Point1 = { sentenceId: string | null; word: string | null };

// ── 화면 → 서버 ──

/** 수업 하나를 가리키는 것. */
export type LiveLessonCard = {
  id: string;
  titleKo: string;
  genreKo: "이야기" | "비문학";
  level: number;
};
/** 화면이 쓰는 이 수업의 정보. */
export type LiveLessonInfo = LiveLessonCard & {
  goalKo: string;
  /** 글(m1 · n1 · n2)마다 문단이 시작되는 문장의 id. 있으면 글을 문단으로 이어 보이고, 없으면 지금처럼 한 줄에 한 문장이다. */
  paragraphStarts: Record<string, string[]>;
  /** 글(m1 · n1 · n2)마다, 문장의 id 로 찾는 선생님의 설명(13절 C352). 글을 이어서 읽어 줄 때 영어와 뜻을 읽은 바로 뒤에 소리로 말하고 말풍선에 보인다. 이 칸이 생기기 전의 기록에는 없다. */
  teachKo?: Record<string, Record<string, string[]>>;
  /** 더 풀 글을 고르는 종이에 적을 이름. 비문학 수업에서는 '이야기'라고 부르지 않는다. */
  practiceKo: Record<LivePracticeFrom, string>;
};
/** 부모님이 정하는 것(설정값). checkBase: 읽기 확인의 기준 수 · allowMore: 마친 뒤에 문제를 더 풀 수 있는가 */
export type LiveParent = { checkBase: 3 | 5 | 7; allowMore: boolean };
/** 추가 연습의 글. same: 지금 읽은 이야기 · new: 새로운 짧은 이야기 */
export type LivePracticeFrom = "same" | "new";

/**
 * 아이가 화면에서 한 일. kind 가 '입력이 나온 자리'다.
 * - answer: 책상의 활동에 낸 답. find 는 answer 가 문장 id 이고 text 가 그 문장의 영어, choose 는 고른 보기, build 는 만든 문장, compare 는 누른 낱말(둘 다 같은 글)
 * - write: write 종이에 쓴 글
 * - seen: 답을 내지 않고 차례를 넘김(LiveDesk.canPass 인 종이에서만, 13절 C324). 이야기 종이와 아이가 이미 한 활동의 종이에서는 '계속해요', 쪽지와 견주기에서는 '다 봤어요' 단추다.
 *   넘어가자는 뜻이고, 읽었거나 알아들었다는 뜻이 아니다. words 는 뜻을 눌러 본 낱말. 글을 문단으로 이은 수업에서는 누른 때에 뜻이 펴져 있는 낱말만 들고, 펴 봤다가 접은 것은 들지 않는다(13절 C351)
 * - talk: '질문하기' 칸에 쓴 말. 지금 활동의 답이 아니다(이 화면에는 마이크가 없고, 이 칸도 글로 적는 칸이다)
 * - stuck: '모르겠어요' 단추
 * - practice: 마친 뒤에 고른 추가 연습(13절 C333). LiveView.after.more 가 있을 때만 받고(아니면 409), 고를 수 없는 쪽이면 400
 */
export type LiveAct = (
  | { kind: "answer"; answer: string; text: string; seconds: number }
  | { kind: "write"; text: string; seconds: number }
  | { kind: "seen"; words: string[]; seconds: number }
  | {
      kind: "talk";
      text: string;
      /**
       * 선생님이 내어 준 말(LiveView.offers) 가운데 하나를 눌러 보낸 것인가(13절 C325). 참이면 text 는 그 말과 글자까지 같아야 하고, 아니면 400.
       * 자판으로 '질문하기' 칸에 쓴 말이면 넣지 않는다.
       */
      isOffer?: boolean;
      /** 입력창에 마지막으로 채운 예시 카드(LiveAfter.askCards)의 글. 보낸 글이 이것과 달라도 된다(아이가 고친 것). 카드를 쓰지 않았으면 넣지 않는다. */
      cardKo?: string;
    }
  | { kind: "stuck" }
  | { kind: "practice"; from: LivePracticeFrom }
) & {
  /** 이 입력이 속한 수업(LiveView.lessonId = 세션 id). 길의 세션과 다르면 400. */
  lessonId: string;
  /** 아이가 누를 때 화면에 놓여 있던 책상의 id. 지금 책상과 다르면 409. */
  deskId: string;
  /** 이 입력이 여는 차례의 번호(LiveView.turn + 1). 다르면 409. */
  turn: number;
  /** 아이가 누른 때(화면의 시계, epoch 밀리초). 기록에만 쓴다. */
  clickedAt: number;
  /**
   * 아이가 누른 때에 선생님의 지난 말이 소리로 어디까지 났는가(13절 C325). 서버는 이것으로 '끝까지 듣고 눌렀는지'와 그 말이 소리로 몇 초였는지를 다음 차례의 사실에 적는다.
   * parts: 읽으려던 토막의 수 · played: 끝까지 난 토막의 수 · soundMs: 첫 소리가 난 때부터 마지막 토막이 끝난 때(나는 중에 눌렀으면 누른 때)까지의 밀리초. 소리가 나지 않았으면 null.
   * state: ended 읽으려던 토막이 모두 끝까지 난 뒤에 누름(played 가 parts 와 같다) · playing 나는 중에 누름, 또는 첫 소리가 나기 전(가져오는 중)에 누름(그때 soundMs 는 null, played 는 0)
   * · silent 소리가 꺼져 있었거나 막혔거나 가져오지 못해 나지 않음. 소리가 도중에 실패한 때도 silent 이고, played 는 그때까지 다 난 토막의 수, soundMs 는 그때까지 난 시간이다.
   * 아이가 선생님의 말을 멈췄거나 글의 문장을 눌러 들어 선생님의 말이 끊긴 뒤에 누른 것도 silent 이다(끊긴 때까지의 played 와 soundMs 를 싣는다).
   * 화면은 선생님의 말이 있는 차례의 입력에 넣는다. 다만 화면을 새로 고친 뒤의 첫 입력에는 넣지 않는다(그 화면이 읽은 말이 아니어서 어디까지 들었는지 모른다).
   * 끝까지 나지 않은 말(끊겼거나 나지 않은 말)을 아이가 말풍선의 '듣기'로 다시 눌러 그 소리가 한 번이라도 나기 시작했으면 그 차례의 입력에도 넣지 않는다(다시 들은 만큼을 이 칸으로 전할 수 없어서, 글로만 보였다는 틀린 사실이 가지 않게 한다). '듣기'를 눌렀어도 소리가 나지 않았으면 silent 그대로 넣는다.
   * 도구와 옛 화면의 입력에도 없고, 없으면 서버는 이 사실을 적지 않는다.
   */
  heard?: {
    parts: number;
    played: number;
    soundMs: number | null;
    state: "ended" | "playing" | "silent";
  };
  /**
   * 책상의 이야기 종이에서 글 전체를 이어서 들은 것(13절 C350 · C351). 글을 문단으로 이은 수업에만 있다.
   * 문장마다 영어를 읽고 바로 그 뜻(ko)을 우리말로 읽는다. parts: 그 종이의 글의 문장 수 · played: 맨 앞부터 이어서 뜻까지 끝까지 난 문장 수(다 들었으면 parts 와 같다) · withKo: 뜻까지 읽었는가. 화면은 늘 참으로 넣고, 영어만 읽던 지난 기록에는 이 칸이 없다.
   * '계속해요'로 시작한 것(LiveView.readFirst, 설명까지)과 종이 머리의 '글 전체 듣기'로 들은 것(영어와 뜻만)이 모두 든다. 놓인 종이마다 새로 센다.
   * 그 종이에서 듣기를 시작한 적이 있으면 그 종이에서 내는 입력에(kind 와 상관없이) 그때까지의 값을 넣고, 시작한 적이 없거나 책상이 이야기 종이가 아니면 넣지 않는다. 꼴이 어긋나면 서버는 입력을 거절하지 않고 이 칸만 버린다.
   * 지나온 종이를 펴 보며 들은 것은 여기에 넣지 않고, 뜻이 들린 문장마다 peek 로 알린다(LivePeek).
   */
  readAll?: {
    parts: number;
    played: number;
    withKo?: true;
    /** 앞에서부터 설명(LiveLessonInfo.teachKo)까지 끝까지 들은 문장 수(13절 C352). played 는 뜻까지 들은 문장 수다. 설명하며 읽어 주기 전의 기록에는 없다. */
    taught?: number;
    /** 듣다가 멈춘 아이가 남은 문장을 듣지 않고 '문제 풀래요'를 눌렀는가. */
    isSkipped?: true;
  };
  /**
   * 옛 꼴(13절 C320). 화면은 이제 넣지 않고, 뜻을 편 그때 peek 로 알린다(LivePeeks, C321).
   * 서버는 이 칸이 있는 요청도 받아(도구와 옛 화면용) 그 입력 바로 앞에 편 문장 뜻으로 적는다.
   */
  peeked?: LivePeek[];
};
/**
 * 아이가 뜻을 펴 본 것 하나. deskId 는 그 글이 보인 종이의 활동, sentenceId 는 그 글의 문장 id(s1, s2 …)다.
 * 접은 것과 소리만 난 누름은 들지 않는다.
 */
export type LivePeek = {
  deskId: string;
  sentenceId: string;
  /** 낱말 뜻(점선 낱말)을 편 것이면 그 낱말(글에 보인 영어 그대로). 문장의 한국어 뜻을 편 것이면 없다. */
  word?: string;
  /**
   * 펼 때 화면이 알던 마지막 입력의 차례: 보내고 답을 기다리는 입력이 있으면 그 차례, 없으면 LiveView.turn.
   * 서버는 이것으로 이 열람이 어느 답의 앞이고 어느 답의 뒤인지 가른다. peek 로 알릴 때는 늘 넣는다(옛 꼴 LiveAct.peeked 에는 없다).
   */
  afterTurn?: number;
  /**
   * 펼 때 보낸 입력의 답을 기다리는 중이었으면 참이다(그 답으로 놓일 활동은 아직 화면에 없다). 기다리는 중이 아니면 넣지 않는다.
   * afterTurn 이 같아도 이 표시가 있는 열람은 그 차례의 응답으로 놓인 활동보다 앞선 것이다(그 활동의 도움이 아니라 peekedBefore 로 간다).
   * 그 입력을 낸 활동에서 보면 답한 뒤의 열람이고, 그 전부터 놓여 있던 활동에서 보면 푸는 동안의 열람이다.
   * 응답이 온 뒤에도 펴져 있고 그 응답으로 책상이 새로 놓이면, 화면이 이 표시 없이 한 번 더 알린다. 서버는 같은 차례의 둘을 뒤의 것 하나로 센다.
   */
  waiting?: boolean;
};
/**
 * peek 의 본문. 한 번에 50개까지, id 와 낱말은 40글자까지다.
 * 보내지 못한 것은 화면이 들고 있다가 다음에 함께 보낸다(afterTurn 은 펼 때의 값 그대로). 브라우저 저장소에는 넣지 않는다.
 */
export type LivePeeks = {
  lessonId: string;
  peeks: LivePeek[];
};

/** 응답을 기다리는(또는 받지 못한) 차례를 가리킨다. cancel · retry · skip 이 함께 쓴다. */
export type LiveHold = {
  lessonId: string;
  /** LiveView.pending.turn. 다르면 409. */
  turn: number;
  /** 그 차례의 몇 번째 부름인가(pending.round). 다른 탭의 늦은 요청이 새 부름을 건드리지 않게 화면은 늘 보낸다. */
  round: number;
};

export type LiveEnd = {
  /** 길의 세션과 다르면 400. */
  lessonId: string;
};

/** 화면이 실제로 그린 때(화면 안에서만 쓰고 서버로 보내지 않는다). 값은 아이가 누른 때(다시 물어보기면 그 단추를 누른 때)부터의 밀리초다. 그리지 않은 것은 null. */
export type LivePainted = {
  /** 이 값이 속한 수업(LiveView.lessonId). */
  lessonId: string;
  turn: number;
  /** 그 차례에서 몇 번째 부름인가(LivePending.round). */
  round: number;
  /** 냈다는 표시(기다리는 줄)를 그린 때. 모든 차례에서 잰다. 이 칸이 생기기 전의 기록에는 없다. */
  sentMs?: number | null;
  /** 앱이 아는 맞음 · 틀림 표시를 그린 때. */
  markMs: number | null;
  /** 선생님의 첫 말 한 줄을 그린 때. */
  firstSayMs: number | null;
  /** 아이가 다시 누를 수 있게 된 때(다음 활동이 놓였거나, 그대로인 책상이 풀렸거나, 응답 없는 차례의 고르는 단추가 놓인 때). */
  readyMs: number | null;
};

/**
 * 소리 하나를 달라는 요청(앱의 읽어 주기 끝점 `/api/tts/speak`, 13절 C324). 본문은 앱의 TtsRequestBody(`src/lib/tts/request.ts`)와 같다.
 * 답은 소리 바이트(200, content-type audio/…)이거나 JSON 한 줄이다(쉬는 중이면 503 `{"t":"resting"}`, 그 밖의 실패는 4xx · 5xx).
 * use 는 teacher_en(영어 문장 · 낱말)과 teacher_ko(선생님의 한국어 말) 둘만 쓰고, 기기의 목소리로 바꾸는 길은 없다.
 * rate 는 LiveView.voice.rates 의 값이다. 끝점은 설정에서 나올 수 있는 빠르기만 받는다.
 * 끝점은 부를 때마다 새로 합성한다. 영어 소리에 문장 부호로 설명되지 않는 긴 쉼이 있을 때에만 같은 본문으로 다시 받는다(13절 C327).
 */
export type LiveTtsRequest = {
  text: string;
  use: "teacher_en" | "teacher_ko";
  lang: "en-US" | "ko-KR";
  teacher: string;
  rate: number;
  kind: "fixed" | "made";
};

/**
 * 화면이 잰 소리의 때(13절 C324). 화면 안에서만 쓰고 서버로 보내지 않는다. 글의 응답 시간(LivePainted)과 섞지 않고 따로 적는다.
 * - say: 선생님의 말을 화면이 스스로 읽은 것. turn · round 가 있고, 값은 아이가 누른 때(LiveAct.clickedAt, 다시 물어보기면 그 단추를 누른 때)부터의 밀리초다. 수업을 열 때의 첫 말은 turn 0 · round 0 이고 '수업 시작'을 누른 때부터다
 * - tap: 아이가 눌러 들은 것(문장 · 낱말 · 보기 · 선생님의 줄 · 글 전체 듣기). turn · round 는 null 이고, 값은 그 누름부터의 밀리초다
 */
export type LiveSound = {
  lessonId: string;
  kind: "say" | "tap";
  turn: number | null;
  round: number | null;
  /** 읽으려던 토막의 수(문장 단위)와 글자 수. */
  parts: number;
  chars: number;
  /** 첫 소리 요청을 보낸 때. 이미 받아 둔 소리라 요청이 없었으면 null. */
  requestMs: number | null;
  /** 첫 토막의 소리 바이트를 다 받은 때. 쉼이 낀 영어 소리라 다시 받았으면 그 다시 받기까지 끝난 때다(13절 C327, 그 전의 기록과 견줄 때 살핀다). 받아 둔 소리였으면 null. */
  loadedMs: number | null;
  /** 첫 소리가 실제로 나기 시작한 때(소리 출력의 시계가 나아간 때). 나지 않았으면 null. */
  firstSoundMs: number | null;
  /** 마지막 토막이 끝난 때. 끊겼거나 실패했으면 그때. */
  endMs: number | null;
  /** 끝까지 난 토막의 수. */
  played: number;
  /** 쉼이 낀 소리라 다시 받은 횟수(토막 모두의 합, 13절 C327). 다시 받지 않았으면 0 이고, 이 칸이 생기기 전의 기록에는 없다. */
  retakes?: number;
  /** 다시 받고도 쉼이 낀 채로 낸 토막의 수. 없으면 0. */
  pausedParts?: number;
  /**
   * ended: 끝까지 남 · stopped: 아이의 조작이나 다음 말이 끊음(쪽이 숨어 있어 읽기를 시작하지 않은 말도 난 토막 0 의 stopped 로 적힌다) · failed: 소리를 가져오지 못했거나 풀지 못함
   * blocked: 브라우저가 누르기 전의 소리를 막음 · muted: 소리가 꺼져 있어 읽지 않음
   */
  result: "ended" | "stopped" | "failed" | "blocked" | "muted";
};

// ── 서버 → 화면 ──

/**
 * 선생님의 말 한 줄. 한국어 말과 영어 문장을 다른 꼴로 준다.
 * meaningFrom 이 material 이면 준비된 재료에 있는 같은 문장의 뜻이고, teacher 이면 선생님이 적은 뜻이다(따로 확인하지 않은 값).
 */
export type LiveSay =
  | { type: "talk"; ko: string }
  | {
      type: "sentence";
      en: string;
      meaningKo: string;
      meaningFrom: "material" | "teacher";
    };

export type LiveDesk = {
  id: string;
  /** 수업 도중에 선생님이 새로 만든 활동인가. */
  isMade: boolean;
  category: Category;
  /** 활동의 내용. 정답 칸도 그대로 들어 있다. 맞고 틀림의 표시는 화면이 스스로 정하지 않고 LiveView.mark 만 따른다. */
  stage: Stage1;
  /** 활동과 함께 보이는 글. 없으면 null. */
  story: Story | null;
  /** 아이가 이 활동을 이미 했는가. */
  done: boolean;
  /** 앱이 맞음 · 틀림을 표시하는 활동인가(준비된 choose 와 find 뿐). 거짓이면 화면은 맞고 틀림을 표시하지 않는다. */
  isMarked: boolean;
  /** 보기만 하는 활동인가('다 봤어요'로 넘긴다). '다 봤어요'는 아이가 넘어가자고 한 것이고, 읽었다는 뜻이 아니다. */
  isViewOnly: boolean;
  /**
   * 아이가 답을 내지 않고 차례를 넘길 수 있는 종이인가(13절 C324: 선생님이 문제를 내지 않고 가르치는 차례). 보기만 하는 활동이면 참이다.
   * 답을 내야 하는 활동도, 아이가 이미 답했고 마지막 답이 틀림으로 표시되지 않았으며 선생님이 그 종이를 그대로 둔 채 말을 잇는 때에는 참이다.
   * 글로 쓰는 종이(write)는 아이가 아무것도 내지 않았어도 참이다(13절 C325: 읽기 수업에서 쓰기는 필수 통과 과제가 아니다).
   * 화면은 참일 때 넘기는 단추를 보인다(이야기 종이와 이미 한 활동의 종이는 '계속해요', 쪽지와 견주기는 '다 봤어요', 아직 적지 않은 쓰기 종이는 '넘어갈래요'). 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  canPass?: boolean;
  /**
   * 이 활동의 답이 선생님의 말(말풍선)에 이미 보였는가. 답이 없는 활동이면 거짓.
   * 참이면 화면은 '선생님 말을 보고 해 봐요'로 알리고, 기록은 혼자 한 것으로 세지 않는다.
   */
  answerShown: boolean;
  /** 추가 연습의 새 글 종이인가(13절 C333). 참이면 넘기는 단추의 이름이 '다 읽었어요'가 된다. 글을 문단으로 이은 수업에서는 오늘 글과 같이 '계속해요'다(13절 C351). */
  isNewStory?: boolean;
};

/** 아이가 하던 활동. 답을 내야 하는데 아이가 하기 전에 선생님이 다른 활동을 그 위에 놓은 것이다. 막힌 채(틀렸거나 '모르겠어요'를 누르고 맞히지 못함) 덮인 준비된 문제도 든다. 앱이 지킨다. */
export type LiveKept = {
  deskId: string;
  /** 그 활동의 물음(쪽지에 보인 말). 답은 들지 않는다. */
  askKo: string;
  /** 다른 활동이 그 위에 놓인 차례. */
  coveredAt: number;
  /** 선생님이 적은 까닭(왜 다른 활동을 먼저 하는지). 적지 않았으면 null. 기록에만 쓰고 아이에게 보이지 않는다. */
  whyKo: string | null;
};

/** 아이가 화면에서 한 일의 내용(LiveAct 에서 수업 · 책상 · 차례 · 시각을 뺀 것). 지나온 종이와 기다리는 차례를 다시 그릴 때 쓴다. */
export type LiveGiven =
  | { kind: "answer"; answer: string; text: string }
  | { kind: "write"; text: string }
  | { kind: "seen"; words: string[] }
  | { kind: "talk"; text: string; isOffer?: boolean; cardKo?: string }
  | { kind: "stuck" }
  | { kind: "practice"; from: LivePracticeFrom };

/**
 * 선생님의 응답 없이 남은 까닭.
 * - cancelled: 아이가 그만 기다림 · failed: 호출이 실패함(스스로 다시 보낸 것까지) · invalid: 응답이 규격에 맞지 않음
 * - restarted: 부르던 서버가 도중에 멈춤 · ended: 기다리는 중에 수업을 끝냄
 * - stale: 시작한 지 오래되어 닫힘 · left: 다른 수업을 시작함 · moved: 부모가 단계를 바꿈
 * - returned: 맺은 뒤 나갔다가 돌아옴 · version: 수업의 판이 달라 이을 수 없음
 */
export type LiveNoReply =
  | "cancelled"
  | "failed"
  | "invalid"
  | "restarted"
  | "ended"
  | "stale"
  | "left"
  | "moved"
  | "returned"
  | "version";

/** 화면에 보인 글 하나. from 의 say 에는 말풍선의 말과 선생님이 내어 준 말(offers)이 함께 든다. */
export type LiveSeen = {
  turn: number;
  from: "say" | "paper" | "ask" | "tap";
  deskId: string | null;
  text: string;
};
/** 가장 많이 겹친 글과 그 비율. share 는 쓴 글의 글자 두 개씩의 묶음 가운데 이 글에도 있는 것의 비율이다(0 ~ 1). */
export type LiveOverlap = LiveSeen & { share: number };
/**
 * 글로 쓰는 종이에 쓴 글을, 그때까지 화면에 보인 글과 글자로 견준 것. 띄어쓰기 · 문장 부호 · 대소문자를 빼고 같거나 한쪽이 다른 쪽을 통째로 담으면 '들어 있다'고 한다.
 * 앱이 아는 것은 글자가 들어 있는지뿐이다. now 와 earlier 는 보고 썼다는 뜻이 아니고, none 은 스스로 썼다는 뜻이 아니다.
 * - now: 쓸 때 화면에 보이던 글(말풍선의 말, 그 종이의 물음, 하던 활동의 쪽지)이 들어 있다
 * - earlier: 이 수업의 앞에서 보인 글(앞 차례의 말, 앞에 놓인 종이의 글)이 들어 있다
 * - none: 견줄 수 있는 범위에서 들어 있는 글을 찾지 못했다
 */
export type LiveWritten = {
  match: "now" | "earlier" | "none";
  /**
   * 어느 글이 들어 있었는가. turn 은 그 말을 한 차례나 그 종이가 놓인 차례(수업을 열 때는 0)이고, deskId 는 종이의 활동(선생님의 말이면 null)이다.
   * from 이 tap 이면 이야기의 문장을 눌러야 보이는 뜻이다. 보인 글로 세지 않고, match 가 none 일 때만 함께 적는다.
   * 화면이 편 문장을 알린 기록(LiveRecapItem.peeked 가 null 이 아님)에서는 아이가 실제로 눌러 편 뜻만 여기에 오고, 알리지 않은 옛 기록에서는 눌렀는지 모르는 채로 눌러야 보이는 뜻이 모두 후보다.
   */
  at: LiveSeen | null;
  /**
   * 겹침의 정도. 기록에만 적는 수이고, 앱은 이 수로 아무것도 판정하지 않는다(문턱값이 없고 match 와 상관없다). 아이의 화면에는 보이지 않는다.
   * now 는 쓸 때 보이던 글, earlier 는 앞에서 보였고 그때는 보이지 않던 글, tap 은 눌러야 보이는 뜻(화면이 편 문장을 알린 기록에서는 실제로 편 뜻) 가운데 가장 많이 겹친 것이다. 겹친 묶음이 하나도 없으면 null.
   */
  overlap: Record<"now" | "earlier" | "tap", LiveOverlap | null>;
};

/** 어떤 활동의 답보다 앞서 있었던 도움 하나. */
export type LiveHelp = {
  /** 도움이 있었던 차례. */
  turn: number;
  /** 도움이 주어진 책상의 활동. 짚은 것과 책상에 보인 것은 그것이 보인 종이다. */
  deskId: string;
  /**
   * wrong: 틀림 · stuck: 모른다고 함 · asked: 물음 · helped: 선생님이 적은 도움 · told: 선생님이 말함 · shown: 책상에 보여 줌 · pointed: 짚음
   * peeked: 그 활동이 책상에 놓인 뒤 답하기 전에, 아이가 그 답에 바로 닿는 뜻을 펴 봄(C321 · C322). turn 은 편 때의 afterTurn, deskId 는 그 글이 보인 종이, answerShown 은 참이다.
   * 활동이 놓이기 전에(글을 처음 읽을 때 등) 편 것은 도움으로 세지 않는다(LiveRecapItem.peekedBefore).
   */
  kind:
    | "wrong"
    | "stuck"
    | "asked"
    | "helped"
    | "told"
    | "shown"
    | "pointed"
    | "peeked";
  /** 이 도움이 그 답을 드러냈는가(답을 말함 · 답이 책상에 보임 · 답 문장을 짚음). */
  answerShown: boolean;
};

/** 이 활동이 수업의 어디에 속하는가(13절 C333). teach: 배우면서 · check: 읽기 확인 · practice: 추가 연습의 no 번째 묶음(1부터) · after: 마친 뒤에 묶음 밖에서 한 것 */
export type LivePart =
  | { kind: "teach" }
  | { kind: "check" }
  | { kind: "after" }
  | { kind: "practice"; no: number; from: LivePracticeFrom };
/** 활동의 수. missed 는 마지막 결과가 틀림이거나 '모르겠어요'인 것. */
export type LiveTally = {
  tried: number;
  unaided: number;
  aided: number;
  missed: number;
};

export type LiveRecapItem = {
  turn: number;
  deskId: string;
  kind: Stage1["kind"];
  category: Category;
  /** 그 활동의 물음(쪽지에 보인 말). */
  askKo: string;
  /** 아이가 낸 답이나 쓴 글. 보기만 한 활동이면 null. */
  childText: string | null;
  /** 앱이 기록에서 센 결과. 맞고 틀림을 정하지 않는 활동이면 null. */
  outcome: "unaided" | "aided" | "wrong" | "dontKnow" | null;
  /** 이 입력에 선생님의 응답이 없었으면 그 까닭. 응답이 있었으면 null. */
  noReply: LiveNoReply | null;
  /**
   * 답이 선생님의 말에 보인 채로 한 활동인가. 참이면 혼자 한 것으로 세지 않는다(outcome 은 unaided 가 아니다).
   * 답이 문장의 뜻인 쓰기 활동도 여기에서는 센다. 수업 도중의 LiveDesk.answerShown 은 쓰기 활동에서 늘 거짓이다. 답을 앱이 모르는 쓰기 활동은 거짓이고 written 만 남는다.
   */
  answerShown: boolean;
  /**
   * 이 활동의 답이 든 문장에 앞 차례에서 도움이 있었는가(아이가 그 문장에서 틀렸거나 모른다고 했거나 그 문장을 가리켜 물었거나, 선생님이 그 문장을 들려주거나 짚거나 도움을 줌).
   * 오늘 글에 없는 새 문장으로 묻는 활동은 그 문장을 두고 생긴 것과 그 답을 말하거나 보인 것만 센다.
   * 선생님이 수업 중에 만든 활동은 맞고 틀림(outcome)을 앱이 정하지 않으므로 이 칸으로만 가른다. 답이 든 문장을 앱이 알 수 없으면 null.
   * 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  priorHelp?: boolean | null;
  /**
   * 그 도움 하나하나(차례 순). priorHelp 가 참이면 하나 이상이고, 거짓이면 빈 목록, 모름이면 null 이다.
   * 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  helps?: LiveHelp[] | null;
  /** 쓴 글과 보인 글의 견줌. 글로 쓴 것이 아니거나, 짧아서(우연히 겹치기 쉬워) 견주지 않았으면 null. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다. */
  written?: LiveWritten | null;
  /**
   * 이 활동이 책상에 처음 놓인 뒤부터(그 활동을 놓은 응답을 기다리는 동안 편 것은 빼고) 이 입력을 내기 전까지 아이가 편 뜻 가운데 이 활동의 답에 바로 닿는 것(C321 · C322): 답이 든 문장의 한국어 뜻, 답을 그대로 알려 주는 낱말 뜻.
   * 하나라도 있으면 이 답은 스스로 한 것으로 세지 않는다(outcome 이 unaided 가 되지 않고, helps 에 kind peeked 로도 든다).
   * 답에 닿지 않는 열람과 답한 뒤의 열람은 여기에 없다(LiveRecap.peekCounts 로 수만 온다). 뜻을 폈다는 것만으로는 결과를 바꾸지 않는다.
   * 없으면 빈 목록, 화면이 알리지 않던 때의 기록이면 null. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  peeked?: LivePeek[] | null;
  /**
   * 이 활동이 책상에 놓이기 전에(글을 처음 읽을 때, 앞 활동을 하는 동안, 이 활동을 놓은 응답을 기다리는 동안) 아이가 편 뜻 가운데 이 활동의 답에 바로 닿는 것(C322).
   * 문제가 나오기 전의 자료 열람이라 결과를 바꾸지 않고(outcome · helps · priorHelp 는 그대로) 적기만 한다. 이야기 종이에서는 문장을 눌러 들을 때 뜻도 함께 펴진다.
   * 없으면 빈 목록, 화면이 알리지 않던 때의 기록이면 null(차례 0 에 놓인 첫 활동은 앞선 때가 없어 그런 기록에서도 빈 목록이다). 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  peekedBefore?: LivePeek[] | null;
  /**
   * 선생님이 수업 중에 만든 활동(생성형 연습)에서 아이의 답이 선생님이 적은 답과 같은가(13절 C324). 채점이 아니라 있었던 일의 기록이다(outcome 은 그대로 null 이고 totals 에 들지 않는다).
   * same: 같음 · other: 다른 답을 냄 · null: 만든 활동이 아니거나, 선생님이 적은 답이 없어(쓰기 · 보기만 하는 종이) 견줄 수 없음. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  madePick?: "same" | "other" | null;
  /** 이 활동이 속한 자리. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다. */
  part?: LivePart;
};
/** 수업 끝 종이의 재료. 모두 기록에서 센 값이고, 선생님이 적은 판단은 들어가지 않는다. */
export type LiveRecap = {
  goalKo: string;
  /** 아이가 이 수업에서 읽은 글의 제목. 글을 읽는 활동을 하지 않았으면 null. */
  storyTitle: string | null;
  items: LiveRecapItem[];
  /**
   * 셈. 단위가 둘이라 서로 더하거나 견주지 않는다.
   * - 활동의 수: unaided 는 그 문제에서 도움 없이 답을 낸 활동, aided 는 도움을 받고 맞힌 활동이다. unaided 는 그 문제 하나의 이야기이고, 그 내용을 익혔다는 뜻이 아니다. 끝내지 못한 활동의 수는 여기에 없다. left 의 길이(틀렸거나 모른다고 한 채 남은 활동)에 unfinished 가운데 isSwapped 가 아닌 것의 수(하지 않은 채 남은 활동)를 더한 값이다.
   * - 누른 횟수: wrong 은 틀린 답을 낸 횟수, dontKnow 는 '모르겠어요'를 누른 횟수다. 한 활동에서 여러 번이면 여러 번 센다.
   */
  totals: { unaided: number; aided: number; wrong: number; dontKnow: number };
  /**
   * 선생님이 수업 중에 만든 활동(생성형 연습)의 셈(13절 C324). 앱이 맞고 틀림을 정하지 않으므로 totals 의 unaided · aided · wrong 에는 들지 않는다(그 셋은 앱이 맞고 틀림을 정하는 준비된 고르기 · 찾기만의 셈이다). totals.dontKnow 만은 갈래와 관계없이 '모르겠어요'를 누른 횟수라, 만든 활동과 쓰기에서 누른 것도 든다. 화면은 dontKnow 를 '앱이 맞고 틀림을 본 활동'의 묶음에 두지 않는다.
   * tried: 아이가 답을 내거나 글을 쓴 만든 활동의 수 · same / other: 선생님이 적은 답과 같은 답 · 다른 답을 낸 횟수(한 활동에서 여러 번이면 여러 번 센다) · noKey: 적힌 답이 없어 견줄 수 없는 활동(쓰기)의 수.
   * 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  made?: { tried: number; same: number; other: number; noKey: number };
  /**
   * 아이가 답을 내지 않고 '계속해요'로 넘긴 횟수(이야기 종이와 이미 한 활동의 종이에서, 13절 C324). 쪽지 · 견주기의 '다 봤어요'는 세지 않는다.
   * 선생님의 말을 듣고 넘어간 차례의 수이고, 알아들었다는 뜻이 아니다. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  passes?: number;
  /**
   * 도움 뒤에 같은 활동에 다시 낸 답의 수(13절 C324). 그 활동에서 틀림 표시를 받았거나 '모르겠어요'를 눌렀거나, 선생님이 도움을 적었거나(help 가 none 이 아님) 답이 선생님의 말에 보인 뒤에, 아이가 같은 활동에 다시 답을 내거나 글을 쓴 횟수다.
   * 다시 해 보았다는 사실만 세고, 그 답이 맞았는지는 여기에 없다(준비된 고르기 · 찾기의 결과는 totals 와 items 에 있다). 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  retried?: number;
  /** 아이가 선생님이 내어 준 말을 눌러 보낸 횟수(13절 C325). 그 말은 talks 에도 든다. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다. */
  offerTaps?: number;
  /**
   * 글로 쓰는 종이(write)의 셈(13절 C325). shown: 책상에 놓인 쓰기 종이의 수 · written: 아이가 글을 낸 종이의 수 · skipped: 아무것도 적지 않고 넘긴 종이의 수.
   * 쓰기는 필수 통과 과제가 아니므로 skipped 는 못한 것이 아니고, left 와 unfinished 에 들지 않는다. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  writes?: { shown: number; written: number; skipped: number };
  /**
   * 선생님이 이 수업에서 짚어 준 영어 낱말 · 표현(point 의 낱말, 차례 순, 같은 것은 한 번). 책상에 실제로 그려진 것만 든다.
   * 짚어 주었다는 사실이고, 아이가 익혔다는 뜻이 아니다. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  explained?: string[];
  /**
   * 이 수업에서 아이가 뜻을 편 횟수의 가름(C321). 문장 뜻과 낱말 뜻을 함께 센다. 화면이 알리지 않던 때의 기록이면 null. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   * 한 열람은 한 번만 세고, 여러 가름에 들면 앞의 것으로 센다(direct → before → review → other).
   * - direct: 그 활동이 책상에 놓인 뒤, 답을 내거나 '모르겠어요'를 누르기 전에 편, 그 활동의 정답에 바로 닿는 열람. 그 답은 스스로 한 것으로 세지 않는다(맞혔으면 aided 이고 items 의 helps 에 peeked 로 든다)
   * - before: 그 활동이 책상에 놓이기 전에 편, 뒤에 답을 내거나 '모르겠어요'를 누른 활동의 정답에 닿는 열람(문제가 나오기 전의 자료 열람). 결과를 바꾸지 않는다
   * - review: 펴기 전에 이미 답을 냈거나 '모르겠어요'를 누른 활동의 정답에 닿는 열람(답한 뒤의 복습)
   * - other: 어느 답에도 닿지 않는 열람(답도 '모르겠어요'도 없이 지나간 활동의 것도 여기다)
   */
  peekCounts?: {
    direct: number;
    before: number;
    review: number;
    other: number;
  } | null;
  /** 이 수업의 새 낱말과, 아이가 읽은 글과 아이가 한 활동에 나온 횟수. 올렸지만 아이가 하지 않은 활동은 세지 않는다. */
  words: { word: string; ko: string; story: number; activity: number }[];
  /** 아이가 '질문하기' 칸에 쓴 말(차례 순). */
  talks: string[];
  /** 맞히지 못하고 남은 활동의 물음(활동마다 마지막 결과로 정한다). 글로 쓰는 종이는 모르겠다고 했어도 넣지 않는다(13절 C325). */
  left: string[];
  /**
   * 아이가 하지 않은 채 수업이 끝난 활동(답을 내야 하는 활동, 넘기지 않은 오늘 글, '다 봤어요'를 누르기 전에 다른 종이로 바뀐 쪽지 · 견주기). 틀리게 답했거나 모른다고 한 활동은 left 에 있고 여기에는 넣지 않는다.
   * kept: 수업이 끝날 때 책상에 놓여 있었거나 앱이 지키고 있던 것 · letGo: 선생님이 까닭을 적고 내려놓았거나, 보기만 하는 종이가 누르기 전에 바뀐 것(앱이 다시 놓지 않는다). whyKo 는 선생님이 적은 까닭(바뀐 종이는 그 차례에 활동을 고른 까닭, 없으면 null)이고, 아이의 화면에는 보이지 않는다(선생님의 판단을 아이에게 그대로 보이지 않는다).
   */
  unfinished: {
    deskId: string;
    askKo: string;
    state: "kept" | "letGo";
    whyKo: string | null;
    /**
     * 보기만 하는 종이가 '다 봤어요'를 누르기 전에 바뀐 것인가. 아이가 하다가 만 활동이 아니므로 아이의 끝 화면에는 보이지 않고, 기록에만 남는다.
     * 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
     */
    isSwapped?: boolean;
  }[];
  /** 이 수업을 누가 몰았는가. tool 이면 도구가 입력을 낸 수업이고(정해진 차례대로든, AI 가 아이 역할로 그때그때든) 사람이 조작한 기록이 아니다. */
  driver: "person" | "tool";
  /**
   * teacher: 선생님이 마치자고 했고(LiveView.closeOffer) 그때 끝냄. 지난 기록에서는 앱이 선생님의 신호로 바로 맺은 것이다.
   * person · tool: 선생님이 마치자고 하지 않은 때에 사람이나 도구가 끝냄 · halted: 상한이나 오류로 멈춤
   */
  endedBy: "teacher" | "person" | "tool" | "halted";
  /** 부모님이 정한 것. 서버는 늘 채운다. 아래 넷까지 이 칸들이 생기기 전의 기록에는 없다(13절 C333). */
  parent?: LiveParent;
  /** 기본 수업. doneAt 은 마친 차례(LiveAfter.baseDoneAt)이고 마치지 않았으면 null, check 는 읽기 확인의 셈이다. check.tried 가 0 이면 이야기 확인을 하지 않은 수업이다. */
  base?: { doneAt: number | null; check: LiveTally };
  /** 추가 연습의 묶음(차례 순). isStopped 는 도중에 그만둔 것인가다. 그만두었어도 endedBy 는 teacher 다. */
  practices?: {
    no: number;
    from: LivePracticeFrom;
    storyTitle: string;
    size: number;
    tally: LiveTally;
    isStopped: boolean;
  }[];
  /**
   * 맺은 뒤의 질문(기본 수업을 마친 뒤 묶음 밖에서 쓴 말, 차례 순). talks 에도 든다. from 은 서버가 정한다.
   * card: 예시 카드의 글 그대로 · edited: 카드의 글을 고침 · own: 직접 씀(cardKo 가 없거나 그때의 카드에 없는 글)
   */
  asks?: {
    turn: number;
    text: string;
    from: "card" | "edited" | "own";
    noReply: LiveNoReply | null;
  }[];
};

/** 아이가 지나온 걸음 하나. 서버의 기록에서 만든다(화면의 기억이 아니다). */
export type LiveTrailItem = {
  turn: number;
  /** 아이가 이 입력을 낸 책상. done 은 이 입력까지 반영한 값이다. */
  desk: LiveDesk;
  /** 그 책상이 놓인 차례(수업을 열 때 놓인 책상은 0). 같은 활동이라도 선생님이 새로 놓으면 값이 달라진다. 화면은 이 값이 같은 걸음만 종이 한 장으로 묶는다. */
  deskPutAt: number;
  given: LiveGiven;
  /** 앱이 그때 보인 표시. 표시하지 않는 활동이면 null. */
  mark: "right" | "wrong" | null;
  /** 이 입력에 선생님이 한 말 · 준 도움 · 짚은 곳. 응답이 없었으면 빈 목록 · null · null. */
  say: LiveSay[];
  help: Help | null;
  point: Point1 | null;
  /** 선생님의 응답 없이 닫힌 차례면 그 까닭. 응답이 있었으면 null. */
  noReply: LiveNoReply | null;
};

/** 선생님의 응답을 기다리는(또는 받지 못한) 차례. phase 가 teacher 나 stalled 일 때만 있다. */
export type LivePending = {
  /** LiveView.turn + 1. */
  turn: number;
  /** 지금 몇 번째 부름인가(1부터, '다시 물어보기'마다 1씩). */
  round: number;
  given: LiveGiven;
  /**
   * phase teacher 일 때의 상태. stalled 이면 null.
   * waiting: 보통의 기다림 · slow: slowAfterMs 를 넘김 · retrying: 호출이 실패해 서버가 스스로 한 번 다시 보내는 중
   */
  state: "waiting" | "slow" | "retrying" | null;
  /** phase stalled 일 때 응답이 없는 까닭. teacher 이면 null. */
  why: Extract<
    LiveNoReply,
    "cancelled" | "failed" | "invalid" | "restarted"
  > | null;
  /** 지금 부름을 시작한 때부터 흐른 밀리초(서버의 시계). stalled 이면 멈춘 때까지의 값. */
  elapsedMs: number;
  /** 이 값을 넘기면 state 가 slow 가 된다(설정값). */
  slowAfterMs: number;
  /** stalled 에서 다시 물어볼 수 있는가. teacher 이면 거짓. */
  canRetry: boolean;
};

/** 고르는 종이의 한쪽. count: 이번 묶음에서 낼 수 있는 문항의 수(0 ~ PRACTICE.size) · blockedKo: 고를 수 없을 때 적을 말. 고를 수 있으면 null */
export type LivePracticeSide = { count: number; blockedKo: string | null };
/** 기본 수업을 마친 뒤의 상태(13절 C333). 서버가 걸음에서 계산한다. */
export type LiveAfter = {
  /** 선생님이 처음 맺기를 권한 차례(기본 수업을 마친 때). 한 번 정해지면 바뀌지 않는다. */
  baseDoneAt: number;
  /** 도는 묶음. tried 는 답을 냈거나 '모르겠어요'를 누른 준비된 문항의 수. 없으면 null. */
  practice: {
    no: number;
    from: LivePracticeFrom;
    size: number;
    tried: number;
  } | null;
  /** 고르는 종이의 재료. 부모가 허용하지 않았거나 두 쪽 모두 남지 않았으면 null(그때 '문제 더 풀래요'를 숨긴다). */
  more: {
    same: LivePracticeSide;
    new: LivePracticeSide;
    recommend: LivePracticeFrom;
    whyKo: string;
  } | null;
  /** 질문 예시 카드 3 ~ 5장. 이미 보낸 질문과 같은 글은 빠져 있다. */
  askCards: string[];
};

export type LiveView = {
  /** 수업의 세션 id. 앱의 서버는 늘 채운다. */
  lessonId: string | null;
  /**
   * child: 아이의 차례 · teacher: 선생님의 응답을 받는 중
   * stalled: 선생님의 응답을 받지 못한 차례가 보관되어 있다(다시 물어보기 · 이어서 하기 · 끝내기 가운데 고른다)
   * closed: 끝남
   * idle(열기 전)과 halted(멈춤)는 앱의 서버가 보내지 않는다. 옮겨 온 화면이 이 값을 견주고 있어 남겨 둔다.
   */
  phase: "idle" | "child" | "teacher" | "stalled" | "closed" | "halted";
  /** 끝난 차례의 수(응답 없는 차례로 닫힌 것도 센다). 다음 입력의 turn 은 이 값 + 1. */
  turn: number;
  titleKo: string;
  goalKo: string;
  /** 이 수업의 정보. 서버는 늘 채운다. */
  lesson?: LiveLessonInfo;
  /**
   * 있으면, 아이가 '계속해요'를 눌러도 선생님에게 바로 보내지 않고 화면이 책상의 글을 처음부터 끝까지 이어서 읽어 준다(13절 C350 · C351). 문장마다 영어를 읽고, 뜻을 우리말로 말하고, 설명(LiveLessonInfo.teachKo)을 말한다. 없으면 바로 선생님에게 간다.
   * 서버가 정한다: 글을 문단으로 이은 수업이고, 책상이 이야기 종이(오늘 글이나 추가 연습의 새 글)이며, 아이가 그 글의 종이에서 '계속해요'나 '문제 풀래요'를 내어 응답을 받은 적도 그 글의 설명을 끝까지 들은 적도(LiveAct.readAll 의 taught 가 parts 와 같음. taught 가 없던 지난 기록은 played 로 본다) 없을 때 든다. 이 칸이 생기기 전의 기록에는 없다.
   * cutKo: 다 듣지 못하고 멈춘 뒤에 보일 말. 없으면 afterKo 를 보인다.
   * afterKo: 다 읽은 뒤에 말풍선에 보일 선생님의 말(오늘 글과 새 글이 다르다). 다 읽은 때에는 이어서 소리로도 난다. 그다음에 누른 '계속해요'가 선생님에게 간다.
   * 소리를 낼 수 없으면(꺼 두었거나 서버가 소리를 줄 수 없으면) 화면은 읽지 않고 바로 선생님에게 보낸다.
   */
  readFirst?: { afterKo: string; cutKo?: string };
  teacherNameKo: string;
  /**
   * 말풍선에 보일 가장 최근 차례의 말. phase 가 teacher 이면 지금까지 닫힌 줄만 든다(없으면 빈 목록).
   * stalled 가 되거나 응답 없는 차례로 닫히면, 받다 만 줄은 빼고 선생님이 마지막으로 다 한 말로 돌아간다.
   */
  say: LiveSay[];
  /**
   * 선생님이 가장 최근 응답에서 내어 준 말(13절 C325): 아이가 한 번 눌러 보낼 수 있는 짧은 말 0 ~ 3개. 아이가 궁금해할 만한 것이나 다음에 보고 싶어 할 만한 것을 아이의 말투로 적은 것이다.
   * 화면은 phase 가 child 일 때 말풍선 곁에 단추로 보이고, 누르면 LiveAct { kind: "talk", isOffer: true } 로 보낸다. 넘기는 단추와 '질문하기' 칸은 그대로 있다.
   * 아이의 다음 입력이 받아들여지면 빈 목록이 되고, phase 가 teacher · stalled 인 동안에도 빈 목록이다. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  offers?: string[];
  help: Help | null;
  /** 지금 책상. phase 가 teacher · stalled 인 동안에는 아이가 방금 답한 책상이 그대로 든다. */
  desk: LiveDesk | null;
  /** 지금 책상이 놓인 차례(LiveTrailItem.deskPutAt 과 같은 뜻). */
  deskPutAt: number;
  /** 지금 책상이 앱이 지키던 '하던 활동'으로 돌아온 것인가. */
  deskIsBack: boolean;
  /** 앱이 지키는 '하던 활동'(가장 최근에 덮인 것이 맨 앞). 없으면 빈 목록. 화면은 맨 앞 하나를 쪽지로 보인다. */
  kept: LiveKept[];
  point: Point1 | null;
  /** 아이의 가장 최근 입력에 대한 앱의 표시. 표시하지 않는 활동이면 null. */
  mark: { turn: number; verdict: "right" | "wrong" } | null;
  /** 기다리는(또는 응답을 받지 못한) 차례. phase 가 teacher · stalled 가 아니면 null. */
  pending: LivePending | null;
  /** 지나온 걸음 전부(차례 순, 응답 없는 차례로 닫힌 것 포함). 기다리는 차례는 들지 않는다. 화면은 지나온 종이를 이 값으로만 그린다. */
  trail: LiveTrailItem[];
  recap: LiveRecap | null;
  /**
   * 기본 수업을 마친 뒤의 상태(13절 C333). 마치기 전에는 null. 서버는 늘 채운다. 이 칸이 생기기 전의 기록에는 없다.
   */
  after?: LiveAfter | null;
  /**
   * 마친 뒤에 아이가 고를 차례인가: phase 가 child 이고, after 가 있으며, after.practice 가 null 이다.
   * 화면은 이때 고르는 쪽지(문제 더 풀기 · 선생님께 질문하기 · 끝내기)를 펴고, 아이의 다음 입력이 받아들여지면 거짓이 된다.
   */
  closeOffer: boolean;
  /** 멈춘 까닭(phase 가 halted 일 때). 앱의 서버는 늘 null 을 준다. */
  whyKo: string | null;
  /**
   * 이 서버의 소리(13절 C324). real: 앱의 합성 모듈로 Google 의 목소리를 부른다 · fake: 시험용 소리를 답한다 · off: 소리 길이 없다.
   * isReady 는 소리를 낼 수 있는가다(real 이면 인증 값이 있는가). 거짓이면 화면은 소리를 낼 수 없다고 알리고, 기기의 목소리로 바꾸지 않는다.
   * rates: 설정에서 정한 빠르기(영어 문장 · 한국어 말). 화면은 이 값을 그대로 보낸다. 서버는 늘 채운다.
   * voices: 부모가 고른 목소리(선생님 키 → 후보의 key, 13절 C362). speedFactor: rates 에 이미 곱한 말 빠르기의 배수. 고르지 않았거나 '보통'이면 없다.
   */
  voice?: {
    mode: "real" | "fake" | "off";
    isReady: boolean;
    rates: { en: number; ko: number };
    voices?: Record<string, string>;
    speedFactor?: number;
  };
  /** 나갔다가 돌아와 이어서 하는 수업인가. */
  resumed: boolean;
};

// ── 끝점의 본문과 답 ──

/**
 * 수업 내내 바뀌지 않는 자료(글 셋의 문장 · 낱말 풀이 · 문단 · 설명). 화면을 열 때 한 번만 보낸다.
 * stories 의 열쇠는 글의 id 다(m1 · n1 · n2).
 */
export type LiveFixed = {
  lesson: LiveLessonInfo;
  stories: Record<string, Story>;
};
/** 글이 있던 자리에 글의 id 만 적은 것. 고정 자료에 없는 글(선생님이 수업 중에 만든 것)은 글 그대로 둔다. */
export type StoryRef = { storyId: string };
type SlimStory = Story | StoryRef | null;
export type SlimDesk = Omit<LiveDesk, "stage" | "story"> & {
  stage: (Omit<Stage, "story"> & { story: SlimStory }) | WriteStage;
  story: SlimStory;
};
/** 고정 자료를 뺀 LiveView. LiveFixed 와 합치면 원래의 LiveView 와 같다(wire.ts 의 한 쌍이 줄이고 되돌린다). */
export type SlimView = Omit<LiveView, "lesson" | "desk" | "trail"> & {
  desk: SlimDesk | null;
  trail: (Omit<LiveTrailItem, "desk"> & { desk: SlimDesk })[];
};

/** isResting: 지금 AI 가 쉬는 중인가. phase 가 stalled 이면 화면은 쉬는 안내와 '홈'을 함께 보인다. */
export type TutorOpen = {
  fixed: LiveFixed;
  view: SlimView;
  isResting: boolean;
};
/** round 는 지금 차례의 몇 번째 부름인가다(LivePending.round, 기다리는 차례가 없으면 0). phase 가 teacher 가 아니게 되면 화면은 TutorOpen 을 한 번 읽는다. */
export type TutorPulse = { phase: LiveView["phase"]; round: number };

/** attemptId: 화면이 누름마다 만드는 시도 id. 닿지 않아 같은 것을 다시 보낼 때에는 같은 id 를 쓴다. */
export type TutorTurnBody = { attemptId: string } & (
  | { kind: "act"; act: LiveAct }
  /** 다시 물어보기. 보관한 같은 입력으로 선생님을 다시 부른다. */
  | { kind: "retry"; hold: LiveHold }
);
/**
 * turn 의 응답 한 줄.
 * - view: 첫 줄은 입력을 받은 뒤의 화면(phase teacher), 마지막 줄은 선생님의 응답을 옮긴 화면이다. 이미 받은 시도이면 지금 화면 한 줄만 온다
 * - say: 지금까지 닫힌 말 전부(LiveView.say 를 이것으로 바꾼다). 첫 say 가 오면 앞에 짚은 표시(point)를 지운다
 * - again: 서버가 스스로 다시 보내는 중이다. 흘러나오던 말을 거두고 pending.state 를 retrying 으로 본다
 * - error: 응답을 받지 못했다. view 는 입력을 보관한 화면(phase stalled)이고, 그것을 저장하지도 못했으면 null 이다(화면이 상태를 다시 읽는다)
 * 기다리는 동안 새로 읽지 않으므로, 느림(pending.state slow)은 화면이 slowAfterMs 를 스스로 센다.
 */
export type TutorLine =
  | { t: "view"; view: SlimView }
  | { t: "say"; say: LiveSay[] }
  | { t: "again" }
  | { t: "error"; view: SlimView | null; isResting: boolean };

/** cancel: 그만 기다리기(phase teacher) · skip: 그냥 이어서 하기(phase stalled) · end: 끝내기(phase child · teacher · stalled) */
export type TutorMoveBody =
  | { kind: "cancel" | "skip"; hold: LiveHold }
  | { kind: "end"; end: LiveEnd };
export type TutorMoved = { view: SlimView };

/**
 * 받지 않은 요청의 답.
 * - behind(409): 지난 책상 · 지난 차례 · 지난 부름에 대한 것이거나 지금 phase 에서 받을 수 없다. view 는 지금 화면이다
 * - bad(400): 보낸 값의 꼴이 어긋났거나 지금 고를 수 없는 것이다
 * - closed(409): 닫힌 수업이다(다른 수업을 시작함 · 오래됨 · 단계가 바뀜). 화면은 수업 목록으로 간다
 * - version(409): 수업의 판이 달라 이을 수 없다
 * - missing(404): 이 아이의 수업이 아니거나 없다
 */
export type TutorRefused = {
  code: "behind" | "bad" | "closed" | "version" | "missing";
  whyKo: string;
  view?: SlimView;
};
