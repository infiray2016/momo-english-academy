# 생성 브리프 — 말하기 4단계(`speaking-4`)

이 파일은 말하기 4단계 묶음의 프롬프트 판이다(정본 6.3). 시드 생성자(`seed-generator`)는 이 파일과 호출이 넘긴 값만 보고 수업을 만든다. 다른 문서 · 코드 · 시드 파일은 읽지 않는다. 4단계도 가르치는 수업이다(수업마다 `teach` 칸, 여섯 자리 C184). 바탕은 `seed/prompts/speaking-3.md` 이고 4단계에서 달라지는 것을 0절 표에 모았다. 정본에 없는 값은 '(제안)'으로 적고 17절에 모았다. 이 파일을 고치면 프롬프트 판이 바뀐다.

## 0. 판 정보

| 칸 | 값 |
|---|---|
| 영역 · 단계 | `speaking` · 4 · CEFR A1 · 구간 `4-6` |
| 만든 날 · 만든 이 | 2026-12-23 · 학습 설계자(4단계 세 영역 표본). 같은 날 내용 검토의 고침을 넣음('왜' 글 · 같이 해 보기 · 단원 목표 · 배정 4부터의 질문 꼴) |
| 옮긴 곳 | `seed/level-specs.json` · `unit-specs.json` · `settings.json` · `vocab.json` · `lists/forms.json` · `lists/grammar-terms.json` · `src/core/seed/schema/lesson.ts` · `check-lesson.ts` · `check-teach.ts` · `src/core/speaking/judge.ts` · `meaning.ts` · `src/core/ai/calls/speaking.ts` · `src/components/session/speaking.tsx` · 정본 3.2 · 3.3 · 3.6 · 6.3 · 6.4 · 13절 C39 · C64 · C124 · C170 · C174 · C175 · C177 · C182 · C184 · C254 |
| 이 판으로 만드는 것 | 단원 1 '선생님의 하루'에서 호출이 넘긴 '만들 수업 목록'의 수업만. 첫 수업은 배정 1 · 변형 1 이고 12절 예시가 그 수업이다. 단원 2~5 는 단원 1 표본을 요청자가 본 뒤 다음 판으로 만든다 |
| 먼저 있어야 하는 것 | 단원 규격의 단원 1 목표 셋(6절, 넣었다). 4단계는 목표가 반드시 있어야 하는 단계(`seed.goals_required_levels`)라 목표가 없으면 `teach` 가 있는 수업마다 검증기 `goal` 오류가 난다 |

3단계와 달라지는 것 한눈에:

| 무엇 | 3단계 | 4단계 |
|---|---|---|
| 따라 말하기 | 낱말 5 + 문장 6(4~6낱말) | 문장 4(5~7낱말). 낱말 따라 말하기 없음 |
| 듣기 | 대본 두 문장 | 대본 두세 문장. 같은 하는 일 말에 **누가만 다른** 문장이 이어진다 |
| 질문 | 4개, `Do Dan and Tess ~?` | 5개, `Who + 하는 일(-s) ~?`. 배정 4 부터는 둘을 `What do · Where do + 여럿 ~?` 로 묻는다(5절) |
| 답 | `No, they eat pizza.` · `Yes, they ~.` | `The driver reads a map.` 누가를 찾고 하는 일 말까지 붙인 한 문장 |
| 답이 똑같은 꼴이 되지 않게 | 아니요 셋 · 예 하나 | **한 사람 넷(-s) · 여럿 하나(s 없음)**. 배정 4 부터는 한 사람 셋 · 여럿 둘 |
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

1. 6절에서 단원의 단어 · 배정표 · 목표를, 11절에서 그 수업에 쓰는 하는 일 말의 갈래를 찾는다.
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

**가르치는 것.** 이야기를 듣고 '누가' 그 일을 하는지 찾아, 질문의 하는 일 말을 이어 한 문장으로 답한다. 한 사람이면 plays, 여러 사람이면 play 다. 3단계까지는 하는 일 말이 바뀌지 않았고, 4단계에서 처음 누가에 따라 바뀐다. 배정 4 부터는 무엇 · 어디를 묻는 질문에도 같은 틀로 답한다('배정 4부터의 질문 꼴').

| 자리 | 칸 | 수 · 꼴 |
|---|---|---|
| 0 머리 | `teach.goals` · `teach.shiftKo` | goals 는 `["speak-4-1-3", "speak-4-1-2", "speak-4-1-1"]`(첫 값이 되짚기가 재는 질문 목표). shiftKo 는 before · after 한 줄씩 |
| 1 오늘 배울 것 | `teach.todayKo` · `teach.todayEn` | 배울 답하는 법 한 줄 · 답의 틀 문장 하나 |
| 2 새 단어 | `preview` | `newWords` 와 같은 낱말. `example` 은 빈 글 `""` |
| 2 본보기 | `teach.models[]` | 둘. **같은 이야기에서 질문만 둘**: 첫째는 한 사람(낱말 답 `wordAnswerEn` 과 문장 답을 견줌), 둘째는 두 사람(하는 일 말에서 s 가 빠짐). 둘째의 칩에만 `from`(질문 쪽 덩어리)을 두어 `Who` 자리에 사람이 들어가고 `plays` 가 `play` 로 바뀌는 모습을 보인다. 첫째에도 두면 가로 화면에서 칸이 넘친다. 배정 4 부터의 둘째 본보기는 '배정 4부터의 질문 꼴'을 따른다 |
| 3 같이 해 보기 | `teach.together[]` | 하나. `slot` · `filled`(빈칸 하나) · `choices` 둘(차례는 수업마다 섞는다) · `answerNo`. 고른 뒤 온 문장을 말한다. `modelAnswer` · `accepted` 셋. 아래 '같이 해 보기 꼴' |
| 4 따라 말하기 | `content.repeat` | `words: []` · `sentences` 4(5~7낱말) · `goal: "speak-4-1-1"` · `chunks`('/' 하나, 이으면 원문) · `spares { words: [], sentences: 4 }` |
| 4 듣기 | `content.listening[]` | 3. 아래 '듣기 꼴' |
| 4 질문 | `content.questions[]` | 5. 아래 '질문 꼴' |
| 5 짝 | 문항마다 `spare` | 같은 꼴의 다른 예. 질문 짝에는 `modelAnswer` 를 둔다 |
| 6 되짚기 | `teach.recap` | `frameEn` · `chips`(from 없이) · `closeKo` · `closeKoPracticed` |

