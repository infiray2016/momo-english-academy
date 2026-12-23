# 생성 브리프 — 말하기 4단계(`speaking-4`)

이 파일은 말하기 4단계 묶음의 프롬프트 판이다(정본 6.3). 시드 생성자(`seed-generator`)는 이 파일과 호출이 넘긴 값만 보고 수업을 만든다. 다른 문서 · 코드 · 시드 파일은 읽지 않는다. 4단계도 가르치는 수업이다(수업마다 `teach` 칸, 여섯 자리 C184). 바탕은 `seed/prompts/speaking-3.md` 이고 4단계에서 달라지는 것을 0절 표에 모았다. 정본에 없는 값은 '(제안)'으로 적고 17절에 모았다. 이 파일을 고치면 프롬프트 판이 바뀐다.

파일이 길다. 자기 단원에 걸리는 절만 아래 명령으로 뽑아 읽는다(`u` 에 호출이 넘긴 단원 번호). 다른 단원의 6절 칸과, 단원 2~5 라면 단원 1 만의 '배정 4부터의 질문 꼴'이 빠진다.

```sh
awk -v u=3 '/^## |^### /{skip=0} /^### 단원 [0-9]/{skip=($3!=u)} /^### 단원 2~5/{skip=(u==1)} /^### 배정 4부터/{skip=(u!=1)} !skip' seed/prompts/speaking-4.md > <스크래치패드>/speaking-4-u3.md
```

## 0. 판 정보

| 칸 | 값 |
|---|---|
| 영역 · 단계 | `speaking` · 4 · CEFR A1 · 구간 `4-6` |
| 만든 날 · 만든 이 | 2026-12-23 · 학습 설계자(4단계 세 영역 표본). 같은 날 내용 검토의 고침을 넣음('왜' 글 · 같이 해 보기 · 단원 목표 · 배정 4부터의 질문 꼴). 이어서 단원 2~5 의 목표 · 질문 꼴 · 본보기 예를 넣고, 질문 꼴마다 앱 판정 함수로 확인함 |
| 옮긴 곳 | `seed/level-specs.json` · `unit-specs.json` · `settings.json` · `vocab.json` · `lists/forms.json` · `lists/grammar-terms.json` · `src/core/seed/schema/lesson.ts` · `check-lesson.ts` · `check-teach.ts` · `src/core/speaking/judge.ts` · `meaning.ts` · `src/core/ai/calls/speaking.ts` · `src/components/session/speaking.tsx` · 정본 3.2 · 3.3 · 3.6 · 6.3 · 6.4 · 13절 C39 · C64 · C124 · C170 · C174 · C175 · C177 · C182 · C184 · C254 |
| 이 판으로 만드는 것 | 단원 1~5 에서 호출이 넘긴 '만들 수업 목록'의 수업만(생성자 하나가 단원 파일 하나, 13절 C276). 12절 예시는 단원 1 배정 1 · 변형 1 이고, 단원 2~5 도 칸의 꼴은 이 예시와 같다 |
| 먼저 있어야 하는 것 | 단원 규격의 그 단원 목표 셋(6절). 4단계는 목표가 반드시 있어야 하는 단계(`seed.goals_required_levels`)라 목표가 없으면 `teach` 가 있는 수업마다 검증기 `goal` 오류가 난다 |

3단계와 달라지는 것 한눈에:

| 무엇 | 3단계 | 4단계 |
|---|---|---|
| 따라 말하기 | 낱말 5 + 문장 6(4~6낱말) | 문장 4(5~7낱말). 낱말 따라 말하기 없음 |
| 듣기 | 대본 두 문장 | 대본 두세 문장. 같은 하는 일 말에 **누가만 다른** 문장이 이어진다 |
| 질문 | 4개, `Do Dan and Tess ~?` | 5개. 단원 1 은 `Who + 하는 일(-s) ~?` 이고 배정 4 부터는 둘을 `What do · Where do + 여럿 ~?` 로 묻는다(5절). 단원 2~5 는 단원마다 다르다(6절) |
| 답 | `No, they eat pizza.` · `Yes, they ~.` | `The driver reads a map.` 누가를 찾고 하는 일 말까지 붙인 한 문장 |
| 답이 똑같은 꼴이 되지 않게 | 아니요 셋 · 예 하나 | 단원 1 은 **한 사람 넷(-s) · 여럿 하나(s 없음)**, 배정 4 부터는 한 사람 셋 · 여럿 둘. 단원 2~5 는 6절의 섞기 표 |
| 바른 답 문장 `modelAnswer` | 혼자 질문에 둠 | 혼자 질문에 두지 않음(두면 검증 오류). 짝에는 둠 |
| 허용 답 | accepted · acceptedMeaning 두 묶음 | accepted 하나(셋 이상). 첫 값이 바른 답 구실 |
| 같이 해 보기 | 2문항 | 1문항(빈 자리 고르기 → 온 문장 말하기). 질문의 낱말을 옮기면 맞는 고르기는 쓰지 않는다 |
| 사람 | 두 사람 이름 | 직업 · 사람 낱말(`The driver`). 이름은 답에 쓰지 않음 |

## 1. 호출이 넘기는 값과 쓸 파일

| 값 | 예 | 쓰는 곳 |
|---|---|---|
| 단원 번호 | `1` | 파일 이름, 6절 |
| 만들 수업 목록 | `assigned 1 · 변형 1` | 이 목록의 수업만 만든다. 파일에 이미 있는 다른 수업은 그대로 둔다 |
| 뿌리 폴더 | `seed` 또는 비교용 폴더 | 쓸 파일 `<뿌리>/lessons/speaking/4/<단원>.json` |
| briefHash · agentHash | 소문자 16진 64자 | `generation` |
| effort · createdOn | `xhigh` · 날짜 | `generation` |
| revision · correction | `1` · `0` | 수업마다 |
| 설정값 표 | 아래 명령의 출력 | 4 · 5 · 8 · 14절 |

```sh
python3 -c 'import json; s={x["key"]:x["value"] for x in json.load(open("seed/settings.json"))["settings"]}; [print(k, json.dumps(s[k])) for k in sorted(s) if k.startswith(("lesson.","speech.speak_chars","speaking.answer_match")) or k=="seed.goals_required_levels"]'
```

`generation.model` 에는 자기 모델 ID 를 적는다. 파일은 하나만 쓴다.

## 2. 할 일 한눈에

1. 6절에서 단원의 단어 · 배정표 · 목표를 찾는다. 단원 1 은 11절에서 그 수업에 쓰는 하는 일 말의 갈래를, 단원 2~5 는 6절 자기 단원 칸에서 질문 다섯의 섞기와 새 단어마다 쓸 꼴을 찾는다.
2. 5절 차례로 만든다: 질문 다섯과 이야기 → 질문 짝 → 듣기와 짝 → 따라 말하기와 짝 → 본보기 → 같이 해 보기 → 되짚기 → 오늘 배울 것.
3. 파일 `{ "area": "speaking", "level": 4, "unit": <단원>, "lessons": [ … ] }` 을 쓴다.
4. 14절 스스로 확인 → 검증 명령 → 오류 칸 고침 → 16절 보고.

## 3. 단계 규격(`level-specs` speaking 4)

| 칸 | 값 |
|---|---|
| can-do | 5~7단어 문장을 따라 말하고 질문 5개에 한 문장으로 답할 수 있다 |
| CEFR · 목표 시간 | A1 · 10분 |
| 문장 길이 상한 `sentenceMaxWords` | 8낱말. 모든 영어 문장마다 |
| 따라 말하기 `repeat` | 문장 4개(문장마다 5~7낱말). `words` 는 빈 목록 |
| 듣기 이해 `listening` | 3문항, 보기는 글(`kind: "text"`) |
| 질문 `questions` | 5개, 답은 한 문장, 한국어 뜻(`ko`, 반말) 있음, 바른 답 문장(`modelAnswer`) **없음** |
| 단계 평가 유형 | repeat 6 · listening 6 · question 8 |

질문은 그 수업에서 들은 이야기에 대한 것이다. 아이 자신의 이야기를 묻는 질문은 회화 몫이다. 영어 질문을 읽어 준 뒤 한국어 뜻을 보인다(C39). 발음은 고치지 않고 녹음하지 않는다.

## 4. 단원 틀(`settings` 구간 4-6)

| 설정 키 | 값 | 뜻 |
|---|---|---|
| `unit.vocab_count.4-6` | 30 | 단원 단어 수 |
| `unit.new_words_per_lesson.4-6` | 4 | 배정 수업마다 새 단어 수(마지막 배정 수업은 나머지 둘) |
| `unit.regular_lessons.4-6` | 13 | 정규 수업 = 배정 8 + 다지기 5 |
| `seed.remedial_per_unit.4-6` | 4 | 보강 수업 수 |
| `seed.topic_variants.4-6` | 2 | 주제 변형 수 |
| `seed.remedial_coverage.4-6` | 2 | 변형마다 보강 수업들을 합쳐 단원 단어마다 나와야 하는 횟수 |
| `seed.max_retries` | 2 | 검증 뒤 고침 회차 상한 |

수업 번호(검증기 `layout`): `assigned` 1~8 · `reinforce` 9~13 · `remedial` 1~4 · `variant` 1~2. 이 수는 설정값이라 아이가 보는 글에 적지 않는다.

가르치는 수업 키(값은 1절 명령으로 본다): `lesson.models_per_lesson`(본보기 수) · `lesson.together_items.4-6`(같이 해 보기 수) · `lesson.teacher_line_max_chars` · `lesson.line_max_sentences`(선생님 줄 길이) · `lesson.teach_seconds_max.4-6`(설명 시간 합) · `lesson.slot_seconds_max.<자리>`(자리별 시간) · `lesson.spares_per_session.speaking`(세션에 내는 짝의 상한. 시드에는 짝을 모두 둔다) · `lesson.recap_min_evidence` · `lesson.recap_can_ratio`(되짚기 줄 고르기) · `speaking.answer_match_pass`(일치율 문턱).

## 5. 수업 구성(여섯 자리)

세션 차례: 오늘 배울 것 → 보여 주기(새 단어 → 본보기) → 같이 해 보기 → 혼자 해 보기(문장 따라 말하기 → 듣기 → 질문) → 다른 예시에서 스스로(첫 시도에 틀린 문항의 짝) → 되짚기.

**읽는 법.** 제목이나 첫머리에 '(단원 1)'이 붙은 규칙은 단원 1 만의 것이다. 나머지는 모든 단원에 걸린다. 단원 2~5 는 '(단원 1)' 자리를 6절 자기 단원 칸으로 채운다.

**가르치는 것(단원 1).** 이야기를 듣고 '누가' 그 일을 하는지 찾아, 질문의 하는 일 말을 이어 한 문장으로 답한다. 한 사람이면 plays, 여러 사람이면 play 다. 3단계까지는 하는 일 말이 바뀌지 않았고, 4단계에서 처음 누가에 따라 바뀐다. 배정 4 부터는 무엇 · 어디를 묻는 질문에도 같은 틀로 답한다('배정 4부터의 질문 꼴').

| 자리 | 칸 | 수 · 꼴 |
|---|---|---|
| 0 머리 | `teach.goals` · `teach.shiftKo` | goals 는 `["speak-4-<단원>-3", "speak-4-<단원>-2", "speak-4-<단원>-1"]`(첫 값이 되짚기가 재는 질문 목표). shiftKo 는 before · after 한 줄씩 |
| 1 오늘 배울 것 | `teach.todayKo` · `teach.todayEn` | 배울 답하는 법 한 줄 · 답의 틀 문장 하나 |
| 2 새 단어 | `preview` | `newWords` 와 같은 낱말. `example` 은 빈 글 `""` |
| 2 본보기 | `teach.models[]` | 둘. **같은 이야기에서 질문만 둘**: 첫째에서 낱말 답 `wordAnswerEn` 과 문장 답을 견주고, 둘째에서 그 단원에서 새로 배우는 것을 보인다. 단원 1 은 첫째가 한 사람, 둘째가 두 사람(하는 일 말에서 s 가 빠짐)이다. 단원 2~5 는 6절의 본보기 예. 둘째의 칩에만 `from`(질문 쪽 덩어리)을 두어 `Who` 자리에 사람이 들어가고 `plays` 가 `play` 로 바뀌는 모습을 보인다. 첫째에도 두면 가로 화면에서 칸이 넘친다. 단원 1 배정 4 부터의 둘째 본보기는 '배정 4부터의 질문 꼴'을 따른다 |
| 3 같이 해 보기 | `teach.together[]` | 하나. `slot` · `filled`(빈칸 하나) · `choices` 둘(차례는 수업마다 섞는다) · `answerNo`. 고른 뒤 온 문장을 말한다. `modelAnswer` · `accepted` 셋. 아래 '같이 해 보기 꼴' |
| 4 따라 말하기 | `content.repeat` | `words: []` · `sentences` 4(5~7낱말) · `goal: "speak-4-<단원>-1"` · `chunks`('/' 하나, 이으면 원문) · `spares { words: [], sentences: 4 }` |
| 4 듣기 | `content.listening[]` | 3. 아래 '듣기 꼴' |
| 4 질문 | `content.questions[]` | 5. 아래 '질문 꼴' |
| 5 짝 | 문항마다 `spare` | 같은 꼴의 다른 예. 질문 짝에는 `modelAnswer` 를 둔다 |
| 6 되짚기 | `teach.recap` | `frameEn` · `chips`(from 없이) · `closeKo` · `closeKoPracticed` |

### 같이 해 보기 꼴

바른 보기가 질문에 그대로 보이면 안 된다. `Who draws a cat?` 에 draws 를 고르는 문항은 질문의 낱말을 옮기기만 해도 맞아서 아이가 생각할 일이 없다. 그래서 오답 보기에 질문의 말을 그대로 둔 것이 가장 좋다. 한 사람이 답인 문항과 여럿이 답인 문항을 번갈아 쓴다. 바른 보기로 채운 온 문장이 `modelAnswer` 이고 `accepted` 첫 값이다. 단원 2~5 의 꼴은 6절에 있고, 단원 1 은 수업마다 아래 꼴을 쓴다(단원 1).

| 수업 | 답 | `slot` | 예 |
|---|---|---|---|
| 배정 1 · 3 | 여럿 | `do` | 'The artist draws a cat. The boys draw a dog.' → `Who draws a dog?` → `The boys ___ a dog.` 보기 draws · draw |
| 배정 2 | 한 사람 | `who` | 두 문장을 잇는 이야기로 한다. 'The pilot likes animals. She brushes the rabbit.' → `Who brushes the rabbit?` → `___ brushes the rabbit.` 보기 The pilot · She. 혼자 질문에 처음 나오는 이은 질문을 여기서 먼저 해 본다 |
| 배정 4 ~ 8 · 다지기 · 보강 | 여럿 | `what` · `where` | 'The kids like the book club. The parents like the music club.' → `What do the kids like?` → `They like ___.` 보기 the book club · the music club |

하는 일 말을 고르게 하는 까닭(단원 1 · 2 · 3): 말하기에서는 -s 를 빠뜨려도 앱도 AI 도 틀림으로 잡지 않는다. 음성 인식이 낱말 끝 소리를 자주 놓치기 때문이다(말하기 평가 지시문이 끝소리 하나 차이를 근거로 쓰지 못하게 한다). 그래서 아이가 -s 를 눈여겨보게 하는 자리를 고르기로 둔다(단원 1 은 배정 1 ~ 3). 이야기 글이 화면에 남아 있어 보고 고를 수 있으므로, 이것은 연습이지 -s 를 안다는 확인이 아니다.

### 질문 꼴

- (단원 1) `en` 은 `Who + 하는 일(-s) + 무엇 · 어디?` 다(배정 1 ~ 3 은 다섯 모두, 배정 4 부터는 셋. 나머지 둘은 아래 '배정 4부터의 질문 꼴'). does 가 단원 2 요소라 `What does the driver read?` 를 쓰지 않는다(C254 의 회화 4단계 단원 1과 같은 길). `Do the driver and the singer ~?` 같은 예 · 아니요 물음은 'No, they ~' 도 맞는 답이 되어 답이 하나로 정해지지 않으므로 쓰지 않는다.
- `storyEn` 은 두 문장이다. **하는 일 말이 같고 누가와 무엇(어디)이 다른** 두 문장으로 쓴다. 정답 문장이 첫째일 때와 둘째일 때를 섞는다(다섯 가운데 둘이나 셋). 하는 일 말만 듣고는 답을 고를 수 없어야 한다.
- **그 수업의 새 단어는 질문에 넣지 않는다.** 질문이 먼저 말하면 아이는 그 낱말을 따라 하기만 한다. 이야기에는 나와도 된다(이야기는 과제의 재료다). 단원 2~5 에서 질문에 둘 수 있는 새 단어는 6절 표에 적은 것뿐이다.
- 답은 이야기의 한 문장 그대로다(What · Where 질문은 사람만 They · He · She 로 바꾼다). 다만 단원 1 배정 2 부터와 단원 2~5 의 모든 수업은 다섯 가운데 하나를 **두 문장을 이어야 답이 되는 `Who` 질문**으로 한다. 첫 문장에 사람을, 둘째 문장에 He · She · They 를 둔다. 예: 'The driver comes to school. He opens the window.' → `Who opens the window?` → `The driver opens the window.` 이 질문의 `accepted` 첫 값은 사람 낱말을 넣은 온 문장이다. `He opens the window.` 라고 답하면 앱이 '다시'로 두므로 `whyKo` 는 'He 는 앞 문장의 driver 예요. driver 를 넣어 한 문장으로 말해요.' 꼴로 쓴다. 그 이야기에는 사람을 하나만 둔다. He 와 She 를 수업마다 섞는다(10절).
- (단원 1) 배정 1 ~ 3 은 다섯 가운데 넷이 한 사람(-s), 하나가 여러 사람(s 없음)이다. 다섯이 다 같은 꼴이면 질문의 Who 만 바꿔 넣어도 맞기 때문이다. 여럿인 질문의 자리는 수업마다 바꾼다. 질문 짝은 모든 단원에서 제 질문과 같은 꼴(질문의 첫 두 낱말, 한 사람 · 여럿, 이은 질문)로 맞춘다. 배정 3 은 has 를 배우는 수업이라 has 를 묻는 질문을 둘 둔다(한 사람 하나 · 여럿 하나). 그 짝도 has 로 묻는다.
- 답은 **5낱말 이상**이다. 4낱말이면 끝소리 하나만 인식이 어긋나도 일치율 문턱에 걸린다. (제안) 짝의 `Who` 답에서는 t · d 로 끝나는 사람 낱말(parent · adult · student · artist · scientist · pilot · kid) 뒤에 s 로 시작하는 하는 일 말(stops · sits · swims)을 두지 않는다. 끝 s 하나가 빠지면 여럿(the parents stop)으로 들릴 수 있고, 짝은 앱만 판정한다.
- 이야기에 질문에 없는 꾸밈말을 넣지 않는다(`The driver reads a big map.` 이라고 들려주고 `Who reads a map?` 이라 묻지 않는다). 이야기의 답 문장이 `accepted` 첫 값이라 big 도 답의 일부가 되고, 질문대로 big 없이 답한 아이가 '다시'를 듣는다. 아이가 이야기와 어긋나지 않는 꾸밈말을 스스로 더한 답은 앱이 맞음으로 보고, 이야기의 꾸밈말을 다른 것으로 바꾸거나 다른 사람 · 물건의 것을 옮겨 온 답은 '다시'로 본다. 꾸밈말을 쓰려면 질문에도 똑같이 넣는다(`Who drinks orange juice?`). 두 사람이나 두 물건을 가르는 말(the **night** nurse · the **book** club)은 답의 일부라 써도 된다.
- 답의 누가는 사람 낱말(`The driver` · `My teacher`)이나 여럿 낱말(`My friends` · `The girls` · `The boys`)이다. `My ~` 는 단원 1 에서만 쓴다. 이름은 쓰지 않는다. 앱이 누가 낱말이 있어야 맞음으로 보는데, 이름은 음성 인식이 자주 틀린다. Mom and Dad 는 본보기 · 같이 해 보기에서만 쓴다.
- 무엇 · 어디를 it · there 로 받은 답은 앱이 '다시'로 본다. 사람을 맞게 말해도 짧은 답(`The driver.`)은 '다시'이고 아이는 `whyKo` 와 바른 답을 듣는다. 가장 흔한 틀린 답이 이 짧은 답이다. 그래서 `whyKo` 는 늘 누구인지와 '한 문장으로 말해요'를 함께 말한다. 여럿이 답이면 '여러 사람이라 open 을 넣어'를 더한다. '한 사람이라 eats 예요' 같은 -s 설명만으로 끝내지 않는다. 사람을 맞게 말한 아이가 왜 다시인지 알 수 없다.
- `accepted` 는 셋 이상, 서로 다른 꼴: 첫째는 이야기의 답 문장, 둘째 · 셋째는 관사나 소유 낱말만 다른 꼴(`A driver reads a map.` · `The driver reads the map.` · 여럿은 `Your friends ~`). What · Where 질문의 차례는 '앱 판정을 지나는 답'의 표를 따른다. s 가 빠진 문장은 넣지 않는다. **accepted 를 비우지 않는다.** 비우면 앱이 판정 근거를 저장하지 못해 짝도 되짚기도 나오지 않는다.
- `acceptedMeaning` 은 두지 않는다. 뜻은 맞지만 목표 꼴이 아닌 답(짧은 답)은 의미 검사를 지나지 못해 넣어도 쓰이지 않는다.
- `ko` 는 반말 뜻이다(`누가 지도를 봐?`).

