# 생성 브리프 — 읽기 4단계(`reading-4`)

이 파일은 읽기 4단계 묶음의 프롬프트 판이다(정본 6.3). 시드 생성자(`seed-generator`)는 이 파일과 호출이 넘긴 값만 보고 단원 하나의 수업을 만든다. 다른 문서 · 코드 · 시드 파일은 읽지 않는다. 4단계도 가르치는 수업이다(수업마다 `teach` 칸, 13절 C169). 바탕은 `reading-3.md` 이고, 달라지는 것은 0절 끝 '3단계와 달라지는 것' 표에 모았다. 설정값은 키 이름으로만 적고 그 지금 값은 호출이 1절 '설정값 표'로 넘긴다. 정본에 없는 값은 '(제안)'으로 적고 17절에 모았다. 이 파일을 고치면 프롬프트 판이 바뀌므로 읽기 4단계를 처음부터 다시 만든다(승인된 수업은 그대로 둔다).

## 0. 판 정보

| 칸 | 값 |
|---|---|
| 영역 · 단계 | `reading` · 4 · CEFR A1 · 구간 `4-6` |
| 틀 | `seed/prompts/_template.md`(가르치는 수업 규칙 R5~R16) · 꼴과 문구는 `reading-3.md` 3판에 맞춤 |
| 만든 날 · 만든 이 | 2026-12-23 첫 판 · 학습 설계자(4단계 세 영역 표본). 같은 날 내용 검토의 고침을 넣음(한 수업의 새 단서는 둘까지 · He 가 가리키는 사람 · 표본 지문) |
| 옮긴 곳 | `seed/level-specs.json`(reading 4) · `unit-specs.json`(reading 4단계) · `settings.json`(키 이름) · `vocab.json` · `images.json` · `lists/forms.json` · `lists/forbidden.json` · `lists/grammar-terms.json` · `src/core/seed/schema/lesson.ts` · `check-lesson.ts` · `check-teach.ts` · `src/core/vocab/allocate.ts` · `src/components/session/reading.tsx` · 정본 3.3(여섯 자리 · 4~12단계 표 L2 · 읽기 단계표) · 3.6 · 6.3 · 6.4 · 13절 C64 · C124 · C169 · C170 · C174 · C175 · C177 · C184 |
| 이 판으로 만드는 것 | 단원 1. 표본 수업(배정 1 · 변형 1)은 12절 끝에 있고 프리뷰에서 본 뒤 승인을 받는다. 나머지 33수업은 표본 승인 뒤 만든다. 배정 5 는 하나를 먼저 만들어 보고 6 · 7 을 만든다(11절). 단원 2~5 는 단원 목표와 그 단원 표본이 생긴 뒤 다음 판에서 만든다 |
| 상태 | 잠정. 4단계 꼴은 이 표본에서 확정한다(C174 · C177) |

**3단계와 달라지는 것.**

| 항목 | 3단계 | 4단계 | 근거 |
|---|---|---|---|
| 지문 · 문장 | 35~55낱말 · 7낱말 이하 | 55~80낱말 · 8낱말 이하 | 정본 3.3 단계표 · 3.6 |
| 문제 | 사실 확인 3 | 사실 확인 4 | 정본 3.3 단계표 |
| 하는 일 말 | 원형만(I · we · they) | 한 사람이 하는 일은 -s · -es · -ies · has | 정본 3.6 4단계 단원 1 |
| 문제 꼴 | 모두 빈칸 문장 + 이름표 | 누가는 `Who ~?` 질문(이름표 없음), 무엇 · 어디는 빈칸 문장 + 이름표 | (제안) 5절 '문제 꼴' |
| 가려 읽는 단서 | 하는 일 말 앞의 누가 | 누가(하는 일 말의 -s 도 함께 바뀜) · He, She 가 가리키는 사람 · 때 말. 한 수업에서 새로 가르치는 것은 둘까지 | L2 표 '바뀌는 곳을 견주는 본보기 짝' · (제안) |
| 본보기 | 셋, 하나가 견줌 | 문장 둘씩 견주는 짝 위주 | 정본 3.3 L2 표 |
| 같이 해 보기 | 2문항, 하는 일 말에 띠 | 1문항, 답을 가르는 단서에 띠 | L2 표 · `lesson.together_items.4-6` |
| 짝 글 | 두 문장 | 세 문장 안팎의 짧은 글 | L2 표 · `lesson.spare_text_max_words.4-6` |
| 혼자 문항의 '왜' | 어디를 볼지와 답 | 어디를 볼지만. 답은 말하지 않는다 | (제안) 바로 뒤에 같은 문제 다시가 있다 |
| 단원 틀 | 단어 25 · 새 단어 5 · 정규 10 · 보강 3 | 단어 30 · 새 단어 4 · 정규 13 · 보강 4 | 설정값(4절) |

## 1. 호출이 넘기는 값과 쓸 파일

| 값 | 예 | 쓰는 곳 |
|---|---|---|
| 단원 번호 | `1` | 파일 이름, 6절 |
| 뿌리 폴더 | `seed` 또는 비교용 폴더 | 쓸 파일 `<뿌리>/lessons/reading/4/<단원>.json` |
| 만들 수업 | `전부` 또는 목록(예: `assigned 1 · variant 1`) | 2절. 목록이면 그 수업만 만들고 파일에도 그 수업만 둔다 |
| briefHash · agentHash | 소문자 16진 64자 | 새로 만든 수업의 `generation` |
| effort | `high` · `xhigh` | `generation.effort` |
| createdOn | 날짜 | `generation.createdOn` |
| revision · correction | `1` · `0` | 새로 만든 수업 |
| 설정값 표 | 아래 키의 지금 값 | 4 · 5 · 8 · 14절 |

설정값 표의 키(호출하는 이가 `seed/settings.json` 에서 옮겨 넘긴다):

- `lesson.models_per_lesson` · `lesson.together_items.4-6`
- `lesson.teacher_line_max_chars` · `lesson.line_max_sentences`
- `lesson.teach_seconds_max.4-6` · `lesson.slot_seconds_max.today · show · together · spare · recap`
- `lesson.spare_text_max_words.4-6` · `lesson.spares_per_session.reading`
- `lesson.recap_min_evidence` · `lesson.recap_can_ratio`
- `speech.speak_chars_per_second` · `speech.speak_chars_per_second_ko`
- `seed.goals_required_levels`

```sh
python3 -c 'import json; s={x["key"]:x["value"] for x in json.load(open("seed/settings.json"))["settings"]}; [print(k, json.dumps(s[k])) for k in sorted(s) if k.startswith(("lesson.","speech.speak_chars")) or k=="seed.goals_required_levels"]'
```

`generation.model` 에는 자기 모델 ID 를 적는다. 파일은 하나만 쓴다.

## 2. 할 일 한눈에

1. 6절에서 그 단원의 단원 단어 · 배정표 · 목표를 찾는다. 목표가 없으면 멈추고 알린다(검증기 `goal` 오류가 난다).
2. 12절 끝 표본 수업을 끝까지 읽는다. 새 수업은 표본 수업과 제목 · 장면 · 문장이 겹치지 않게 만든다.
3. 호출이 넘긴 수업을 만든다. '전부'면 변형 1 의 정규 2~13 과 보강 1~4, 변형 2 의 정규 1~13 과 보강 1~4 로 모두 33수업이다. 차례는 변형 1 정규 → 보강, 변형 2 정규 → 보강이다(제안).
4. 파일 하나 `{ "area": "reading", "level": 4, "unit": <단원>, "lessons": [ … ] }` 에 넣는다.
5. 14절 표본 붙이기 → 스스로 확인 → 검증 명령 → 오류 칸 고침 → 16절 보고.

## 3. 단계 규격(`level-specs` reading 4)

| 칸 | 값 |
|---|---|
| can-do | 일상 주제의 55~80단어 글을 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 |
| CEFR · 목표 시간 | A1 · 6분 |
| 문장 길이 상한 `sentenceMaxWords` | 8낱말. 지문 · 문항 · 보기 · 본보기 · 같이 해 보기 · 짝 · 되짚기의 영어 문장마다 |
| 지문 `passage` | 55~80낱말. 65~75낱말을 목표로 한다(제안) |
| 글 종류 `textTypes` | 일상 이야기 · 짧은 안내문. 단원 1 은 일상 이야기만 쓴다(아래) |
| 문제 `questions` | 4문제, 모두 `fact`(사실 확인: 누가 · 무엇 · 어디) |

짧은 안내문은 줄을 나눠 보여야 안내문으로 읽힌다. 지금 지문 화면은 글을 한 문단으로 이어 그려 줄 바꿈이 보이지 않는다. 그래서 단원 1 은 일상 이야기만 만들고, 안내문은 화면이 줄 바꿈을 그리게 된 뒤 그 단원 표본에서 꼴을 정한다(제안). 4단계 문제 화면도 지문을 늘 함께 보인다(가르치는 수업, 앱 몫).

## 4. 단원 틀(`settings` 구간 4-6)

| 설정 키 | 값 | 뜻 |
|---|---|---|
| `unit.vocab_count.4-6` | 30 | 단원 단어 수 |
| `unit.new_words_per_lesson.4-6` | 4 | 배정 수업마다 새 단어 k |
| `unit.regular_lessons.4-6` | 13 | 정규 수업 = 배정 8 + 다지기 5 |
| `seed.remedial_per_unit.4-6` | 4 | 보강 수업 수 |
| `seed.topic_variants.4-6` | 2 | 주제 변형 수 |
| `seed.remedial_coverage.4-6` | 2 | 변형마다 보강 수업들을 합쳐 단원 단어마다 나와야 하는 횟수 |
| `seed.max_offband_ratio` | 0.05 | 지문 · 같이 해 보기 글 · 짝 글의 어휘 범위 밖 낱말 비율 상한 |
| `seed.max_retries` | 2 | 검증 뒤 고침 회차 상한 |

수업 번호(검증기 `layout`): `assigned` 1~8 · `reinforce` 9~13 · `remedial` 1~4 · `variant` 1~2. 배정 8 은 새 단어가 2개다. 이 수는 설정값이라 아이가 보는 글에 적지 않는다.

| 가르치는 수업 키 | 뜻 |
|---|---|
| `lesson.models_per_lesson` | 본보기 수의 하한 · 상한(검증기 `teach-layout`) |
| `lesson.together_items.4-6` | 같이 해 보기 문항 수(`teach-layout`) |
| `lesson.teacher_line_max_chars` · `lesson.line_max_sentences` | 선생님 한국어 줄 하나의 글자 수(빈칸 뺌) · 문장 수 상한(`teacher-line`) |
| `lesson.teach_seconds_max.4-6` | 오늘 배울 것 · 본보기 · 되짚기 글의 추정 시간 합 상한(`teach-seconds`) |
| `lesson.slot_seconds_max.<자리>` | 자리별 추정 시간 상한(넘으면 경고 `slot-seconds`) |
| `lesson.spare_text_max_words.4-6` | 읽기 짝 글(`textEn`)의 낱말 수 상한 |
| `lesson.spares_per_session.reading` | 세션에 내는 짝 수의 상한. 앱이 자른다. 시드에는 문제마다 짝 하나를 모두 둔다(4단계는 문제가 넷이라 넷을 다 틀리면 마지막 하나는 나오지 않는다) |
| `lesson.recap_min_evidence` · `lesson.recap_can_ratio` | 되짚기 마무리 줄 고르기 |
| `seed.goals_required_levels` | 4단계가 들어 있어 teach.goals · 문항 goal 과 단원 규격의 목표가 비면 오류다 |