### 같이 해 보기 꼴

바른 보기가 질문에 그대로 보이면 안 된다. `Who draws a cat?` 에 draws 를 고르는 문항은 질문의 낱말을 옮기기만 해도 맞아서 아이가 생각할 일이 없다. 그래서 수업마다 아래 꼴을 쓴다. 한 사람이 답인 문항과 여럿이 답인 문항을 번갈아 쓴다.

| 수업 | 답 | `slot` | 예 |
|---|---|---|---|
| 배정 1 · 3 | 여럿 | `do` | 'The artist draws a cat. The boys draw a dog.' → `Who draws a dog?` → `The boys ___ a dog.` 보기 draws · draw |
| 배정 2 | 한 사람 | `who` | 'The pilot washes the car. The writers wash the dog.' → `Who washes the car?` → `___ washes the car.` 보기 The pilot · The writers |
| 배정 4 ~ 8 · 다지기 · 보강 | 여럿 | `what` · `where` | 'The kids like the book club. The parents like the music club.' → `What do the kids like?` → `They like ___.` 보기 the book club · the music club |

하는 일 말을 고르게 하는 까닭: 말하기에서는 -s 를 빠뜨려도 앱도 AI 도 틀림으로 잡지 않는다. 음성 인식이 낱말 끝 소리를 자주 놓치기 때문이다(말하기 평가 지시문이 끝소리 하나 차이를 근거로 쓰지 못하게 한다). 그래서 아이가 -s 를 눈여겨보게 하는 자리를 고르기로 둔다(배정 1 ~ 3). 이야기 글이 화면에 남아 있어 보고 고를 수 있으므로, 이것은 연습이지 -s 를 안다는 확인이 아니다.

### 질문 꼴

- `en` 은 `Who + 하는 일(-s) + 무엇 · 어디?` 다(배정 1 ~ 3 은 다섯 모두, 배정 4 부터는 셋. 나머지 둘은 아래 '배정 4부터의 질문 꼴'). does 가 단원 2 요소라 `What does the driver read?` 를 쓰지 않는다(C254 의 회화 4단계 단원 1과 같은 길). `Do the driver and the singer ~?` 같은 예 · 아니요 물음은 'No, they ~' 도 맞는 답이 되어 답이 하나로 정해지지 않으므로 쓰지 않는다.
- `storyEn` 은 두 문장이다. **하는 일 말이 같고 누가와 무엇(어디)이 다른** 두 문장으로 쓴다. 정답 문장이 첫째일 때와 둘째일 때를 섞는다(다섯 가운데 둘이나 셋). 하는 일 말만 듣고는 답을 고를 수 없어야 한다.
- **그 수업의 새 단어는 질문에 넣지 않는다.** 질문이 먼저 말하면 아이는 그 낱말을 따라 하기만 한다. 이야기에는 나와도 된다(이야기는 과제의 재료다).
- 답은 이야기의 한 문장 그대로다. 다만 배정 2 부터는 다섯 가운데 하나를 **두 문장을 이어야 답이 되는 `Who` 질문**으로 한다. 첫 문장에 사람을, 둘째 문장에 He · She · They 를 둔다. 예: 'The driver comes to school. He opens the window.' → `Who opens the window?` → `The driver opens the window.` 이 질문의 `accepted` 첫 값은 사람 낱말을 넣은 온 문장이다. `He opens the window.` 라고 답하면 앱이 '다시'로 두므로 `whyKo` 는 'He 는 앞 문장의 driver 예요. driver 를 넣어 한 문장으로 말해요.' 꼴로 쓴다. 그 이야기에는 사람을 하나만 둔다. He 와 She 를 수업마다 섞는다(10절).
- 배정 1 ~ 3 은 다섯 가운데 넷이 한 사람(-s), 하나가 여러 사람(s 없음)이다. 다섯이 다 같은 꼴이면 질문의 Who 만 바꿔 넣어도 맞기 때문이다. 여럿인 질문의 자리는 수업마다 바꾼다. 질문 짝은 제 질문과 같은 꼴(Who · What do · Where do, 한 사람 · 여럿, 이은 질문)로 맞춘다.
- 답은 **5낱말 이상**이다. 4낱말이면 끝소리 하나만 인식이 어긋나도 일치율 문턱에 걸린다.
- 이야기에 질문에 없는 꾸밈말을 넣지 않는다(`The driver reads a big map.` 이라고 들려주고 `Who reads a map?` 이라 묻지 않는다). 이야기의 답 문장이 `accepted` 첫 값이라 big 도 답의 일부가 되고, 질문대로 big 없이 답한 아이가 '다시'를 듣는다. 아이가 이야기와 어긋나지 않는 꾸밈말을 스스로 더한 답은 앱이 맞음으로 보고, 이야기의 꾸밈말을 다른 것으로 바꾸거나 다른 사람 · 물건의 것을 옮겨 온 답은 '다시'로 본다. 꾸밈말을 쓰려면 질문에도 똑같이 넣는다(`Who drinks orange juice?`). 두 사람이나 두 물건을 가르는 말(the **night** nurse · the **book** club)은 답의 일부라 써도 된다.
- 답의 누가는 사람 낱말(`The driver` · `My teacher`)이나 여럿 낱말(`My friends` · `The girls` · `The boys`)이다. 이름은 쓰지 않는다. 앱이 누가 낱말이 있어야 맞음으로 보는데, 이름은 음성 인식이 자주 틀린다. Mom and Dad 는 본보기 · 같이 해 보기에서만 쓴다.
- 무엇 · 어디를 it · there 로 받은 답은 앱이 '다시'로 본다. 사람을 맞게 말해도 짧은 답(`The driver.`)은 '다시'이고 아이는 `whyKo` 와 바른 답을 듣는다. 가장 흔한 틀린 답이 이 짧은 답이다. 그래서 `whyKo` 는 늘 누구인지와 '한 문장으로 말해요'를 함께 말한다. 여럿이 답이면 '여러 사람이라 open 을 넣어'를 더한다. '한 사람이라 eats 예요' 같은 -s 설명만으로 끝내지 않는다. 사람을 맞게 말한 아이가 왜 다시인지 알 수 없다.
- `accepted` 는 셋 이상, 서로 다른 꼴: 첫째는 이야기의 답 문장, 둘째 · 셋째는 관사나 소유 낱말만 다른 꼴(`A driver reads a map.` · `The driver reads the map.` · 여럿은 `Your friends ~`). `What do · Where do` 질문의 차례는 '배정 4부터의 질문 꼴'을 따른다. s 가 빠진 문장은 넣지 않는다. **accepted 를 비우지 않는다.** 비우면 앱이 판정 근거를 저장하지 못해 짝도 되짚기도 나오지 않는다.
- `acceptedMeaning` 은 두지 않는다. 뜻은 맞지만 목표 꼴이 아닌 답(짧은 답)은 의미 검사를 지나지 못해 넣어도 쓰이지 않는다.
- `ko` 는 반말 뜻이다(`누가 지도를 봐?`).