### 앱 판정을 지나는 답(모든 단원)

앱은 아이가 말한 글에서 질문의 답이 되는 낱말을 찾고, 그 낱말이 없거나 다른 사람 · 다른 물건이 들어 있으면 AI 가 맞다고 해도 '다시'로 둔다(13절 C274). 그래서 맞게 답한 아이가 '다시'를 듣는 꼴은 처음부터 만들지 않는다. 아래는 앱의 판정 함수에 맞는 답과 틀린 답을 넣어 확인한 것이다. **왼쪽 꼴은 질문에도 답에도 쓰지 않는다.** 따라 말하기와 듣기에는 써도 된다.

| 쓰지 않는 꼴 | 왜 | 대신 |
|---|---|---|
| `Does the singer like math?` 같은 예 · 아니요 질문 | `No, she doesn't.` · `No, she likes art.` 가운데 하나는 늘 다시가 된다 | `What does ~ like?` · `Who doesn't like ~?` |
| `What does ~ do?` · `What is ~ doing?` | `The singer is flying a kite.` 처럼 사람까지 말한 답이 다시가 된다 | `What is ~ flying?` 처럼 하는 일 말을 질문에 넣는다 |
| `Where is my album?` · `What is in the box?` | `It is ~` 와 `Your album is ~` 가운데 하나는 늘 다시가 된다 | `Who has my album?` · `What does ~ find?` |
| `What time ~?` · `What day ~?` · 시각이 든 답(at seven) | 음성 인식이 `7` · `7:00` · `7 o'clock` 으로 적으면 서로 다른 말로 본다 | 시각은 따라 말하기 · 듣기에만 |
| 뒷말이 붙은 What · Where 질문(`What do the kids clean on Monday?`) | 뒷말을 뺀 짧고 맞는 답이 다시가 된다 | 질문을 하는 일 말로 끝낸다 |
| 답이나 질문에 to · for · by | 앱이 two · four · buy 와 같은 말로 묶어, 그 말을 흘려 말하면 다시가 된다 | in · on · at · near 자리로 |
| `listen to` · `wait for` 처럼 작은 말이 꼭 붙는 하는 일 말로 질문함 | 위와 같다. 그 말을 빠뜨린 아이에게 '왜'가 까닭을 알려 주기도 어렵다 | watch · help · find |
| `write` · `know` · `hear` · `wear` 를 하는 일 말로 질문함 | right · no · here · where 와 같은 말로 묶여 s 가 빠진 답이 다시가 된다 | 다른 하는 일 말. `What is ~ wearing?` 은 된다 |
| 답의 물건이 flower · tail | flour · tale 로 적히면 다시가 된다 | 다른 물건 |
| `Who ~?` 의 답이 writer | rider 로 적히면 다시가 된다 | writer 는 What · Where 질문의 사람으로 쓴다(`He ~` · `She ~` 로도 답할 수 있다) |
| too · also · just · only · almost · again · already · well 이 든 질문 | 그 말을 빼고 맞게 답하면 다시가 된다 | 따라 말하기 · 듣기에만 |

이 표는 단원 2~5 와 단원 1 의 남은 수업(배정 4 부터)에 쓴다. 단원 1 의 배정 1~3 에는 to 가 든 질문과 writer 가 답인 질문이 있지만 고치지 않는다. 단원 1 의 `the seven o'clock train` 은 물건을 가르는 말이라 써도 된다(`7:00 train` 으로 적혀도 맞음. 확인함).

**`accepted` 차례(What · Where 질문).** 첫 값이 판정의 기준이므로 대명사로 시작하는 문장을 첫째로 둔다.

| 질문 | 첫째 | 둘째 | 셋째 |
|---|---|---|---|
| `What do · What are + the 여럿` | `They ~` | 이야기 문장(`The kids ~`) | 관사만 다른 꼴이나 The 를 뺀 꼴 |
| `What does · What is + the 한 사람` | `She ~` 나 `He ~`(수업마다 섞는다) | 다른 쪽 대명사(`He ~`) | 이야기 문장(`The singer ~`) |
| 위와 같고 이야기에 She · He 가 이미 나옴 | 이야기의 대명사 문장 | `The dancer ~`(사람을 넣은 문장) | 관사만 다른 꼴 |

**s 는 판정하지 않는다.** like 와 likes, is 와 are, doesn't 와 don't, my 와 your, his 와 her 를 바꿔 말한 답은 앱이 맞음으로 본다. 이런 것은 본보기 · 같이 해 보기 · '왜'에서 가르치고, 맞고 틀림이 거기에만 걸린 질문은 만들지 않는다.

### 배정 4부터의 질문 꼴(단원 1, 새 단어가 답에 나오게)

배정 1 ~ 3 의 새 단어는 사람 낱말이라 `Who ~?` 의 답이 된다. 배정 4 부터는 곳 · 때 · 물건 낱말이라 `Who cooks in the kitchen?` 처럼 물으면 질문이 새 단어를 먼저 말한다. 그래서 새 단어를 답의 **누가 · 무엇 · 어디 덩어리 안**에 두고, 질문은 그 덩어리를 묻는다. 세 꼴 모두 지금 화면 · 검증기 · 앱 판정으로 쓸 수 있고, 아래 예는 앱의 판정 함수에 넣어 허용 답은 맞음, 다른 사람 · 다른 물건 · 짧은 답은 다시로 갈리는 것을 확인했다. 예는 꼴을 보이려는 것이니 수업에 그대로 옮기지 않는다.

**꼴 가. 누가 자리: `Who + 하는 일-s + 무엇?`** 때 낱말(morning · afternoon · evening · night)을 사람 낱말 앞에 붙인다. 이야기의 두 사람은 하는 일이 같고 앞말만 다르다. 앞말까지 말해야 누구인지 갈린다.

| 이야기 | 질문 | 답(`accepted` 첫 값) |
|---|---|---|
| The morning nurse drinks milk. The school nurse drinks juice. | Who drinks milk? | The morning nurse drinks milk. |
| The evening nurse eats an apple. The night nurse eats a banana. | Who eats a banana? | The night nurse eats a banana. |
| The afternoon driver reads a book. The night driver reads a map. | Who reads a book? | The afternoon driver reads a book. |

**꼴 나. 무엇 자리: `What do + The 여럿 + 하는 일?`** 새 단어를 물건 덩어리 안에 넣는다. 두 문장의 물건은 같은 갈래이고 가르는 말이 다르다.

| 이야기 | 질문 | 답(`accepted` 첫 값) |
|---|---|---|
| The kids like the book club. The parents like the music club. | What do the kids like? | They like the book club. |
| The kids wash the breakfast dishes. The pilots wash the dinner dishes. | What do the pilots wash? | They wash the dinner dishes. |
| The kids take the early bus. The dancers take the late bus. | What do the kids take? | They take the early bus. |

**꼴 다. 어디 자리: `Where do + The 여럿 + 하는 일?`** 곳 낱말(kitchen)을 답으로 한다.

| 이야기 | 질문 | 답(`accepted` 첫 값) |
|---|---|---|
| The parents dance in the kitchen. The kids dance in the park. | Where do the parents dance? | They dance in the kitchen. |
| The writers eat in the kitchen. The pilots eat at school. | Where do the writers eat? | They eat in the kitchen. |
| The boys sit in the kitchen. The girls sit on the bus. | Where do the boys sit? | They sit in the kitchen. |

새 단어마다 쓸 꼴:

| 수업 | 새 단어 → 꼴과 답 덩어리 | 질문하지 않는 새 단어 |
|---|---|---|
| 배정 4 | kitchen → 다 · club → 나(the book club ↔ the music club) · morning → 가(the morning nurse) | skin |
| 배정 5 | afternoon · evening · night → 가, 하나는 나로 해도 된다(the night sky ↔ the morning sky) · time → 나(a long time ↔ a short time) | 없음 |
| 배정 6 | breakfast → 나(the breakfast table ↔ the lunch table) · o'clock → 나(the seven o'clock train ↔ the ten o'clock train) | hour · minute |
| 배정 7 | dinner → 나(the dinner dishes ↔ the breakfast dishes) · homework → 나(the homework notebook ↔ the music notebook) | wake · arrive |
| 배정 8 | early · late → 나(the early bus ↔ the late bus, an early lunch ↔ a late lunch) | 없음 |
| 다지기 · 보강 | 다시 다루는 낱말을 위 꼴로 묻는다 | 위와 같음 |

- **질문하지 않는 새 단어**는 질문에도 답에도 넣지 않고, 따라 말하기 문장과 듣기에 넣어 말하고 듣게 한다. 예: 따라 말하기 `The baby elephant has soft skin.` · `The pilot arrives at the farm.` / 듣기 'The writer needs an hour. The driver needs ten minutes.' → `The writer needs ___.` 까닭: skin · hour · minute 은 `They need an hour.` 처럼 답이 4낱말이 되어 낱말 하나만 잘못 들려도 다시가 된다. wake · arrive 는 `Who wakes ~?` 처럼 질문에 먼저 나온다.
- 다섯 가운데 셋은 `Who`(한 사람, -s), 둘은 꼴 나 · 다(여럿, s 없음)다. `Who` 셋 가운데 하나는 두 문장을 잇는 질문이고(꼴 가의 사람을 써도 된다: 'The night nurse comes to school. She opens the window.'), 새 단어가 안 들어가는 `Who` 질문은 앞 수업의 사람 낱말로 묻는다. 두 `What do · Where do` 질문의 자리는 수업마다 바꾼다.
- 꼴 나 · 다의 질문은 **하는 일 말로 끝낸다.** 뒷말을 붙이지 않는다. `What do the kids eat at school?` 로 물으면 `They eat breakfast.` 라고 맞게 답한 아이를 앱이 다시로 둔다(확인함).
- 꼴 나 · 다의 `accepted` 는 셋이다. 첫째 `They ~`, 둘째 이야기 문장 그대로(`The kids like the book club.`), 셋째 관사만 다른 꼴이나 The 를 뺀 꼴(`They like a book club.` · `Parents dance in the kitchen.`). 첫 값이 판정의 기준이라 이야기 문장을 첫째로 두면 `They ~` 로 답한 아이가 다시가 된다(확인함). 짝의 `modelAnswer` 도 `They ~` 다. `They ~` 문장도 5낱말 이상이다.
- 꼴 나 · 다의 누가는 `The + 여럿`(kids · parents · writers · pilots · boys · girls …)만 쓴다. My friends 는 질문에서 your friends 로 바뀌어 헷갈린다.
- `What do the parents do ~?` 는 쓰지 않는다. 앱이 `The parents wake the kids ~.` 를 다시로 둔다(확인함). early · late 는 사람 앞에 붙이지 않는다(the late driver 는 세상을 떠난 운전사라는 뜻이다).
- 때 낱말의 흔한 꼴 `in the morning` · `at night` 은 따라 말하기와 듣기에서 말하고 듣게 한다. 질문에는 넣지 않는다. When 의문문은 6단계 요소다.
- `whyKo` 는 답 덩어리와 '한 문장으로 말해요'를 함께 말한다: 'pilots 는 dinner dishes 를 씻어요. 한 문장으로 말해요.' · 'parents 는 kitchen 에서 춤춰요. 한 문장으로 말해요.' · '바나나는 night nurse 가 먹어요. 한 문장으로 말해요.' 답 덩어리를 통째로(night nurse) 적어 `The nurse eats a banana.` 라고 답한 아이도 무엇이 빠졌는지 알게 한다.
- 본보기 둘은 같은 이야기에서 첫째는 `Who`(한 사람), 둘째는 `What do` 나 `Where do`(여럿)를 묻는다. 예: 'The teacher reads in the library. The boys read in the classroom.' → `Who reads in the library?` → `The teacher reads in the library.` / `Where do the boys read?` → `They read in the classroom.` 둘째 본보기의 칩 `from` 은 누가(`the boys`)와 하는 일(`read`)에만 둔다. Where · What 까지 두면 칩 차례가 질문의 낱말 차례와 어긋나 칩이 문장 밖에 따로 그려진다. `lineKo` 는 'Where 는 어디를 물어요. They 로 시작해 말해요.' 꼴이다. 한 수업에서 `What do` 와 `Where do` 를 다 쓰면 본보기와 같이 해 보기에 하나씩 보인다.
- `todayKo` 는 '오늘은 무엇과 어디를 묻는 질문에도 한 문장으로 답해요.' 뜻으로, `closeKo` 는 '이제 이야기를 듣고 한 문장으로 답할 수 있어요.' 뜻으로 쓴다. `teach.goals` 와 틀(누가 + 하는 일 + 무엇 · 어디)은 앞 수업과 같다.

### 듣기 꼴

- `script` 는 두세 문장이고 문장마다 8낱말까지다. 하는 일 말은 같고 누가와 무엇 · 어디가 다르다. 어디를 묻는 문항은 문장이 길어 두 문장으로 쓴다.
- `prompt` 는 대본의 한 문장에서 한 덩어리를 `___` 로 바꾼 것이고 `askRole` 은 그 덩어리의 자리다. 세 문항이 who · what · where 하나씩이다.
- `options` 는 넷이다. 대본의 다른 문장에서 온 말을 오답에 꼭 넣고, 나머지는 대본에 없는 같은 갈래의 말이다. who 문항의 보기는 모두 한 사람이다(여럿이 섞이면 -s 만 보고 고를 수 있다).
- 정답 자리는 세 문항이 서로 다르다.
- 단원 1 배정 4 부터와 단원 2~5 는 무엇 · 어디 문항의 답에도 그 수업의 새 단어를 넣는다. 질문하지 않는 새 단어(위 표, 단원 2~5 는 6절 표)는 듣기나 따라 말하기에 반드시 나온다.
- `whyKo` 는 어디를 들으면 되는지 말한다: who 는 'brings water 앞에 The singer 가 들렸어요.', what · where 는 'The dancer 다음에 finds a ring 이 들렸어요.'
- `retryHighlight` 는 대본 속 답 문장 그대로다.

### 겹치지 않게

혼자 문항과 짝의 글은 본보기 · 같이 해 보기의 글과 같지 않다(검증 오류 `teach-differ`). 혼자 질문 다섯 · 그 짝 다섯 · 같이 해 보기 · 본보기의 하는 일 말은 모두 다르게 고른다(제안). 다만 단원 1 배정 3 의 has 는 본보기 · 같이 해 보기 · 질문 둘과 그 짝에 되풀이한다. 짝끼리 물건 · 곳도 겹치지 않게 한다.

## 6. 단원 규격과 배정표(`unit-specs` · 배정 함수)

### 단원 1 — 선생님의 하루 · 학습 요소 '3인칭 단수 -s'

단원 단어 30개. 배정표는 배정 함수가 차례대로 4개씩 나눈 결과이고 `newWords` 는 표와 같아야 한다(검증기 `vocab-allocation`).

| 수업 번호 | kind | newWords |
|---|---|---|
| 1 | assigned | singer(가수) · dancer(춤추는 사람, 무용가) · driver(운전사) · artist(화가, 예술가) |
| 2 | assigned | scientist(과학자) · writer(작가) · pilot(조종사) · person(사람) |
| 3 | assigned | kid(아이) · parent(부모(한 사람)) · adult(어른) · team(팀) |
| 4 | assigned | club(동아리, 클럽) · kitchen(부엌) · skin(피부) · morning(아침, 오전) |
| 5 | assigned | afternoon(오후) · evening(저녁) · night(밤) · time(시간, 때) |
| 6 | assigned | hour(한 시간, 시간) · minute(분) · o'clock(~시(정각)) · breakfast(아침밥) |
| 7 | assigned | dinner(저녁밥) · homework(숙제) · wake(잠이 깨다, 깨우다) · arrive(도착하다) |
| 8 | assigned | early(이른, 일찍) · late(늦은, 늦게) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

단원 목표(단원 규격 `unit-specs.json` 에 넣은 값이다. 마지막 승인은 요청자가 한다). 질문 답의 -s 는 앱도 AI 도 판정하지 못하므로 목표에 적지 않는다. -s 는 본보기 · 같이 해 보기 · '왜'에서 가르친다:

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `speak-4-1-1` | '누가 + 하는 일 + 무엇 · 어디' 문장을 듣고 그대로 따라 말할 수 있다 | 듣고 따라 말하기 | repeat | 이야기 속 장면 | repeat | correct |
| `speak-4-1-2` | 두세 사람이 나오는 짧은 글을 듣고 누가 · 무엇 · 어디를 알아들어 빈칸에 맞는 말을 고를 수 있다 | 듣고 뜻 잡기 | listening | 이야기 속 장면 | comprehension | correct |
| `speak-4-1-3` | 들은 이야기에 대한 질문에 '누가 + 하는 일 + 무엇 · 어디' 한 문장으로 답할 수 있다 | 정보 묻고 답하기 | question | 이야기 속 장면 | response · expression | correct |