## 5. 수업 구성(여섯 자리)

세션 차례: 오늘 배울 것 → 보여 주기(새 단어 넷 한 화면 → 본보기) → 같이 해 보기 → 혼자 해 보기(지문 → 문제 넷, 틀리면 '왜' → 같은 문제 다시) → 다른 예시에서 스스로(첫 시도에 틀린 문제의 짝) → 되짚기. 채점은 늘 앱이 정답 번호와 견준다(AI 없음).

**읽기 방법.** 3단계에서 배운 '하는 일 말을 찾고 앞의 누가, 뒤의 무엇 · 어디를 읽기'를 그대로 쓴다. 4단계 단원 1 에서는 글이 길어지고 한 사람(My brother · Mom · He · She)이 하는 일이 섞이므로, 비슷한 문장 둘을 가려 읽는 단서를 더 가르친다.

| 단서 | 아이 말로 | 본보기 짝의 꼴(예) | 문제에서 |
|---|---|---|---|
| 가. 누가와 s | 다른 한 사람이 하면 하는 일 말에 s 가 붙는다 | `I ride a bike. Ben rides a horse.` | 나와 한 사람이 같은 하는 일 말로 다른 것을 한다(`I eat an egg. My brother eats the soup.`) |
| 나. He · She | 바로 앞에 나온 사람이다 | `Meg climbs a tree. She sees a bird.` | 답이 He · She 의 앞 문장에 있다(`Mom comes to my room at night. She sings a song.`) |
| 다. 언제 | 같은 사람이 두 번 하면 때 말로 가른다 | `Dad plays tennis in the morning. He plays the guitar at night.` | 한 사람이 때마다 다른 곳에 가거나 다른 것을 한다 |

- 혼자 문항이 요구하는 단서는 그 수업 본보기가 모두 보인 것이어야 한다(제안). 본보기에 없는 단서를 문제에서 처음 만나게 하지 않는다.
- **한 수업에서 새로 가르치는 단서는 둘까지다.** 배정 1 은 가 · 다, 배정 2 는 가 · 나다. 배정 3 부터는 배운 단서 셋 가운데 둘을 고르고, 셋을 한 글에 다 쓰는 것은 다지기부터다. 같이 해 보기가 한 문항뿐이라 단서가 셋이면 하나는 같이 해 보지 못하고 혼자 쓰게 된다. 같이 해 보기에는 더 어려운 쪽(배정 1 은 다 '언제', 배정 2 는 나 'He · She')을 쓴다.
- 가르치지 않은 단서로만 풀리는 문제는 두지 않는다. 배정 1 의 지문에 He 가 나와도 되지만(2단계에서 배운 낱말), He 가 누구인지 찾아야 답이 나오는 문제는 배정 2 부터 둔다.

| 자리 · 활동 | 칸 | 수 · 길이 · 꼴 |
|---|---|---|
| 0 머리 | `teach.goals` · `teach.shiftKo` | goals 는 6절 목표 ID. shiftKo 는 before(못 하던 것) · after(스스로 하는 것) 한 줄씩. 변형끼리 뜻이 같다 |
| 1 오늘 배울 것 | `teach.todayKo` · `teach.todayEn` | todayKo 는 오늘 배울 읽는 법 한 줄. todayEn 은 이 수업 틀을 보이는 영어 한 문장이고 되짚기 `frameEn` 과 같아도 된다 |
| 2 새 단어 | `preview` | `newWords` 와 같은 낱말 모음. 배정은 그 수업 새 단어, 다지기 · 보강은 빈 목록. `meaningKo` 는 7절 뜻, `example` 은 빈 글 `""`(C170 (3)) |
| 2 본보기 | `teach.models[]` | `lesson.models_per_lesson` 범위 안. 칸마다 `en`(지문에 없는 짧은 두 문장, 견주는 짝) · `ko`(반말 뜻) · `chips` · `lineKo`(선생님 한 줄, 단서 하나) · `picture`(9절) |
| 3 같이 해 보기 | `teach.together[]` | `lesson.together_items.4-6` 개. `kind: "text"` · `type: "fact"` · `textEn`(두세 문장) · `prompt`(빈칸 문장) · `askRole` · `choices`(둘, 둘 다 글에 나옴) · `answerNo` · `highlight`(답을 가르는 단서: 때 말, 누가 + 하는 일, 또는 He · She 가 가리키는 사람이 나온 앞 문장) · `lineKo` · `rightKo` · `wrongKo`. 그 수업에서 새로 배우는 단서를 쓴다 |
| 4 지문 | `content.passage` | 3절 낱말 수, 문장마다 8낱말 이하, 이야기 하나. 새 단어를 모두 넣는다. 한 문단 글이다(줄 바꿈 없음) |
| 4 문제 | `content.questions` | 4개. 칸마다 `kind: "text"` · `type: "fact"` · `prompt` · `askRole`(빈칸 문장일 때) · `options`(넷) · `answerNo` · `goal` · `whyKo` · `retryHighlight` · `spare`. `explanationKo` 는 두지 않는다 |
| 5 짝 | 문제마다 `spare` | 같은 `kind` · `type` · 문제 꼴 · 단서. 제 짧은 글 `textEn`(세 문장 안팎, `lesson.spare_text_max_words.4-6` 낱말 이하) · `prompt` · `options`(넷) · `answerNo` · `whyKo` |
| 6 되짚기 | `teach.recap` | `frameEn` · `chips` · `closeKo` · `closeKoPracticed`(8절) |

**문제 꼴(제안, 단원 1).**

| 차례 | 묻는 것 | 꼴 | 단서 |
|---|---|---|---|
| 1 | 누가 | `Who makes soup?` | 하는 일 말 바로 앞의 사람. 쉬운 첫 문제 |
| 2 | 무엇 | `My brother eats the ___.` + `askRole: "what"` | 가. 나와 한 사람 |
| 3 | 어디 | `He goes to the ___ in the evening.` + `askRole: "where"` | 다. 언제. 다를 고르지 않은 수업은 가(누가 간 곳인가) |
| 4 | 누가 | `Who sings a song?` | 배정 1 은 가(하는 일 말 바로 앞의 사람). 배정 2 부터 나(He · She 가 가리키는 사람). 나를 고르지 않은 수업은 가 |

- `Who + 하는 일 말(-s) ~?` 는 3단계 단원 5(Who 의문문)와 4단계 단원 1(-s)로 이미 열려 있다. `What does he ~?` · `Where does she ~?` 는 단원 2 요소라 단원 1 의 무엇 · 어디는 빈칸 문장으로 묻는다. does 가 열리는 단원 2 부터는 무엇 · 어디도 질문으로 바꿀 수 있다(그 단원 표본에서 정함).
- `askRole` 은 빈칸 문장에만 단다. Who 질문은 Who 가 묻는 것을 말해 주므로 이름표를 달지 않는다. 3단계의 도움 하나를 거두는 것이다.
- 네 문제의 차례는 바꿀 수 있다. 다만 수업마다 누가 · 무엇 · 어디가 하나 이상 있고, 비슷한 문장 둘을 가려 읽는 문제가 둘 이상이다.
- 같은 문제를 다른 꼴로 물을 때(Who 질문)에도 답은 글에 쓰인 사실이다. 미루어 짐작해야 하는 질문은 7단계(추론) 몫이라 두지 않는다. 앞뒤 사실로 짐작할 수 있는 오답도 두지 않는다(예: 도서관에 간 사람을 `Who reads a book?` 의 오답으로 두지 않음. 공원에서 뛰는 사람이 있으면 `goes to the ___` 의 오답에 park 를 두지 않음).
- 빈칸 문장의 보기 넷은 넣어서 문법이 맞는 말이고, Who 질문의 보기 넷은 사람(이름 · Mom · Dad · My brother · My sister)이다. 글에 나오는 다른 사람 · 물건 · 곳을 오답으로 하나 이상 둔다. 정답 자리를 1~4 에 고루 나눈다.
- 짝과 같이 해 보기의 빈칸 문장은 그 글의 문장 하나를 글자 그대로 쓰고 한 덩어리만 `___` 로 바꾼다(검증기 `answer`). 지문의 빈칸 문장도 같게 쓴다. 빈칸 문장이 He · She 로 시작하면 지문에서 그 말이 가리킬 수 있는 사람이 하나여야 한다. 같은 성별의 다른 사람이 간 곳 · 한 일을 오답으로 두지 않는다(예: 형 이야기의 지문에 `I go to the shop with Dad.` 가 있으면 `He goes to the ___` 의 오답 shop 도 맞는 말이 된다).
- `retryHighlight` 는 지문 안의 이어진 글이고 정답 낱말을 품는다(검증기 `why`). He · She 문제는 가리키는 사람이 나온 앞 문장까지 두 문장을 띠로 잡는다.
- 풀이 검사(6.4)는 정답 없이 글 · 질문 · 보기만 보고 푼다. 답이 둘 이상 맞을 수 있는 보기를 두지 않는다.

## 6. 단원 규격과 배정표

`newWords` 는 표와 낱말 모음이 같아야 한다(검증기 `vocab-allocation`).

### 단원 1 — 형의 아침 · 학습 요소 '3인칭 단수 -s'

단원 목표(단원 규격 `unit-specs.json` 에 넣은 값이다. 마지막 승인은 요청자가 한다):

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `read-4-1-1` | 한 사람이 하는 일(eats · goes)이 나오는 짧은 일상 이야기를 읽고 누가 · 무엇 · 어디를 찾아 답할 수 있다 | 사실 정보 찾기 | fact | 이야기 | comprehension | correct |

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | morning(아침, 오전) · afternoon(오후) · evening(저녁) · night(밤) |
| 2 | assigned | time(시간, 때) · hour(한 시간, 시간) · minute(분) · o'clock(~시(정각)) |
| 3 | assigned | breakfast(아침밥) · dinner(저녁밥) · homework(숙제) · wake(잠이 깨다, 깨우다) |
| 4 | assigned | arrive(도착하다) · early(이른, 일찍) · late(늦은, 늦게) · together(함께) |
| 5 | assigned | again(다시) · already(벌써, 이미) · alone(혼자, 혼자서) · almost(거의) |
| 6 | assigned | also(또한, ~도) · just(그냥, 막) · only(오직, ~뿐) · too(너무, ~도) |
| 7 | assigned | well(잘) · enough(충분한, 충분히) · away(멀리, 떨어져) · return(돌려주다, 돌아오다) |
| 8 | assigned | work(일하다, 일) · try(해 보다) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