### 배정 4부터의 질문 꼴(새 단어가 답에 나오게)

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

- `script` 는 두세 문장이다. 하는 일 말은 같고 누가와 무엇 · 어디가 다르다. 어디를 묻는 문항은 문장이 길어 두 문장으로 쓴다.
- `prompt` 는 대본의 한 문장에서 한 덩어리를 `___` 로 바꾼 것이고 `askRole` 은 그 덩어리의 자리다. 세 문항이 who · what · where 하나씩이다.
- `options` 는 넷이다. 대본의 다른 문장에서 온 말을 오답에 꼭 넣고, 나머지는 대본에 없는 같은 갈래의 말이다. who 문항의 보기는 모두 한 사람이다(여럿이 섞이면 -s 만 보고 고를 수 있다).
- 정답 자리는 세 문항이 서로 다르다.
- 배정 4 부터는 무엇 · 어디 문항의 답에도 그 수업의 새 단어를 넣는다. 질문하지 않는 새 단어(위 표)는 듣기나 따라 말하기에 반드시 나온다.
- `whyKo` 는 어디를 들으면 되는지 말한다: who 는 'brings water 앞에 The singer 가 들렸어요.', what · where 는 'The dancer 다음에 finds a ring 이 들렸어요.'
- `retryHighlight` 는 대본 속 답 문장 그대로다.

### 겹치지 않게

혼자 문항과 짝의 글은 본보기 · 같이 해 보기의 글과 같지 않다(검증 오류 `teach-differ`). 혼자 질문 다섯 · 그 짝 다섯 · 같이 해 보기 · 본보기의 하는 일 말은 모두 다르게 고른다(제안).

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

### 단원 2~5(참고, 이 판으로 만들지 않는다)