### 단원 2~5 를 읽는 법

단원 2~5 는 아래 자기 단원 칸과 5절의 '모든 단원' 규칙으로 만든다. 5절에서 '(단원 1)'이라고 적은 규칙과 11절의 단원 1 표는 보지 않는다. 네 단원에 함께 걸리는 것:

- 배정표의 `newWords` 는 배정 함수의 결과다. 9~13 은 `reinforce`, 보강 1~4 는 `remedial` 이고 둘 다 `newWords` 가 `[]` 다.
- **질문 다섯의 섞기**는 단원마다 표로 정했다. 짝은 제 질문과 같은 꼴이다. 질문의 차례는 수업마다 바꾼다.
- **이은 질문**: 첫 문장에 사람, 둘째 문장에 He · She 를 둔 이야기다('The pilot comes home. She closes the window.' → `Who closes the window?` → `The pilot closes the window.`). 첫 문장과 둘째 문장의 하는 일 말은 다르고, 사람은 하나만 둔다. `He ~` 로 답하면 누구인지 나오지 않아 다시가 된다. `whyKo` 는 'He 는 앞 문장의 pilot 이에요. pilot 을 넣어 한 문장으로 말해요.' 꼴이다.
- **새 단어와 질문**: 새 단어는 질문에 넣지 않고 답에서 꺼내게 한다. 다만 표에 '질문의 하는 일 말' · '가르는 말' · '요일'이라고 적은 새 단어는 질문에 둘 수 있다. 하는 일 말은 질문이 아니면 물을 길이 없고, 아이가 답에서 다시 말해야 문장이 되기 때문이다.
- **질문하지 않는 새 단어**는 질문에도 답에도 넣지 않고 따라 말하기 문장에 넣는다. 듣기에도 되도록 한 번 더 넣는다. 표의 예는 그 단원에서 쓸 수 있는 꼴을 보인 것이다.
- 새 단어가 한 수업에 넷인데 답 자리가 모자라면 남은 낱말은 짝이나 듣기의 답에 둔다. 새 단어로 묻는 자리가 모자란 수업의 나머지 질문은 앞 수업 · 앞 단원의 낱말로 만든다.
- **본보기 둘은 같은 이야기**에서 고르고, 첫째에만 `wordAnswerEn`, 둘째에만 칩 `from` 을 둔다. `from` 은 질문에 나온 차례대로 둔다.
- 칩 이름표에 '언제'가 없다. on Friday · alone 같은 말은 칩으로 만들지 않고 문장에만 둔다(칩 밖의 글은 그대로 보인다).
- 예문은 꼴을 보이려는 것이라 수업에 그대로 옮기지 않는다. 사람 · 하는 일 말 · 물건을 바꾸어 쓴다. 예문에는 뒤 배정의 단어도 들어 있으므로, 수업에 쓰는 낱말은 7절로 다시 확인한다.
- **배우는 것은 먼저 보이고 나서 묻는다.** 혼자 질문에 나오는 꼴은 그 수업의 본보기나 같이 해 보기, 또는 앞 수업에 이미 나온 것이어야 한다. 그 수업에서 새로 더하는 것(6절 표)은 혼자 질문에서 반드시 한 번 이상 묻는다.
- 사람 낱말: 한 사람은 singer · dancer · driver · artist · scientist · pilot · kid · parent · adult · nurse · teacher · student · farmer · doctor · girl · boy, 여럿은 kids · boys · girls · parents · adults 와 위 낱말의 여럿 꼴. My teacher · My friends 는 쓰지 않는다(질문에서 your 로 바뀐다. 단원 4 에서 따로 배운다).

### 단원 2 — 좋아해요 싫어해요 · 학습 요소 'do · does 의문문 · 부정문'

| 수업 번호 | kind | newWords |
|---|---|---|
| 1 | assigned | love(사랑하다, 아주 좋아하다) · think(생각하다) · feel(느끼다) · hear(듣다, 들리다) |
| 2 | assigned | worry(걱정하다) · forget(잊다) · remember(기억하다) · afraid(두려워하는) |
| 3 | assigned | sure(확실한) · true(사실인, 진짜의) · right(맞는, 오른쪽의) · wrong(틀린, 잘못된) |
| 4 | assigned | same(같은) · favorite(가장 좋아하는) · free(한가한, 무료인) · art(미술, 예술) |
| 5 | assigned | science(과학) · difficult(어려운) · English(영어, 영어의) · Korean(한국어, 한국의) |
| 6 | assigned | easy(쉬운) · story(이야기) · page(쪽, 페이지) · word(낱말, 말) |
| 7 | assigned | line(줄, 선) · teach(가르치다) · speak(말하다) · math(수학) |
| 8 | assigned | start(시작하다, 시작) · finish(끝내다, 끝나다) |
| 9~13 · 보강 1~4 | reinforce · remedial | [] |

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `speak-4-2-1` | 무엇을 하는지 묻는 문장(Does ~?)이나 하지 않는 일을 말하는 문장(doesn't · don't)을 듣고 그대로 따라 말할 수 있다 | 듣고 따라 말하기 | repeat | 이야기 속 장면 | repeat | correct |
| `speak-4-2-2` | 두세 사람이 하는 일과 하지 않는 일이 나오는 짧은 글을 듣고 누가 · 무엇 · 어디를 알아들어 빈칸에 맞는 말을 고를 수 있다 | 듣고 뜻 잡기 | listening | 이야기 속 장면 | comprehension | correct |
| `speak-4-2-3` | 들은 이야기에 대한 질문에 누가 무엇을 하는지, 하지 않는지 한 문장으로 답할 수 있다 | 정보 묻고 답하기 | question | 이야기 속 장면 | response · expression | correct |

**가르치는 것.** does 가 든 질문을 듣고 `likes` 로 답한다(does 의 s 가 답의 하는 일 말로 옮겨 온다). 배정 3 부터는 하지 않는 일을 `doesn't` 로, 배정 4 부터는 여러 사람의 `don't` 로 답한다.

| 수업 | 질문 다섯 |
|---|---|
| 배정 1 · 2 | `What does · Where does` 둘 · `What do · Where do` 둘 · 이은 `Who` 하나 |
| 배정 3 ~ 8 · 다지기 · 보강 | `What does · Where does` 둘(하나는 '안 하는 일 → 하는 일'을 이은 이야기) · `What do · Where do` 하나 · `Who doesn't` 하나 · 이은 `Who` 하나 |

`Who doesn't` 의 답은 수업 번호가 홀수면 한 사람(doesn't), 짝수면 여럿(don't)이다.

| 질문 꼴 | 이야기 | 질문 → 답(`accepted` 첫 값) |
|---|---|---|
| `What does` | The artist wants the blue pen. The boys want the red pen. | What does the artist want? → She wants the blue pen. |
| `Where does` | The scientist sits near the window. The driver sits near the door. | Where does the scientist sit? → He sits near the window. |
| `What do` | The kids learn the Korean game. The adults learn the English game. | What do the kids learn? → They learn the Korean game. |
| 안 하는 일 → 하는 일 | The dancer doesn't like the math club. She likes the art club. | What does the dancer like? → She likes the art club. |
| 안 하는 일 → 하는 일 | The pilot doesn't need the blue pen. He needs the red pen. | What does the pilot need? → He needs the red pen. |
| `Who doesn't`(한 사람) | The singer drinks milk. The dancer doesn't drink milk. | Who doesn't drink milk? → The dancer doesn't drink milk. |
| `Who doesn't`(여럿) | The kids ride the bus. The parents don't ride the bus. | Who doesn't ride the bus? → The parents don't ride the bus. |

`Who doesn't` 의 `accepted` 셋째 값은 `does not` · `do not` 으로 푼 문장이다.

| 배정 | 새로 더하는 것 | 답에 나올 새 단어 | 질문하지 않는 새 단어(따라 말하기 예) | 장면(변형 1 / 2) |
|---|---|---|---|---|
| 1 | does 로 묻는 말에 `-s` 로 답하기 | love · feel → 질문의 하는 일 말(the old song ↔ the new song · the cold water ↔ the hot water) | think(The boys think about the game.) · hear(The kid hears a big dog.) | 농장 나들이 / 노래 연습 |
| 2 | 앞과 같은 꼴, 하는 일 말을 넓힘 | forget · remember → 질문의 하는 일 말(the lunch bag ↔ the shopping bag · the old game ↔ the new game) | worry(The parents worry about the rain.) · afraid(The kid is afraid of snakes.) | 소풍 준비 / 놀이터 |
| 3 | `doesn't`(한 사람) | right ↔ wrong(the right key ↔ the wrong key · the right bus ↔ the wrong bus) | sure(I am sure about the answer.) · true(The boys are true friends.) | 동물원 가는 길 / 버스 타기 |
| 4 | `don't`(여럿) | free(the free pen ↔ the new pen) · art(the art club ↔ the music club) | same(The kids like the same song.) · favorite(Pizza is my favorite food.) | 간식 고르기 / 동아리 고르기 |
| 5 | 과목 · 나라 말이 든 답 | science(the science book ↔ the music book) · English ↔ Korean(the English song ↔ the Korean song) · difficult(the difficult puzzle ↔ the small puzzle) | 없음 | 동물 책 읽기 / 퍼즐 놀이 |
| 6 | 앞과 같은 꼴 | easy(an easy word ↔ a difficult word) · story(the animal story ↔ the robot story) · word | page(The kid reads one page.) | 도서관 / 로봇 이야기 |
| 7 | 하는 일 말 teach | teach → 질문의 하는 일 말(the math game ↔ the music game) · math · line(the long line ↔ the short line) | speak(The pilots speak English and Korean.) | 가족 교실 / 운동장 줄 긋기 |
| 8 | 하는 일 말 start · finish | start · finish → 질문의 하는 일 말(the math homework ↔ the art homework · the long story ↔ the short story) | 없음 | 저녁 숙제 / 우주 이야기 쓰기 |

본보기 예 둘(하나는 배정 1 · 2 · 5 ~ 8, 하나는 배정 3 · 4 에 맞다. 다지기 · 보강은 번갈아):

1. 'The kids like the big dog. The singer likes the small dog.' 첫째 `What do the kids like?` → 낱말 답 `The big dog.` → `They like the big dog.` / 둘째 `What does the singer like?` → `She likes the small dog.` 칩 `She`(from `the singer`) · `likes`(from `like`) · `the small dog`. `lineKo` 'does 로 물으면 likes 로 답해요.'
2. 'The singer eats the soup. The dancer doesn't eat the soup.' 첫째 `Who eats the soup?` → 낱말 답 `The singer.` → `The singer eats the soup.` / 둘째 `Who doesn't eat the soup?` → `The dancer doesn't eat the soup.` 칩 `The dancer`(from `Who`) · `doesn't eat`(from `doesn't eat`, role `do`) · `the soup`(from `the soup`). `lineKo` '안 먹는 사람은 doesn't 까지 말해요.' 배정 4 는 둘째를 여럿으로 바꾸고 '여러 사람이면 don't 라고 해요.'라고 한다.

같이 해 보기 예 셋(배정 1 · 2 · 5 · 7 은 첫째, 배정 4 · 8 은 둘째, 배정 3 · 6 은 셋째 꼴. 다지기 · 보강은 돌아가며. 배정 3 은 혼자 질문에 처음 나오는 '안 하는 일 → 하는 일' 이야기를 여기서 먼저 해 본다):

| 이야기 | 질문 | `filled` · 보기 | `slot` |
|---|---|---|---|
| The artist wants the blue pen. The boys want the red pen. | What does the artist want? | `She ___ the blue pen.` · want / **wants** | `do` |
| The pilot catches fish. The boys don't catch fish. | Who doesn't catch fish? | `The boys ___ fish.` · doesn't catch / **don't catch** | `do` |
| The writer doesn't open the white box. He opens the black box. | What does the writer open? | `He opens ___.` · the white box / **the black box** | `what` |

- 따라 말하기 넷 가운데 하나는 `Does ~?` 나 `Do ~?` 로 묻는 문장이다(`Does the singer like the park?`). 배정 3 부터는 `doesn't` 나 `don't` 문장을 하나 더 넣는다. 첫 목표가 재는 문장이다.
- 듣기 예: 'Does the pilot like rice? No, he likes pizza.' → `No, he likes ___.` / 'The singer likes art. The dancer doesn't like art. The pilot likes music.' → `___ doesn't like art.` 묻고 답하는 대본은 한 수업에 하나까지다.
- '왜' 예: 'dancer 는 art club 을 좋아해요. likes 를 넣어 한 문장으로 말해요.' · '우유를 안 마시는 사람은 dancer 예요. doesn't 까지 한 문장으로 말해요.' · 'math club 은 안 좋아해요. art club 을 넣어 한 문장으로 말해요.'(안 하는 일을 답한 아이에게 무엇이 어긋났는지 알린다)
- 되짚기 틀 예: 배정 1 · 2 `She likes the small dog.` · 배정 3 부터 `The dancer doesn't eat the soup.` `todayKo` 예: '오늘은 does 로 묻는 말에 한 문장으로 답해요.' · '오늘은 하지 않는 일도 한 문장으로 답해요.'
- 조심할 것: hate 와 '사람을 싫어한다'는 문장을 쓰지 않는다. 싫어하는 것은 음식 · 놀이 · 물건이다. `want to` · `like to` · `start to` 는 5단계 뒤라 쓰지 않는다. think 뒤에 문장을 잇지 않고 `think about + 무엇` 으로 쓴다. isn't · aren't 는 단원 4 부터다. 무엇을 어려워하거나 잊는 사람을 놀리는 장면을 만들지 않는다.

### 단원 3 — 공원의 사람들 · 학습 요소 '현재진행'

| 수업 번호 | kind | newWords |
|---|---|---|
| 1 | assigned | hobby(취미) · sport(운동, 스포츠) · race(경주) · win(이기다, 따다) |
| 2 | assigned | lose(지다, 잃어버리다) · party(파티) · touch(만지다, 촉감) · camp(야영하다, 캠프) |
| 3 | assigned | ice(얼음) · dream(꿈, 꿈꾸다) · point(점수, 가리키다) · special(특별한) |
| 4 | assigned | tail(꼬리) · interesting(재미있는, 흥미로운) · tape(테이프) · together(함께) |
| 5 | assigned | again(다시) · already(벌써, 이미) · alone(혼자, 혼자서) · almost(거의) |
| 6 | assigned | also(또한, ~도) · just(그냥, 막) · only(오직, ~뿐) · too(너무, ~도) |
| 7 | assigned | well(잘) · enough(충분한, 충분히) · away(멀리, 떨어져) · return(돌려주다, 돌아오다) |
| 8 | assigned | work(일하다, 일) · try(해 보다) |
| 9~13 · 보강 1~4 | reinforce · remedial | [] |

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `speak-4-3-1` | '누가 + is · are + ~ing' 꼴로 지금 하는 일을 말하는 문장을 듣고 그대로 따라 말할 수 있다 | 듣고 따라 말하기 | repeat | 이야기 속 장면 | repeat | correct |
| `speak-4-3-2` | 두세 사람이 지금 하는 일이 나오는 짧은 글을 듣고 누가 · 무엇 · 어디를 알아들어 빈칸에 맞는 말을 고를 수 있다 | 듣고 뜻 잡기 | listening | 이야기 속 장면 | comprehension | correct |
| `speak-4-3-3` | 들은 이야기에 대한 질문에 누가 지금 무엇을 하는지 한 문장으로 답할 수 있다 | 정보 묻고 답하기 | question | 이야기 속 장면 | response · expression | correct |

**가르치는 것.** 지금 하고 있는 일을 듣고 `is · are + ~ing` 를 다 넣어 한 문장으로 답한다. 한 사람이면 `is`, 여러 사람이면 `are` 다.

| 수업 | 질문 다섯 |
|---|---|
| 모든 수업 | `Who is ~ing` 둘(하나는 이은 질문으로 한 사람, 하나는 여럿이 답) · `What is · Where is ~ing` 둘 · `What are · Where are ~ing` 하나 |

| 질문 꼴 | 이야기 | 질문 → 답(`accepted` 첫 값) |
|---|---|---|
| `Who is`(여럿이 답) | The singer is climbing the tree. The boys are climbing the rock. | Who is climbing the rock? → The boys are climbing the rock. |
| `Who is`(이은 질문) | The driver is on the bridge. He is reading a map. | Who is reading a map? → The driver is reading a map. |
| `Who is`(이은 질문) | The dancer is in the garden. She is picking an apple. | Who is picking an apple? → The dancer is picking an apple. |
| `What is` | The artist is making a special cake. The writer is making a small cake. | What is the artist making? → She is making a special cake. |
| `Where is` | The singer is singing at the party. The dancer is singing at school. | Where is the singer singing? → She is singing at the party. |
| `What are` | The boys are learning a new sport. The girls are learning a new song. | What are the boys learning? → They are learning a new sport. |
| `Where are` | The girls are sleeping at the camp. The boys are sleeping on the bus. | Where are the girls sleeping? → They are sleeping at the camp. |

`Who is` 의 답이 한 사람이면 `accepted` 에 줄인 꼴(`The driver's reading a map.`)을 넣는다. 넣지 않으면 그렇게 적힌 답이 앱 판정에서 다시가 된다(확인함). `What is · Where is` 도 넷째 값으로 `The singer's singing at the party.` 를 더하면 좋다.

| 배정 | 새로 더하는 것 | 답에 나올 새 단어 | 질문하지 않는 새 단어(따라 말하기 예) | 장면(변형 1 / 2) |
|---|---|---|---|---|
| 1 | `is ~ing` 와 `are ~ing` | hobby(a new hobby ↔ a new book, starting) · sport(a new sport ↔ a new song, learning) · race(the bike race ↔ the horse race, watching) | win(The boys are winning the game.) | 농장 옆 공원 / 자전거 경주 |
| 2 | 곳을 답하기 | party(at the party ↔ at school) · camp(at the camp ↔ on the bus) · touch → 질문의 하는 일 말(a soft rabbit ↔ a big dog) | lose(The team is losing the game.) | 동물 만나기 / 캠프장 |
| 3 | 앞과 같은 꼴 | ice(on the ice ↔ in the park) · special(a special cake ↔ a small cake) | dream(The kid has a big dream.) · point(The boy is pointing at a kite.) | 소풍 도시락 / 얼음판 |
| 4 | 함께 하는 일 | interesting(an interesting story ↔ a short story) · tape(the yellow tape ↔ the green tape) · together → 가르는 말 | tail(The dog has a long tail.) | 개와 산책 / 종이 비행기 만들기 |
| 5 | 혼자 하는 일 | alone → 가르는 말 | again(The boys are running again.) · already(The baby is already sleeping.) · almost(The kite is almost ready.) | 오리 연못 / 연날리기 |
| 6 | 덧붙이는 말을 듣고 말하기 | 없음(질문은 앞 수업의 낱말로) | also(The writer is also drawing.) · just(We are just playing a game.) · only(Only one boy is swimming.) · too(The soup is too hot.) | 공원 점심 / 물놀이 |
| 7 | 앞과 같은 꼴 | return → 질문의 하는 일 말(the science book ↔ the art book) | well(The singer is singing well.) · enough(The team has enough water.) · away(The birds are flying away.) | 새 보기 / 공원 음악회 |
| 8 | 일하는 사람들 | work → 질문의 하는 일 말(at the farm ↔ at the zoo) · try → 질문의 하는 일 말(a new sport ↔ a new game) | 없음 | 동물원 사람들 / 새 운동 |