- 단원 주제는 '형의 아침'이지만 아침 장면 하나로 34수업을 만들 수 없다. 형(My brother)과 가족 · 친구 한 사람이 하루 가운데 하는 일로 넓혀 쓴다(제안).
- 배정 2(time · hour · minute · o'clock): `at seven o'clock` 은 단원 5 요소라 쓰지 않는다. `It is seven o'clock.` · `It is time for lunch.` 꼴로 쓴다.
- 배정 5~7 은 덧붙이는 말이 많다(again · already · alone · almost · also · just · only · too · well · enough). 한 문장에 하나만 넣고, 뜻이 비슷한 두 말(also · too)을 한 문제의 보기로 견주지 않는다.

### 단원 2~5(참고. 이 판으로 만들지 않는다)

| 단원 | 주제 | 학습 요소 | 단원 단어 30개(배정 차례, 넷씩 배정 1~8) |
|---|---|---|---|
| 2 | 안 먹는 음식 | do · does 의문문 · 부정문 | bread, butter, meat, vegetable, body, heart, wear, keep, apartment, building, build, send, call, show, tell, love, think, feel, hear, worry, forget, remember, afraid, sure, true, right, wrong, same, favorite, free |
| 3 | 지금 뭐 해요 | 현재진행 | hobby, sport, race, win, lose, party, touch, camp, ice, dream, point, special, tail, interesting, tape, spring, summer, fall, winter, autumn, weather, sunny, rainy, cloudy, windy, snowy, warm, leaf, grow, change |
| 4 | 누구의 물건 | 소유격(my · your · 's) | camera, album, mail, photo, video, comic, movie, newspaper, news, letter, internet, use, thing, lot, present, singer, dancer, driver, artist, scientist, writer, pilot, person, kid, parent, adult, team, club, kitchen, skin |
| 5 | 우리 반 시간표 | 시각 · 요일(at · on) | Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday, week, weekend, today, tomorrow, day, next, soon, class, art, science, difficult, English, Korean, easy, story, page, word, line, teach, speak, math, start, finish |

## 7. 단계 어휘 범위(vocab 4단계)

수업 글(지문 · 문항 · 보기 · 본보기 · 같이 해 보기 · 짝 · 되짚기)은 아래 다섯만 쓴다(제안, 3단계와 같은 기준).

1. 1~2단계 낱말(아래 목록, 활용형 포함. 다만 활용형은 8절에서 열린 꼴만).
2. 읽기 3단계 단원 단어와 3단계 기능어 전부.
3. 4단계 기능어 가운데 그 단원까지 열린 것(아래 표).
4. 읽기 4단계 단원 단어 가운데 이번 수업까지 배정된 것. 배정 n 수업은 그 단원 배정 1~n 의 새 단어와 앞 단원 단어, 다지기 · 보강은 그 단원 단어 전부와 앞 단원 단어다.
5. 이름 표의 이름(10절).

4단계의 다른 단원 단어, 5단계 이상 낱말은 쓰지 않는다. 검증기의 범위 밖 비율은 4단계 범위 전체를 받지만(정본 3.4), 배우지 않은 낱말이 미리보기 없이 나오지 않게 하려는 것이다.

흔하지만 단원 1 에서 쓰지 않는 낱말(괄호는 vocab 단계 · 읽기 단원): bread(4 · 단원 2) · love(4 · 2) · think(4 · 2) · kitchen(4 · 4) · day(4 · 5) · today(4 · 5) · class(4 · 5) · start(4 · 5) · finish(4 · 5) · his · her · our · their(4 · 단원 4 부터) · always · usually · but · him · them · us · into(5) · some · because · when(6) · then(7).

**1~2단계 기능어 44개**(글로서리에 넣지 않는다): `a` 하나의(셀 수 있는 낱말 앞) · `an` 하나의(모음 소리 앞) · `and` 그리고, ~와 · `be` ~이다, ~에 있다 [am, is, are, was, were, been, being] · `bye` 잘 가, 안녕 · `do` 하다(질문 · 부정을 만듦) [does, did, done, doing] · `goodbye` 안녕(헤어질 때 인사) · `hello` 안녕(만날 때 인사) · `hi` 안녕 · `how` 어떻게, 얼마나 · `I` 나는 · `in` ~ 안에 · `it` 그것 · `many` 많은 · `me` 나를, 나에게 · `my` 나의 · `no` 아니, 없는 · `not` 아니다, ~ 않다 · `oh` 오, 아 · `okay` 좋아, 괜찮은 · `on` ~ 위에 · `please` ~해 주세요, 부디 · `that` 저것, 저 · `the` 그(정해진 것 앞) · `this` 이것, 이 · `to` ~에, ~까지 · `up` 위로 · `what` 무엇 · `wow` 와 · `yes` 응, 네 · `you` 너, 너를 · `your` 너의 · `all` 모든, 모두 · `at` ~에(서), ~을(보다) · `can` ~할 수 있다 · `down` 아래로 · `for` ~을 위해, ~을 위한 · `from` ~에서, ~로부터 · `he` 그는 · `of` ~의 · `or` 또는 · `out` 밖으로, 밖에 · `she` 그녀는 · `with` ~와 함께, ~로

**3단계 기능어 14개**: `behind` ~ 뒤에 · `between` ~ 사이에 · `in front of` ~ 앞에 · `near` ~ 가까이에 · `next to` ~ 옆에 · `off` 떨어져, 벗어 · `there` 거기에, (There is) ~이 있다 · `these` 이것들, 이 · `they` 그들은, 그것들은 · `those` 저것들, 저 · `under` ~ 아래에 · `we` 우리는 · `where` 어디에 · `who` 누구

**4단계 기능어**(열리는 단원은 제안):

| 낱말 | 쓸 수 있는 때 | 까닭 |
|---|---|---|
| `about` ~에 대해 · `above` ~ 위에 · `below` ~ 아래에 · `by` ~ 옆에, ~로 · `every` 모든, ~마다 · `everybody` · `everyone` 모두 · `inside` ~ 안에, 안에서 · `outside` 밖에, ~ 밖에 · `over` ~ 위로, 넘어 · `so` 아주, 그렇게 | 단원 1 부터 | 3.6 요소에 걸리지 않는 낱말이다. `so` 는 '아주' 뜻만(문장을 잇는 so 는 9단계) |
| `after` ~ 뒤에 · `before` ~ 전에 | 단원 1 부터, 뒤에 명사만(`after dinner`) | `after he ~` 처럼 문장을 잇는 꼴은 9단계 단원 5 |
| `his` · `her` · `its` · `our` · `their` · `mine` · `yours` · `hers` · `ours` · `theirs` | 단원 4 부터 | 단원 4 요소 '소유격'. `my` · `your` 는 1~2단계 낱말이라 쓴다 |
| `Mr.` · `Mrs.` | 쓰지 않는다 | 이름 표 밖 이름이 필요하다 |

4단계 기능어는 미리보기에 나오지 않는다. 그래서 한 수업에 둘까지만 쓰고, 쓰면 글로서리에 넣는다(제안).

**1단계 내용어 151개**: `ant` 개미 [ants] · `apple` 사과 [apples] · `arm` 팔 [arms] · `bag` 가방 [bags] · `ball` 공 [balls] · `banana` 바나나 [bananas] · `bank` 은행 [banks] · `bath` 목욕, 욕조 [baths] · `bear` 곰 [bears] · `bed` 침대 [beds] · `bell` 종 [bells] · `big` 큰 [bigger, biggest] · `bike` 자전거 [bikes] · `bird` 새 [birds] · `black` 검은, 검은색 [blacks] · `blue` 파란, 파란색 [blues] · `book` 책 [books] · `box` 상자 [boxes] · `brush` 솔, 붓 [brushes, brushed, brushing] · `bus` 버스 [buses] · `cake` 케이크 [cakes] · `candy` 사탕 [candies] · `cap` (챙 달린) 모자 [caps] · `car` 자동차 [cars] · `cat` 고양이 [cats] · `chair` 의자 [chairs] · `cheese` 치즈 [cheeses] · `chicken` 닭, 닭고기 [chickens] · `clock` 시계 [clocks] · `color` 색, 색깔 [colors] · `cookie` 쿠키, 과자 [cookies] · `cow` 소 [cows] · `cup` 컵 [cups] · `cute` 귀여운 [cuter, cutest] · `desk` 책상 [desks] · `dish` 접시, 요리 [dishes] · `dog` 개 [dogs] · `doll` 인형 [dolls] · `door` 문 [doors] · `drum` 북, 드럼 [drums] · `duck` 오리 [ducks] · `ear` 귀 [ears] · `egg` 달걀 [eggs] · `eight` 8, 여덟 · `elephant` 코끼리 [elephants] · `eye` 눈 [eyes] · `face` 얼굴 [faces] · `fan` 선풍기, 부채 [fans] · `fish` 물고기 · `five` 5, 다섯 · `flower` 꽃 [flowers] · `fork` 포크 [forks] · `four` 4, 넷 · `fox` 여우 [foxes] · `frog` 개구리 [frogs] · `game` 놀이, 게임 [games] · `grape` 포도 [grapes] · `green` 초록의, 초록색 [greens] · `guitar` 기타 [guitars] · `hand` 손 [hands] · `hat` 모자 [hats] · `home` 집 [homes] · `horse` 말 [horses] · `hot` 뜨거운, 더운 [hotter, hottest] · `insect` 곤충 [insects] · `jacket` 재킷, 웃옷 [jackets] · `jam` 잼 [jams] · `juice` 주스 · `key` 열쇠 [keys] · `king` 왕 [kings] · `kite` 연 [kites] · `lake` 호수 [lakes] · `lamp` 램프, 전등 [lamps] · `leg` 다리 [legs] · `like` 좋아하다 [likes, liked, liking] · `lion` 사자 [lions] · `little` 작은, 어린 · `long` 긴 [longer, longest] · `lunch` 점심 · `map` 지도 [maps] · `milk` 우유 · `monkey` 원숭이 [monkeys] · `mouth` 입 [mouths] · `name` 이름 [names] · `neck` 목 [necks] · `nice` 좋은, 멋진 [nicer, nicest] · `nine` 9, 아홉 · `nose` 코 [noses] · `nurse` 간호사 [nurses] · `octopus` 문어 [octopuses] · `old` ~살의, 늙은 [older, oldest] · `one` 1, 하나 · `orange` 오렌지, 주황색 [oranges] · `pen` 펜 [pens] · `pencil` 연필 [pencils] · `piano` 피아노 [pianos] · `pig` 돼지 [pigs] · `pink` 분홍의, 분홍색 [pinks] · `pizza` 피자 [pizzas] · `plane` 비행기 [planes] · `pot` 냄비, 화분 [pots] · `puppy` 강아지 [puppies] · `queen` 여왕 [queens] · `rabbit` 토끼 [rabbits] · `red` 빨간, 빨간색 [reds] · `rice` 밥, 쌀 · `ring` 반지, 울리다 [rings, rang, rung, ringing] · `robot` 로봇 [robots] · `rock` 바위, 돌 [rocks] · `rose` 장미 [roses] · `sand` 모래 · `seven` 7, 일곱 · `sheep` 양 · `shell` 조개껍데기 [shells] · `ship` 배 [ships] · `shirt` 셔츠 [shirts] · `shoe` 신발 [shoes] · `shop` 가게, 쇼핑하다 [shops, shopped, shopping] · `short` 짧은, 키가 작은 [shorter, shortest] · `six` 6, 여섯 · `small` 작은 [smaller, smallest] · `smile` 미소, 웃다 [smiles, smiled, smiling] · `snack` 간식 [snacks] · `snake` 뱀 [snakes] · `sock` 양말 [socks] · `song` 노래 [songs] · `star` 별 [stars] · `sun` 해, 태양 [suns] · `swing` 그네, 흔들다 [swings, swung, swinging] · `tall` 키가 큰, 높은 [taller, tallest] · `ten` 10, 열 · `tent` 텐트 [tents] · `thank` 고마워하다 [thanks, thanked, thanking] · `thick` 두꺼운 [thicker, thickest] · `thin` 얇은, 마른 [thinner, thinnest] · `three` 3, 셋 · `tiger` 호랑이 [tigers] · `tooth` 이, 이빨 [teeth] · `top` 팽이, 꼭대기 [tops] · `toy` 장난감 [toys] · `tree` 나무 [trees] · `truck` 트럭 [trucks] · `two` 2, 둘 · `umbrella` 우산 [umbrellas] · `violin` 바이올린 [violins] · `white` 하얀, 흰색 [whites] · `window` 창문 [windows] · `wing` 날개 [wings] · `yellow` 노란, 노란색 [yellows] · `yo-yo` 요요 [yo-yos] · `zebra` 얼룩말 [zebras]

**2단계 내용어 125개**: `angry` 화난 [angrier, angriest] · `animal` 동물 [animals] · `aunt` 이모, 고모, 숙모 [aunts] · `baby` 아기 [babies] · `bad` 나쁜 [worse, worst] · `badminton` 배드민턴 · `baseball` 야구 · `basketball` 농구 · `beautiful` 아름다운 · `boy` 남자아이 [boys] · `brother` 형, 오빠, 남동생 [brothers] · `busy` 바쁜 [busier, busiest] · `catch` 잡다 [catches, caught, catching] · `chocolate` 초콜릿 [chocolates] · `climb` 오르다 [climbs, climbed, climbing] · `coat` 외투, 코트 [coats] · `cold` 추운, 차가운 [colder, coldest] · `computer` 컴퓨터 [computers] · `cook` 요리하다, 요리사 [cooks, cooked, cooking] · `cool` 시원한, 멋진 [cooler, coolest] · `corn` 옥수수 · `cousin` 사촌 [cousins] · `dad` 아빠 [dads] · `dance` 춤추다, 춤 [dances, danced, dancing] · `doctor` 의사 [doctors] · `dolphin` 돌고래 [dolphins] · `draw` 그리다 [draws, drew, drawn, drawing] · `dress` 드레스, 원피스 [dresses] · `family` 가족 [families] · `farmer` 농부 [farmers] · `fast` 빠른, 빨리 [faster, fastest] · `father` 아버지 [fathers] · `fine` 괜찮은, 좋은 · `finger` 손가락 [fingers] · `fly` 날다 [flies, flew, flown, flying] · `food` 음식 [foods] · `foot` 발 [feet] · `friend` 친구 [friends] · `fruit` 과일 [fruits] · `fun` 재미, 재미있는 · `funny` 웃기는, 재미있는 [funnier, funniest] · `gift` 선물 [gifts] · `giraffe` 기린 [giraffes] · `girl` 여자아이 [girls] · `glad` 기쁜 · `glasses` 안경 · `goat` 염소 [goats] · `good` 좋은, 착한 [better, best] · `grandfather` 할아버지 [grandfathers] · `grandmother` 할머니 [grandmothers] · `great` 아주 좋은, 훌륭한 [greater, greatest] · `hair` 머리카락 [hairs] · `hamburger` 햄버거 [hamburgers] · `happy` 행복한, 기쁜 [happier, happiest] · `have` 가지고 있다 [has, had, having] · `head` 머리 [heads] · `help` 돕다 [helps, helped, helping] · `here` 여기에 · `house` 집 [houses] · `hungry` 배고픈 [hungrier, hungriest] · `ice cream` 아이스크림 [ice creams] · `jeans` 청바지 · `jump` 뛰다, 점프하다 [jumps, jumped, jumping] · `kick` 차다 [kicks, kicked, kicking] · `kind` 친절한 [kinder, kindest] · `knee` 무릎 [knees] · `know` 알다 [knows, knew, known, knowing] · `man` 남자 [men] · `mom` 엄마 [moms] · `mother` 어머니 [mothers] · `music` 음악 · `need` 필요하다 [needs, needed, needing] · `new` 새, 새로운 [newer, newest] · `now` 지금 · `pants` 바지 · `penguin` 펭귄 [penguins] · `pet` 반려동물 [pets] · `phone` 전화(기) [phones] · `play` 놀다, (운동 · 악기를) 하다 [plays, played, playing] · `police` 경찰 · `potato` 감자 [potatoes] · `pretty` 예쁜 [prettier, prettiest] · `read` 읽다 [reads, reading] · `ready` 준비된 · `really` 정말 · `ride` 타다 [rides, rode, ridden, riding] · `room` 방 [rooms] · `run` 달리다 [runs, ran, running] · `sad` 슬픈 [sadder, saddest] · `sandwich` 샌드위치 [sandwiches] · `scarf` 목도리 [scarves] · `shoulder` 어깨 [shoulders] · `sick` 아픈 [sicker, sickest] · `sing` 노래하다 [sings, sang, sung, singing] · `sister` 누나, 언니, 여동생 [sisters] · `skate` 스케이트를 타다 [skates, skated, skating] · `ski` 스키를 타다 [skis, skied, skiing] · `skirt` 치마 [skirts] · `sleepy` 졸린 [sleepier, sleepiest] · `slow` 느린 [slower, slowest] · `smart` 똑똑한 [smarter, smartest] · `soccer` 축구 · `sorry` 미안한 · `strawberry` 딸기 [strawberries] · `strong` 힘센, 강한 [stronger, strongest] · `student` 학생 [students] · `sweater` 스웨터 [sweaters] · `swim` 수영하다 [swims, swam, swum, swimming] · `table` 탁자, 식탁 [tables] · `teacher` 선생님 [teachers] · `tennis` 테니스 · `thirsty` 목마른 [thirstier, thirstiest] · `throw` 던지다 [throws, threw, thrown, throwing] · `tired` 피곤한 · `toe` 발가락 [toes] · `turtle` 거북 [turtles] · `uncle` 삼촌, 이모부, 고모부 [uncles] · `very` 아주, 매우 · `walk` 걷다, 산책 [walks, walked, walking] · `want` 원하다 [wants, wanted, wanting] · `water` 물 · `whale` 고래 [whales] · `woman` 여자 [women] · `write` 쓰다 [writes, wrote, written, writing] · `young` 어린, 젊은 [younger, youngest]

**읽기 3단계 단원 단어 125개**:

- **읽기 3단계 단원 1 (나의 하루)**: `eat` 먹다 [eats, ate, eaten, eating] · `drink` 마시다, 음료 [drinks, drank, drunk, drinking] · `go` 가다 [goes, went, gone, going] · `come` 오다 [comes, came, coming] · `wash` 씻다 [washes, washed, washing] · `sleep` 자다 [sleeps, slept, sleeping] · `study` 공부하다 [studies, studied, studying] · `learn` 배우다 [learns, learned, learning] · `watch` 보다, 손목시계 [watches, watched, watching] · `listen` 듣다 [listens, listened, listening] · `look` 보다 [looks, looked, looking] · `see` 보다, 보이다 [sees, saw, seen, seeing] · `make` 만들다 [makes, made, making] · `squirrel` 다람쥐 [squirrels] · `puzzle` 퍼즐 [puzzles] · `block` 블록, 덩어리 [blocks] · `balloon` 풍선 [balloons] · `soup` 수프, 국 [soups] · `fire` 불 [fires] · `end` 끝 [ends] · `safe` 안전한 [safer, safest] · `quick` 빠른 [quicker, quickest] · `move` 움직이다, 옮기다 [moves, moved, moving] · `push` 밀다 [pushes, pushed, pushing] · `pull` 당기다 [pulls, pulled, pulling]
- **읽기 3단계 단원 2 (우리 동네와 자연)**: `school` 학교 [schools] · `park` 공원 [parks] · `zoo` 동물원 [zoos] · `farm` 농장 [farms] · `store` 가게 [stores] · `market` 시장 [markets] · `library` 도서관 [libraries] · `hospital` 병원 [hospitals] · `garden` 정원 [gardens] · `playground` 놀이터 [playgrounds] · `street` 거리 [streets] · `town` (작은) 도시, 동네 [towns] · `city` 도시 [cities] · `sky` 하늘 [skies] · `sea` 바다 [seas] · `cloud` 구름 [clouds] · `rain` 비, 비가 오다 [rains, rained, raining] · `snow` 눈, 눈이 오다 [snows, snowed, snowing] · `wind` 바람 [winds] · `river` 강 [rivers] · `mountain` 산 [mountains] · `beach` 해변 [beaches] · `grass` 풀, 잔디 [grasses] · `forest` 숲 [forests] · `air` 공기
- **읽기 3단계 단원 3 (내 방 어디에)**: `classroom` 교실 [classrooms] · `bedroom` 침실 [bedrooms] · `bathroom` 욕실, 화장실 [bathrooms] · `living room` 거실 [living rooms] · `restaurant` 식당 [restaurants] · `wall` 벽 [walls] · `floor` 바닥, 층 [floors] · `corner` 구석, 모퉁이 [corners] · `side` 옆, 쪽 [sides] · `front` 앞 [fronts] · `bottom` 바닥, 밑 [bottoms] · `middle` 가운데 [middles] · `child` 아이 [children] · `basket` 바구니 [baskets] · `eraser` 지우개 [erasers] · `ruler` 자 [rulers] · `crayon` 크레용 [crayons] · `scissors` 가위 · `glue` 풀 [glues] · `notebook` 공책 [notebooks] · `textbook` 교과서 [textbooks] · `paper` 종이 [papers] · `picture` 그림, 사진 [pictures] · `bottle` 병 [bottles] · `card` 카드 [cards]
- **읽기 3단계 단원 4 (교실 약속)**: `open` 열다, 열린 [opens, opened, opening] · `close` 닫다 [closes, closed, closing] · `sit` 앉다 [sits, sat, sitting] · `stand` 서다 [stands, stood, standing] · `stop` 멈추다 [stops, stopped, stopping] · `wait` 기다리다 [waits, waited, waiting] · `put` 놓다, 넣다 [puts, putting] · `take` 가지고 가다, 타다 [takes, took, taken, taking] · `give` 주다 [gives, gave, given, giving] · `get` 받다, 가져오다 [gets, got, gotten, getting] · `clean` 청소하다, 깨끗한 [cleans, cleaned, cleaning, cleaner, cleanest] · `turn` 돌다, 차례 [turns, turned, turning] · `left` 왼쪽, 왼쪽의 · `dark` 어두운 [darker, darkest] · `bright` 밝은 [brighter, brightest] · `round` 둥근 [rounder, roundest] · `soft` 부드러운 [softer, softest] · `hard` 단단한, 열심히 [harder, hardest] · `cut` 자르다 [cuts, cutting] · `paint` 칠하다, 물감 [paints, painted, painting] · `fix` 고치다 [fixes, fixed, fixing] · `carry` 나르다, 들고 있다 [carries, carried, carrying] · `pick` 고르다, 따다 [picks, picked, picking] · `drop` 떨어뜨리다, 방울 [drops, dropped, dropping] · `hold` 잡다, 들다 [holds, held, holding]
- **읽기 3단계 단원 5 (누가 어디에)**: `say` 말하다 [says, said, saying] · `talk` 이야기하다 [talks, talked, talking] · `ask` 묻다 [asks, asked, asking] · `answer` 대답하다, 답 [answers, answered, answering] · `meet` 만나다 [meets, met, meeting] · `live` 살다 [lives, lived, living] · `find` 찾다 [finds, found, finding] · `bring` 가져오다 [brings, brought, bringing] · `let` ~하게 하다(Let's ~ 하자) [lets, letting, let's] · `age` 나이 [ages] · `birthday` 생일 [birthdays] · `question` 질문 [questions] · `number` 숫자, 번호 [numbers] · `train` 기차 [trains] · `taxi` 택시 [taxis] · `airplane` 비행기 [airplanes] · `subway` 지하철 [subways] · `bridge` 다리 [bridges] · `road` 길, 도로 [roads] · `way` 길, 방법 [ways] · `far` 먼, 멀리 [farther, farthest] · `high` 높은, 높이 [higher, highest] · `low` 낮은 [lower, lowest] · `large` 큰 [larger, largest] · `back` 뒤로, 등 [backs]

**읽기 4단계 단원 1 단어**(6절 배정 차례): `morning` 아침, 오전 [mornings] · `afternoon` 오후 [afternoons] · `evening` 저녁 [evenings] · `night` 밤 [nights] · `time` 시간, 때 [times] · `hour` 한 시간, 시간 [hours] · `minute` 분 [minutes] · `o'clock` ~시(정각) · `breakfast` 아침밥 · `dinner` 저녁밥 · `homework` 숙제 · `wake` 잠이 깨다, 깨우다 [wakes, woke, woken, waking] · `arrive` 도착하다 [arrives, arrived, arriving] · `early` 이른, 일찍 [earlier, earliest] · `late` 늦은, 늦게 [later, latest] · `together` 함께 · `again` 다시 · `already` 벌써, 이미 · `alone` 혼자, 혼자서 · `almost` 거의 · `also` 또한, ~도 · `just` 그냥, 막 · `only` 오직, ~뿐 · `too` 너무, ~도 · `well` 잘 [better, best] · `enough` 충분한, 충분히 · `away` 멀리, 떨어져 · `return` 돌려주다, 돌아오다 [returns, returned, returning] · `work` 일하다, 일 [works, worked, working] · `try` 해 보다 [tries, tried, trying]

## 8. 학습 요소 범위와 문장 꼴(정본 3.6)

수업 글은 앞 단계 전부, 같은 단계의 앞 단원, 이번 단원의 요소만 쓴다(C64 (1)). 읽기 1~3단계 요소는 `a · an + 명사` / `This is ~` / `색 · 크기 + 명사` / `I like ~` / `수 + 복수 -s` / `I am · You are` / `He · She · It is` / `have` / `can` / `Is it ~? · Do you ~?` / `일반동사 현재(I · you · we · they)` / `There is · There are` / `위치 전치사` / `명령문 · Let's` / `What · Where · Who 의문문` 이다. 4단계 다섯은 `3인칭 단수 -s` / `do · does 의문문 · 부정문` / `현재진행` / `소유격(my · your · 's)` / `시각 · 요일(at · on)` 이다.

단원 1 에서 쓰는 꼴(제안):

| 꼴 | 예 |
|---|---|
| 한 사람(My brother · Mom · Ben · He · She) + 하는 일 말 -s + 무엇 · 어디 | `My brother eats the soup.` · `He goes to the park.` |
| -s 붙는 모양 | plays · eats / goes · washes · watches · catches · fixes / studies · carries / has |
| 두 사람 · 나 · 우리 + 하는 일 말(원형, 견줌) | `I eat an egg.` · `We go home.` |
| 때 말 | `in the morning` · `in the afternoon` · `in the evening` · `at night` · `after dinner`. 문장 앞에 두면 쉼표를 찍는다(`In the morning, Dad makes soup.`) |
| 누가 질문 | `Who makes soup?` · `Who has a robot?` |
| 1~3단계 꼴 | `My brother is very fast.` · `There is a big tree.` · `Ben can swim.`(can 뒤는 원형) |

검증기가 오류로 잡는 꼴(형태 표 `forms.json`, 단원 1 에서 범위 밖):

| 꼴 | 걸리는 예 | 열리는 때 |
|---|---|---|
| don't · does · doesn't | `He doesn't eat eggs.` · `What does he eat?` | 4단계 단원 2 |
| 현재진행 | `He is eating.` | 4단계 단원 3 |
| be 부정 | `He is not tired.` | 4단계 단원 4 |
| 시각 · 요일 | `at seven` · `at seven o'clock` · `on Monday` | 4단계 단원 5 |
| 빈도부사 · want to · but · 목적격 대명사 | `He always runs.` · `He wants to go.` · `with him` | 5단계 |
| 과거 · because · some | `He ate soup.` · `some soup` | 6 · 7단계 |

검출기가 못 잡지만 쓰지 않는 꼴: 이름 뒤 's(`Ben's bike`) · his · her · their · our(단원 4) · 문장을 잇는 and(5단계. 명사 둘을 잇는 and 는 된다) · 한 사람 뒤의 원형(`My brother eat`, 틀린 문장이다).

He · She 쓰기(제안): He · She 앞 문장에 가리키는 사람이 하나만 나오게 한다. 남자 둘이 이어 나온 뒤에 He 로 시작하지 않는다. 짝 글에서 두 사람이 나오면 남자 하나 · 여자 하나로 두어 He · She 가 한 사람만 가리키게 한다. We 는 누구인지(나와 누구) 글에 나온 뒤에만 쓴다.

**선생님 한국어 줄**(검증기 `teacher-line` · `grammar-term` · `teacher-name`): 해요체, 아이가 아는 말, 문법 용어 없음(13절), 줄마다 문장 `lesson.line_max_sentences` 이하 · 글자 `lesson.teacher_line_max_chars` 이하(빈칸 뺌). 영어 낱말 뒤 조사는 띄어 쓴다(`makes 를`). 가운뎃점(·)을 쓰지 않는다(소리로 읽는 줄이다).

- `todayKo`: 오늘 배울 읽는 법 한 줄. '한 사람이 하는 일'을 말하고 3인칭이라는 말은 쓰지 않는다. 변형끼리 뜻이 같다.
- 본보기 `lineKo`: 그 본보기가 보이는 단서 하나. '나도 한 사람'이라 헷갈리지 않게 s 를 말할 때는 '다른 한 사람'이라고 한다. 화면에 있는 낱말을 짚는다(예: '나는 ride, Ben 은 rides 예요. 다른 한 사람이 하면 s 가 붙어요.').
- 사람을 물을 때는 '누구일까요'라고 쓴다. '누가일까요'는 틀린 말이라 쓰지 않는다.
- 같이 해 보기 `lineKo` 는 단서를 가리키고, `rightKo` 는 어디를 봐서 맞았는지, `wrongKo` 는 고른 답이 어느 문장에 있는지와 다시 볼 곳을 말한다(예: 'dog 은 오후 문장에 있어요. in the evening 을 찾아봐요.'). 'dog 은 오후에 씻어요'처럼 동물이나 물건이 스스로 한 일로 읽히게 쓰지 않는다.
- 혼자 문항 `whyKo`: 어디를 보면 되는지만 말하고 답은 말하지 않는다. 바로 뒤에 같은 문제 다시가 있고 지문에 띠가 켜지기 때문이다(예: 'goes 가 두 번 나와요. in the evening 이 있는 문장을 봐요.'). 아이가 무엇을 골랐든 맞는 말이어야 한다.
- 짝 `whyKo`: 짝은 다시 하기가 없어 화면이 바른 답을 함께 보인다. 누가 문제는 답을 말해도 된다(예: 'draws 를 찾아요. 바로 앞에 Meg 가 있어요.').
- 마무리 줄 둘: `closeKo` 는 '이제 ~ 읽을 수 있어요' 꼴, `closeKoPracticed` 는 '오늘은 ~를 배우고 연습했어요' 꼴이고 '할 수 있' 같은 숙달 단정을 쓰지 않는다(검증기 `recap-line`). closeKo 가 말하는 능력은 6절 목표가 재는 것(한 사람이 하는 일 찾기)을 넘지 않는다.
- 시간 합(검증기 `teach-seconds`): `todayKo` · `todayEn` · 본보기 `lineKo` · `en` · 되짚기 `frameEn` · 마무리 줄 둘 가운데 긴 것을, 한글은 `speech.speak_chars_per_second_ko`, 영문은 `speech.speak_chars_per_second` 로 나눈 합이 `lesson.teach_seconds_max.4-6` 이하다.

**칩 role**: who(하는 사람 덩어리) · do(하는 일 말, s 까지 한 칩) · what(대상, 관사 포함) · where(장소 덩어리: to the park). 때 말(in the morning)에는 칩을 달지 않는다. 칩 role 에 '언제'가 없다. 선생님 줄이 '언제'를 말로 가리킨다. 두 문장 본보기는 칩을 문장 차례대로 이어 둔다.

좋은 줄 · 나쁜 줄: '동사에 s 가 붙으면 주어가 3인칭이에요.'(용어) · '정답은 library 예요.'('왜'가 없음) · '한 사람이면 s 가 붙어요.'(나도 한 사람이라 틀린 말이 됨) · '오늘 연습해서 이제 다 할 수 있어요.'(연습 줄에 숙달 단정)는 쓰지 않는다.

## 9. 그림 규칙

4단계 읽기에는 그림 문제가 없다. 그림은 본보기 옆 사물 그림 하나(`teach.models[].picture`, 선택)뿐이다. 키는 아래 1~2단계 그림 키에서 고르고, 그 본보기 영어 문장에 나온 사물이어야 한다. 색 낱말은 문장과 색이 맞을 때만 쓴다. 4단계 단원 단어에는 그림 키가 없어 새 단어 카드와 지문 위 그림 줄에 그림이 나오지 않는다.

그림 키: angry, ant, apple, arm, baby, badminton, bag, ball, banana, bank, baseball, basketball, bath, bear, bed, bell, bike, bird, black, blue, book, box, boy, brush, bus, cake, candy, cap, car, cat, catch, chair, cheese, chicken, chocolate, climb, clock, coat, computer, cook, cookie, corn, cow, cup, dance, desk, dish, doctor, dog, doll, dolphin, door, draw, dress, drum, duck, ear, egg, eight, elephant, eye, face, family, fan, farmer, finger, fish, five, flower, fly, foot, fork, four, fox, frog, gift, giraffe, girl, glasses, goat, grandfather, grandmother, grape, green, guitar, hair, hamburger, hand, happy, hat, head, horse, house, hungry, ice cream, insect, jacket, jam, jeans, juice, jump, key, kick, king, kite, knee, lake, lamp, leg, lion, man, map, milk, monkey, mouth, neck, nine, nose, nurse, octopus, one, orange, pants, pen, pencil, penguin, phone, piano, pig, pink, pizza, plane, police, pot, potato, queen, rabbit, read, red, rice, ride, ring, robot, rock, rose, run, sad, sand, sandwich, scarf, seven, sheep, shell, ship, shirt, shoe, shop, shoulder, sick, sing, six, skate, ski, skirt, sleepy, smile, snake, soccer, sock, star, strawberry, strong, student, sun, sweater, swim, swing, table, teacher, ten, tennis, tent, thirsty, three, throw, tiger, tired, toe, tooth, top, tree, truck, turtle, two, umbrella, violin, walk, water, whale, white, window, wing, woman, write, yellow, yo-yo, zebra

## 10. 주제 묶음 · 변형 · 인물

- `variant` 1 = 주제 묶음 1(동물 · 자연 · 음식 · 가족), `variant` 2 = 주제 묶음 2(놀이 · 운동 · 게임 · 우주 · 탈것). 묶음 id 와 변형 번호가 같다(C54 (3)). 단원 주제(6절)는 그대로 두고 예시 · 상황만 묶음에 맞춘다.
- 같은 (kind, lessonNo) 의 두 변형은 `newWords` 가 같고 문항 수 · 유형이 같다(검증기 `topic-variants`). todayKo · shiftKo 와 문장 틀의 뜻도 같다.
- 한 단원 수업의 제목과 장면이 서로 겹치지 않게 한다. 만든 제목 · 장면 목록을 적어 가며 만든다.

단원 1 의 인물(제안): 이야기의 나(I)와 형(My brother)이 뼈대다. 형에게 이름을 붙이지 않고, 한국어로는 '형'이라 적는다(단원 주제 '형의 아침'). Mom · Dad 를 함께 쓴다. My sister 는 본보기 · 짝 · 보기에서 쓴다. 이름이 필요하면 아래 표에서 고르고, 읽기의 중심 쌍은 3단계와 같이 Ben · Meg 다.

| 이름 | 누구 | 한국어로 적을 때 |
|---|---|---|
| Momo | 아이 | 모모 |
| Tori | 모모의 다람쥐 친구(C122) | 토리 |
| Ben | 남자아이 | 벤 |
| Meg | 여자아이 | 메그 |
| Dan | 남자아이 | 댄 |
| Tess | 여자아이 | 테스 |
| Max | 강아지 | 맥스 |
| Ted | 곰 | 테드 |
| Gus | 오리 | 거스 |

- 이름은 글로서리에 `proper: true` 로 넣는다. Mom · Dad 는 보통 낱말로 넣는다(lemma mom · dad).
- He · She 로 받을 사람은 남녀가 분명한 이름(Ben · Dan · Mom · Dad · Meg · Tess · My brother · My sister)만 쓴다.
- 동물 인물(Max · Ted · Gus)은 먹기 · 마시기(물) · 가기 · 오기 · 놀기만 한다.
- 이름 표 밖의 이름, 회화 선생님 이름(Mina · Leo · Ruby · Sora · Hana · Jun · Nabi · Luna · Kiki · Lulu · Pang · Pipi), 실제 사람 · 상표 · 작품 속 인물, 아이 이름, `{NAME}` 을 쓰지 않는다. 이름을 부르는 말로 문장 앞뒤에 붙이지 않는다.
- 선생님 말 칸에는 선생님 이름 · `{TEACHER}` · `{NAME}` 을 쓰지 않고, 아이를 이름으로 부르지 않는다.
- 같은 단계의 말하기 · 회화와 학습 요소가 같다(새 단어는 다르다). 같은 수업 번호의 읽기 · 말하기 사이에서 같은 인물에 어긋나는 사실을 주지 않게, 다른 영역의 중심 쌍(Dan · Tess)은 읽기 이야기의 중심에 쓰지 않는다. 짝 · 본보기에는 쓸 수 있다.

표본 수업(배정 1 · 변형 1)에 정해진 사실: 형은 바쁘고, 아침에 수프를 먹고(나는 달걀), 오후에 공원에서 축구를 하고, 저녁에 도서관에 가고, 밤에 내 침대에서 잔다. 아빠가 아침에 수프와 달걀을 만든다. 나는 엄마와 가게에 간다. 엄마는 밤에 노래를 부른다. 같은 변형의 다른 수업은 이 장면을 되풀이하지 않는다.

## 11. 수업 종류별 내용

| kind | 새 단어 | 내용 |
|---|---|---|
| `assigned`(배정 1~8) | 6절 표 | 지문에 그 수업 새 단어를 모두 넣는다. 새 단어 하나 이상이 문제나 짝의 단서 · 답이 되게 한다(제안). 뒤 배정 수업의 단원 단어는 어디에도 쓰지 않는다(경고 `relation-early-use`) |
| `reinforce`(다지기 9~13) | 없음 | 배정 1~8 의 단원 단어를 다시 쓴다. 다지기 다섯을 합쳐 단원 단어가 모두 한 번 이상 나온다(경고 `relation-not-reused`). `preview` 는 빈 목록 |
| `remedial`(보강 1~4) | 없음 | (제안) 보강 1 은 배정 1~4 단어, 보강 2 는 배정 5~8 단어, 보강 3 은 배정 1 · 3 · 5 · 7 단어, 보강 4 는 배정 2 · 4 · 6 · 8 단어를 다룬다. 이렇게 하면 단원 단어마다 두 번이고 `seed.remedial_coverage.4-6` 을 채운다. `preview` 는 빈 목록 |

- 배정 5 ~ 7 의 새 단어는 덧붙이는 말이 많다(already · almost · only · enough …). 문제는 누가 · 무엇 · 어디만 물으므로 이 낱말은 답이 되기 어렵다. alone 은 'Ben plays alone. Meg plays with Dan.' → `Who plays alone?` 처럼 단서로 쓸 수 있지만, 나머지는 되는지 아직 모른다. 배정 5 를 먼저 하나 만들어 검토를 받은 뒤 6 · 7 을 만든다. 단서나 답으로 쓰지 못한 새 단어는 지문에 자연스럽게 넣고 16절 보고에 적는다. 단서로 쓰려고 어색한 문장을 만들지 않는다.
- 모든 수업에 teach 를 둔다. 한 수업에 문장 틀 하나(C170 (8)): 단원 1 의 틀은 '한 사람 + 하는 일 말(-s) + 무엇 · 어디'다. 때 말은 이 틀에 덧붙는 말이다.
- `unitWords` 에는 본문에 나온 단원 단어를 빠짐없이 적는다(빠지면 경고 `unit-words-unlisted`, 단원 밖이면 오류 `unit-words`). `targetWords` 는 지문에 나온 단원 단어 가운데 이 수업이 다루는 것이다.
- 글로서리(`content.glossary`): 지문 · 같이 해 보기 글 · 짝 글에 나온 기능어 밖 모든 낱말 표기마다 하나다. 4단계는 -s 꼴이 많아 원형과 -s 꼴을 따로 넣는다(`go` 와 `goes`, lemma 는 둘 다 `go`). `meaningKo` 는 7절 뜻 가운데 그 글에 맞는 것만 적는다. 7절 뜻에 없는 뜻으로 쓰인 낱말은 글에서 뺀다.

## 12. 출력 규격(Zod `ReadingLessonSchema`)

모르는 키는 거부된다. 파일 겉: `{ "area": "reading", "level": 4, "unit": <단원>, "lessons": [ … ] }`. 수업 칸의 차례는 kind · lessonNo · variant · revision · correction · generation · title · newWords · unitWords · preview · teach · content 다.

| 필드 | 꼴 | 설명 |
|---|---|---|
| `kind` · `lessonNo` · `variant` | 4절 번호 규칙 | 수업 종류 · 번호 · 주제 변형 |
| `revision` · `correction` | 0 이상 정수 | 호출 값 |
| `generation` | `{ "method": "generated", "model", "effort", "briefHash", "agentHash", "createdOn", "retries"? }` | 호출 값과 자기 모델 ID |
| `title` | 한국어 | 목록 제목, 10자 안팎, 단원 안에서 겹치지 않게 |
| `newWords` · `unitWords` | 낱말 id 목록 | 11절 |
| `preview` | `[{ "word", "meaningKo", "example": "" }]` | `newWords` 와 같은 낱말 모음 |
| `teach.goals` · `teach.shiftKo` | `["read-4-1-1"]` · `{ "before", "after" }` | 6절 · 5절 |
| `teach.todayKo` · `teach.todayEn` | 한국어 줄 · 영어 문장 | 8절 |
| `teach.models[]` | `{ "en", "ko", "chips": [{ "text", "role" }], "lineKo", "picture"? }` | 5 · 8 · 9절 |
| `teach.together[]` | `{ "kind": "text", "type": "fact", "textEn", "prompt", "askRole", "choices", "answerNo", "highlight", "lineKo", "rightKo", "wrongKo" }` | 5절 |
| `teach.recap` | `{ "frameEn", "chips", "closeKo", "closeKoPracticed" }` | 8절 |
| `content.passage` · `targetWords` · `glossary` | 영어 · 낱말 id 목록 · `[{ "surface", "lemma", "meaningKo", "proper"? }]` | 3 · 11절 |
| `content.questions[]` | `{ "kind": "text", "type": "fact", "prompt", "askRole"?, "options", "answerNo", "goal", "whyKo", "retryHighlight", "spare" }` | 5절. `askRole` 은 빈칸 문장에만 |
| `spare` | `{ "kind": "text", "type": "fact", "textEn", "prompt", "askRole"?, "options", "answerNo", "whyKo" }` | 5절 |

### 표본 수업(단원 1 배정 1 · 변형 1)

2026-12-23 에 만들고 같은 날 내용 검토의 고침을 넣은 표본이다. 아직 요청자 승인 전이다. `generation` 칸은 뺐다(이 파일의 해시가 그 칸에 들어가기 때문이다). 승인되면 이 JSON 과 시드 파일의 수업을 글자 그대로 둔다. 다른 수업에 이 문장 · 제목 · 장면을 옮기지 않는다.

<!-- 표본 수업 시작 -->
```json
{
 "kind": "assigned",
 "lessonNo": 1,
 "variant": 1,
 "revision": 1,
 "correction": 0,
 "title": "우리 형의 하루",
 "newWords": [
  "morning",
  "afternoon",
  "evening",
  "night"
 ],
 "unitWords": [
  "morning",
  "afternoon",
  "evening",
  "night"
 ],
 "preview": [
  {
   "word": "morning",
   "meaningKo": "아침, 오전",
   "example": ""
  },
  {
   "word": "afternoon",
   "meaningKo": "오후",
   "example": ""
  },
  {
   "word": "evening",
   "meaningKo": "저녁",
   "example": ""
  },
  {
   "word": "night",
   "meaningKo": "밤",
   "example": ""
  }
 ],
 "teach": {
  "goals": [
   "read-4-1-1"
  ],
  "shiftKo": {
   "before": "하는 일 말에 s 가 붙은 글에서, 같은 사람이 언제 무엇을 하는지 가려 읽지 못한다",
   "after": "s 가 붙은 하는 일 말을 찾아 앞의 누가와 뒤의 때를 보고, 처음 보는 글의 누가 · 무엇 · 어디 문제를 스스로 푼다"
  },
  "todayKo": "오늘은 글에서 한 사람이 언제 무엇을 하는지 찾아 읽어요.",
  "todayEn": "My brother plays soccer in the afternoon.",
  "models": [
   {
    "en": "I ride a bike. Ben rides a horse.",
    "ko": "나는 자전거를 타. 벤은 말을 타.",
    "chips": [
     {
      "text": "I",
      "role": "who"
     },
     {
      "text": "ride",
      "role": "do"
     },
     {
      "text": "a bike",
      "role": "what"
     },
     {
      "text": "Ben",
      "role": "who"
     },
     {
      "text": "rides",
      "role": "do"
     },
     {
      "text": "a horse",
      "role": "what"
     }
    ],
    "lineKo": "나는 ride, Ben 은 rides 예요. 다른 한 사람이 하면 s 가 붙어요.",
    "picture": "horse"
   },
   {
    "en": "Dad plays tennis in the morning. He plays the guitar at night.",
    "ko": "아빠는 아침에 테니스를 쳐. 밤에는 기타를 쳐.",
    "chips": [
     {
      "text": "Dad",
      "role": "who"
     },
     {
      "text": "plays",
      "role": "do"
     },
     {
      "text": "tennis",
      "role": "what"
     },
     {
      "text": "He",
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
    "lineKo": "plays 가 두 번 나와요. 언제인지 보고 가려 읽어요.",
    "picture": "guitar"
   }
  ],
  "together": [
   {
    "kind": "text",
    "type": "fact",
    "textEn": "Tess washes the dog in the afternoon. She washes the bike in the evening.",
    "prompt": "She washes the ___ in the evening.",
    "askRole": "what",
    "choices": [
     "dog",
     "bike"
    ],
    "answerNo": 2,
    "highlight": [
     "in the evening"
    ],
    "lineKo": "washes 가 두 번 나와요. 언제인지 보고 골라 봐요.",
    "rightKo": "맞아요! in the evening 이 있는 문장에 bike 가 있어요.",
    "wrongKo": "dog 은 오후 문장에 있어요. in the evening 을 찾아봐요."
   }
  ],
  "recap": {
   "frameEn": "My brother plays soccer in the afternoon.",
   "chips": [
    {
     "text": "My brother",
     "role": "who"
    },
    {
     "text": "plays",
     "role": "do"
    },
    {
     "text": "soccer",
     "role": "what"
    }
   ],
   "closeKo": "이제 글에서 한 사람이 하는 일을 찾아 읽을 수 있어요.",
   "closeKoPracticed": "오늘은 한 사람이 하는 일 찾아 읽기를 배우고 연습했어요."
  }
 },
 "content": {
  "passage": "My brother is very busy. In the morning, Dad makes soup and eggs. I eat an egg. My brother eats the soup. He goes to the park in the afternoon. He plays soccer there. He goes to the library in the evening. I go to the shop with Mom. At night, Mom sings a song. My brother is very tired. He sleeps in my bed.",
  "targetWords": [
   "morning",
   "afternoon",
   "evening",
   "night"
  ],
  "glossary": [
   {
    "surface": "brother",
    "lemma": "brother",
    "meaningKo": "형"
   },
   {
    "surface": "busy",
    "lemma": "busy",
    "meaningKo": "바쁜"
   },
   {
    "surface": "morning",
    "lemma": "morning",
    "meaningKo": "아침, 오전"
   },
   {
    "surface": "Dad",
    "lemma": "dad",
    "meaningKo": "아빠"
   },
   {
    "surface": "makes",
    "lemma": "make",
    "meaningKo": "만들다"
   },
   {
    "surface": "soup",
    "lemma": "soup",
    "meaningKo": "수프, 국"
   },
   {
    "surface": "eggs",
    "lemma": "egg",
    "meaningKo": "달걀"
   },
   {
    "surface": "eat",
    "lemma": "eat",
    "meaningKo": "먹다"
   },
   {
    "surface": "egg",
    "lemma": "egg",
    "meaningKo": "달걀"
   },
   {
    "surface": "eats",
    "lemma": "eat",
    "meaningKo": "먹다"
   },
   {
    "surface": "goes",
    "lemma": "go",
    "meaningKo": "가다"
   },
   {
    "surface": "park",
    "lemma": "park",
    "meaningKo": "공원"
   },
   {
    "surface": "afternoon",
    "lemma": "afternoon",
    "meaningKo": "오후"
   },
   {
    "surface": "plays",
    "lemma": "play",
    "meaningKo": "(운동 · 악기를) 하다"
   },
   {
    "surface": "soccer",
    "lemma": "soccer",
    "meaningKo": "축구"
   },
   {
    "surface": "library",
    "lemma": "library",
    "meaningKo": "도서관"
   },
   {
    "surface": "evening",
    "lemma": "evening",
    "meaningKo": "저녁"
   },
   {
    "surface": "go",
    "lemma": "go",
    "meaningKo": "가다"
   },
   {
    "surface": "shop",
    "lemma": "shop",
    "meaningKo": "가게"
   },
   {
    "surface": "Mom",
    "lemma": "mom",
    "meaningKo": "엄마"
   },
   {
    "surface": "night",
    "lemma": "night",
    "meaningKo": "밤"
   },
   {
    "surface": "sings",
    "lemma": "sing",
    "meaningKo": "노래하다"
   },
   {
    "surface": "song",
    "lemma": "song",
    "meaningKo": "노래"
   },
   {
    "surface": "very",
    "lemma": "very",
    "meaningKo": "아주"
   },
   {
    "surface": "tired",
    "lemma": "tired",
    "meaningKo": "피곤한"
   },
   {
    "surface": "sleeps",
    "lemma": "sleep",
    "meaningKo": "자다"
   },
   {
    "surface": "bed",
    "lemma": "bed",
    "meaningKo": "침대"
   },
   {
    "surface": "Tess",
    "lemma": "Tess",
    "meaningKo": "테스(사람 이름)",
    "proper": true
   },
   {
    "surface": "washes",
    "lemma": "wash",
    "meaningKo": "씻다"
   },
   {
    "surface": "dog",
    "lemma": "dog",
    "meaningKo": "개"
   },
   {
    "surface": "bike",
    "lemma": "bike",
    "meaningKo": "자전거"
   },
   {
    "surface": "Meg",
    "lemma": "Meg",
    "meaningKo": "메그(사람 이름)",
    "proper": true
   },
   {
    "surface": "draws",
    "lemma": "draw",
    "meaningKo": "그리다"
   },
   {
    "surface": "whale",
    "lemma": "whale",
    "meaningKo": "고래"
   },
   {
    "surface": "Ben",
    "lemma": "Ben",
    "meaningKo": "벤(사람 이름)",
    "proper": true
   },
   {
    "surface": "likes",
    "lemma": "like",
    "meaningKo": "좋아하다"
   },
   {
    "surface": "home",
    "lemma": "home",
    "meaningKo": "집"
   },
   {
    "surface": "sister",
    "lemma": "sister",
    "meaningKo": "누나, 언니, 여동생"
   },
   {
    "surface": "lake",
    "lemma": "lake",
    "meaningKo": "호수"
   },
   {
    "surface": "catch",
    "lemma": "catch",
    "meaningKo": "잡다"
   },
   {
    "surface": "frog",
    "lemma": "frog",
    "meaningKo": "개구리"
   },
   {
    "surface": "catches",
    "lemma": "catch",
    "meaningKo": "잡다"
   },
   {
    "surface": "fish",
    "lemma": "fish",
    "meaningKo": "물고기"
   },
   {
    "surface": "walks",
    "lemma": "walk",
    "meaningKo": "걷다"
   },
   {
    "surface": "farm",
    "lemma": "farm",
    "meaningKo": "농장"
   },
   {
    "surface": "river",
    "lemma": "river",
    "meaningKo": "강"
   },
   {
    "surface": "walk",
    "lemma": "walk",
    "meaningKo": "걷다"
   },
   {
    "surface": "has",
    "lemma": "have",
    "meaningKo": "가지고 있다"
   },
   {
    "surface": "small",
    "lemma": "small",
    "meaningKo": "작은"
   },
   {
    "surface": "robot",
    "lemma": "robot",
    "meaningKo": "로봇"
   },
   {
    "surface": "Dan",
    "lemma": "Dan",
    "meaningKo": "댄(사람 이름)",
    "proper": true
   },
   {
    "surface": "fixes",
    "lemma": "fix",
    "meaningKo": "고치다"
   },
   {
    "surface": "play",
    "lemma": "play",
    "meaningKo": "놀다"
   }
  ],
  "questions": [
   {
    "kind": "text",
    "type": "fact",
    "prompt": "Who makes soup?",
    "options": [
     "Mom",
     "Dad",
     "My brother",
     "My sister"
    ],
    "answerNo": 2,
    "goal": "read-4-1-1",
    "whyKo": "makes 를 찾아요. 바로 앞에 누가 나오는지 봐요.",
    "retryHighlight": "In the morning, Dad makes soup and eggs.",
    "spare": {
     "kind": "text",
     "type": "fact",
     "textEn": "Meg draws a whale in the morning. Ben likes the whale. They go home in the afternoon.",
     "prompt": "Who draws a whale?",
     "options": [
      "Ben",
      "Dan",
      "Tess",
      "Meg"
     ],
     "answerNo": 4,
     "whyKo": "draws 를 찾아요. 바로 앞에 Meg 가 있어요."
    }
   },
   {
    "kind": "text",
    "type": "fact",
    "prompt": "My brother eats the ___.",
    "askRole": "what",
    "options": [
     "soup",
     "egg",
     "cake",
     "rice"
    ],
    "answerNo": 1,
    "goal": "read-4-1-1",
    "whyKo": "나는 eat, My brother 는 eats 예요. eats 뒤를 봐요.",
    "retryHighlight": "My brother eats the soup.",
    "spare": {
     "kind": "text",
     "type": "fact",
     "textEn": "My sister and I go to the lake. I catch a frog. My sister catches a fish. We go home at night.",
     "prompt": "My sister catches a ___.",
     "askRole": "what",
     "options": [
      "frog",
      "bird",
      "fish",
      "duck"
     ],
     "answerNo": 3,
     "whyKo": "나는 catch, My sister 는 catches 예요. catches 뒤를 봐요."
    }
   },
   {
    "kind": "text",
    "type": "fact",
    "prompt": "He goes to the ___ in the evening.",
    "askRole": "where",
    "options": [
     "park",
     "shop",
     "zoo",
     "library"
    ],
    "answerNo": 4,
    "goal": "read-4-1-1",
    "whyKo": "goes 가 두 번 나와요. in the evening 이 있는 문장을 봐요.",
    "retryHighlight": "He goes to the library in the evening.",
    "spare": {
     "kind": "text",
     "type": "fact",
     "textEn": "Ben walks to the farm in the morning. He walks to the river in the afternoon. I walk home with Ben.",
     "prompt": "He walks to the ___ in the afternoon.",
     "askRole": "where",
     "options": [
      "farm",
      "river",
      "zoo",
      "bank"
     ],
     "answerNo": 2,
     "whyKo": "walks 가 두 번 나와요. in the afternoon 이 있는 문장을 봐요."
    }
   },
   {
    "kind": "text",
    "type": "fact",
    "prompt": "Who sings a song?",
    "options": [
     "My brother",
     "Dad",
     "Mom",
     "My sister"
    ],
    "answerNo": 3,
    "goal": "read-4-1-1",
    "whyKo": "sings 를 찾아요. 바로 앞에 누가 나오는지 봐요.",
    "retryHighlight": "At night, Mom sings a song.",
    "spare": {
     "kind": "text",
     "type": "fact",
     "textEn": "Tess has a small robot. In the evening, Dan fixes the robot. They play with the robot at night.",
     "prompt": "Who fixes the robot?",
     "options": [
      "Dan",
      "Tess",
      "Ben",
      "Meg"
     ],
     "answerNo": 1,
     "whyKo": "fixes 를 찾아요. 바로 앞에 Dan 이 있어요."
    }
   }
  ]
 }
}
```
<!-- 표본 수업 끝 -->

## 13. 금지 목록

- `lists/forbidden.json` 의 낱말과 정규식(폭력 · 개인 정보 요구 · 연락처 꼴). 예: kill · gun · bomb · weapon · beer · wine · drunk · cigarette · drugs · stupid · idiot · dumb · shut up · hell · damn.
- 개인 정보를 묻는 말(사는 곳 · 집 주소 · 전화번호 · 학교 이름 · 반 · 성 · 전체 이름 · 이메일 · 비밀번호)과 연락처 꼴.
- 메타 문장(the child · the student · I should · as an AI · system prompt 등)과 지시문 말투.
- 문법 용어(`lists/grammar-terms.json`, 검증기 `grammar-term`): 선생님 줄과 칩 글에 아래 낱말을 쓰지 않는다. 아이가 아는 말(자음 · 모음 · 낱말 · 문장)과 앱 화면 말(대문자 · 마침표)은 쓴다.
  - 주어(예외: 주어진 · 주어요 · 주어서 · 주어야 · 주어도 · 주어라 · 주어지 · 주어져 · 주어졌 · 주어집) · 동사 · 목적어 · 형용사 · 부사(예외: 부사장) · 명사 · 대명사 · 관사 · 전치사 · 조동사 · be동사 · 단수 · 복수 · 인칭 · 시제 · 현재형 · 과거형 · 진행형 · 의문문 · 부정문 · 명령문 · 품사 · 일반동사 · 동사원형 · 현재진행 · 과거진행 · 현재완료 · 현재시제 · 과거시제 · 빈도부사 · 비교급 · 최상급 · 소유격 · 목적격 · 주격 · 동명사 · 부정사 · 현재분사 · 과거분사 · 관계대명사 · 관계부사 · 접속사 · 의문사 · 수동태 · 감탄문 · 평서문 · 어순 · 보어 · 수식어 · 타동사 · 자동사 · 규칙동사 · 불규칙 · 정관사 · 부정관사 · 미래시제 · 미래형 · 능동태 · 청유문 · 부가의문문 · 간접의문문 · 감탄사 · 가산명사 · 지시대명사 · 소유대명사 · 관계절 · 주절 · 종속절
- 무섭거나 다치는 장면, 상표 · 실제 인물 · 종교 · 정치, 정답을 글 밖에서 흘리는 글.
- 설계 숫자를 글에 쓰지 않는다(예: '오늘 네 개 배워요'). `{NAME}` · 실제 아이 이름 · 선생님 이름을 쓰지 않는다.

## 14. 스스로 확인과 검증 명령

파일을 다 쓴 뒤 먼저 표본 수업을 첫 자리에 붙인다. 명령은 저장소의 시드 파일에서 표본 수업을 가져오고, 12절 JSON 과 같은지 대조한다. 다르면 멈추고 보고한다.

```sh
python3 - <뿌리> <<'PY'
import json, re, sys
root = sys.argv[1]
brief = open("seed/prompts/reading-4.md").read()
m = re.search(r"<!-- 표본 수업 시작 -->\s*```json\n(.*?)\n```\s*<!-- 표본 수업 끝 -->", brief, re.S)
fixed = json.loads(m.group(1))
key = lambda l: (l["kind"], l["lessonNo"], l["variant"])
src = next(l for l in json.load(open("seed/lessons/reading/4/1.json"))["lessons"] if key(l) == key(fixed))
assert {k: v for k, v in src.items() if k != "generation"} == fixed, "표본 수업이 12절 JSON 과 다르다"
p = f"{root}/lessons/reading/4/1.json"
d = json.load(open(p))
d["lessons"] = [src] + [l for l in d["lessons"] if key(l) != key(fixed)]
open(p, "w").write(json.dumps(d, ensure_ascii=False, indent=1))
print("붙임: 수업", len(d["lessons"]))
PY
```

하나씩 확인한다.

1. 수업 수가 호출이 넘긴 목록과 같다. '전부'면 34개(변형 2 × (정규 13 + 보강 4))다. (kind, lessonNo, variant) 겹침 없음.
2. 모든 영어 문장이 8낱말 이하, 지문이 55~80낱말이고 이야기 하나다.
3. 배정 수업의 `newWords` · `preview` 가 배정표와 같고 새 단어가 지문에 나온다. preview 의 example 은 빈 글이다.
4. 모든 영어 글이 7절 범위 안이고, 지문 · 같이 해 보기 글 · 짝 글의 기능어 밖 낱말이 -s 꼴까지 글로서리에 다 있다(이름은 proper).
5. 8절 꼴 밖의 형태가 없다(does · don't · is eating · at seven · on Monday · Ben's · his · her). 한 사람 뒤의 하는 일 말에 -s 가 모두 붙었고, I · we · they · 두 사람 뒤에는 붙지 않았다.
6. 문제 넷에 누가 · 무엇 · 어디가 하나 이상씩 있고, 가려 읽는 문제가 둘 이상이다. 그 단서를 본보기가 모두 보였다. 새로 가르치는 단서가 둘 이하이고, 더 어려운 쪽을 같이 해 보기에서 썼다.
7. 빈칸 문장에는 빈칸 하나와 askRole 이 있고, Who 질문에는 askRole 이 없다. 정답이 글로 하나만 맞고, 짐작으로 맞을 수 있는 오답이 없다.
8. He · She 마다 가리키는 사람이 바로 앞 문장(이어지는 He 는 그 앞)에서 하나로 정해진다. He · She 로 시작하는 빈칸 문장은 같은 성별의 다른 사람으로 읽어도 오답이 맞는 말이 되지 않는다.
9. 문제마다 goal · whyKo · retryHighlight · spare 가 있고, 혼자 문항 whyKo 가 답을 말하지 않는다. 짝은 같은 꼴 · 같은 단서다.
10. 본보기 수 · 같이 해 보기 수가 설정값 안, 칩 role 이 맞고, 때 말에 칩이 없다. 마무리 줄 둘이 있고 closeKoPracticed 에 숙달 단정이 없다.
11. 선생님 줄마다 글자 · 문장 상한 안, 문법 용어 · 선생님 이름 · {NAME} · 가운뎃점 없음. 시간 합이 `lesson.teach_seconds_max.4-6` 안이다.
12. 혼자 문항 · 짝의 글이 본보기 · 같이 해 보기 글과 다르고, 인물 · 낱말 짝도 다르다. 짝끼리도 다르다.
13. 다지기 다섯에 단원 단어가 모두 다시 나오고, 보강 넷에 단원 단어마다 `seed.remedial_coverage.4-6` 번 이상 나온다(변형마다).
14. 두 변형의 같은 칸끼리 새 단어 · 문항 수가 같고 todayKo · shiftKo 의 뜻이 같다. 제목이 서로 다르다. 표본 수업의 장면을 되풀이하지 않았다.
15. 13절 금지 목록에 걸리는 말이 없다.

검증 명령(호출이 다른 명령을 주면 그것을 쓴다):

```sh
pnpm -s seed:validate --root <뿌리> --areas reading --json | python3 -c 'import json,sys; d=json.load(sys.stdin); f="lessons/reading/4/<단원>.json"; xs=[x for x in d["errors"]+d["warnings"] if x.get("file")==f]; print(d["summary"]); [print(x["rule"], x.get("id",""), x.get("cell",""), x.get("path",""), x["message"]) for x in xs]'
```

- 첫 검증 결과(칸 수 · 오류가 있는 칸 수 · 규칙별 오류 수 · 경고 수)를 그대로 적어 둔다.
- 오류가 있으면 그 칸만 고치고 다시 검증한다. 고친 칸의 `generation.retries` 에 회차를 적는다. 고침은 `seed.max_retries` 회까지다. 표본 수업에 오류가 나면 고치지 말고 보고한다.
- `goal` 오류 'unit-specs 의 이 단원에 goals 가 없다'는 수업이 아니라 단원 규격의 일이다. `teach` 를 빼서 없애지 말고 멈추고 보고한다.
- 경고도 고친다. 남기면 까닭을 보고한다. `unchecked`(풀이 검사 안 됨)와 `empty`(빈 칸)는 이 단계의 일이 아니다.
- 검증기가 잡지 못해 스스로 지킬 것: 4단계에는 이름표 검사(`ask-role`)가 걸리지 않는다. 지문의 빈칸 문장이 지문의 문장과 같은지도 검증기가 보지 않는다. 6 · 7 · 8번을 손으로 본다.

## 15. 근거 한 줄

읽기 4단계는 A1 의 첫 단계다. CEFR A1 읽기는 아주 짧고 쉬운 글을 한 문장씩 읽으며 아는 이름 · 낱말 · 기본 표현을 찾고 필요하면 다시 읽는 수준이고, 2022 개정 영어과 초5~6 성취기준은 일상생활 주제 글의 세부 정보 · 중심 내용 · 순서를 파악한다([6영01-04] ~ [6영01-06], 정본 3.1 이 인용한 번호). 4단계는 그 가운데 세부 정보만 다룬다. 그래서 글을 이야기 하나로 늘리되 묻는 것은 글에 쓰인 사실에 두고, 비슷한 문장 둘을 가르는 단서(누가와 s · He, She · 때 말)를 한 수업에 둘까지 먼저 보인 뒤 스스로 찾게 한다. 단계별 분량과 유형은 정본 3.3 단계표, 학습 요소는 3.6 을 따른다.

## 16. 보고 꼴

마지막 답장(파일로 쓰지 않는다)에 이 차례로 쓴다.

```
상태: DONE | DONE_WITH_CONCERNS | BLOCKED
모델 ID: <자기 모델 ID> · effort: <호출 값>
파일: <뿌리>/lessons/reading/4/<단원>.json · 수업 <n>(정규 <n> · 보강 <n>) · <바이트>
시각: 시작 <date> · 끝 <date> · <분>
표본 수업: 붙이기 명령 결과
첫 검증: 칸 <n> · 오류 칸 <n> · 규칙별 <rule n, …> · 경고 <n>
고침: <회차마다 고친 칸 · 남은 오류>
보강 덮기: 변형마다 단원 단어 가운데 2번 이상 <n> / 30
선생님 말 추정: 가장 긴 수업 <n>초 · 평균 <n>초
단서: 수업마다 쓴 단서(가 · 나 · 다)와 가려 읽는 문제 수
덧붙이는 새 단어: 배정 5 ~ 7 에서 단서나 답으로 쓴 낱말 · 지문에만 나온 낱말
스스로 확인: 14절 각 줄 확인함 · 못 함(까닭)
근거가 약한 곳 · 브리프로 풀리지 않은 것: …
```

## 17. 제안 모음(정본에 없는 값)

| 절 | 제안 | 까닭 |
|---|---|---|
| 3 | 단원 1 은 일상 이야기만, 안내문은 뒤로 | 지문 화면이 줄 바꿈을 그리지 않는다 |
| 5 | 가려 읽는 단서 셋, 한 수업에 새 단서 둘까지, '본보기가 보인 단서만 문제에서 요구' | L2 표는 '바뀌는 곳을 견주는 본보기 짝'까지만 정했다. 4단계 지문은 한 사람이 두 번 이상 나와 누가만으로 가를 수 없다. 둘까지로 한 까닭은 같이 해 보기가 한 문항이고, 짝도 `lesson.spares_per_session.reading` 까지만 나와 셋째 단서를 다시 연습하지 못하는 아이가 생기기 때문이다(내용 검토 R-2) |
| 5 | 누가는 Who 질문, 무엇 · 어디는 빈칸 문장 | 단계표 can-do 가 '질문에 답할 수 있다'이고 Who 는 열려 있지만 does 는 단원 2 다 |
| 5 | Who 질문에 이름표를 달지 않음 | 검증기의 이름표 검사는 3단계에만 걸린다. 묻는 말을 스스로 읽게 도움을 하나 거둔다 |
| 6 | 단원 목표 하나와 그 글 | 3단계 단원 1 목표(`read-3-1-1`)의 꼴을 따르고 이 단원 요소(-s)를 넣었다 |
| 6 | 주제 '형의 아침'을 하루로 넓힘 | 단원 단어에 afternoon · evening · night · dinner · homework 가 있다 |
| 7 | 4단계 기능어가 열리는 단원, 한 수업 둘까지 · 글로서리에 넣기 | 3.6 의 요소와 맞췄다. 기능어는 미리보기에 나오지 않는다 |
| 8 | 혼자 문항 '왜'에 답을 말하지 않음 | 3단계는 답을 말하는 줄이 있었다. 같은 문제 다시가 답 베끼기가 되지 않게 한다 |
| 8 | He · She 가 가리키는 사람을 하나로 | 대명사 짐작이 아니라 사실 찾기를 재기 위해서다 |
| 10 | 형에게 이름을 붙이지 않음 | 3단계 이야기의 Ben 은 친구다 |
| 11 | 보강 1~4 가 다룰 단어 묶음 | 보강 덮기 두 번을 네 수업에 고르게 나눈다 |