| 단원 | 주제 | 학습 요소 | 배정 차례(4개씩) |
|---|---|---|---|
| 2 | 좋아해요 싫어해요 | do · does 의문문 · 부정문 | love, think, feel, hear / worry, forget, remember, afraid / sure, true, right, wrong / same, favorite, free, art / science, difficult, English, Korean / easy, story, page, word / line, teach, speak, math / start, finish |
| 3 | 공원의 사람들 | 현재진행 | hobby, sport, race, win / lose, party, touch, camp / ice, dream, point, special / tail, interesting, tape, together / again, already, alone, almost / also, just, only, too / well, enough, away, return / work, try |
| 4 | 분실물 상자 | 소유격(my · your · 's) | camera, album, mail, photo / video, comic, movie, newspaper / news, letter, internet, use / thing, lot, present, bread / butter, meat, vegetable, body / heart, wear, keep, apartment / building, build, send, call / show, tell |
| 5 | 요일별 계획 | 시각 · 요일(at · on) | Monday, Tuesday, Wednesday, Thursday / Friday, Saturday, Sunday, week / weekend, today, tomorrow, day / next, soon, class, spring / summer, fall, winter, autumn / weather, sunny, rainy, cloudy / windy, snowy, warm, leaf / grow, change |

## 7. 단계 어휘 범위

수업의 영어 글은 아래 넷만 쓴다(제안. 검증기의 범위는 4단계 전부라 더 넓다. 아직 배우지 않은 낱말이 미리보기 없이 나오지 않게 좁혔다).

1. 1~3단계 낱말(아래 목록, 활용형 포함).
2. 4단계 기능어 가운데 about · every · everyone · so. (제안) his · her · our · their · its 는 단원 4(소유격)부터, after · before 는 이 단원에서 쓰지 않는다.
3. 이 단원 단어 가운데 이번 수업까지 배정된 것. 다지기 · 보강은 서른 개 전부다.
4. 이름은 10절.

흔하지만 쓰지 않는 낱말(괄호는 vocab 단계나 단원): drive(6) · always · often · sometimes · but · them · us(5) · because · some(6) · then · stage(7) · work · teach · speak · start · finish · class · today · day · wear · use · show · tell(4단계 다른 단원) · kid · people(배정된 뒤에만). drunk 는 금지어다.

**1~3단계 기능어 58개**: `a` 하나의(셀 수 있는 낱말 앞) · `an` 하나의(모음 소리 앞) · `and` 그리고, ~와 · `be` ~이다, ~에 있다 · `bye` 잘 가, 안녕 · `do` 하다(질문 · 부정을 만듦) · `goodbye` 안녕(헤어질 때 인사) · `hello` 안녕(만날 때 인사) · `hi` 안녕 · `how` 어떻게, 얼마나 · `I` 나는 · `in` ~ 안에 · `it` 그것 · `many` 많은 · `me` 나를, 나에게 · `my` 나의 · `no` 아니, 없는 · `not` 아니다, ~ 않다 · `oh` 오, 아 · `okay` 좋아, 괜찮은 · `on` ~ 위에 · `please` ~해 주세요, 부디 · `that` 저것, 저 · `the` 그(정해진 것 앞) · `this` 이것, 이 · `to` ~에, ~까지 · `up` 위로 · `what` 무엇 · `wow` 와 · `yes` 응, 네 · `you` 너, 너를 · `your` 너의 · `all` 모든, 모두 · `at` ~에(서), ~을(보다) · `can` ~할 수 있다 · `down` 아래로 · `for` ~을 위해, ~을 위한 · `from` ~에서, ~로부터 · `he` 그는 · `of` ~의 · `or` 또는 · `out` 밖으로, 밖에 · `she` 그녀는 · `with` ~와 함께, ~로 · `behind` ~ 뒤에 · `between` ~ 사이에 · `in front of` ~ 앞에 · `near` ~ 가까이에 · `next to` ~ 옆에 · `off` 떨어져, 벗어 · `there` 거기에, (There is) ~이 있다 · `these` 이것들, 이 · `they` 그들은, 그것들은 · `those` 저것들, 저 · `under` ~ 아래에 · `we` 우리는 · `where` 어디에 · `who` 누구

**1단계 내용어 151개**: `ant` [ants] · `apple` [apples] · `arm` [arms] · `bag` [bags] · `ball` [balls] · `banana` [bananas] · `bank` [banks] · `bath` [baths] · `bear` [bears] · `bed` [beds] · `bell` [bells] · `big` [bigger, biggest] · `bike` [bikes] · `bird` [birds] · `black` [blacks] · `blue` [blues] · `book` [books] · `box` [boxes] · `brush` [brushes, brushed, brushing] · `bus` [buses] · `cake` [cakes] · `candy` [candies] · `cap` [caps] · `car` [cars] · `cat` [cats] · `chair` [chairs] · `cheese` [cheeses] · `chicken` [chickens] · `clock` [clocks] · `color` [colors] · `cookie` [cookies] · `cow` [cows] · `cup` [cups] · `cute` [cuter, cutest] · `desk` [desks] · `dish` [dishes] · `dog` [dogs] · `doll` [dolls] · `door` [doors] · `drum` [drums] · `duck` [ducks] · `ear` [ears] · `egg` [eggs] · `eight` · `elephant` [elephants] · `eye` [eyes] · `face` [faces] · `fan` [fans] · `fish` · `five` · `flower` [flowers] · `fork` [forks] · `four` · `fox` [foxes] · `frog` [frogs] · `game` [games] · `grape` [grapes] · `green` [greens] · `guitar` [guitars] · `hand` [hands] · `hat` [hats] · `home` [homes] · `horse` [horses] · `hot` [hotter, hottest] · `insect` [insects] · `jacket` [jackets] · `jam` [jams] · `juice` · `key` [keys] · `king` [kings] · `kite` [kites] · `lake` [lakes] · `lamp` [lamps] · `leg` [legs] · `like` [likes, liked, liking] · `lion` [lions] · `little` · `long` [longer, longest] · `lunch` · `map` [maps] · `milk` · `monkey` [monkeys] · `mouth` [mouths] · `name` [names] · `neck` [necks] · `nice` [nicer, nicest] · `nine` · `nose` [noses] · `nurse` [nurses] · `octopus` [octopuses] · `old` [older, oldest] · `one` · `orange` [oranges] · `pen` [pens] · `pencil` [pencils] · `piano` [pianos] · `pig` [pigs] · `pink` [pinks] · `pizza` [pizzas] · `plane` [planes] · `pot` [pots] · `puppy` [puppies] · `queen` [queens] · `rabbit` [rabbits] · `red` [reds] · `rice` · `ring` [rings, rang, rung, ringing] · `robot` [robots] · `rock` [rocks] · `rose` [roses] · `sand` · `seven` · `sheep` · `shell` [shells] · `ship` [ships] · `shirt` [shirts] · `shoe` [shoes] · `shop` [shops, shopped, shopping] · `short` [shorter, shortest] · `six` · `small` [smaller, smallest] · `smile` [smiles, smiled, smiling] · `snack` [snacks] · `snake` [snakes] · `sock` [socks] · `song` [songs] · `star` [stars] · `sun` [suns] · `swing` [swings, swung, swinging] · `tall` [taller, tallest] · `ten` · `tent` [tents] · `thank` [thanks, thanked, thanking] · `thick` [thicker, thickest] · `thin` [thinner, thinnest] · `three` · `tiger` [tigers] · `tooth` [teeth] · `top` [tops] · `toy` [toys] · `tree` [trees] · `truck` [trucks] · `two` · `umbrella` [umbrellas] · `violin` [violins] · `white` [whites] · `window` [windows] · `wing` [wings] · `yellow` [yellows] · `yo-yo` [yo-yos] · `zebra` [zebras]

**2단계 내용어 125개**: `angry` [angrier, angriest] · `animal` [animals] · `aunt` [aunts] · `baby` [babies] · `bad` [worse, worst] · `badminton` · `baseball` · `basketball` · `beautiful` · `boy` [boys] · `brother` [brothers] · `busy` [busier, busiest] · `catch` [catches, caught, catching] · `chocolate` [chocolates] · `climb` [climbs, climbed, climbing] · `coat` [coats] · `cold` [colder, coldest] · `computer` [computers] · `cook` [cooks, cooked, cooking] · `cool` [cooler, coolest] · `corn` · `cousin` [cousins] · `dad` [dads] · `dance` [dances, danced, dancing] · `doctor` [doctors] · `dolphin` [dolphins] · `draw` [draws, drew, drawn, drawing] · `dress` [dresses] · `family` [families] · `farmer` [farmers] · `fast` [faster, fastest] · `father` [fathers] · `fine` · `finger` [fingers] · `fly` [flies, flew, flown, flying] · `food` [foods] · `foot` [feet] · `friend` [friends] · `fruit` [fruits] · `fun` · `funny` [funnier, funniest] · `gift` [gifts] · `giraffe` [giraffes] · `girl` [girls] · `glad` · `glasses` · `goat` [goats] · `good` [better, best] · `grandfather` [grandfathers] · `grandmother` [grandmothers] · `great` [greater, greatest] · `hair` [hairs] · `hamburger` [hamburgers] · `happy` [happier, happiest] · `have` [has, had, having] · `head` [heads] · `help` [helps, helped, helping] · `here` · `house` [houses] · `hungry` [hungrier, hungriest] · `ice cream` [ice creams] · `jeans` · `jump` [jumps, jumped, jumping] · `kick` [kicks, kicked, kicking] · `kind` [kinder, kindest] · `knee` [knees] · `know` [knows, knew, known, knowing] · `man` [men] · `mom` [moms] · `mother` [mothers] · `music` · `need` [needs, needed, needing] · `new` [newer, newest] · `now` · `pants` · `penguin` [penguins] · `pet` [pets] · `phone` [phones] · `play` [plays, played, playing] · `police` · `potato` [potatoes] · `pretty` [prettier, prettiest] · `read` [reads, reading] · `ready` · `really` · `ride` [rides, rode, ridden, riding] · `room` [rooms] · `run` [runs, ran, running] · `sad` [sadder, saddest] · `sandwich` [sandwiches] · `scarf` [scarves] · `shoulder` [shoulders] · `sick` [sicker, sickest] · `sing` [sings, sang, sung, singing] · `sister` [sisters] · `skate` [skates, skated, skating] · `ski` [skis, skied, skiing] · `skirt` [skirts] · `sleepy` [sleepier, sleepiest] · `slow` [slower, slowest] · `smart` [smarter, smartest] · `soccer` · `sorry` · `strawberry` [strawberries] · `strong` [stronger, strongest] · `student` [students] · `sweater` [sweaters] · `swim` [swims, swam, swum, swimming] · `table` [tables] · `teacher` [teachers] · `tennis` · `thirsty` [thirstier, thirstiest] · `throw` [throws, threw, thrown, throwing] · `tired` · `toe` [toes] · `turtle` [turtles] · `uncle` [uncles] · `very` · `walk` [walks, walked, walking] · `want` [wants, wanted, wanting] · `water` · `whale` [whales] · `woman` [women] · `write` [writes, wrote, written, writing] · `young` [younger, youngest]

**3단계 내용어 125개**: `age` [ages] · `air` · `airplane` [airplanes] · `answer` [answers, answered, answering] · `ask` [asks, asked, asking] · `back` [backs] · `balloon` [balloons] · `basket` [baskets] · `bathroom` [bathrooms] · `beach` [beaches] · `bedroom` [bedrooms] · `birthday` [birthdays] · `block` [blocks] · `bottle` [bottles] · `bottom` [bottoms] · `bridge` [bridges] · `bright` [brighter, brightest] · `bring` [brings, brought, bringing] · `card` [cards] · `carry` [carries, carried, carrying] · `child` [children] · `city` [cities] · `classroom` [classrooms] · `clean` [cleans, cleaned, cleaning, cleaner, cleanest] · `close` [closes, closed, closing] · `cloud` [clouds] · `come` [comes, came, coming] · `corner` [corners] · `crayon` [crayons] · `cut` [cuts, cutting] · `dark` [darker, darkest] · `drink` [drinks, drank, drunk, drinking] · `drop` [drops, dropped, dropping] · `eat` [eats, ate, eaten, eating] · `end` [ends] · `eraser` [erasers] · `far` [farther, farthest] · `farm` [farms] · `find` [finds, found, finding] · `fire` [fires] · `fix` [fixes, fixed, fixing] · `floor` [floors] · `forest` [forests] · `front` [fronts] · `garden` [gardens] · `get` [gets, got, gotten, getting] · `give` [gives, gave, given, giving] · `glue` [glues] · `go` [goes, went, gone, going] · `grass` [grasses] · `hard` [harder, hardest] · `high` [higher, highest] · `hold` [holds, held, holding] · `hospital` [hospitals] · `large` [larger, largest] · `learn` [learns, learned, learning] · `left` · `let` [lets, letting, let's] · `library` [libraries] · `listen` [listens, listened, listening] · `live` [lives, lived, living] · `living room` [living rooms] · `look` [looks, looked, looking] · `low` [lower, lowest] · `make` [makes, made, making] · `market` [markets] · `meet` [meets, met, meeting] · `middle` [middles] · `mountain` [mountains] · `move` [moves, moved, moving] · `notebook` [notebooks] · `number` [numbers] · `open` [opens, opened, opening] · `paint` [paints, painted, painting] · `paper` [papers] · `park` [parks] · `pick` [picks, picked, picking] · `picture` [pictures] · `playground` [playgrounds] · `pull` [pulls, pulled, pulling] · `push` [pushes, pushed, pushing] · `put` [puts, putting] · `puzzle` [puzzles] · `question` [questions] · `quick` [quicker, quickest] · `rain` [rains, rained, raining] · `restaurant` [restaurants] · `river` [rivers] · `road` [roads] · `round` [rounder, roundest] · `ruler` [rulers] · `safe` [safer, safest] · `say` [says, said, saying] · `school` [schools] · `scissors` · `sea` [seas] · `see` [sees, saw, seen, seeing] · `side` [sides] · `sit` [sits, sat, sitting] · `sky` [skies] · `sleep` [sleeps, slept, sleeping] · `snow` [snows, snowed, snowing] · `soft` [softer, softest] · `soup` [soups] · `squirrel` [squirrels] · `stand` [stands, stood, standing] · `stop` [stops, stopped, stopping] · `store` [stores] · `street` [streets] · `study` [studies, studied, studying] · `subway` [subways] · `take` [takes, took, taken, taking] · `talk` [talks, talked, talking] · `taxi` [taxis] · `textbook` [textbooks] · `town` [towns] · `train` [trains] · `turn` [turns, turned, turning] · `wait` [waits, waited, waiting] · `wall` [walls] · `wash` [washes, washed, washing] · `watch` [watches, watched, watching] · `way` [ways] · `wind` [winds] · `zoo` [zoos]

**4단계 단원 1 단어 30개**: `singer` [singers] · `dancer` [dancers] · `driver` [drivers] · `artist` [artists] · `scientist` [scientists] · `writer` [writers] · `pilot` [pilots] · `person` [people, persons] · `kid` [kids] · `parent` [parents] · `adult` [adults] · `team` [teams] · `club` [clubs] · `kitchen` [kitchens] · `skin` [skins] · `morning` [mornings] · `afternoon` [afternoons] · `evening` [evenings] · `night` [nights] · `time` [times] · `hour` [hours] · `minute` [minutes] · `o'clock` · `breakfast` · `dinner` · `homework` · `wake` [wakes, woke, woken, waking] · `arrive` [arrives, arrived, arriving] · `early` [earlier, earliest] · `late` [later, latest]

## 8. 학습 요소 범위와 문장 꼴(정본 3.6 · C64)

쓸 수 있는 요소는 1~3단계 전부와 이번 단원의 `3인칭 단수 -s` 다. 4단계 뒤 단원의 요소는 쓰지 않는다.

| 꼴 | 때 |
|---|---|
| 누가(한 사람) + 하는 일-s + 무엇 · 어디 | 이 단원 내내 |
| 누가(여럿) + 하는 일 + 무엇 · 어디 | 수업마다 견주는 짝으로 |
| `Who + 하는 일-s ~?` | 질문 |
| `What do · Where do + 여럿 + 하는 일?` | 배정 4 부터의 질문 둘(3단계에서 열린 꼴) |
| does · doesn't · don't | 단원 2 부터 |
| is · are + ~ing | 단원 3 부터 |
| my · your 밖의 소유 낱말, 's, isn't · aren't | 단원 4 부터 |
| at + 시각, on + 요일 | 단원 5 부터. `at night` · `in the morning` 은 쓸 수 있다 |

does · 현재진행 · be 부정 · 시각은 검증기가 형태 표로 잡는다. his · her 와 's 는 잡지 못하므로 스스로 지킨다.

**하는 일 말의 네 갈래**(어느 수업에서 무엇을 더하는지는 11절):

- s 만 붙는 말: like, climb, cook, dance, draw, help, jump, kick, know, need, play, read, ride, run, sing, skate, ski, swim, throw, walk, want, write, answer, ask, bring, clean, close, come, cut, drink, drop, eat, find, get, give, hold, learn, listen, live, look, make, meet, move, open, paint, pick, pull, put, say, see, sit, sleep, stand, stop, take, talk, turn, wait
- es 가 붙는 말: brushes, catches, fixes, pushes, washes, watches, goes
- y 가 ies 로 바뀌는 말: flies, carries, studies
- 꼴이 바뀌는 말: has

cook · drink · dance 는 사람이나 물건을 가리키는 말로도 쓰인다. 이 단원에서는 하는 일 말로만 쓴다.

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
- 단원 주제는 '선생님의 하루' 이다. 한 수업의 장면은 하나(우리 마을 사람들 · 선생님의 아침 · 부엌 …)이고, 제목은 그 수업의 문장들이 모두 들어가는 장면으로 짓는다. 단원 안에서 제목 · 장면이 겹치지 않게 한다.
- 사람은 그 수업의 새 단어(사람 낱말)와 My teacher 가 중심이다. 배정 4 부터는 새 단어가 사람 낱말이 아니므로 앞 수업의 사람 낱말을 다시 쓴다.
- 직업 낱말을 그 직업의 일에만 묶지 않는다. 화가가 그림을 그리고 운전사가 버스를 모는 문장만 있으면 듣지 않고도 답을 고른다. 질문 이야기에서는 누가 해도 이상하지 않은 일(먹기 · 읽기 · 걷기)을 준다.
- 직업과 성별을 묶지 않는다. 두 문장을 잇는 질문의 He 와 She 는 직업마다 정해 두지 않고 섞는다. 한국어 줄에서 직업 낱말을 '그 남자 · 그 여자'로 받지 않는다.
- 이름은 읽기 · 쓰기와 겹치지 않게 되도록 쓰지 않는다. 꼭 필요하면 따라 말하기에만 Dan · Tess 를 쓴다. Tori 와 회화 선생님 이름, `{NAME}` 은 쓰지 않는다.
- 이야기끼리 사실이 부딪히지 않게 한다. 같은 사람이 두 곳에 산다거나 같은 때 두 곳에 있다고 하지 않는다.

## 11. 수업 종류별 내용

한 수업에 문장 틀 하나를 지킨다(C170 (8)). 단원 1 은 틀이 모두 '누가 + 하는 일 + 무엇 · 어디'이고, 수업마다 하는 일 말의 갈래와 뒤에 오는 말을 넓힌다. 단원 1 수업 표(제안. 배정 1 만 표본으로 확인했다. 예는 따라 말하기 · 이야기 문장이고, 질문 꼴은 5절을 따른다):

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

- homework 는 does 와 붙여 쓰기 쉽다. does 는 단원 2 요소라 `The kid does homework.` 를 쓰지 않는다. `The kid brings homework to school.` 처럼 쓴다.
- o'clock 은 at 없이 쓴다(`It is seven o'clock.`). `at seven o'clock` 은 단원 5 요소다.
- team 은 한 사람이 아니지만 하나로 보아 -s 를 붙인다. '한 사람이라'는 설명과 부딪히므로 team 을 질문의 답에 쓸 때 `whyKo` 는 '팀 하나라 opens 를 넣어 한 문장으로 말해요' 꼴로 쓴다.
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
- 설계 숫자('오늘 네 개 배워요')와 통과 기준을 아이가 보는 글에 쓰지 않는다.
- `{NAME}` · 실제 아이 이름 · 선생님 이름 · 이름 부르는 말.

## 14. 스스로 확인과 검증 명령

먼저 질문 · 듣기 꼴을 확인한다. 검증기가 보지 않는 것들이다. `문제 0` 이 나와야 한다.

```sh
python3 - <뿌리>/lessons/speaking/4/<단원>.json <<'PY'
import json, re, sys
bad = []
NAMES = r"\b(Momo|Tori|Ben|Meg|Dan|Tess|Max|Ted|Gus|Mom|Dad)\b"
words = lambda s: re.findall(r"[A-Za-z']+", s)
sents = lambda s: [x.strip() for x in re.findall(r"[^.?!]+[.?!]", s)]
for l in json.load(open(sys.argv[1]))["lessons"]:
    at = f'{l["kind"]} {l["lessonNo"]} 변형 {l["variant"]}'
    say = lambda m: bad.append(f"{at}: {m}")
    c, t = l["content"], l["teach"]
    if any(p["example"] for p in l["preview"]): say("미리보기 예문이 비어 있지 않다")
    if [x["type"] for x in t["together"]] != ["question"] or len(t["together"][0].get("choices", [])) != 2: say("같이 해 보기는 보기 둘에서 고르는 문항 하나다"); continue
    late = l["kind"] != "assigned" or l["lessonNo"] >= 4
    def question(q, where):
        story, acc, ask = sents(q["storyEn"]), q["accepted"], words(q["en"])
        if len(story) != 2: say(f"{where} 이야기가 두 문장이 아니다"); return None
        if len({a.lower() for a in acc}) < 3: say(f"{where} accepted 가 셋보다 적다"); return None
        if len(words(acc[0])) < 5: say(f"{where} 답이 5낱말보다 짧다")
        if any(re.search(NAMES, a) for a in acc): say(f"{where} 답에 이름이 있다")
        hit = [w for w in l["newWords"] if re.search(rf"\b{re.escape(w)}(e?s)?\b", q["en"], re.I)]
        if hit: say(f"{where} 질문에 새 단어가 먼저 나온다({hit})")
        if ask[:2] in (["What", "do"], ["Where", "do"]):
            who, verb = " ".join(ask[2:-1]), ask[-1]
            if not who.startswith("the "): say(f"{where} 누가가 the + 여럿이 아니다")
            told = f"T{who[1:]} {verb} "
            if acc[1] not in story or not acc[1].startswith(told): say(f"{where} accepted 둘째 값이 이야기의 답 문장이 아니다"); return None
            if acc[0] != "They " + acc[1][len(told) - len(verb) - 1:]: say(f"{where} accepted 첫 값이 They 문장이 아니다")
            return (ask[0], "many", False, story.index(acc[1]))
        if ask[0] != "Who": say(f"{where} 질문이 Who · What do · Where do 로 시작하지 않는다"); return None
        tail = " ".join(ask[2:])
        if not acc[0].rstrip(".").endswith(" " + tail): say(f"{where} 답의 뒷부분이 질문과 다르다"); return None
        head = words(acc[0][: -len(tail) - 2]); who, verb = " ".join(head[:-1]), head[-1]
        linked = acc[0] not in story
        if linked and not (story[0].startswith(who + " ") and story[1] in [f"{p} {verb} {tail}." for p in ("He", "She", "They")]):
            say(f"{where} accepted 첫 값이 이야기의 문장도, 두 문장을 이은 문장도 아니다"); return None
        if verb == ask[1]: many = "one"
        elif ask[1] in (verb + "s", verb + "es", verb[:-1] + "ies") or (verb, ask[1]) == ("have", "has"): many = "many"
        else: say(f"{where} 하는 일 말이 질문과 다르다({ask[1]} · {verb})"); return None
        return ("Who", many, linked, 1 if linked else story.index(acc[0]))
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
        if sum(x[1] == "many" for x in good) != (2 if late else 1): say("여럿인 답의 수가 5절과 다르다")
        if sum(x[0] != "Who" for x in good) != (2 if late else 0): say("What do · Where do 질문의 수가 5절과 다르다")
        if sum(x[2] for x in good) != (0 if (l["kind"], l["lessonNo"]) == ("assigned", 1) else 1): say("두 문장을 잇는 질문의 수가 5절과 다르다")
        if sum(x[3] == 0 for x in good) not in (2, 3): say("정답이 첫 문장인 이야기가 둘이나 셋이 아니다")
    t0 = t["together"][0]
    right = t0["choices"][t0["answerNo"] - 1]
    if re.search(rf"\b{re.escape(right)}\b", t0["en"], re.I): say("같이 해 보기의 바른 보기가 질문에 그대로 있다")
    asked = [(words(q["en"])[1] if q["en"].startswith("Who") else words(q["en"])[-1]) for x in c["questions"] for q in (x, x["spare"])]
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

그다음 눈으로 확인한다.

1. 이야기만 듣고 답이 하나로 정해진다. 직업 이름만 보고 답을 짐작할 수 없다.
2. 관사만 다른 허용 답이 자연스러운 영어다.
3. 모든 `whyKo` 가 사실과 맞고, 사람만 말한 답(`The artist.`)에도 왜 다시인지 알려 준다. '한 사람 · 여러 사람' 설명이 그 문장의 누가와 맞는다.
4. 영어 글이 7절 낱말과 8절 꼴 안이다. his · her · 's 가 없다.
5. 이야기 사이에 부딪히는 사실이 없고 13절에 걸리는 말이 없다. 제목이 그 수업의 장면과 맞는다.
6. 배정 4 부터: 질문하지 않는 새 단어가 따라 말하기나 듣기에 나온다. 이야기의 두 사람 · 두 물건이 새 단어로 갈린다.

검증 명령(호출이 다른 명령을 주면 그것을 쓴다):

```sh
pnpm -s seed:validate --root <뿌리> --areas speaking --json | python3 -c 'import json,sys; d=json.load(sys.stdin); f="lessons/speaking/4/<단원>.json"; xs=[x for x in d["errors"]+d["warnings"] if x.get("file")==f]; print(d["summary"]); [print(x["rule"], x.get("cell",""), x.get("path",""), x["message"]) for x in xs]'
```

- `goal` 오류가 '단원에 goals 가 없다'이면 수업이 아니라 단원 규격의 일이다(0절). 고치지 말고 보고한다.
- 그 밖의 오류는 그 칸만 고치고 다시 검증한다. 고친 칸의 `generation.retries` 에 회차를 적는다. `seed.max_retries` 회까지다.
- 만들지 않은 수업은 빈 칸(`empty`)으로 세고 오류가 아니다.

## 15. 근거 한 줄

말하기 4단계는 2022 개정 영어과 초등 5~6학년군 [6영02-01] · [6영02-07](정본 3.3 과 `docs/research/2026-10-16-seed-reference-basis.md` 가 말하기 4단계에 이은 번호. 원문 대조는 하지 않았다)과 CEFR A1 구어 산출 '사람과 장소에 대해 단순하고 대개 따로 떨어진 구를 말한다'에 기댄다. 그래서 다른 사람이 하는 일을 한 문장으로 말하게 하고, 재료는 질문 바로 앞의 이야기로 주어 기억이 아니라 응답을 잰다(C175 (3)).

## 16. 보고 꼴

마지막 답장에 이 차례로 쓴다.

```
상태: DONE | DONE_WITH_CONCERNS | BLOCKED
모델 ID: <자기 모델 ID> · effort: <호출 값>
파일: <뿌리>/lessons/speaking/4/<단원>.json · 수업 <n> · <바이트>
첫 검증: 칸 <n> · 오류 칸 <n> · 규칙별 <rule n, …> · 경고 <n>
고침: <회차마다 고친 칸 · 남은 오류>
꼴 확인: 14절 확인 명령 문제 <n>
하는 일 말: 수업마다 쓴 갈래(11절 표와 같음 · 다름)
질문 꼴: 배정 4 부터 새 단어마다 쓴 꼴(가 · 나 · 다 · 질문하지 않음)과 나온 자리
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
| 7 | 낱말을 1~3단계 + 배정된 단원 단어로 좁힘 | 미리보기 없이 새 말을 만나지 않게 |
| 10 | 답에 이름 없음, 직업과 하는 일 · 성별을 묶지 않음 | 이름 인식 오류, 듣지 않고 짐작하는 답, 고정된 직업 생각을 피한다 |
| 11 | 단원 1 수업 표(s → es → has → ies) | 소리와 글자가 쉬운 것부터. 배정 1 만 표본으로 확인했다 |