가르는 말로 묻는 예: 'The pilot is eating lunch alone. The kids are eating lunch together.' → `Who is eating lunch together?` → `The kids are eating lunch together.` / 'The pilot is in the park. She is playing tennis alone.' → `Who is playing tennis alone?` → `The pilot is playing tennis alone.` 하는 일 말 뒤에 무엇을 넣어 6낱말로 만든다. `The kids are eating together.` 처럼 5낱말이면 The 와 are 를 함께 흘린 답이 앱 판정에서 다시가 된다(확인함). together 는 여럿이 답인 `Who is ~ing` 자리에, alone 은 이은 질문 자리에 쓴다.

본보기 예 둘(첫째는 배정 1 · 3 · 5 · 7, 둘째는 배정 2 · 4 · 6 · 8 에. 다지기 · 보강은 번갈아):

1. 'The girl is eating pizza. The boys are eating ice cream.' 첫째 `Who is eating pizza?` → 낱말 답 `The girl.` → `The girl is eating pizza.` / 둘째 `Who is eating ice cream?` → `The boys are eating ice cream.` 칩 `The boys`(from `Who`) · `are eating`(from `is eating`, role `do`) · `ice cream`(from `ice cream`). `lineKo` '여러 사람이면 are eating 이라고 해요.'
2. 'The girl is drinking milk. The boys are drinking orange juice.' 첫째 `Who is drinking milk?` → 낱말 답 `The girl.` → `The girl is drinking milk.` / 둘째 `What are the boys drinking?` → `They are drinking orange juice.` 칩 `They`(from `the boys`) · `are drinking`(from `drinking`) · `orange juice`. `lineKo` 'They 로 시작해서 are drinking 을 이어 말해요.'

같이 해 보기 예 셋(배정 1 · 4 · 7 은 첫째, 배정 2 · 5 · 8 은 둘째, 배정 3 · 6 은 셋째 꼴. 다지기 · 보강은 돌아가며):

| 이야기 | 질문 | `filled` · 보기 | `slot` |
|---|---|---|---|
| The girl is climbing a tree. The boys are climbing a rock. | Who is climbing a rock? | `The boys ___ a rock.` · is climbing / **are climbing** | `do` |
| The artist is drinking orange juice. The pilot is drinking grape juice. | What is the artist drinking? | `She ___ orange juice.` · drinks / **is drinking** | `do` |
| The kid is carrying a big box. The adult is carrying a small box. | What is the kid carrying? | `He is carrying ___.` · **a big box** / a small box | `what` |

- 따라 말하기 넷 가운데 셋 이상은 `is · are + ~ing` 문장이다. 지금 하는 일로 말할 수 없는 새 단어(dream · tail · too · enough)만 다른 꼴로 쓴다.
- 듣기 예: 'The writer is reading a book. The pilot is reading a map. The singer is reading a card.' → `___ is reading a map.` / 'The girls are running in the park. The boys are running on the beach.' → `The boys are running ___.` 누가를 묻는 문항의 보기는 모두 한 사람이다(is 만 보고 고르지 못하게).
- '왜' 예: '바위에 오르는 건 boys 예요. are climbing 까지 한 문장으로 말해요.' · 'special cake 를 만들어요. is making 까지 한 문장으로 말해요.'
- 되짚기 틀 예 `The boys are eating ice cream.` · `todayKo` 예 '오늘은 지금 하는 일을 한 문장으로 답해요.'
- 조심할 것: `~ing` 로 잘 쓰지 않는 말(like · want · need · know · have · see · hear · love)은 이 단원의 질문에 쓰지 않는다. 지금 하는 일과 늘 하는 일을 한 이야기에 섞지 않는다(`plays` ↔ `is playing` 을 견주는 것은 같이 해 보기 둘째 꼴뿐이다). isn't · aren't 는 단원 4 부터, `go + ~ing` 는 쓰지 않는다. 지는 팀 · 혼자 있는 사람을 불쌍하거나 우습게 그리지 않는다. 물놀이 · 얼음판 · 나무 타기 장면에는 어른이 함께 있다.

### 단원 4 — 분실물 상자 · 학습 요소 '소유격(my · your · 's)'

| 수업 번호 | kind | newWords |
|---|---|---|
| 1 | assigned | camera(사진기) · album(앨범) · mail(우편, 부치다) · photo(사진) |
| 2 | assigned | video(동영상, 비디오) · comic(만화(책), 웃기는) · movie(영화) · newspaper(신문) |
| 3 | assigned | news(소식, 뉴스) · letter(편지, 글자) · internet(인터넷) · use(쓰다, 사용하다) |
| 4 | assigned | thing(것, 물건) · lot(많음(a lot of)) · present(선물) · bread(빵) |
| 5 | assigned | butter(버터) · meat(고기) · vegetable(채소) · body(몸) |
| 6 | assigned | heart(심장, 마음) · wear(입다, 쓰다) · keep(가지고 있다, 지키다) · apartment(아파트) |
| 7 | assigned | building(건물) · build(짓다, 만들다) · send(보내다) · call(전화하다, 부르다) |
| 8 | assigned | show(보여 주다, 공연) · tell(말하다, 알려 주다) |
| 9~13 · 보강 1~4 | reinforce · remedial | [] |

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `speak-4-4-1` | 누구의 물건인지 말하는 문장(my · your · the singer's)을 듣고 그대로 따라 말할 수 있다 | 듣고 따라 말하기 | repeat | 이야기 속 장면 | repeat | correct |
| `speak-4-4-2` | 누구의 물건인지 나오는 짧은 글을 듣고 누가 · 무엇 · 어디를 알아들어 빈칸에 맞는 말을 고를 수 있다 | 듣고 뜻 잡기 | listening | 이야기 속 장면 | comprehension | correct |
| `speak-4-4-3` | 누구의 물건인지 나오는 이야기를 듣고 질문에 한 문장으로 답할 수 있다 | 정보 묻고 답하기 | question | 이야기 속 장면 | response · expression | correct |

**가르치는 것.** 누구의 물건인지 넣어 한 문장으로 답한다. 질문의 `my` 는 답에서 `your` 로 바뀌고, 다른 사람의 물건은 `the singer's camera` 처럼 사람 뒤에 `'s` 를 붙인다.

| 수업 | 질문 다섯 |
|---|---|
| 모든 수업 | `Who ~ my ~?` 둘(하나는 이은 질문, 하나는 이야기 문장에서 my 만 your 로 바꾸는 질문) · `What does · Where does · What is ~ing` 하나 · `What do · Where do` 둘 |

| 질문 꼴 | 이야기 | 질문 → 답(`accepted` 첫 값) |
|---|---|---|
| `Who ~ my`(이은 질문) | The pilot opens the box. He finds my ball. | Who finds my ball? → The pilot finds your ball. |
| `Who ~ my`(이은 질문) | The singer comes to my room. She takes my pencil. | Who takes my pencil? → The singer takes your pencil. |
| `Who ~ my` | The dancer has my phone. The singer has my ring. | Who has my phone? → The dancer has your phone. |
| `What does` | The driver finds the singer's camera. The pilot finds the dancer's camera. | What does the driver find? → He finds the singer's camera. |
| `What do` | The kids open the pilot's present. The parents open the singer's present. | What do the kids open? → They open the pilot's present. |
| `What is ~ wearing`(배정 6 부터) | The artist is wearing the pilot's hat. The writer is wearing the driver's hat. | What is the artist wearing? → She is wearing the pilot's hat. |

`Who ~ my` 의 `accepted` 는 `The dancer has your phone.` · `A dancer has your phone.` · `The dancer has my phone.` 차례다. 마지막은 my 로 답한 아이를 다시로 두지 않으려고 넣는다. 이 질문의 물건은 앞 단원의 낱말이고 새 단어가 아니다(새 단어를 넣으면 질문이 먼저 말한다). 새 단어는 `'s` 덩어리에 넣어 답에서 꺼내게 한다. 주인만 다르거나(the singer's camera ↔ the dancer's camera) 물건만 다르게(the farmer's bread ↔ the farmer's cheese) 한다. 둘 다 바꾸지 않는다.

| 배정 | 새로 더하는 것 | 답에 나올 새 단어 | 질문하지 않는 새 단어(따라 말하기 예) | 장면(변형 1 / 2) |
|---|---|---|---|---|
| 1 | my → your 와 `'s` | camera(the singer's camera) · album(the pilot's album) · mail(the doctor's mail) · photo(the kid's photo ↔ the dog's photo) | 없음 | 가족 사진 찾기 / 분실물 상자 |
| 2 | 앞과 같은 꼴 | video(the artist's video) · comic(the writer's comic) · movie(the pilot's movie) · newspaper(the doctor's newspaper) | 없음 | 동물 영화 보기 / 만화책 돌려 보기 |
| 3 | 하는 일 말 use | letter(the singer's letter) · use → 질문의 하는 일 말(the kid's pencil ↔ the kid's pen) | news(My father reads the news.) · internet(We use the internet at school.) | 할머니 편지 / 우주 편지 |
| 4 | 앞과 같은 꼴 | thing → things(the team's things ↔ the club's things) · present(the pilot's present) · bread(the farmer's bread ↔ the farmer's cheese) | lot(The farmer has a lot of bread.) | 농장 가게 / 동아리 방 이사 |
| 5 | 먹을 것의 주인 | butter(the farmer's butter ↔ the farmer's milk) · meat(the farmer's meat ↔ the farmer's corn) · vegetable → vegetables(the farmer's vegetables ↔ the farmer's potatoes) | body(The elephant has a big body.) | 시장 보기 / 캠프 요리 |
| 6 | 입고 있는 것 | apartment(the singer's apartment) · heart(a red heart ↔ a blue heart) · wear → `What is ~ wearing?`(the pilot's hat) · keep → 질문의 하는 일 말(the dancer's sock ↔ the dancer's shoe) | 없음 | 동물 옷 입히기 / 연극 옷 상자 |
| 7 | 하는 일 말 build · send | building(the tall building ↔ the small building) · build(the dog's house ↔ the bird's house) · send(the kid's letter ↔ the doctor's letter) → 질문의 하는 일 말 | call(The doctor calls my mother.) | 새집 짓기 / 블록 도시 |
| 8 | 하는 일 말 show · tell | show(the kid's picture ↔ the dog's picture) · tell(the pilot's story ↔ the doctor's story) → 질문의 하는 일 말 | 없음 | 동물 그림 전시 / 비행 이야기 |

본보기 예 둘(배정 1 은 첫째, 그 뒤로 번갈아):

1. 'The kid has my ball. The adult has the singer's guitar.' 첫째 `Who has my ball?` → 낱말 답 `The kid.` → `The kid has your ball.` `lineKo` '내 공을 물었으니 답할 때는 your ball 이에요.' / 둘째 `What does the adult have?` → `She has the singer's guitar.` 칩 `She`(from `the adult`) · `has`(from `have`) · `the singer's guitar`. `lineKo` '가수의 기타는 the singer's guitar 라고 해요.'
2. 'The boys push the pilot's car. The driver pushes my car.' 첫째 `What do the boys push?` → 낱말 답 `The pilot's car.` → `They push the pilot's car.` / 둘째 `Who pushes my car?` → `The driver pushes your car.` 칩 `The driver`(from `Who`) · `pushes`(from `pushes`) · `your car`(from `my car`). `lineKo` 'my car 를 물으면 your car 로 답해요.'

같이 해 보기 예 셋(배정 1 · 3 · 5 · 7 은 첫째, 배정 2 · 4 · 8 은 둘째, 셋째는 wear 를 배우는 배정 6 부터. 다지기 · 보강은 돌아가며):

| 이야기 | 질문 | `filled` · 보기 | `slot` |
|---|---|---|---|
| The dancer needs my pencil. The driver needs my eraser. | Who needs my pencil? | `The dancer needs ___.` · my pencil / **your pencil** | `what` |
| The boys push the pilot's car. The girls push the doctor's car. | What do the boys push? | `They push ___.` · the doctor's car / **the pilot's car** | `what` |
| The artist is wearing the pilot's hat. The writer is wearing the driver's hat. | What is the artist wearing? | `She is wearing ___.` · **the pilot's hat** / the driver's hat | `what` |

- 따라 말하기 넷 가운데 둘 이상에 my · your · `'s` 가 든다. his · her · our · their · its 와 isn't · aren't 는 이 단원부터 쓸 수 있고 따라 말하기 · 듣기에만 쓴다(`This isn't the singer's camera.` · `The kids clean their room.`).
- 듣기 예: 'My bag is under the desk. Your bag is on the chair.' → `My bag is ___.` / 'The singer has the pilot's album. The driver has the doctor's album.' → `The driver has ___.`(보기는 모두 `~'s album`)
- '왜' 예: '전화기는 dancer 가 가졌어요. your 로 바꿔 한 문장으로 말해요.' · 'driver 가 찾은 건 singer's camera 예요. 한 문장으로 말해요.'
- 되짚기 틀 예 `The kid has your ball.` · `todayKo` 예 '오늘은 누구 것인지 넣어 한 문장으로 답해요.'
- 조심할 것: my 와 your 를 바꿔 말한 답을 앱이 가리지 못하므로 그 차이는 본보기 · 같이 해 보기에서 배운다. 목표에도 적지 않았다. 물건을 훔치거나 몰래 가져가는 장면을 쓰지 않고, 찾아 주고 빌려주고 돌려주는 장면으로 쓴다. 남의 편지 · 전화기를 몰래 보는 장면도 쓰지 않는다. `Whose ~?` 는 7단계 낱말이라 쓰지 않는다. present 는 선물 하나로만 쓴다(presents 는 다른 말과 섞여 들린다). `'s` 를 `is` 를 줄인 꼴로 쓰지 않는다(이 단원에서만. 아이가 두 `'s` 를 헷갈린다). 여럿의 소유(`the boys' ~`)는 쓰지 않는다.

### 단원 5 — 요일별 계획 · 학습 요소 '시각 · 요일(at · on)'

| 수업 번호 | kind | newWords |
|---|---|---|
| 1 | assigned | Monday(월요일) · Tuesday(화요일) · Wednesday(수요일) · Thursday(목요일) |
| 2 | assigned | Friday(금요일) · Saturday(토요일) · Sunday(일요일) · week(주, 일주일) |
| 3 | assigned | weekend(주말) · today(오늘) · tomorrow(내일) · day(날, 낮) |
| 4 | assigned | next(다음의) · soon(곧) · class(수업, 반) · spring(봄) |
| 5 | assigned | summer(여름) · fall(가을, 떨어지다) · winter(겨울) · autumn(가을) |
| 6 | assigned | weather(날씨) · sunny(맑은, 햇빛이 드는) · rainy(비 오는) · cloudy(흐린) |
| 7 | assigned | windy(바람 부는) · snowy(눈 내리는) · warm(따뜻한) · leaf(잎) |
| 8 | assigned | grow(자라다, 기르다) · change(바꾸다, 바뀌다) |
| 9~13 · 보강 1~4 | reinforce · remedial | [] |

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `speak-4-5-1` | 요일이나 시각이 든 문장(on Monday · at seven)을 듣고 그대로 따라 말할 수 있다 | 듣고 따라 말하기 | repeat | 이야기 속 장면 | repeat | correct |
| `speak-4-5-2` | 요일이나 시각이 나오는 짧은 글을 듣고 누가 · 무엇 · 어디를 알아들어 빈칸에 맞는 말을 고를 수 있다 | 듣고 뜻 잡기 | listening | 이야기 속 장면 | comprehension | correct |
| `speak-4-5-3` | 요일 · 계절 · 날씨가 나오는 이야기를 듣고 질문에 한 문장으로 답할 수 있다 | 정보 묻고 답하기 | question | 이야기 속 장면 | response · expression | correct |

**가르치는 것.** 요일이 든 이야기를 듣고 `on Friday` 까지 붙여 한 문장으로 답한다. 계절 · 날씨 낱말은 물건이나 곳 앞에 붙여 답한다(the summer camp · a rainy day). 시각(`at seven`)은 듣고 따라 말하기만 한다.

| 수업 | 질문 다섯 |
|---|---|
| 모든 수업 | `Who ~ on 요일?` 둘(하나는 이은 질문으로 한 사람, 하나는 여럿이 답. 배정 3 부터는 하나를 today · tomorrow 로 바꿔도 된다) · `What does · Where does` 둘 · `What do · Where do` 하나 |

| 질문 꼴 | 이야기 | 질문 → 답(`accepted` 첫 값) |
|---|---|---|
| `Who ~ on 요일`(이은 질문) | The pilot has a new bike. He runs on Wednesday. | Who runs on Wednesday? → The pilot runs on Wednesday. |
| `Who ~ on 요일`(여럿이 답) | The kids play tennis on Sunday. The pilot plays tennis on Tuesday. | Who plays tennis on Sunday? → The kids play tennis on Sunday. |
| `Who ~ today` | The boys play soccer today. The girls play soccer tomorrow. | Who plays soccer today? → The boys play soccer today. |
| `What does` | The artist likes the Monday club. The writer likes the Friday club. | What does the artist like? → She likes the Monday club. |
| `What does` | The kid finds a yellow leaf. The adult finds a red leaf. | What does the kid find? → He finds a yellow leaf. |
| `Where does` | The singer walks on the windy beach. The dancer walks on the sunny beach. | Where does the singer walk? → She walks on the windy beach. |
| `What do` | The kids love the summer camp. The parents love the winter camp. | What do the kids love? → They love the summer camp. |

때를 바로 묻는 말(When · What day · What time)은 쓰지 않는다. 요일은 두 길로 쓴다. 하나는 질문의 요일을 듣고 누구인지 가리는 것, 하나는 `the Monday club` 처럼 답에서 요일을 꺼내는 것이다. 새 요일 가운데 둘은 앞의 길로, 나머지는 뒤의 길로 묻는다(변형 1 과 2 에서 서로 바꾼다).

| 배정 | 새로 더하는 것 | 답에 나올 새 단어 | 질문하지 않는 새 단어(따라 말하기 예) | 장면(변형 1 / 2) |
|---|---|---|---|---|
| 1 | on + 요일 | Monday ~ Thursday: 둘은 `Who ~ on 요일?`, 둘은 the Monday club ↔ the Thursday club | 없음 | 텃밭 당번 / 운동 시간표 |
| 2 | 앞과 같은 꼴 | Friday · Saturday · Sunday: 둘은 `Who ~ on 요일?`, 하나는 the Sunday market ↔ the Saturday market | week(We have a busy week.) | 주말 시장 / 주말 경기 |
| 3 | today · tomorrow | weekend(the weekend game ↔ the Friday game) · today · tomorrow → `Who ~ today?` | day(It is a cold day today.) | 가족 소풍 날 / 축구 하는 날 |
| 4 | 앞에 붙이는 말 | next(the next bus ↔ the late bus) · class(the art class ↔ the science class) · spring(the spring song ↔ the old song) | soon(The train is coming soon.) | 봄 동물원 / 기차 타는 날 |
| 5 | 계절 | summer ↔ winter(the summer camp ↔ the winter camp) · fall(the fall jacket ↔ the winter jacket) · autumn(the autumn sky ↔ the summer sky) | 없음 | 농장의 네 계절 / 계절 놀이 |
| 6 | 날씨 | weather(the hot weather ↔ the cold weather) · sunny ↔ rainy(a sunny day ↔ a rainy day) · cloudy(a cloudy sky ↔ a dark sky) | 없음 | 날씨 그림 / 비 오는 날 놀이 |
| 7 | 날씨가 든 곳 | windy(on the windy beach ↔ on the sunny beach) · snowy(the snowy mountain ↔ the sunny mountain) · warm(the warm coat ↔ the new coat) · leaf(a yellow leaf ↔ a red leaf) | 없음 | 낙엽 줍기 / 눈 놀이 |
| 8 | 하는 일 말 grow · change | grow(the red grapes ↔ the green grapes) · change(the old clock ↔ the old tape) → 질문의 하는 일 말 | 없음 | 포도밭 / 우주선 놀이 |

본보기 예 둘(배정 1 · 2 · 3 은 첫째, 배정 4 ~ 8 은 둘째. 다지기 · 보강은 번갈아):

1. 'The singer swims on Monday. The kids swim on Friday.' 첫째 `Who swims on Monday?` → 낱말 답 `The singer.` → `The singer swims on Monday.` / 둘째 `Who swims on Friday?` → `The kids swim on Friday.` 칩 `The kids`(from `Who`) · `swim`(from `swims`). on Friday 는 칩 없이 문장에만 둔다. `lineKo` '요일 앞에는 on 을 붙여 말해요.'
2. 'The singer likes the Monday club. The kids like the Sunday club.' 첫째 `What does the singer like?` → 낱말 답 `The Monday club.` → `She likes the Monday club.` / 둘째 `What do the kids like?` → `They like the Sunday club.` 칩 `They`(from `the kids`) · `like`(from `like`) · `the Sunday club`. `lineKo` '어느 요일 모임인지까지 한 문장으로 말해요.'

같이 해 보기 예 둘(배정 1 ~ 4 는 첫째, 배정 5 ~ 8 은 둘째 꼴. 다지기 · 보강은 번갈아):

| 이야기 | 질문 | `filled` · 보기 | `slot` |
|---|---|---|---|
| The pilot runs on Sunday. The nurse runs on Friday. | Who runs on Friday? | `___ runs on Friday.` · The pilot / **The nurse** | `who` |
| The boys like the summer club. The girls like the winter club. | What do the girls like? | `They like ___.` · the summer club / **the winter club** | `what` |

- 따라 말하기 넷 가운데 하나는 `at + 시각`(`The kids get up at seven.` · `The driver comes home at six.`), 하나 이상은 `on + 요일` 문장이다. 요일 · 시각은 문장 끝에 둔다.
- 듣기 예: 'The singer comes home at seven. The driver comes home at six. The pilot comes home at ten.' → `___ comes home at six.` / 'The artist goes to the library on Monday. She goes to the park on Sunday.' → `The artist goes ___ on Monday.` 이름표는 who · what · where 뿐이라 때를 빈칸으로 만들지 않고, 때는 답을 가르는 말로 쓴다.
- '왜' 예: '금요일에 수영하는 건 kids 예요. on Friday 까지 한 문장으로 말해요.' · 'artist 는 Monday club 을 좋아해요. 한 문장으로 말해요.'
- 되짚기 틀 예 `The kids swim on Friday.` · `todayKo` 예 '오늘은 요일을 넣어 한 문장으로 답해요.'
- 조심할 것: 요일 앞은 on, 시각 앞은 at 이고 in 과 섞지 않는다. today · tomorrow 앞에는 아무것도 붙이지 않는다. `will` · `be going to` 는 쓰지 않는다(내일 일도 `The girls play soccer tomorrow.` 처럼 정해진 계획으로 쓴다). fall 과 autumn 은 같은 뜻이라 서로 맞세우지 않는다. fall 은 '떨어지다'로 쓰지 않는다. 요일은 대문자로 시작한다. 종교 행사 · 태풍 · 홍수 같은 재해, 물 · 얼음 위의 위험한 장면을 쓰지 않는다. 같은 사람이 같은 요일에 두 곳에 있지 않게 한다.

## 7. 단계 어휘 범위

수업의 영어 글은 아래 넷만 쓴다(제안. 검증기의 범위는 4단계 전부라 더 넓다. 아직 배우지 않은 낱말이 미리보기 없이 나오지 않게 좁혔다).

1. 1~3단계 낱말(아래 목록, 활용형 포함).
2. 4단계 기능어 가운데 about · every · everyone · so. (제안) his · her · our · their · its 는 단원 4(소유격)부터, after · before 는 말하기 4단계 수업에서 쓰지 않는다.
3. 앞 단원의 단어 전부와, 이 단원 단어 가운데 이번 수업까지 배정된 것. 다지기 · 보강은 이 단원 서른 개 전부다. 뒤 단원의 단어는 쓰지 않는다.
4. 이름은 10절.

흔하지만 쓰지 않는 낱말(괄호는 vocab 단계나 단원): drive(6) · always · often · sometimes · but · them · us(5) · because · some(6) · then · stage(7) · work · teach · speak · start · finish · class · today · day · wear · use · show · tell(4단계 단원 2~5 의 단어라 그 단원에서 배정된 뒤에만) · kid · people(배정된 뒤에만). drunk 는 금지어다.

**1~3단계 기능어 58개**: `a` 하나의(셀 수 있는 낱말 앞) · `an` 하나의(모음 소리 앞) · `and` 그리고, ~와 · `be` ~이다, ~에 있다 · `bye` 잘 가, 안녕 · `do` 하다(질문 · 부정을 만듦) · `goodbye` 안녕(헤어질 때 인사) · `hello` 안녕(만날 때 인사) · `hi` 안녕 · `how` 어떻게, 얼마나 · `I` 나는 · `in` ~ 안에 · `it` 그것 · `many` 많은 · `me` 나를, 나에게 · `my` 나의 · `no` 아니, 없는 · `not` 아니다, ~ 않다 · `oh` 오, 아 · `okay` 좋아, 괜찮은 · `on` ~ 위에 · `please` ~해 주세요, 부디 · `that` 저것, 저 · `the` 그(정해진 것 앞) · `this` 이것, 이 · `to` ~에, ~까지 · `up` 위로 · `what` 무엇 · `wow` 와 · `yes` 응, 네 · `you` 너, 너를 · `your` 너의 · `all` 모든, 모두 · `at` ~에(서), ~을(보다) · `can` ~할 수 있다 · `down` 아래로 · `for` ~을 위해, ~을 위한 · `from` ~에서, ~로부터 · `he` 그는 · `of` ~의 · `or` 또는 · `out` 밖으로, 밖에 · `she` 그녀는 · `with` ~와 함께, ~로 · `behind` ~ 뒤에 · `between` ~ 사이에 · `in front of` ~ 앞에 · `near` ~ 가까이에 · `next to` ~ 옆에 · `off` 떨어져, 벗어 · `there` 거기에, (There is) ~이 있다 · `these` 이것들, 이 · `they` 그들은, 그것들은 · `those` 저것들, 저 · `under` ~ 아래에 · `we` 우리는 · `where` 어디에 · `who` 누구

**1단계 내용어 151개**: `ant` [ants] · `apple` [apples] · `arm` [arms] · `bag` [bags] · `ball` [balls] · `banana` [bananas] · `bank` [banks] · `bath` [baths] · `bear` [bears] · `bed` [beds] · `bell` [bells] · `big` [bigger, biggest] · `bike` [bikes] · `bird` [birds] · `black` [blacks] · `blue` [blues] · `book` [books] · `box` [boxes] · `brush` [brushes, brushed, brushing] · `bus` [buses] · `cake` [cakes] · `candy` [candies] · `cap` [caps] · `car` [cars] · `cat` [cats] · `chair` [chairs] · `cheese` [cheeses] · `chicken` [chickens] · `clock` [clocks] · `color` [colors] · `cookie` [cookies] · `cow` [cows] · `cup` [cups] · `cute` [cuter, cutest] · `desk` [desks] · `dish` [dishes] · `dog` [dogs] · `doll` [dolls] · `door` [doors] · `drum` [drums] · `duck` [ducks] · `ear` [ears] · `egg` [eggs] · `eight` · `elephant` [elephants] · `eye` [eyes] · `face` [faces] · `fan` [fans] · `fish` · `five` · `flower` [flowers] · `fork` [forks] · `four` · `fox` [foxes] · `frog` [frogs] · `game` [games] · `grape` [grapes] · `green` [greens] · `guitar` [guitars] · `hand` [hands] · `hat` [hats] · `home` [homes] · `horse` [horses] · `hot` [hotter, hottest] · `insect` [insects] · `jacket` [jackets] · `jam` [jams] · `juice` · `key` [keys] · `king` [kings] · `kite` [kites] · `lake` [lakes] · `lamp` [lamps] · `leg` [legs] · `like` [likes, liked, liking] · `lion` [lions] · `little` · `long` [longer, longest] · `lunch` · `map` [maps] · `milk` · `monkey` [monkeys] · `mouth` [mouths] · `name` [names] · `neck` [necks] · `nice` [nicer, nicest] · `nine` · `nose` [noses] · `nurse` [nurses] · `octopus` [octopuses] · `old` [older, oldest] · `one` · `orange` [oranges] · `pen` [pens] · `pencil` [pencils] · `piano` [pianos] · `pig` [pigs] · `pink` [pinks] · `pizza` [pizzas] · `plane` [planes] · `pot` [pots] · `puppy` [puppies] · `queen` [queens] · `rabbit` [rabbits] · `red` [reds] · `rice` · `ring` [rings, rang, rung, ringing] · `robot` [robots] · `rock` [rocks] · `rose` [roses] · `sand` · `seven` · `sheep` · `shell` [shells] · `ship` [ships] · `shirt` [shirts] · `shoe` [shoes] · `shop` [shops, shopped, shopping] · `short` [shorter, shortest] · `six` · `small` [smaller, smallest] · `smile` [smiles, smiled, smiling] · `snack` [snacks] · `snake` [snakes] · `sock` [socks] · `song` [songs] · `star` [stars] · `sun` [suns] · `swing` [swings, swung, swinging] · `tall` [taller, tallest] · `ten` · `tent` [tents] · `thank` [thanks, thanked, thanking] · `thick` [thicker, thickest] · `thin` [thinner, thinnest] · `three` · `tiger` [tigers] · `tooth` [teeth] · `top` [tops] · `toy` [toys] · `tree` [trees] · `truck` [trucks] · `two` · `umbrella` [umbrellas] · `violin` [violins] · `white` [whites] · `window` [windows] · `wing` [wings] · `yellow` [yellows] · `yo-yo` [yo-yos] · `zebra` [zebras]

**2단계 내용어 125개**: `angry` [angrier, angriest] · `animal` [animals] · `aunt` [aunts] · `baby` [babies] · `bad` [worse, worst] · `badminton` · `baseball` · `basketball` · `beautiful` · `boy` [boys] · `brother` [brothers] · `busy` [busier, busiest] · `catch` [catches, caught, catching] · `chocolate` [chocolates] · `climb` [climbs, climbed, climbing] · `coat` [coats] · `cold` [colder, coldest] · `computer` [computers] · `cook` [cooks, cooked, cooking] · `cool` [cooler, coolest] · `corn` · `cousin` [cousins] · `dad` [dads] · `dance` [dances, danced, dancing] · `doctor` [doctors] · `dolphin` [dolphins] · `draw` [draws, drew, drawn, drawing] · `dress` [dresses] · `family` [families] · `farmer` [farmers] · `fast` [faster, fastest] · `father` [fathers] · `fine` · `finger` [fingers] · `fly` [flies, flew, flown, flying] · `food` [foods] · `foot` [feet] · `friend` [friends] · `fruit` [fruits] · `fun` · `funny` [funnier, funniest] · `gift` [gifts] · `giraffe` [giraffes] · `girl` [girls] · `glad` · `glasses` · `goat` [goats] · `good` [better, best] · `grandfather` [grandfathers] · `grandmother` [grandmothers] · `great` [greater, greatest] · `hair` [hairs] · `hamburger` [hamburgers] · `happy` [happier, happiest] · `have` [has, had, having] · `head` [heads] · `help` [helps, helped, helping] · `here` · `house` [houses] · `hungry` [hungrier, hungriest] · `ice cream` [ice creams] · `jeans` · `jump` [jumps, jumped, jumping] · `kick` [kicks, kicked, kicking] · `kind` [kinder, kindest] · `knee` [knees] · `know` [knows, knew, known, knowing] · `man` [men] · `mom` [moms] · `mother` [mothers] · `music` · `need` [needs, needed, needing] · `new` [newer, newest] · `now` · `pants` · `penguin` [penguins] · `pet` [pets] · `phone` [phones] · `play` [plays, played, playing] · `police` · `potato` [potatoes] · `pretty` [prettier, prettiest] · `read` [reads, reading] · `ready` · `really` · `ride` [rides, rode, ridden, riding] · `room` [rooms] · `run` [runs, ran, running] · `sad` [sadder, saddest] · `sandwich` [sandwiches] · `scarf` [scarves] · `shoulder` [shoulders] · `sick` [sicker, sickest] · `sing` [sings, sang, sung, singing] · `sister` [sisters] · `skate` [skates, skated, skating] · `ski` [skis, skied, skiing] · `skirt` [skirts] · `sleepy` [sleepier, sleepiest] · `slow` [slower, slowest] · `smart` [smarter, smartest] · `soccer` · `sorry` · `strawberry` [strawberries] · `strong` [stronger, strongest] · `student` [students] · `sweater` [sweaters] · `swim` [swims, swam, swum, swimming] · `table` [tables] · `teacher` [teachers] · `tennis` · `thirsty` [thirstier, thirstiest] · `throw` [throws, threw, thrown, throwing] · `tired` · `toe` [toes] · `turtle` [turtles] · `uncle` [uncles] · `very` · `walk` [walks, walked, walking] · `want` [wants, wanted, wanting] · `water` · `whale` [whales] · `woman` [women] · `write` [writes, wrote, written, writing] · `young` [younger, youngest]

**3단계 내용어 125개**: `age` [ages] · `air` · `airplane` [airplanes] · `answer` [answers, answered, answering] · `ask` [asks, asked, asking] · `back` [backs] · `balloon` [balloons] · `basket` [baskets] · `bathroom` [bathrooms] · `beach` [beaches] · `bedroom` [bedrooms] · `birthday` [birthdays] · `block` [blocks] · `bottle` [bottles] · `bottom` [bottoms] · `bridge` [bridges] · `bright` [brighter, brightest] · `bring` [brings, brought, bringing] · `card` [cards] · `carry` [carries, carried, carrying] · `child` [children] · `city` [cities] · `classroom` [classrooms] · `clean` [cleans, cleaned, cleaning, cleaner, cleanest] · `close` [closes, closed, closing] · `cloud` [clouds] · `come` [comes, came, coming] · `corner` [corners] · `crayon` [crayons] · `cut` [cuts, cutting] · `dark` [darker, darkest] · `drink` [drinks, drank, drunk, drinking] · `drop` [drops, dropped, dropping] · `eat` [eats, ate, eaten, eating] · `end` [ends] · `eraser` [erasers] · `far` [farther, farthest] · `farm` [farms] · `find` [finds, found, finding] · `fire` [fires] · `fix` [fixes, fixed, fixing] · `floor` [floors] · `forest` [forests] · `front` [fronts] · `garden` [gardens] · `get` [gets, got, gotten, getting] · `give` [gives, gave, given, giving] · `glue` [glues] · `go` [goes, went, gone, going] · `grass` [grasses] · `hard` [harder, hardest] · `high` [higher, highest] · `hold` [holds, held, holding] · `hospital` [hospitals] · `large` [larger, largest] · `learn` [learns, learned, learning] · `left` · `let` [lets, letting, let's] · `library` [libraries] · `listen` [listens, listened, listening] · `live` [lives, lived, living] · `living room` [living rooms] · `look` [looks, looked, looking] · `low` [lower, lowest] · `make` [makes, made, making] · `market` [markets] · `meet` [meets, met, meeting] · `middle` [middles] · `mountain` [mountains] · `move` [moves, moved, moving] · `notebook` [notebooks] · `number` [numbers] · `open` [opens, opened, opening] · `paint` [paints, painted, painting] · `paper` [papers] · `park` [parks] · `pick` [picks, picked, picking] · `picture` [pictures] · `playground` [playgrounds] · `pull` [pulls, pulled, pulling] · `push` [pushes, pushed, pushing] · `put` [puts, putting] · `puzzle` [puzzles] · `question` [questions] · `quick` [quicker, quickest] · `rain` [rains, rained, raining] · `restaurant` [restaurants] · `river` [rivers] · `road` [roads] · `round` [rounder, roundest] · `ruler` [rulers] · `safe` [safer, safest] · `say` [says, said, saying] · `school` [schools] · `scissors` · `sea` [seas] · `see` [sees, saw, seen, seeing] · `side` [sides] · `sit` [sits, sat, sitting] · `sky` [skies] · `sleep` [sleeps, slept, sleeping] · `snow` [snows, snowed, snowing] · `soft` [softer, softest] · `soup` [soups] · `squirrel` [squirrels] · `stand` [stands, stood, standing] · `stop` [stops, stopped, stopping] · `store` [stores] · `street` [streets] · `study` [studies, studied, studying] · `subway` [subways] · `take` [takes, took, taken, taking] · `talk` [talks, talked, talking] · `taxi` [taxis] · `textbook` [textbooks] · `town` [towns] · `train` [trains] · `turn` [turns, turned, turning] · `wait` [waits, waited, waiting] · `wall` [walls] · `wash` [washes, washed, washing] · `watch` [watches, watched, watching] · `way` [ways] · `wind` [winds] · `zoo` [zoos]

**4단계 단원 1 단어 30개**: `singer` [singers] · `dancer` [dancers] · `driver` [drivers] · `artist` [artists] · `scientist` [scientists] · `writer` [writers] · `pilot` [pilots] · `person` [people, persons] · `kid` [kids] · `parent` [parents] · `adult` [adults] · `team` [teams] · `club` [clubs] · `kitchen` [kitchens] · `skin` [skins] · `morning` [mornings] · `afternoon` [afternoons] · `evening` [evenings] · `night` [nights] · `time` [times] · `hour` [hours] · `minute` [minutes] · `o'clock` · `breakfast` · `dinner` · `homework` · `wake` [wakes, woke, woken, waking] · `arrive` [arrives, arrived, arriving] · `early` [earlier, earliest] · `late` [later, latest]

단원 2~5 의 단어는 괄호 안의 꼴까지만 쓴다. 지난 일을 말하는 꼴(started · won …)은 이 단계에 없다. 물건 낱말로도 하는 일 말로도 쓰이는 단어(start · camp · touch · dream · point · return · work · mail · show · call · fall · change)는 6절 표에 적은 쪽으로만 쓴다.

**4단계 단원 2 단어 30개**: `love` [loves, loving] · `think` [thinks, thinking] · `feel` [feels, feeling] · `hear` [hears, hearing] · `worry` [worries, worrying] · `forget` [forgets, forgetting] · `remember` [remembers, remembering] · `afraid` · `sure` · `true` · `right` · `wrong` · `same` · `favorite` · `free` · `art` · `science` · `difficult` · `English` · `Korean` · `easy` · `story` [stories] · `page` [pages] · `word` [words] · `line` [lines] · `teach` [teaches, teaching] · `speak` [speaks, speaking] · `math` · `start` [starts, starting] · `finish` [finishes, finishing]

**4단계 단원 3 단어 30개**: `hobby` [hobbies] · `sport` [sports] · `race` [races] · `win` [wins, winning] · `lose` [loses, losing] · `party` [parties] · `touch` [touches, touching] · `camp` [camps, camping] · `ice` [ices] · `dream` [dreams, dreaming] · `point` [points, pointing] · `special` · `tail` [tails] · `interesting` · `tape` [tapes] · `together` · `again` · `already` · `alone` · `almost` · `also` · `just` · `only` · `too` · `well` · `enough` · `away` · `return` [returns, returning] · `work` [works, working] · `try` [tries, trying]

**4단계 단원 4 단어 30개**: `camera` [cameras] · `album` [albums] · `mail` [mails, mailing] · `photo` [photos] · `video` [videos] · `comic` [comics] · `movie` [movies] · `newspaper` [newspapers] · `news` · `letter` [letters] · `internet` · `use` [uses, using] · `thing` [things] · `lot` [lots] · `present` [presents] · `bread` · `butter` · `meat` · `vegetable` [vegetables] · `body` [bodies] · `heart` [hearts] · `wear` [wears, wearing] · `keep` [keeps, keeping] · `apartment` [apartments] · `building` [buildings] · `build` [builds, building] · `send` [sends, sending] · `call` [calls, calling] · `show` [shows, showing] · `tell` [tells, telling]

**4단계 단원 5 단어 30개**: `Monday` [Mondays] · `Tuesday` [Tuesdays] · `Wednesday` [Wednesdays] · `Thursday` [Thursdays] · `Friday` [Fridays] · `Saturday` [Saturdays] · `Sunday` [Sundays] · `week` [weeks] · `weekend` [weekends] · `today` [todays] · `tomorrow` [tomorrows] · `day` [days] · `next` · `soon` · `class` [classes] · `spring` [springs] · `summer` [summers] · `fall` [falls, falling] · `winter` [winters] · `autumn` [autumns] · `weather` · `sunny` · `rainy` · `cloudy` · `windy` · `snowy` · `warm` · `leaf` [leaves] · `grow` [grows, growing] · `change` [changes, changing]

## 8. 학습 요소 범위와 문장 꼴(정본 3.6 · C64)

쓸 수 있는 요소는 1~3단계 전부와 4단계에서 이번 단원까지 배운 요소다. 뒤 단원의 요소는 쓰지 않는다.

| 꼴 | 때 |
|---|---|
| 누가(한 사람) + 하는 일-s + 무엇 · 어디 | 단원 1 부터 |
| 누가(여럿) + 하는 일 + 무엇 · 어디 | 수업마다 견주는 짝으로 |
| `Who + 하는 일-s ~?` | 단원 1 부터의 질문 |
| `What do · Where do + 여럿 + 하는 일?` | 단원 1 배정 4 부터(3단계에서 열린 꼴) |
| `What does · Where does + 한 사람 + 하는 일?` · `Does ~?` · doesn't · don't | 단원 2 부터. `Does ~?` 는 질문으로 쓰지 않고 따라 말하기 · 듣기에만 |
| is · are + ~ing | 단원 3 부터. 단원 4 는 wear(is wearing)에, 단원 5 는 쓰지 않아도 된다 |
| the singer's ~ · his · her · our · their · its · isn't · aren't | 단원 4 부터. my · your 는 1단계부터 쓸 수 있다 |
| at + 시각, on + 요일 | 단원 5 부터. 시각은 따라 말하기 · 듣기에만. `at night` · `in the morning` 은 쓸 수 있다 |

does · 현재진행 · be 부정 · 시각은 검증기가 형태 표로 잡는다. his · her 와 's 는 잡지 못하므로 스스로 지킨다. 지난 일 · 앞으로의 일(will · be going to) · 빈도 낱말(always) · When · How · Whose · but · because · want to · like to · 견주는 말(bigger)은 모두 뒤 단계 요소라 다섯 단원 어디에도 쓰지 않는다.

**하는 일 말의 네 갈래**(단원 1 은 어느 수업에서 무엇을 더하는지 11절을 따르고, 단원 2 부터는 모두 쓴다. 단원 2 부터 배우는 말 가운데 teaches · finishes · touches · worries · tries 는 es · ies 갈래다):

- s 만 붙는 말: like, climb, cook, dance, draw, help, jump, kick, know, need, play, read, ride, run, sing, skate, ski, swim, throw, walk, want, write, answer, ask, bring, clean, close, come, cut, drink, drop, eat, find, get, give, hold, learn, listen, live, look, make, meet, move, open, paint, pick, pull, put, say, see, sit, sleep, stand, stop, take, talk, turn, wait
- es 가 붙는 말: brushes, catches, fixes, pushes, washes, watches, goes
- y 가 ies 로 바뀌는 말: flies, carries, studies
- 꼴이 바뀌는 말: has

cook · drink · dance 는 사람이나 물건을 가리키는 말로도 쓰인다. 하는 일 말로만 쓴다.

### 선생님 한국어 줄

- 해요체, 한 줄에 한두 문장, 글자 수는 `lesson.teacher_line_max_chars` 이하다. 문법 용어를 쓰지 않는다(13절). '3인칭 단수' 대신 '한 사람', '복수' 대신 '여러 사람', '동사' 대신 '하는 일 말'이라고 한다.
- 영어 낱말 뒤 조사는 띄어 쓴다(`likes 예요`).
- 아이 답을 짚어 틀렸다고 하지 않는다. 바른 답이 왜 그런지만 말한다.
- '누가만 말하지 말고'라고 쓰지 않고 '사람만 말하지 말고'라고 쓴다.
- `closeKo` 는 '이제 ~ 할 수 있어요', `closeKoPracticed` 는 '오늘은 ~ 배우고 연습했어요' 꼴이다. 뒤엣것에 '수 있'을 쓰지 않는다.

| 좋은 줄 | 나쁜 줄 | 까닭 |
|---|---|---|
| 한 사람이면 plays, 여러 사람이면 play 라고 해요. | 3인칭 단수일 때는 동사에 s 를 붙여요. | 문법 용어 |
| 지도를 보는 사람은 driver 예요. 한 문장으로 말해요. | 정답은 The driver reads a map 이에요. | '왜'가 없음 |
| 창문은 friends 가 열어요. 여러 사람이라 open 을 넣어 한 문장으로 말해요. | s 를 붙이면 안 돼요. | 하지 말라는 말만 있음 |
| 바나나는 artist 가 먹어요. eats 를 넣어 한 문장으로 말해요. | 바나나는 artist 가 먹어요. 한 사람이라 eats 예요. | `The artist.` 라고 답한 아이가 왜 다시인지 모름 |

**칩 role**: `who`(The singer · Mom and Dad) · `do`(plays) · `what`(the guitar) · `where`(to the park).

## 9. 그림 규칙

그림 문제가 없다. 본보기 옆 사물 그림(`teach.models[].picture`)은 선택이고 이 판에서는 쓰지 않는다.

## 10. 주제 묶음 · 변형 · 인물

- `variant` 1 은 주제 묶음 1(동물 · 자연 · 음식 · 가족), `variant` 2 는 묶음 2(놀이 · 운동 · 게임 · 우주 · 탈것)다. 같은 수업의 두 변형은 새 단어 · 문항 수 · todayKo 의 뜻이 같고 장면 · 하는 일 말이 다르다.
- 단원 주제는 6절의 단원 이름이다. 단원 1 은 '선생님의 하루'. 한 수업의 장면은 하나(단원 1 은 우리 마을 사람들 · 선생님의 아침 · 부엌 …, 단원 2~5 는 6절 표의 장면)이고, 제목은 그 수업의 문장들이 모두 들어가는 장면으로 짓는다. 단원 안에서 제목 · 장면이 겹치지 않게 한다. 다른 단원과 겹치지 않게 장면을 고르는 자리도 가른다: 단원 2 는 동아리 · 교실 · 도서관 · 간식, 단원 3 은 공원 · 운동장 · 캠프장 · 얼음판, 단원 4 는 분실물 상자 · 이사 · 시장 · 집, 단원 5 는 요일 시간표 · 계절 · 날씨 · 텃밭(제안).
- (단원 1) 사람은 그 수업의 새 단어(사람 낱말)와 My teacher 가 중심이다. 배정 4 부터는 새 단어가 사람 낱말이 아니므로 앞 수업의 사람 낱말을 다시 쓴다.
- 같은 번호의 읽기 · 회화 수업과도 장소를 다르게 한다. 단원 1 에서 다른 영역이 쓴 장소: 읽기 1 집의 하루 · 2 농장 · 3 집(숙제) · 4 호숫가, 회화 1 공원 · 2 동물원 · 3 바닷가. 단원 2~5 는 호출이 다른 영역의 장소를 넘기면 그것을 피한다.
- 직업 낱말을 그 직업의 일에만 묶지 않는다. 화가가 그림을 그리고 운전사가 버스를 모는 문장만 있으면 듣지 않고도 답을 고른다. 질문 이야기에서는 누가 해도 이상하지 않은 일(먹기 · 읽기 · 걷기)을 준다.
- 직업과 성별을 묶지 않는다. 두 문장을 잇는 질문의 He 와 She 는 직업마다 정해 두지 않고 섞는다. 한국어 줄에서 직업 낱말을 '그 남자 · 그 여자'로 받지 않는다.
- 이름은 읽기 · 쓰기와 겹치지 않게 되도록 쓰지 않는다. 꼭 필요하면 따라 말하기에만 Dan · Tess 를 쓴다. Tori 와 회화 선생님 이름, `{NAME}` 은 쓰지 않는다.
- 이야기끼리 사실이 부딪히지 않게 한다. 같은 사람이 두 곳에 산다거나 같은 때 두 곳에 있다고 하지 않는다.

## 11. 수업 종류별 내용

한 수업에 문장 틀 하나를 지킨다(C170 (8)). 단원 2~5 의 수업마다 더하는 것은 6절 표에 있다. 단원 1 은 틀이 모두 '누가 + 하는 일 + 무엇 · 어디'이고, 수업마다 하는 일 말의 갈래와 뒤에 오는 말을 넓힌다. 단원 1 수업 표(제안. 배정 1 만 표본으로 확인했다. 예는 따라 말하기 · 이야기 문장이고, 질문 꼴은 5절을 따른다):

| 수업 | 새 단어 | 하는 일 말 | 예 |
|---|---|---|---|
| 배정 1 | singer · dancer · driver · artist | s 만 붙는 말 | The driver reads a map. |
| 배정 2 | scientist · writer · pilot · person | es 가 붙는 말을 더함(washes · watches · goes) | The pilot washes the car. |
| 배정 3 | kid · parent · adult · team | has 를 더함 | The kid has a red bag. |
| 배정 4 | club · kitchen · skin · morning | 앞의 말 전부, 어디 · 언제를 넓힘 | The parent cooks in the kitchen. |
| 배정 5 | afternoon · evening · night · time | ies 로 바뀌는 말을 더함(studies) | The writer studies at night. |
| 배정 6 | hour · minute · o'clock · breakfast | 앞의 말 전부 | The artist sleeps for an hour. |
| 배정 7 | dinner · homework · wake · arrive | 앞의 말 전부 | The pilot arrives at the farm. |
| 배정 8 | early · late | 앞의 말 전부 | The team arrives at school early. |
| 다지기 | 없음 | 앞 수업의 갈래 하나씩 | 다섯을 합쳐 단원 단어가 모두 다시 나온다(경고 `relation-not-reused`) |
| 보강 | 없음 | 몰아 다룰 단어의 갈래 | 넷을 합쳐 단원 단어마다 `seed.remedial_coverage.4-6` 번 이상 |

- (단원 1) homework 는 does 와 붙여 쓰기 쉽다. does 는 단원 2 요소라 `The kid does homework.` 를 쓰지 않는다. `The kid brings homework to school.` 처럼 쓴다.
- (단원 1) `for an hour` 의 for 는 '~ 동안'이다. 7절 뜻에 없고 따라 말하기 · 듣기에는 한국어 뜻이 없다. 배정 6 은 본보기 하나의 `ko` 에 '한 시간 동안'이 보이게 한 뒤에 쓴다.
- (단원 1 ~ 4) o'clock 은 at 없이 쓴다(`It is seven o'clock.`). `at seven o'clock` 은 단원 5 요소다.
- team 은 한 사람이 아니지만 하나로 보아 -s 를 붙인다. '한 사람이라'는 설명과 부딪히므로 team 을 질문의 답에 쓸 때 `whyKo` 는 '팀 하나라 opens 를 넣어 한 문장으로 말해요' 꼴로 쓴다.
- **다지기 · 보강의 몫(모든 단원, 제안).** 단원 단어를 배정표 차례로 여섯씩 다섯 묶음으로 나누어 다지기 9 ~ 13 이 한 묶음씩 맡는다. 보강 n 은 배정 2n-1 과 2n 의 새 단어를 맡아 낱말마다 두 번 이상 쓴다(질문의 답 · 듣기 · 따라 말하기 · 짝 어디든. 두 번이 다른 문장). 맡은 낱말이 질문하지 않는 단어뿐이면 질문은 다른 배운 낱말로 만들고 맡은 낱말은 따라 말하기와 듣기에 넣는다.
- 다지기의 `todayKo` 는 새로 배우는 말투가 아니라 '다시 해 봐요' 뜻으로, 보강은 '천천히 다시 해 봐요' 뜻으로 쓴다. 보강의 문장은 5 ~ 6낱말로 짧게 한다(제안).
- 뒤 배정 수업의 단원 단어는 어디에도 쓰지 않는다(경고 `relation-early-use`).
- `unitWords` 에는 본문에 나온 단원 단어를 빠짐없이 적는다(오류 `unit-words` · 경고 `unit-words-unlisted`).

## 12. 출력 규격(Zod `SpeakingLessonSchema` 와 1:1)

모르는 키는 거부된다. 파일 겉: `{ "area": "speaking", "level": 4, "unit": <단원>, "lessons": [ … ] }`. 들여쓰기는 한 칸이다.

| 필드 | 꼴 |
|---|---|
| `kind` · `lessonNo` · `variant` · `revision` · `correction` · `generation` · `title` · `newWords` · `unitWords` | 4 · 6 · 11절. `generation` 은 `{ "method": "generated", "model", "effort", "briefHash", "agentHash", "createdOn", "retries"? }` |
| `preview` | `[{ "word", "meaningKo", "example": "" }]` |
| `teach` | `goals` · `shiftKo { before, after }` · `todayKo` · `todayEn` · `models[]` · `together[]` · `recap` |
| `teach.models[]` | `{ "storyEn", "questionEn", "wordAnswerEn"?, "en", "ko", "chips": [{ "text", "role", "from"? }], "lineKo" }` |
| `teach.together[]` | `{ "type": "question", "storyEn", "en", "ko", "filled", "slot": "do", "choices", "answerNo", "modelAnswer", "accepted", "lineKo", "rightKo", "wrongKo" }` |
| `content.repeat` | `{ "words": [], "sentences", "goal", "chunks", "spares": { "words": [], "sentences" } }` |
| `content.listening[]` | `{ "kind": "text", "script", "prompt", "askRole", "options", "answerNo", "goal", "whyKo", "retryHighlight", "spare" }`. `spare` 에는 goal · retryHighlight 가 없다 |
| `content.questions[]` | `{ "storyEn", "en", "ko", "accepted", "goal", "whyKo", "spare" }`. `spare` 는 `{ "storyEn", "en", "ko", "modelAnswer", "accepted", "whyKo" }` |

### 예시(단원 1 배정 1 · 변형 1, `generation` 은 뺐다)

이 수업의 문장 · 제목 · 장면을 다른 수업에 옮기지 않는다.

```json
{
 "kind": "assigned",
 "lessonNo": 1,
 "variant": 1,
 "revision": 1,
 "correction": 0,
 "title": "우리 마을 사람들",
 "newWords": [
  "singer",
  "dancer",
  "driver",
  "artist"
 ],
 "unitWords": [
  "singer",
  "dancer",
  "driver",
  "artist"
 ],
 "preview": [
  {
   "word": "singer",
   "meaningKo": "가수",
   "example": ""
  },
  {
   "word": "dancer",
   "meaningKo": "춤추는 사람",
   "example": ""
  },
  {
   "word": "driver",
   "meaningKo": "운전사",
   "example": ""
  },
  {
   "word": "artist",
   "meaningKo": "화가",
   "example": ""
  }
 ],
 "teach": {
  "goals": [
   "speak-4-1-3",
   "speak-4-1-2",
   "speak-4-1-1"
  ],
  "shiftKo": {
   "before": "누가 하는지 묻는 질문에 'The singer.'처럼 누가만 말하고, 뒤에 하는 일(plays)을 붙여 말하지 못한다",
   "after": "이야기를 듣고 그 일을 한 사람을 찾아 'The singer plays the guitar.'처럼 한 문장으로 스스로 답한다"
  },
  "todayKo": "오늘은 누가 하는지 듣고 한 문장으로 답해요.",
  "todayEn": "The singer plays the guitar.",
  "models": [
   {
    "storyEn": "The singer plays the guitar. Mom and Dad play the piano.",
    "questionEn": "Who plays the guitar?",
    "wordAnswerEn": "The singer.",
    "en": "The singer plays the guitar.",
    "ko": "가수가 기타를 쳐.",
    "chips": [
     {
      "text": "The singer",
      "role": "who"
     },
     {
      "text": "plays",
      "role": "do"
     },
     {
      "text": "the guitar",
      "role": "what"
     }
    ],
    "lineKo": "사람만 말하지 말고 한 문장으로 답해요."
   },
   {
    "storyEn": "The singer plays the guitar. Mom and Dad play the piano.",
    "questionEn": "Who plays the piano?",
    "en": "Mom and Dad play the piano.",
    "ko": "엄마랑 아빠가 피아노를 쳐.",
    "chips": [
     {
      "text": "Mom and Dad",
      "role": "who",
      "from": "Who"
     },
     {
      "text": "play",
      "role": "do",
      "from": "plays"
     },
     {
      "text": "the piano",
      "role": "what",
      "from": "the piano"
     }
    ],
    "lineKo": "한 사람이면 plays, 여러 사람이면 play 라고 해요."
   }
  ],
  "together": [
   {
    "type": "question",
    "storyEn": "The artist draws a cat. The boys draw a dog.",
    "en": "Who draws a dog?",
    "ko": "누가 개를 그려?",
    "filled": "The boys ___ a dog.",
    "slot": "do",
    "choices": [
     "draws",
     "draw"
    ],
    "answerNo": 2,
    "modelAnswer": "The boys draw a dog.",
    "accepted": [
     "The boys draw a dog.",
     "Boys draw a dog.",
     "The boys draw the dog."
    ],
    "lineKo": "빈 자리를 고르고, 문장을 다 말해 봐요.",
    "rightKo": "맞아요! 여러 사람이라 draw 예요.",
    "wrongKo": "The boys 는 여러 사람이라 draw 예요."
   }
  ],
  "recap": {
   "frameEn": "The singer plays the guitar.",
   "chips": [
    {
     "text": "The singer",
     "role": "who"
    },
    {
     "text": "plays",
     "role": "do"
    },
    {
     "text": "the guitar",
     "role": "what"
    }
   ],
   "closeKo": "이제 누가 하는지 듣고 한 문장으로 답할 수 있어요.",
   "closeKoPracticed": "오늘은 누가 하는지 한 문장으로 답하기를 배우고 연습했어요."
  }
 },
 "content": {
  "repeat": {
   "words": [],
   "sentences": [
    "The singer sings a song.",
    "The driver stops the school bus.",
    "The dancer dances with my teacher.",
    "The artist paints the big white wall."
   ],
   "goal": "speak-4-1-1",
   "chunks": [
    "The singer sings / a song.",
    "The driver stops / the school bus.",
    "The dancer dances / with my teacher.",
    "The artist paints / the big white wall."
   ],
   "spares": {
    "words": [],
    "sentences": [
     "The dancer climbs a tree.",
     "The artist closes the big window.",
     "The singer talks with my mom.",
     "The driver moves the long green table."
    ]
   }
  },
  "listening": [
   {
    "kind": "text",
    "script": "The artist brings paper. The singer brings water. The driver brings chairs.",
    "prompt": "___ brings water.",
    "askRole": "who",
    "options": [
     "The artist",
     "The singer",
     "The driver",
     "The dancer"
    ],
    "answerNo": 2,
    "goal": "speak-4-1-2",
    "whyKo": "brings water 앞에 The singer 가 들렸어요.",
    "retryHighlight": "The singer brings water.",
    "spare": {
     "kind": "text",
     "script": "The driver holds a cat. The dancer holds a puppy. The artist holds a rabbit.",
     "prompt": "___ holds a rabbit.",
     "askRole": "who",
     "options": [
      "The driver",
      "The dancer",
      "The singer",
      "The artist"
     ],
     "answerNo": 4,
     "whyKo": "holds a rabbit 앞에 The artist 가 들렸어요."
    }
   },
   {
    "kind": "text",
    "script": "The driver finds a key. My friends find a ball. The dancer finds a ring.",
    "prompt": "The dancer finds ___.",
    "askRole": "what",
    "options": [
     "a key",
     "a ball",
     "a ring",
     "a book"
    ],
    "answerNo": 3,
    "goal": "speak-4-1-2",
    "whyKo": "The dancer 다음에 finds a ring 이 들렸어요.",
    "retryHighlight": "The dancer finds a ring.",
    "spare": {
     "kind": "text",
     "script": "My teacher learns baseball. The boys learn soccer. The singer learns tennis.",
     "prompt": "My teacher learns ___.",
     "askRole": "what",
     "options": [
      "baseball",
      "soccer",
      "tennis",
      "badminton"
     ],
     "answerNo": 1,
     "whyKo": "My teacher 다음에 learns baseball 이 들렸어요."
    }
   },
   {
    "kind": "text",
    "script": "The driver lives in a small town. The artist lives in a big city.",
    "prompt": "The driver lives ___.",
    "askRole": "where",
    "options": [
     "in a small town",
     "in a big city",
     "on a farm",
     "near the lake"
    ],
    "answerNo": 1,
    "goal": "speak-4-1-2",
    "whyKo": "The driver 다음에 lives in a small town 이 들렸어요.",
    "retryHighlight": "The driver lives in a small town.",
    "spare": {
     "kind": "text",
     "script": "The girls sleep in the tent. The singer sleeps on the bus.",
     "prompt": "The singer sleeps ___.",
     "askRole": "where",
     "options": [
      "in the tent",
      "in the house",
      "on the bus",
      "on the train"
     ],
     "answerNo": 3,
     "whyKo": "The singer 다음에 sleeps on the bus 가 들렸어요."
    }
   }
  ],
  "questions": [
   {
    "storyEn": "The driver reads a map. My teacher reads a book.",
    "en": "Who reads a map?",
    "ko": "누가 지도를 봐?",
    "accepted": [
     "The driver reads a map.",
     "A driver reads a map.",
     "The driver reads the map."
    ],
    "goal": "speak-4-1-3",
    "whyKo": "지도를 보는 사람은 driver 예요. 한 문장으로 말해요.",
    "spare": {
     "storyEn": "The singer makes a card. The artist makes a kite.",
     "en": "Who makes a kite?",
     "ko": "누가 연을 만들어?",
     "modelAnswer": "The artist makes a kite.",
     "accepted": [
      "The artist makes a kite.",
      "An artist makes a kite.",
      "The artist makes the kite."
     ],
     "whyKo": "연을 만드는 사람은 artist 예요. 한 문장으로 말해요."
    }
   },
   {
    "storyEn": "The driver eats an apple. The artist eats a banana.",
    "en": "Who eats a banana?",
    "ko": "누가 바나나를 먹어?",
    "accepted": [
     "The artist eats a banana.",
     "An artist eats a banana.",
     "The artist eats the banana."
    ],
    "goal": "speak-4-1-3",
    "whyKo": "바나나는 artist 가 먹어요. eats 를 넣어 한 문장으로 말해요.",
    "spare": {
     "storyEn": "The dancer rides a bike. The driver rides a horse.",
     "en": "Who rides a bike?",
     "ko": "누가 자전거를 타?",
     "modelAnswer": "The dancer rides a bike.",
     "accepted": [
      "The dancer rides a bike.",
      "A dancer rides a bike.",
      "The dancer rides the bike."
     ],
     "whyKo": "자전거는 dancer 가 타요. rides 를 넣어 한 문장으로 말해요."
    }
   },
   {
    "storyEn": "The driver opens the door. My friends open the window.",
    "en": "Who opens the window?",
    "ko": "누가 창문을 열어?",
    "accepted": [
     "My friends open the window.",
     "The friends open the window.",
     "Your friends open the window."
    ],
    "goal": "speak-4-1-3",
    "whyKo": "창문은 friends 가 열어요. 여러 사람이라 open 을 넣어 한 문장으로 말해요.",
    "spare": {
     "storyEn": "The girls swim in the lake. The driver swims in the sea.",
     "en": "Who swims in the lake?",
     "ko": "누가 호수에서 수영해?",
     "modelAnswer": "The girls swim in the lake.",
     "accepted": [
      "The girls swim in the lake.",
      "Girls swim in the lake.",
      "The girls swim in a lake."
     ],
     "whyKo": "호수에는 girls 가 있어요. 여러 사람이라 swim 을 넣어 한 문장으로 말해요."
    }
   },
   {
    "storyEn": "The dancer drinks orange juice. My teacher drinks milk.",
    "en": "Who drinks orange juice?",
    "ko": "누가 오렌지주스를 마셔?",
    "accepted": [
     "The dancer drinks orange juice.",
     "A dancer drinks orange juice.",
     "The dancer drinks the orange juice."
    ],
    "goal": "speak-4-1-3",
    "whyKo": "오렌지주스는 dancer 가 마셔요. drinks 를 넣어 한 문장으로 말해요.",
    "spare": {
     "storyEn": "The singer gets a ball. My teacher gets a card.",
     "en": "Who gets a card?",
     "ko": "누가 카드를 받아?",
     "modelAnswer": "My teacher gets a card.",
     "accepted": [
      "My teacher gets a card.",
      "The teacher gets a card.",
      "Your teacher gets a card."
     ],
     "whyKo": "카드는 teacher 가 받아요. gets 를 넣어 한 문장으로 말해요."
    }
   },
   {
    "storyEn": "The dancer walks home. The singer walks to the park.",
    "en": "Who walks to the park?",
    "ko": "누가 공원에 걸어가?",
    "accepted": [
     "The singer walks to the park.",
     "A singer walks to the park.",
     "The singer walks to a park."
    ],
    "goal": "speak-4-1-3",
    "whyKo": "공원에 가는 사람은 singer 예요. 한 문장으로 말해요.",
    "spare": {
     "storyEn": "The driver runs to the bank. The dancer runs to the shop.",
     "en": "Who runs to the bank?",
     "ko": "누가 은행에 뛰어가?",
     "modelAnswer": "The driver runs to the bank.",
     "accepted": [
      "The driver runs to the bank.",
      "A driver runs to the bank.",
      "The driver runs to a bank."
     ],
     "whyKo": "은행에 가는 사람은 driver 예요. 한 문장으로 말해요."
    }
   }
  ]
 }
}
```

## 13. 금지 목록

- 폭력 · 무서운 장면 · 개인 정보 묻기 · 연락처 꼴 · 상표 · 실제 인물 · 종교 · 정치. 낱말 예: kill · gun · bomb · weapon · beer · wine · drunk · cigarette · drugs · stupid · idiot · dumb.
- 아이의 가족이 하는 일을 묻거나 단정하지 않는다. 직업은 이야기 속 사람에게만 붙인다.
- 문법 용어(`lists/grammar-terms.json`, 검증기 `grammar-term`): 주어 · 동사 · 목적어 · 형용사 · 부사 · 명사 · 대명사 · 관사 · 전치사 · 조동사 · be동사 · 단수 · 복수 · 인칭 · 시제 · 현재형 · 과거형 · 진행형 · 의문문 · 부정문 · 명령문 · 품사 · 일반동사 · 동사원형 · 현재진행 · 과거진행 · 현재완료 · 현재시제 · 과거시제 · 빈도부사 · 비교급 · 최상급 · 소유격 · 목적격 · 주격 · 동명사 · 부정사 · 현재분사 · 과거분사 · 관계대명사 · 관계부사 · 접속사 · 의문사 · 수동태 · 감탄문 · 평서문 · 어순 · 보어 · 수식어 · 타동사 · 자동사 · 규칙동사 · 불규칙 · 정관사 · 부정관사 · 미래시제 · 미래형 · 능동태 · 청유문 · 부가의문문 · 간접의문문 · 감탄사 · 가산명사 · 지시대명사 · 소유대명사 · 관계절 · 주절 · 종속절
- cut 과 cheese 를 한 문장에 쓰지 않는다(cut the cheese 는 속어로 읽힌다).
- 단원 2 는 사람을 싫어한다는 말(hate), 단원 3 은 지는 팀 · 혼자 있는 사람을 놀리는 장면, 단원 4 는 훔치거나 몰래 보는 장면, 단원 5 는 재해 장면을 쓰지 않는다.
- 설계 숫자('오늘 네 개 배워요')와 통과 기준을 아이가 보는 글에 쓰지 않는다.
- `{NAME}` · 실제 아이 이름 · 선생님 이름 · 이름 부르는 말.

## 14. 스스로 확인과 검증 명령

먼저 질문 · 듣기 꼴을 확인한다. 단원마다 질문 다섯의 섞기가 6절과 같은지도 본다. 검증기가 보지 않는 것들이다. `문제 0` 이 나와야 한다.

```sh
python3 - <뿌리>/lessons/speaking/4/<단원>.json <<'PY'
import json, re, sys
bad = []
NAMES = r"\b(Momo|Tori|Ben|Meg|Dan|Tess|Max|Ted|Gus|Mom|Dad)\b"
DAY = r"\b(on (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|today|tomorrow)$"
# 질문에 둘 수 있는 새 단어(6절)
ASKED = {1: "", 2: "love feel forget remember teach start finish", 3: "win lose touch together alone return work try",
         4: "use wear keep build send show tell", 5: "Monday Tuesday Wednesday Thursday Friday Saturday Sunday today tomorrow grow change"}
words = lambda s: re.findall(r"[A-Za-z']+", s)
sents = lambda s: [x.strip() for x in re.findall(r"[^.?!]+[.?!]", s)]
s_of = lambda v: "has" if v == "have" else v + "es" if re.search(r"(ch|sh|x|ss|o)$", v) else v[:-1] + "ies" if re.search(r"[^aeiou]y$", v) else v + "s"
data = json.load(open(sys.argv[1])); unit = data["unit"]
for l in data["lessons"]:
    at = f'{l["kind"]} {l["lessonNo"]} 변형 {l["variant"]}'
    say = lambda m: bad.append(f"{at}: {m}")
    c, t = l["content"], l["teach"]
    if any(p["example"] for p in l["preview"]): say("미리보기 예문이 비어 있지 않다")
    if t["goals"] != [f"speak-4-{unit}-{n}" for n in (3, 2, 1)]: say("teach.goals 가 이 단원의 목표 셋이 아니다")
    if [x["type"] for x in t["together"]] != ["question"] or len(t["together"][0].get("choices", [])) != 2: say("같이 해 보기는 보기 둘에서 고르는 문항 하나다"); continue
    no, first = l["lessonNo"], l["kind"] == "assigned"
    late = not first or no >= (3 if unit == 2 else 4)
    # 돌려주는 값: (꼴, 답이 한 사람 · 여럿, 두 문장을 잇는가, 답이 든 이야기 문장 차례)
    def question(q, where):
        story, acc, ask = sents(q["storyEn"]), q["accepted"], words(q["en"])
        if len(story) != 2: say(f"{where} 이야기가 두 문장이 아니다"); return None
        if len({a.lower() for a in acc}) < 3: say(f"{where} accepted 가 셋보다 적다"); return None
        if len(words(acc[0])) < 5: say(f"{where} 답이 5낱말보다 짧다")
        if any(re.search(NAMES, a) for a in acc): say(f"{where} 답에 이름이 있다")
        for text in (q["en"], acc[0]):
            hit = re.search(r"\b(to|for|by|writes?|knows?|hears?|wears?|flowers?|tails?|o'clock|at (one|two|three|four|five|six|seven|eight|nine|ten))\b" if unit > 1 else r"\b(writes?|knows?)\b", text)
            if hit: say(f"{where} 5절 '앱 판정을 지나는 답'이 막은 말이 있다({hit[0]})")
        hit = [w for w in l["newWords"] if w not in ASKED[unit].split() and re.search(rf"\b{re.escape(w)}(e?s)?\b", q["en"], re.I)]
        if hit: say(f"{where} 질문에 새 단어가 먼저 나온다({hit})")
        body = lambda a: a.rstrip(".")
        if ask[0] in ("What", "Where"):
            aux, who, verb = ask[1], " ".join(ask[2:-1]), ask[-1]
            if unit < {"do": 1, "does": 2, "is": 3, "are": 3}.get(aux, 9): say(f"{where} 이 단원에 없는 질문 꼴이다({q['en']})"); return None
            if aux in ("is", "are") and (not verb.endswith("ing") or verb == "doing") or verb == "do": say(f"{where} 하는 일 말로 끝나는 질문이 아니다"); return None
            if not who.startswith("the "): say(f"{where} 누가가 the + 사람 낱말이 아니다")
            many = aux in ("do", "are")
            does = {"do": verb, "does": s_of(verb), "is": "is " + verb, "are": "are " + verb}[aux]
            head = [f"{p} {does} " for p in (("They",) if many else ("He", "She"))]
            if not any(acc[0].startswith(h) for h in head): say(f"{where} accepted 첫 값이 '{head[-1]}~' 꼴이 아니다"); return None
            rest = acc[0].split(does + " ", 1)[1]
            full = f"T{who[1:]} {does} {rest}"
            if full not in acc: say(f"{where} accepted 에 사람 낱말로 시작하는 문장이 없다({full})")
            linked = acc[0] == story[1]
            if not linked and full not in story: say(f"{where} 이야기에 답 문장이 없다"); return None
            if linked and not story[0].startswith(f"T{who[1:]} "): say(f"{where} 앞 문장의 사람이 질문의 사람과 다르다"); return None
            return (f"{ask[0]} {aux}" if aux in ("do", "does") else f"{ask[0]} ing", "many" if many else "one", linked, 1 if linked else story.index(full))
        if ask[0] != "Who": say(f"{where} 질문이 Who · What · Where 로 시작하지 않는다"); return None
        told = body(acc[0])
        if unit >= 4:
            tail_q = re.sub(r"\bmy\b", "your", q["en"].rstrip("?"))
        else: tail_q = q["en"].rstrip("?")
        if ask[1] == "doesn't":
            form, verbs = "Who doesn't", {"doesn't " + ask[2]: "one", "don't " + ask[2]: "many"}; tail = tail_q.split(ask[2] + " ", 1)[-1]
        elif ask[1] == "is" and len(ask) > 2 and ask[2].endswith("ing"):
            form, verbs = "Who ing", {"is " + ask[2]: "one", "are " + ask[2]: "many"}; tail = tail_q.split(ask[2] + " ", 1)[-1]
        else:
            form, verbs, tail = "Who", {}, tail_q.split(" ", 2)[2]
            told_head = told[: -len(tail) - 1] if told.endswith(" " + tail) else ""
            v = told_head.split(" ")[-1]
            if v == ask[1]: verbs[v] = "one"
            elif s_of(v) == ask[1]: verbs[v] = "many"
        if unit < {"Who doesn't": 2, "Who ing": 3}.get(form, 1): say(f"{where} 이 단원에 없는 질문 꼴이다({q['en']})"); return None
        if not told.endswith(" " + tail): say(f"{where} 답의 뒷부분이 질문과 다르다"); return None
        got = next(((v, n) for v, n in verbs.items() if told[: -len(tail) - 1].endswith(" " + v)), None)
        if not got: say(f"{where} 답의 하는 일 말이 질문과 맞지 않는다"); return None
        verb, many = got
        who = told[: -len(tail) - len(verb) - 2]
        back = lambda s: re.sub(r"\byour\b", "my", s) if " my " in q["en"] else s
        src = back(acc[0]); linked = src not in story
        if linked and not (story[0].startswith(who + " ") and story[1] in [back(f"{p} {verb} {tail}.") for p in ("He", "She", "They")]):
            say(f"{where} accepted 첫 값이 이야기의 문장도, 두 문장을 이은 문장도 아니다"); return None
        if unit > 1 and who.endswith("writer"): say(f"{where} Who 의 답이 writer 다")
        if where.endswith("짝") and (unit > 1 or late) and many == "one" and re.search(r"[td]$", who) and verb.startswith("s"): say(f"{where} {who} 뒤에 s 로 시작하는 말({verb})이 온다(5절)")
        if form == "Who ing" and many == "one" and not any("'s " in a for a in acc): say(f"{where} accepted 에 줄인 꼴(The kid's riding ~)이 없다")
        if form == "Who" and unit == 4 and " my " in q["en"]: form = "Who my"
        if form == "Who" and unit == 5 and re.search(DAY, tail): form = "Who day"
        return (form, many, linked, 1 if linked else story.index(src))
    solo, pair = [], []
    for i, q in enumerate(c["questions"], 1):
        if "modelAnswer" in q: say(f"질문 {i} 혼자 질문에 modelAnswer 가 있다")
        if q["spare"].get("modelAnswer") != q["spare"]["accepted"][0]: say(f"질문 {i} 짝 modelAnswer 가 accepted 첫 값과 다르다")
        solo.append(question(q, f"질문 {i}")); pair.append(question(q["spare"], f"질문 {i} 짝"))
        if solo[-1] and pair[-1] and solo[-1][:3] != pair[-1][:3]: say(f"질문 {i} 와 짝의 꼴이 다르다({solo[-1][:3]} · {pair[-1][:3]})")
        for x, where in ((q, f"질문 {i}"), (q["spare"], f"질문 {i} 짝")):
            if "한 문장으로 말해요" not in x["whyKo"]: say(f"{where} whyKo 에 '한 문장으로 말해요'가 없다")
    good = [x for x in solo if x]
    if len(good) == 5:
        n = lambda *f, **k: sum(x[0] in f and (k.get("many") is None or x[1] == k["many"]) and (k.get("linked") is None or x[2] == k["linked"]) for x in good)
        do, does, ing = ("What do", "Where do"), ("What does", "Where does"), ("What ing", "Where ing")
        want = {1: [("여럿인 답", sum(x[1] == "many" for x in good), 2 if late else 1), ("What do · Where do", n(*do), 2 if late else 0), ("이은 Who", n("Who", linked=True), 0 if first and no == 1 else 1)],
                2: [("What does · Where does", n(*does), 2), ("What do · Where do", n(*do), 1 if late else 2), ("Who doesn't", n("Who doesn't"), 1 if late else 0), ("이은 Who", n("Who", linked=True), 1), ("doesn't 로 시작하는 이은 이야기", n(*does, linked=True), 1 if late else 0)],
                3: [("이은 Who is ~ing", n("Who ing", many="one", linked=True), 1), ("여럿이 답인 Who is ~ing", n("Who ing", many="many", linked=False), 1), ("한 사람 What · Where is ~ing", n(*ing, many="one"), 2), ("여럿 What · Where are ~ing", n(*ing, many="many"), 1)],
                4: [("이은 Who ~ my", n("Who my", linked=True), 1), ("잇지 않은 Who ~ my", n("Who my", linked=False), 1), ("What does · What is ~ing", n(*does, *ing, many="one"), 1), ("What do · Where do", n(*do), 2)],
                5: [("이은 Who ~ 요일", n("Who day", many="one", linked=True), 1), ("여럿이 답인 Who ~ 요일", n("Who day", many="many", linked=False), 1), ("What does · Where does", n(*does), 2), ("What do · Where do", n(*do), 1)]}[unit]
        for name, have, need in want:
            if have != need: say(f"{name} 질문이 {have}개다(6절 · 5절은 {need}개)")
        if unit == 2 and late and n("Who doesn't") == 1 and n("Who doesn't", many="one" if no % 2 else "many") != 1: say("Who doesn't 의 답이 한 사람(홀수 번호) · 여럿(짝수 번호) 규칙과 다르다")
        if sum(x[3] == 0 for x in good) not in (2, 3): say("정답이 첫 문장인 이야기가 둘이나 셋이 아니다")
    t0 = t["together"][0]
    right = t0["choices"][t0["answerNo"] - 1]
    if re.search(rf"\b{re.escape(right)}\b", t0["en"], re.I): say("같이 해 보기의 바른 보기가 질문에 그대로 있다")
    def asked_verb(en):
        w = words(en)
        if w[0] != "Who": return w[-1]
        return w[2] if w[1] == "doesn't" or (w[1] == "is" and len(w) > 2 and w[2].endswith("ing")) else w[1]
    asked = [asked_verb(q["en"]) for x in c["questions"] for q in (x, x["spare"])]
    if unit == 1 and (l["kind"], l["lessonNo"]) == ("assigned", 3):
        if asked.count("has") != 4: say("has 를 묻는 질문이 둘과 그 짝 둘이 아니다")
        asked = [v for v in asked if v != "has"]
    if len(set(asked)) != len(asked): say("같은 하는 일 말을 두 질문에 썼다")
    if sorted(x["askRole"] for x in c["listening"]) != ["what", "where", "who"]: say("듣기 이름표가 who · what · where 하나씩이 아니다")
    if len({x["answerNo"] for x in c["listening"]}) != 3: say("듣기 정답 자리가 겹친다")
    for i, x in enumerate(c["listening"], 1):
        for y, where in ((x, f"듣기 {i}"), (x["spare"], f"듣기 {i} 짝")):
            hit = [n for n, o in enumerate(y["options"], 1) if y["prompt"].replace("___", o) in sents(y["script"])]
            if hit != [y["answerNo"]]: say(f"{where} 대본과 맞는 보기가 {hit}")
            if not any(o in y["script"] for n, o in enumerate(y["options"], 1) if n != y["answerNo"]): say(f"{where} 대본에서 온 오답이 없다")
print("\n".join(bad)); print("문제", len(bad))
PY
```

둘째로 질문마다 앱 판정을 돌린다. AI 를 부르지 않고 앱의 판정 함수만 쓴다. 맞는 답(허용 답, 앞뒤에 um 이 붙은 답, s 가 빠지거나 is · are 가 빠진 답)이 '다시'로 나오거나, 틀린 답(이야기의 다른 문장, 사람이나 물건만 말한 답)이 맞음으로 나오면 그 줄을 찍는다. `어긋남 0` 이 나와야 한다. 나오면 이야기나 질문을 5절 '앱 판정을 지나는 답'에 맞게 바꾼다.

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"  # 기본 Node 가 24 가 아니면 tsx 와 pnpm 이 실행되지 않는다
T=$(mktemp -d)/judge.mts; cat > $T <<'TS'
import { readFileSync } from "node:fs";
const at = process.cwd(), read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const { judgeSpeakingQuestion } = await import(`${at}/src/core/speaking/judge.ts`);
const { meaningWordsFor } = await import(`${at}/src/core/speaking/meaning.ts`);
const vocab = read("seed/vocab.json").vocab, homophones = read("seed/lists/homophones.json").groups;
const pass = read("seed/settings.json").settings.find((x: any) => x.key === "speaking.answer_match_pass").value;
const low = (s: string) => s.toLowerCase().replace(/[.?!]/g, "").trim();
const plus = (v: string) => v === "have" ? "has" : /(ch|sh|x|ss|o)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`;
let n = 0, bad = 0;
for (const l of read(process.argv[2]!).lessons) l.content.questions.forEach((q: any, i: number) => {
  for (const [x, where] of [[q, `질문 ${i + 1}`], [q.spare, `질문 ${i + 1} 짝`]] as const) {
    const words = meaningWordsFor([x.en, x.storyEn, ...x.accepted], vocab, homophones), first = low(x.accepted[0]), ask = low(x.en).split(" ");
    const judge = (heard: string, ai?: string) => judgeSpeakingQuestion({ en: x.en, storyEn: x.storyEn, accepted: x.accepted }, heard, { pass, homophones, words }, ai as never).final;
    const good = new Set<string>([...x.accepted.map(low), `um ${first}`, `${first} um`]);
    const verb = ask[0] === "who" ? "" : ask.at(-1)!;
    if (ask[1] === "does") good.add(first.replace(` ${plus(verb)} `, ` ${verb} `));
    if (/ (is|are) \w+ing /.test(first)) good.add(first.replace(/ (is|are) /, " "));
    if (ask[1] === "doesn't") good.add(first.includes("doesn't") ? first.replace("doesn't", "don't") : first.replace("don't", "doesn't"));
    const wrong = new Set<string>(x.storyEn.match(/[^.?!]+[.?!]/g).map(low).filter((s: string) => !good.has(s) && !(s.includes(" my ") && good.has(s.replace(" my ", " your ")))));
    wrong.add(ask[0] === "who" ? first.split(" ").slice(0, 2).join(" ") : first.split(/ (?:is|are) \w+ing /).at(-1) === first ? first.split(" ").slice(2).join(" ") : first.split(/ (?:is|are) \w+ing /).at(-1)!);
    for (const h of good) { n++; if (judge(h) !== "correct") { bad++; console.log(`${l.kind} ${l.lessonNo} 변형 ${l.variant} ${where} 맞는 답이 다시: ${h}${judge(h, "correct") === "correct" ? " (AI 가 살릴 수 있음)" : ""}`); } }
    for (const h of wrong) { n++; if (judge(h, "correct") === "correct") { bad++; console.log(`${l.kind} ${l.lessonNo} 변형 ${l.variant} ${where} 틀린 답이 맞음: ${h}`); } }
  }
});
console.log("판정", n, "어긋남", bad);
TS
node_modules/.bin/tsx --tsconfig tsconfig.json $T <뿌리>/lessons/speaking/4/<단원>.json
```

그다음 눈으로 확인한다.

1. 이야기만 듣고 답이 하나로 정해진다. 직업 이름만 보고 답을 짐작할 수 없다.
2. 관사만 다른 허용 답이 자연스러운 영어다.
3. 모든 `whyKo` 가 사실과 맞고, 사람만 말한 답(`The artist.`)에도 왜 다시인지 알려 준다. '한 사람 · 여러 사람' 설명이 그 문장의 누가와 맞는다.
4. 영어 글이 7절 낱말과 8절 꼴 안이다. 단원 1 ~ 3 에는 his · her · 's 가 없다(단원 3 의 줄인 꼴 `The driver's reading ~` 은 `accepted` 에만).
5. 이야기 사이에 부딪히는 사실이 없고 13절에 걸리는 말이 없다. 제목이 그 수업의 장면과 맞는다.
6. 단원 1 배정 4 부터와 단원 2~5: 질문하지 않는 새 단어가 따라 말하기나 듣기에 나온다. 이야기의 두 사람 · 두 물건이 새 단어로 갈린다.
7. 단원 2~5: 6절 자기 단원의 '조심할 것'을 한 줄씩 읽으며 본다. 오답 보기를 넣은 문장이 이야기와 맞지 않는지, 질문의 말을 그대로 옮기면 맞는 문항이 없는지 본다.

검증 명령(호출이 다른 명령을 주면 그것을 쓴다):

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"
pnpm -s seed:validate --root <뿌리> --areas speaking --json | python3 -c 'import json,sys; d=json.load(sys.stdin); f="lessons/speaking/4/<단원>.json"; xs=[x for x in d["errors"]+d["warnings"] if x.get("file")==f]; print(d["summary"]); [print(x["rule"], x.get("cell",""), x.get("path",""), x["message"]) for x in xs]'
```

- `goal` 오류가 '단원에 goals 가 없다'이면 수업이 아니라 단원 규격의 일이다(0절). 고치지 말고 보고한다.
- 그 밖의 오류는 그 칸만 고치고 다시 검증한다. 고친 칸의 `generation.retries` 에 회차를 적는다. `seed.max_retries` 회까지다.
- 만들지 않은 수업은 빈 칸(`empty`)으로 세고 오류가 아니다.

## 15. 근거 한 줄

말하기 4단계는 2022 개정 영어과 초등 5~6학년군 [6영02-01] · [6영02-07](정본 3.3 과 `docs/research/2026-10-16-seed-reference-basis.md` 가 말하기 4단계에 이은 번호. 원문 대조는 하지 않았다)과 CEFR A1 구어 산출 '사람과 장소에 대해 단순하고 대개 따로 떨어진 구를 말한다'에 기댄다. 그래서 다른 사람이 하는 일을 한 문장으로 말하게 하고, 재료는 질문 바로 앞의 이야기로 주어 기억이 아니라 응답을 잰다(C175 (3)).

단원 2~5 의 학습 요소는 정본 3.6 의 4단계 차례 그대로이고 근거 번호는 위와 같다. 단원 2 는 CEFR A1 '좋아하는 것과 하는 일을 묻고 단순하게 답한다', 단원 3 은 A1 '사람이 하는 일을 단순한 문장으로 말한다', 단원 4 는 A1 '자기와 다른 사람의 물건에 대해 묻고 답한다', 단원 5 는 A1 '다음 주 · 금요일 · 세 시 같은 말로 때를 나타낸다'에 기댄다(서술자는 기억에 기댄 것이라 원문 대조가 필요하다).

## 16. 보고 꼴

마지막 답장에 이 차례로 쓴다.

```
상태: DONE | DONE_WITH_CONCERNS | BLOCKED
모델 ID: <자기 모델 ID> · effort: <호출 값>
파일: <뿌리>/lessons/speaking/4/<단원>.json · 수업 <n> · <바이트>
첫 검증: 칸 <n> · 오류 칸 <n> · 규칙별 <rule n, …> · 경고 <n>
고침: <회차마다 고친 칸 · 남은 오류>
꼴 확인: 14절 확인 명령 문제 <n> · 앱 판정 어긋남 <n>
하는 일 말: 수업마다 쓴 갈래(단원 1 은 11절 표와 같음 · 다름)
질문 꼴: 새 단어마다 쓴 꼴(단원 1 은 배정 4 부터 가 · 나 · 다, 단원 2~5 는 6절 표의 자리 · 질문하지 않음)과 나온 자리
근거가 약한 곳 · 브리프로 풀리지 않은 것: …
```

## 17. 제안 모음(정본에 없는 값)

| 절 | 제안 | 까닭 |
|---|---|---|
| 5 | 배정 1 ~ 3 의 질문은 `Who + 하는 일-s ~?` 하나 | does 가 단원 2 요소이고 새 단어(사람 낱말)가 답이 된다. C254 가 회화 4단계에서 고른 길 |
| 5 | 배정 4 부터 `Who` 셋 · `What do · Where do + 여럿` 둘, 새 단어는 질문에 넣지 않음 | 내용 검토 P-1. 질문이 새 단어를 먼저 말하면 스스로 꺼내 말할 자리가 없다. 하나로는 곳 · 물건 낱말이 둘인 수업(배정 4 · 6 · 7 · 8)을 덮지 못해 둘로 했다. What · Where 의문문과 Do + 여럿은 3단계에서 열렸다 |
| 5 | 때 낱말을 사람 · 물건 앞에 붙여 답으로 함(the night nurse · the early bus) | When 의문문이 6단계라 때를 바로 물을 수 없다. `Who walks in the evening?` 은 질문이 새 단어를 먼저 말한다 |
| 5 | skin · hour · minute · wake · arrive 는 질문하지 않음 | 답이 4낱말로 짧아지거나 질문에 먼저 나온다 |
| 5 | 배정 2 부터 두 문장을 잇는 질문 하나 | 내용 검토 P-2. 답이 늘 이야기 문장 그대로면 3단계보다 문장을 바꿔 말하는 일이 쉽다 |
| 5 | 한 사람 넷 · 여럿 하나(배정 4 부터 셋 · 둘) | 3단계 '아니요 셋 · 예 하나'의 구실. 질문의 말을 그대로 베낀 답을 막는다 |
| 5 | 답 5낱말 이상 · 꾸밈말은 질문에도 | 끝소리 인식 오류와 들은 대로 덧붙인 말 때문에 맞는 답이 '다시'가 되는 일을 줄인다 |
| 5 | 혼자 질문에 accepted 를 셋 이상 둠 | 단계 규격의 `acceptedMin` 은 0 이지만, 비면 짝 · 되짚기 · 근거가 끊긴다 |
| 5 | 본보기 둘이 같은 이야기에서 plays ↔ play 를 견줌 | 정본 4~8 말하기 '질문 · 답 틀 본보기'를 이 단원의 배울 곳에 맞춘 것 |
| 5 | 같이 해 보기는 빈 자리 고르기 → 온 문장 말하기, 바른 보기는 질문에 없음 | 정본 표는 '빈 자리 말하기'다. 말하기에서는 -s 가 판정되지 않아, 눈여겨보게 하는 고르기를 앞에 붙였다. 질문의 낱말을 옮기면 맞는 문항은 연습이 되지 않는다(내용 검토 S-2) |
| 5 | 듣기 대본 두세 문장, who 보기는 모두 한 사람 | 3단계보다 한 걸음 길게, -s 로 답을 골라내지 못하게 |
| 6 | 단원 목표 셋 | 3단계 단원 1 목표의 꼴을 잇고 내용 검토의 고침(G-1 · G-3 · G-4)을 넣었다 |
| 5 | '앱 판정을 지나는 답'의 쓰지 않는 꼴과 `accepted` 차례 | 앱의 판정 함수에 맞는 답 · 틀린 답을 넣어, 맞는 답이 AI 와 관계없이 다시가 되는 꼴을 뺐다(C274) |
| 5 | 짝의 `Who` 답에 parent stops 같은 이음을 두지 않음 | 새 수업 검토 S-6(추정). 끝 s 하나가 빠지면 여럿으로 들린다. iPad 로는 확인하지 않았다 |
| 6 | 같이 해 보기 · 본보기의 꼴을 수업 번호로 나눔 | 새 수업 검토 S-1 · S-5. 혼자 질문에 나오는 꼴은 먼저 보이고, 가르친 것은 반드시 묻는다 |
| 6 | 단원 2~5 목표 셋씩 | 단원 1 목표의 꼴을 잇는다. 앱이 가리지 못하는 것(-s · my 와 your)은 목표에 적지 않는다 |
| 6 | 단원 2~5 질문 다섯의 섞기 표 | 다섯이 다 같은 꼴이면 질문의 말만 바꿔 넣어도 맞는다. 한 사람 셋 · 여럿 둘을 바탕으로 그 단원의 새 요소가 답에 나오게 했다 |
| 6 | 단원 2 에서 `Does ~?` 를 질문으로 쓰지 않음 | 예 · 아니요 질문은 맞는 답 하나가 늘 다시가 된다. 학습 요소는 따라 말하기 · 듣기의 `Does ~?` 와 `What does ~?` · `Who doesn't ~?` 로 덮는다 |
| 6 | 하는 일 말 · alone · together · 요일은 새 단어라도 질문에 둠 | 질문에 넣지 않으면 물을 길이 없다. 하는 일 말은 답에서 꼴이나 자리가 바뀌고, 나머지는 두 사람을 가르는 말이다 |
| 6 | 단원 4 물건은 새 단어를 `'s` 덩어리에만, `Who ~ my` 의 물건은 앞 단원 낱말 | 질문이 새 단어를 먼저 말하지 않게 |
| 6 | 단원 5 에서 시각을 질문으로 묻지 않음 | When · What time 이 뒤 단계이고, 숫자로 적힌 시각을 앱이 같은 말로 보지 못한다 |
| 6 | 수업마다의 장면(변형 1 / 2) · 단원마다 장면의 자리(10절) | 생성자 여럿이 나란히 만들 때 장면이 겹치지 않게 |
| 7 | 낱말을 1~3단계 + 배정된 단원 단어로 좁힘 | 미리보기 없이 새 말을 만나지 않게 |
| 10 | 답에 이름 없음, 직업과 하는 일 · 성별을 묶지 않음 | 이름 인식 오류, 듣지 않고 짐작하는 답, 고정된 직업 생각을 피한다 |
| 11 | 다지기는 여섯 낱말씩, 보강 n 은 배정 2n-1 · 2n 의 새 단어 | 단원 단어가 다지기에 모두 다시 나오고 보강에 두 번 이상 나오게 나눔 |
| 11 | 단원 1 수업 표(s → es → has → ies) | 소리와 글자가 쉬운 것부터. 배정 1 만 표본으로 확인했다 |
