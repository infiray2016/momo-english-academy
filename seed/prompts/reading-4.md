# 생성 브리프 — 읽기 4단계(`reading-4`)

이 파일은 읽기 4단계 묶음의 프롬프트 판이다(정본 6.3). 시드 생성자(`seed-generator`)는 이 파일과 호출이 넘긴 값만 보고 단원 하나의 수업을 만든다. 다른 문서 · 코드 · 시드 파일은 읽지 않는다. 4단계도 가르치는 수업이다(수업마다 `teach` 칸, 13절 C169). 바탕은 `reading-3.md` 이고, 달라지는 것은 0절 끝 '3단계와 달라지는 것' 표에 모았다. 설정값은 키 이름으로만 적고 그 지금 값은 호출이 1절 '설정값 표'로 넘긴다. 정본에 없는 값은 '(제안)'으로 적고 17절에 모았다. 이 파일을 고치면 프롬프트 판이 바뀌므로 읽기 4단계를 처음부터 다시 만든다(승인된 수업은 그대로 둔다). 다만 단원 2~5 를 더한 2026-12-23 둘째 고침은 단원 1 규칙의 뜻을 바꾸지 않았으므로, 그 전에 만든 단원 1 수업(배정 1~4 · 변형 1)도 그대로 둔다.

## 0. 판 정보

| 칸 | 값 |
|---|---|
| 영역 · 단계 | `reading` · 4 · CEFR A1 · 구간 `4-6` |
| 틀 | `seed/prompts/_template.md`(가르치는 수업 규칙 R5~R16) · 꼴과 문구는 `reading-3.md` 3판에 맞춤 |
| 만든 날 · 만든 이 | 2026-12-23 첫 판 · 학습 설계자(4단계 세 영역 표본). 같은 날 내용 검토의 고침을 넣음(한 수업의 새 단서는 둘까지 · He 가 가리키는 사람 · 표본 지문). 같은 날 단원 2~5 와 단원 1 의 남은 배정을 더함(C276) |
| 옮긴 곳 | `seed/level-specs.json`(reading 4) · `unit-specs.json`(reading 4단계) · `settings.json`(키 이름) · `vocab.json` · `images.json` · `lists/forms.json` · `lists/forbidden.json` · `lists/grammar-terms.json` · `src/core/seed/schema/lesson.ts` · `check-lesson.ts` · `check-teach.ts` · `src/core/vocab/allocate.ts` · `src/components/session/reading.tsx` · 정본 3.3(여섯 자리 · 4~12단계 표 L2 · 읽기 단계표) · 3.6 · 6.3 · 6.4 · 13절 C64 · C124 · C169 · C170 · C174 · C175 · C177 · C184 · C270 · C276 |
| 이 판으로 만드는 것 | 단원 1 의 남은 수업과 단원 2~5. 단원 1 의 표본 수업(배정 1 · 변형 1)은 12절 끝에 있다. 단원 2~5 는 배정 1 · 변형 1 하나를 먼저 만들어 내용 검토를 받은 뒤 나머지를 만든다(C276). 이미 있는 수업은 다시 만들지 않고 글자 그대로 둔다 |
| 상태 | 잠정. 4단계 꼴은 단원 1 표본에서 확정한다(C174 · C177). 단원 2~5 의 꼴은 단원마다 첫 수업에서 확인한다 |

**3단계와 달라지는 것.** 하는 일 말 · 문제 꼴 · 단서 줄은 단원 1 기준이고, 단원 2~5 에서 더해지는 것은 5 · 6 · 8절에 단원별로 있다.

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
| 만들 수업 | `전부` 또는 목록(예: `assigned 1 · variant 1`) | 2절. 목록이면 그 수업만 만든다. 쓸 파일에 이미 있는 수업은 그대로 두고 뒤에 더한다 |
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
2. 12절 끝 표본 수업을 끝까지 읽는다(단원 2~5 도 칸의 꼴을 여기서 본다). 새 수업은 표본 수업이나 그 파일에 이미 있는 수업과 제목 · 장면 · 문장이 겹치지 않게 만든다.
3. 호출이 넘긴 수업을 만든다. '전부'는 변형마다 정규 1~13 과 보강 1~4, 모두 34수업 가운데 파일에 아직 없는 것이다. 차례는 변형 1 정규 → 보강, 변형 2 정규 → 보강이다(제안). 단원 2~5 의 첫 호출은 배정 1 · 변형 1 하나다.
4. 파일 하나 `{ "area": "reading", "level": 4, "unit": <단원>, "lessons": [ … ] }` 에 넣는다.
5. 14절 차례대로 시작 전 사본 → 만들기 → 있던 수업 확인(단원 1 은 표본 붙이기도) → 스스로 확인 → 내용 확인 명령 → 검증 명령 → 오류 칸 고침 → 16절 보고.

## 3. 단계 규격(`level-specs` reading 4)

| 칸 | 값 |
|---|---|
| can-do | 일상 주제의 55~80단어 글을 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 |
| CEFR · 목표 시간 | A1 · 6분 |
| 문장 길이 상한 `sentenceMaxWords` | 8낱말. 지문 · 문항 · 보기 · 본보기 · 같이 해 보기 · 짝 · 되짚기의 영어 문장마다 |
| 지문 `passage` | 55~80낱말. 65~75낱말을 목표로 한다(제안) |
| 글 종류 `textTypes` | 일상 이야기 · 짧은 안내문. 다섯 단원 모두 일상 이야기만 쓴다(아래) |
| 문제 `questions` | 4문제, 모두 `fact`(사실 확인: 누가 · 무엇 · 어디) |

짧은 안내문은 줄을 나눠 보여야 안내문으로 읽힌다. 지금 지문 화면은 글을 한 문단으로 이어 그려 줄 바꿈이 보이지 않는다. 그래서 다섯 단원 모두 일상 이야기만 만들고, 안내문은 화면이 줄 바꿈을 그리게 된 뒤 꼴을 정한다(제안). 단원 5 '우리 반 시간표'도 표가 아니라 이야기로 쓴다. 4단계 문제 화면도 지문을 늘 함께 보인다(가르치는 수업, 앱 몫).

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

**읽기 방법.** 3단계에서 배운 '하는 일 말을 찾고 앞의 누가, 뒤의 무엇 · 어디를 읽기'를 그대로 쓴다. 이 방법은 늘 쓸 수 있고 아래 단서로 세지 않는다. 4단계에서는 글이 길어지고 비슷한 문장이 섞이므로, 둘을 가려 읽는 단서를 단원마다 더 가르친다. 단원 1 은 한 사람(My brother · Mom · He · She)이 하는 일, 단원 2 는 안 하는 일, 단원 3 은 지금 하는 일, 단원 4 는 누구의 것, 단원 5 는 요일과 시각이다.

| 단서 | 배우는 단원 | 아이 말로 | 본보기 짝의 꼴(예) | 문제에서 |
|---|---|---|---|---|
| 가. 누가와 s | 1 | 다른 한 사람이 하면 하는 일 말에 s 가 붙는다 | `I ride a bike. Ben rides a horse.` | 나와 한 사람이 같은 하는 일 말로 다른 것을 한다(`I eat an egg. My brother eats the soup.`) |
| 나. He · She | 1 | 바로 앞에 나온 사람이다 | `Meg climbs a tree. She sees a bird.` | 답이 He · She 의 앞 문장에 있다(`Mom comes to my room at night. She sings a song.`) |
| 다. 언제 | 1 | 같은 사람이 두 번 하면 때 말로 가른다. 두 사람이 같은 일을 하면 early · late 로도 가른다 | `Dad plays tennis in the morning. He plays the guitar at night.` | 한 사람이 때마다 다른 곳에 가거나 다른 것을 한다 |
| 라. 안 하는 일 | 2 | doesn't · don't 뒤의 일은 안 하는 일이다 | `Dan eats rice. He doesn't eat bread.` | 안 하는 일이 오답에 있다. `Who doesn't ~?` 는 안 하는 사람을 묻는다 |
| 마. does 질문 | 2 | 질문의 cook 은 글에서 cooks 로 찾는다 | `What does Mom cook? Mom cooks soup.` | `What does ~?` · `Where does ~?` |
| 바. 글 속 물음과 대답 | 2 | 묻는 문장만 보지 않고 뒤의 Yes · No 와 다음 문장을 본다 | `Does Tess like milk? No, she doesn't. She likes juice.` | 물음에 나온 말이 오답에 있다 |
| 사. 지금 | 3 | is · are 와 ~ing 가 함께 있으면 지금 하는 일, s 가 붙은 말은 늘 하는 일이다 | `Ben plays tennis every morning. Now he is playing soccer.` | 두 가지가 다 글에 있고 질문이 하나를 묻는다 |
| 아. is · are 앞의 누가 | 3 | 같은 ~ing 가 두 번 나오면 is · are 앞을 본다 | `Meg is riding a bike. The boys are riding horses.` | 한 사람과 여럿이 같은 일을 다른 곳에서, 또는 다른 것으로 한다 |
| 자. is 질문 | 3 | 질문은 is 가 앞에 온다. 글에서는 누가 뒤에서 is 를 찾는다 | `What is Dad making? Dad is making a cake.` | `What is ~ making?` · `Where are ~ skating?` |
| 차. 누구의 것 | 4 | 같은 물건이 두 번 나오면 물건 앞의 my · Ben's 를 본다 | `Ben's cap is on the bed. My cap is on the desk.` | 같은 물건의 주인이 둘이고 질문이 하나를 묻는다 |
| 카. his · her | 4 | his 는 앞에 나온 남자의 것, her 는 앞에 나온 여자의 것이다 | `Dad and Mom have new phones. His phone is black.` | 답이 His · Her 문장의 앞 문장에 있다 |
| 타. 's 뒤의 사람 | 4 | Ben's sister 는 Ben 이 아니라 Ben 의 누나다 | `Ben plays the drum. Ben's sister plays the piano.` | Ben 과 Ben's sister 가 다른 일을 하고 둘 다 보기에 있다 |
| 파. 무슨 요일 | 5 | on 뒤의 요일을 본다 | `Ben swims on Monday. He skates on Tuesday.` | 같은 일을 요일마다 다르게 한다 |
| 하. 몇 시 | 5 | at 뒤의 시각을 본다 | `We sing at nine o'clock. We draw at ten o'clock.` | 같은 일을 시각마다 다르게 한다 |

- 혼자 문항이 요구하는 단서는 그 수업 본보기가 모두 보인 것이어야 한다(제안). 본보기에 없는 단서를 문제에서 처음 만나게 하지 않는다.
- **한 수업에서 새로 가르치는 단서는 둘까지다.** 단원 1 의 배정 1 은 가 · 다, 배정 2 는 가 · 나다. 배정 3 부터는 배운 단서 셋 가운데 둘을 고르고(배정 5~8 은 6절 표), 셋을 한 글에 다 쓰는 것은 다지기부터다. 같이 해 보기가 한 문항뿐이라 단서가 셋이면 하나는 같이 해 보지 못하고 혼자 쓰게 된다. 같이 해 보기에는 더 어려운 쪽(배정 1 은 다 '언제', 배정 2 는 나 'He · She')을 쓴다. 단원 2~5 는 수업마다 쓰는 단서 둘을 6절 '수업별 단서' 표가 정한다. 배정 수업에는 다시 쓰는 단서까지 합쳐 둘이고, 다지기 · 보강은 셋까지다. 다지기 · 보강에는 그 단원 단서가 둘 이상 들어간다.
- 가르치지 않은 단서로만 풀리는 문제는 두지 않는다. 배정 1 의 지문에 He 가 나와도 되지만(2단계에서 배운 낱말), He 가 누구인지 찾아야 답이 나오는 문제는 배정 2 부터 둔다.
- 마 · 자는 질문을 읽는 단서다. 그 단원 배정 1 과 2 에서 본보기로 보인 뒤, 배정 3 부터와 뒤 단원에서는 읽기 방법으로 보고 본보기 없이 써도 된다(제안). 거의 모든 문제가 이 꼴이라 늘 단서로 세면 다른 단서를 가르칠 자리가 하나뿐이기 때문이다.
- 단원 2~5 에서 나(He · She)는 답이 그 사람일 때만 단서로 센다. 질문에 이름이 있고 답 문장이 바로 뒤의 He · She 문장이면(`Ben doesn't eat meat. He eats vegetables.` → `What does Ben eat?`) 단원 1 에서 배운 읽기로 보고 세지 않는다(제안). 언제(다)도 단서 사 · 파 · 하에 딸린 때 말은 따로 세지 않는다.

| 자리 · 활동 | 칸 | 수 · 길이 · 꼴 |
|---|---|---|
| 0 머리 | `teach.goals` · `teach.shiftKo` | goals 는 6절 목표 ID. shiftKo 는 before(못 하던 것) · after(스스로 하는 것) 한 줄씩. 변형끼리 뜻이 같다 |
| 1 오늘 배울 것 | `teach.todayKo` · `teach.todayEn` | todayKo 는 오늘 배울 읽는 법 한 줄. todayEn 은 이 수업 틀을 보이는 영어 한 문장이고 되짚기 `frameEn` 과 같아도 된다 |
| 2 새 단어 | `preview` | `newWords` 와 같은 낱말 모음. 배정은 그 수업 새 단어, 다지기 · 보강은 빈 목록. `meaningKo` 는 7절 뜻, `example` 은 빈 글 `""`(C170 (3)) |
| 2 본보기 | `teach.models[]` | `lesson.models_per_lesson` 범위 안. 칸마다 `en`(지문에 없는 짧은 두 문장, 견주는 짝. 단서 바는 물음 · 대답 · 다음 문장이라 세 문장) · `ko`(반말 뜻) · `chips` · `lineKo`(선생님 한 줄, 단서 하나) · `picture`(9절) |
| 3 같이 해 보기 | `teach.together[]` | `lesson.together_items.4-6` 개. `kind: "text"` · `type: "fact"` · `textEn`(두세 문장) · `prompt`(빈칸 문장 + `askRole`, 또는 질문. He · She 단서와 단원 2~5 는 질문이고 `askRole` 이 없다) · `choices`(둘, 둘 다 글에 나옴) · `answerNo` · `highlight`(답을 가르는 단서: 때 말, 누가 + 하는 일, 또는 He · She 가 가리키는 사람이 나온 앞 문장. 단원 2~5 는 6절 예 표의 띠) · `lineKo` · `rightKo` · `wrongKo`. 그 수업에서 새로 배우는 단서를 쓴다 |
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

- `Who + 하는 일 말(-s) ~?` 는 3단계 단원 5(Who 의문문)와 4단계 단원 1(-s)로 이미 열려 있다. `What does he ~?` · `Where does she ~?` 는 단원 2 요소라 단원 1 의 무엇 · 어디는 빈칸 문장으로 묻는다. does 가 열리는 단원 2 부터는 무엇 · 어디도 질문으로 묻는다(아래 '문제 꼴(제안, 단원 2~5)').
- `askRole` 은 빈칸 문장에만 단다. Who 질문은 Who 가 묻는 것을 말해 주므로 이름표를 달지 않는다(What · Where 질문도 같다). 3단계의 도움 하나를 거두는 것이다.
- 네 문제의 차례는 바꿀 수 있다. 다만 수업마다 누가 · 무엇 · 어디가 하나 이상 있고, 비슷한 문장 둘을 가려 읽는 문제가 둘 이상이다.
- 같은 문제를 다른 꼴로 물을 때(Who 질문)에도 답은 글에 쓰인 사실이다. 미루어 짐작해야 하는 질문은 7단계(추론) 몫이라 두지 않는다. 앞뒤 사실로 짐작할 수 있는 오답도 두지 않는다(예: 도서관에 간 사람을 `Who reads a book?` 의 오답으로 두지 않음. 공원에서 뛰는 사람이 있으면 `goes to the ___` 의 오답에 park 를 두지 않음).
- 빈칸 문장의 보기 넷은 넣어서 문법이 맞는 말이고, Who 질문의 보기 넷은 사람(이름 · Mom · Dad · My brother · My sister)이다. 글에 나오는 다른 사람 · 물건 · 곳을 오답으로 하나 이상 둔다. 정답 자리를 1~4 에 고루 나눈다.
- 짝과 같이 해 보기의 빈칸 문장은 그 글의 문장 하나를 글자 그대로 쓰고 한 덩어리만 `___` 로 바꾼다(검증기 `answer`). 지문의 빈칸 문장도 같게 쓴다. 빈칸 문장이 He · She 로 시작하면 지문에서 그 말이 가리킬 수 있는 사람이 하나여야 한다. 같은 성별의 다른 사람이 간 곳 · 한 일을 오답으로 두지 않는다(예: 형 이야기의 지문에 `I go to the shop with Dad.` 가 있으면 `He goes to the ___` 의 오답 shop 도 맞는 말이 된다).
- `retryHighlight` 는 지문 안의 이어진 글이고 정답 낱말을 품는다(검증기 `why`). He · She 문제는 가리키는 사람이 나온 앞 문장까지 두 문장을 띠로 잡는다.
- 풀이 검사(6.4)는 정답 없이 글 · 질문 · 보기만 보고 푼다. 답이 둘 이상 맞을 수 있는 보기를 두지 않는다.

**문제 꼴(제안, 단원 2~5).** 위 '단원 1' 표 아래의 규칙 가운데 `What does he ~?` 를 막는 줄만 빼고 모두 그대로 쓴다. 더하거나 바뀌는 것은 아래다.

| 차례 | 묻는 것 | 단원 2 | 단원 3 | 단원 4 | 단원 5 |
|---|---|---|---|---|---|
| 1 | 누가 | `Who eats vegetables?` | `Who is riding a bike?` | `Who has a new camera?` | `Who swims on Friday?` |
| 2 | 무엇 | `What does Ben eat?` | `What is Dad making?` | `What is Ben's present?` | `What does Meg play on Tuesday?` |
| 3 | 어디 | `Where does Meg eat lunch?` | `Where are the boys skating?` | `Where is Dan's album?` | `Where does Ben go at four o'clock?` |
| 4 | 그 단원 단서로 가려 읽는 것 | `Who doesn't eat meat?` | `What does Ben play every morning?` | `Who plays the piano?`(보기에 Ben · Ben's sister) | `What does Dad cook at six o'clock?` |

- 무엇 · 어디도 질문으로 묻고 이름표를 달지 않는다. 글의 문장(`Ben eats ~`)과 질문(`What does Ben eat?`)의 꼴이 달라서, 글자를 맞춰 찾는 것이 아니라 뜻으로 찾게 된다. 빈칸 문장은 질문으로 물으면 어색할 때만 한 수업에 하나까지 쓴다(`My favorite food is ___.`).
- 네 문제 가운데 둘 이상은 질문의 하는 일 말(단원 4 는 물건, 단원 5 는 요일이나 시각)이 답이 아닌 문장에도 나와야 한다. 그 낱말이 한 문장에만 있으면 읽지 않고 찾기만 해도 맞는다. 14절 내용 확인 명령이 센다.
- 정답이나 정답의 낱말이 질문에 나오지 않는다.
- What 의 보기 넷은 지문의 덩어리 그대로 관사까지 적는다(`a cake`). Where 의 보기 넷은 앞말까지 적고 넷의 앞말이 같다(`in the park` · `in the garden` …). 하나만 앞말이나 길이가 다르면 글을 보지 않고 고를 수 있다.
- 뜻이 같거나 하나가 다른 하나를 품는 두 말을 한 문제의 보기에 함께 두지 않는다: shop · store / gift · present / photo · picture / movie · video / fall · autumn / kid · child / home · house / plane · airplane / big · large / small · little / fast · quick / fun · funny · interesting / say · speak · tell · talk / look · see · watch / listen · hear / make · build / vegetable 과 potato · corn / meat 와 chicken / fruit 과 apple 같은 과일 / food 와 음식 / apartment 와 building.
- 하는 일 덩어리를 묻는 `What does Ben do?` 는 쓰지 않는다. 하는 일 말을 먼저 찾는 방법을 쓸 수 없다. 단원 3 의 `What is Ben doing?` 만 6절 조건으로 쓴다.
- `whyKo` 는 가장 헷갈리는 오답을 고른 아이가 무엇을 놓쳤는지 알 수 있는 단서를 짚는다. 안 먹는 것을 고를 수 있는 문제면 doesn't 를, 다른 사람의 것을 고를 수 있는 문제면 's 앞을 짚는다. 네 보기 가운데 무엇을 골랐어도 맞는 말이고 답은 말하지 않는다.
- 검증기는 빈칸 문장의 정답만 글과 맞대 본다. 질문 꼴의 정답은 보지 않으므로 문제와 짝을 모두 손으로 다시 푼다.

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

남은 배정의 단서와 새 단어(제안). 새 단어가 답이나 단서가 되는 자리를 먼저 정해 두었으므로 배정 5~8 을 차례로 만들어도 된다. 예는 꼴을 보이려는 것이라 그대로 옮기지 않는다.

| 배정 | 단서(굵은 쪽을 같이 해 보기에) | 답이나 단서로 쓰는 새 단어 | 지문에 넣기만 하는 새 단어 |
|---|---|---|---|
| 5 | 가 · **다** | alone: `Ben plays alone. Meg plays with Dan.` → `Who plays alone?` / already: `Meg is already at school.` → `Who is already at school?` / again: 두 번째 간 곳을 묻는다. `He goes to the lake again at night.` → `He goes to the ___ again at night.` | almost(`It is almost six o'clock.`) |
| 6 | 가 · **나** | also: `Meg plays the piano. She also plays the violin.` → `She also plays the ___.` / only: `Only my brother has milk.` → `Who has milk?` / too(너무): `The shirt is too small.` → `The ___ is too small.` | just(`He just smiles.`) |
| 7 | **나** · 다 | return: `My brother returns the ball.` → `My brother returns the ___.` / enough: `We have enough eggs. We need milk.` → `We have enough ___.` / away: `The bird flies away. The duck sits on the grass.` → `The ___ flies away.`(`askRole: "who"`) / well: `Who swims well?`(글에 수영하는 사람은 하나) | 없음 |
| 8 | **가** · 다 | work: `Dad works at the bank. Mom works at the hospital.` → `Mom works at the ___.` / try: `I try the drum. Ben tries the violin.` → `Ben tries the ___.` | 없음 |

- `Who is already at school?` 처럼 하는 일 말이 없는 문장은 already 앞의 사람을 찾는다. 수업마다 하나까지 쓴다.
- too 는 '너무' 뜻으로만 문제에 쓴다. '~도' 뜻이면 같은 일을 하는 사람이 둘이 되어 `Who ~?` 의 답이 둘이 된다. `Only my brother has milk.` 가 있는 글에는 우유를 가진 다른 사람을 두지 않는다.
- try 뒤에는 물건만 둔다. `tries to + 하는 일` 은 9단계 요소다.

### 단원 2~5 공통

- 단원마다 표가 셋이다: 단원 목표, 배정표(newWords 는 이 차례 그대로), 수업별 단서와 새 단어. 셋째 표의 단서 이름(라~하)은 5절 단서 표를 따른다. 굵은 단서를 같이 해 보기에 쓴다.
- 예 표의 문장은 꼴을 보이려는 것이다. 그대로 옮기지 않고 사람 · 물건 · 곳을 바꿔 쓴다. 굵은 보기가 정답이다. 같이 해 보기의 선생님 줄은 `lineKo` / `rightKo` / `wrongKo` 차례다.
- 단원 목표는 단원 규격 `unit-specs.json` 에 넣을 값이다. 마지막 승인은 요청자가 한다. 검증에서 목표가 없다는 `goal` 오류가 나면 수업을 고치지 말고 멈추고 알린다(14절).
- 단원들은 나란히 만들어진다. 다른 단원의 장면을 빌리지 않고 그 단원의 '장면' 줄에서 고른다. 단원 1 이 쓴 장면(농장에서 옥수수 따기 · 강아지가 숙제를 먹은 날 · 호숫가 생일잔치)도 쓰지 않는다.
- 근거(네 단원 공통): 2022 개정 영어과 초5~6 [6영01-04] 일상생활 주제 글의 세부 정보 파악, CEFR A1 읽기(짧고 쉬운 글에서 아는 낱말과 기본 표현으로 사실 찾기). 학습 요소 차례는 정본 3.6 이다.

### 단원 2 — 안 먹는 음식 · 학습 요소 'do · does 의문문 · 부정문'

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `read-4-2-1` | 하는 일(eats)과 안 하는 일(doesn't eat)이 섞인 짧은 일상 이야기를 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 | 사실 정보 찾기 | fact | 이야기 | comprehension | correct |

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | bread(빵) · butter(버터) · meat(고기) · vegetable(채소) |
| 2 | assigned | body(몸) · heart(심장, 마음) · wear(입다, 쓰다) · keep(가지고 있다, 지키다) |
| 3 | assigned | apartment(아파트) · building(건물) · build(짓다, 만들다) · send(보내다) |
| 4 | assigned | call(전화하다, 부르다) · show(보여 주다, 공연) · tell(말하다, 알려 주다) · love(사랑하다, 아주 좋아하다) |
| 5 | assigned | think(생각하다) · feel(느끼다) · hear(듣다, 들리다) · worry(걱정하다) |
| 6 | assigned | forget(잊다) · remember(기억하다) · afraid(두려워하는) · sure(확실한) |
| 7 | assigned | true(사실인, 진짜의) · right(맞는, 오른쪽의) · wrong(틀린, 잘못된) · same(같은) |
| 8 | assigned | favorite(가장 좋아하는) · free(한가한, 무료인) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

| 배정 | 단서 | 답이나 단서로 쓰는 새 단어 | 지문에 넣기만 하는 새 단어 |
|---|---|---|---|
| 1 | **라** · 마 | vegetable · bread: `What does Ben eat?` → vegetables / meat: `Who doesn't eat meat?` | butter(`Meg puts butter on the bread.`) |
| 2 | 마 · **바** | wear: `What does Meg wear?` → a hat / keep: `Where does Ben keep the shells?` → in the box | body(`The elephant has a big body.`) · heart(`My puppy has a kind heart.`) |
| 3 | 라 · **바** | apartment: `Where does Meg live?` → in an apartment / build: `What does Ben build?` / send: `What does Mom send?` → a card | building(`It is a tall building.`) |
| 4 | 나 · **라** | love: `What does Dad love?` / call: `Who calls the doctor?` / show: `What does Meg show?` → a picture | tell(`Mom tells me about the zoo.`) |
| 5 | **라** · 마 | hear: `What does Ben hear?` → a bell / feel: `Who feels sad?` / worry: `Who worries about the puppy?` | think(`I think about the game.`) |
| 6 | **나** · 라 | forget: `What does Dad forget?` → the umbrella / remember: `Who remembers the number?` / afraid: `Who is afraid of the dog?` | sure(`I am sure.`) |
| 7 | 라 · **바** | right · wrong: `Ben has the right answer. Meg has the wrong answer.` → `Who has the wrong answer?` | same(`Ben and I wear the same cap.`) · true(`Is it true? Yes, it is.`) |
| 8 | **라** · 다 | free: `Who is free in the evening?` / favorite: `My favorite food is ___.`(빈칸 문장, `askRole: "what"`) | 없음 |

| 자리(단서) | 영어 | 선생님 줄 |
|---|---|---|
| 본보기(라) | `Dan eats rice. He doesn't eat bread.` 댄은 밥을 먹어. 빵은 안 먹어. | doesn't 를 찾아봐요. 그 뒤의 일은 안 하는 일이에요. |
| 본보기(마) | `What does Mom cook? Mom cooks soup.` 엄마는 뭘 요리해? 엄마는 수프를 요리해. | 질문은 cook, 글은 cooks 예요. 글에서 cooks 를 찾아요. |
| 본보기(바) | `Does Tess like milk? No, she doesn't. She likes juice.` 테스는 우유를 좋아해? 아니, 안 좋아해. 주스를 좋아해. | 묻는 문장만 보면 안 돼요. 뒤의 No 와 다음 문장을 봐요. |
| 같이 해 보기(라) | `Dan drinks juice. He doesn't drink milk.` → `What does Dan drink?` milk · **juice**, 띠 `doesn't drink milk` | 안 마시는 것도 나와요. doesn't 를 보고 골라 봐요. / 맞아요! drinks 뒤에 juice 가 있어요. / milk 는 doesn't 문장에 있어요. drinks 가 있는 문장을 봐요. |
| 같이 해 보기(바) | `Does Tess play soccer? No, she doesn't. She plays tennis.` → `What does Tess play?` **tennis** · soccer, 띠 `No, she doesn't.` | 묻는 문장이 먼저 나와요. 대답까지 읽고 골라 봐요. / 맞아요! No 다음 문장에 tennis 가 있어요. / soccer 는 묻는 문장에 있어요. No 다음 문장을 봐요. |
| 문제(무엇 · 라) | 지문의 문장 `I eat meat. Ben doesn't eat meat. He eats vegetables.` → `What does Ben eat?` meat · butter · **vegetables** · bread | doesn't 가 있는 문장은 안 먹는 거예요. 그 문장을 빼고 찾아요. |
| 문제(누가 · 라) | 지문의 문장 `Mom and Dad like cheese. My brother doesn't like cheese.` → `Who doesn't like cheese?` Mom · **My brother** · Dad · My sister | 질문에 doesn't 가 있어요. 글에서 doesn't like 앞을 봐요. |

- 한 사람은 doesn't, 나 · you · we · they · 두 사람은 don't 다. 그 뒤의 하는 일 말에는 s 가 없다. `doesn't eats` 는 틀린 문장이다.
- isn't · aren't · am not 은 단원 4 부터다. `I am not sure.` · `Ben isn't afraid.` 를 쓰지 않는다.
- `Who doesn't ~?` 의 오답에 글 속 사람을 두려면 그 사람이 그 일을 한다고 글에 쓰여 있어야 한다. 글에 말이 없으면 그 사람도 안 하는지 알 수 없다. 글에 안 나오는 이름은 둘까지 둔다.
- 글 속 물음에는 바로 뒤에 `Yes, he does.` · `No, he doesn't.` 를 두고, 문제의 답은 그다음 문장에 다시 쓴다. 지문마다 물음은 하나까지다.
- bread · butter · meat 는 a 나 -s 없이 쓰고 vegetable 은 vegetables 로 쓴다. some · any 는 6단계 말이라 `doesn't eat any meat` 를 쓰지 않는다.
- 낱말 쓰기: wear 는 옷 · 모자 · 안경에만(신발 · 양말 · 반지는 7절 뜻 밖) / heart 는 심장 · 마음이고 하트 모양이 아님 / build 와 building 이 함께 배정되므로 `builds` 를 따로 쓴다(building 만 있어도 검증기는 build 로도 세지만 아이는 build 를 못 만난다) / show 는 `shows a picture to Ben`(him · her 를 쓰지 않음) / think · worry 는 `about + 물건 · 사람`, `I think he is kind.` 처럼 문장을 붙이지 않음 / feel 뒤는 sad · happy / love · forget · remember 뒤는 물건이나 사람(to 를 붙이지 않음) / favorite 는 my · your 뒤에만(`Ben's favorite` 는 단원 4).
- 안 먹는 아이를 놀리거나 나무라지 않는다. 알레르기 · 몸무게 이야기를 쓰지 않는다.
- 지문에서 지킬 인물의 음식(제안. 수업마다 사실이 뒤집히지 않게): Ben 은 고기를 안 먹고, Meg 는 생선을 안 먹고, 형은 치즈를 안 먹고, 나는 버터를 안 먹는다. 그 밖의 음식은 자유다. 같은 사람의 안 먹는 음식을 답으로 묻는 문제는 변형마다 한 번만 둔다. 외워서 맞히면 읽지 않아도 되기 때문이다. 본보기 · 같이 해 보기 · 짝은 Dan · Tess · Mom · Dad 로 쓴다.
- 장면: 변형 1 은 저녁 식탁 · 시장 · 식당 · 텃밭 · 할머니 집 · 새 아파트. 변형 2 는 경기 뒤 간식 · 자전거 길의 도시락 · 기차 여행 · 블록으로 짓는 건물 · 전화 놀이 · 퀴즈 놀이.
- 한국어 줄 예: todayKo '오늘은 하는 일과 안 하는 일을 가려 읽어요.' / closeKo '이제 하는 일과 안 하는 일을 가려 읽을 수 있어요.' / closeKoPracticed '오늘은 하는 일과 안 하는 일 가려 읽기를 배우고 연습했어요.' / todayEn `Dan doesn't eat bread.`

### 단원 3 — 지금 뭐 해요 · 학습 요소 '현재진행'

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `read-4-3-1` | 지금 하고 있는 일(is eating)과 늘 하는 일(eats)이 나오는 짧은 일상 이야기를 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 | 사실 정보 찾기 | fact | 이야기 | comprehension | correct |

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | hobby(취미) · sport(운동, 스포츠) · race(경주) · win(이기다, 따다) |
| 2 | assigned | lose(지다, 잃어버리다) · party(파티) · touch(만지다, 촉감) · camp(야영하다, 캠프) |
| 3 | assigned | ice(얼음) · dream(꿈, 꿈꾸다) · point(점수, 가리키다) · special(특별한) |
| 4 | assigned | tail(꼬리) · interesting(재미있는, 흥미로운) · tape(테이프) · spring(봄) |
| 5 | assigned | summer(여름) · fall(가을, 떨어지다) · winter(겨울) · autumn(가을) |
| 6 | assigned | weather(날씨) · sunny(맑은, 햇빛이 드는) · rainy(비 오는) · cloudy(흐린) |
| 7 | assigned | windy(바람 부는) · snowy(눈 내리는) · warm(따뜻한) · leaf(잎) |
| 8 | assigned | grow(자라다, 기르다) · change(바꾸다, 바뀌다) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

| 배정 | 단서 | 답이나 단서로 쓰는 새 단어 | 지문에 넣기만 하는 새 단어 |
|---|---|---|---|
| 1 | **사** · 자 | win · race: `Who is winning the race?` / race: `What is Dad watching?` → a race | hobby(`Music is my hobby.`) · sport(`Tennis is a fun sport.`) |
| 2 | **아** · 자 | camp: `Where are the girls camping?` / touch: `What is Ben touching?` / lose: `Who is losing the game?` / party: `Where is Meg dancing?` → at the party | 없음 |
| 3 | 사 · **아** | ice: `Where is Meg skating?` → on the ice / point: `Who is pointing at the bird?` / dream: `Who is dreaming?` | special(`It is a special hat.`) |
| 4 | **나** · 아 | tape: `What is Ben cutting?` → the tape | tail(`The monkey has a long tail.`) · interesting(`The book is interesting.`) · spring(`It is spring now.`) |
| 5 | **사** · 다 | summer · winter · autumn: 때 말로 가른다. `What does Ben ride in summer?` | fall(`Snow falls in winter.`) |
| 6 | **다** · 아 | rainy · sunny · cloudy: `It is rainy in the city. It is sunny in the forest.` → `Where is it rainy?` | weather(`The weather is nice.`) |
| 7 | **사** · 라 | leaf: `What is Meg picking?` → a red leaf / warm: `What is Dad wearing?` → a warm coat / snowy: `Where is it snowy?` | windy(`It is windy.`) |
| 8 | **아** · 사 | grow: `What is growing in the pot?` → a strawberry / change: `What is Ben changing?` → the water | 없음 |

| 자리(단서) | 영어 | 선생님 줄 |
|---|---|---|
| 본보기(사) | `Ben plays tennis every morning. Now he is playing soccer.` 벤은 아침마다 테니스를 쳐. 지금은 축구를 하고 있어. | is playing 은 지금 하고 있는 일, plays 는 늘 하는 일이에요. |
| 본보기(아) | `Meg is riding a bike. The boys are riding horses.` 메그는 자전거를 타고 있어. 남자아이들은 말을 타고 있어. | riding 이 두 번 나와요. is 와 are 앞의 누가를 봐요. |
| 본보기(자) | `What is Dad making? Dad is making a cake.` 아빠는 뭘 만들고 있어? 아빠는 케이크를 만들고 있어. | 질문은 is 가 앞에 있어요. 글에서는 Dad is making 을 찾아요. |
| 같이 해 보기(사) | `Dan draws a cat every night. Now he is drawing a dog.` → `What is Dan drawing now?` a cat · **a dog**, 띠 `is drawing` | 지금 하고 있는 일을 물어요. is drawing 을 찾아봐요. / 맞아요! is drawing 뒤에 a dog 이 있어요. / a cat 은 draws 뒤에 있어요. 늘 하는 일이에요. |
| 같이 해 보기(아) | `Tess is washing the car. The girls are washing the dog.` → `Who is washing the car?` **Tess** · The girls, 띠 `the car` | washing 이 두 번 나와요. the car 를 찾아봐요. / 맞아요! the car 가 있는 문장 앞에 Tess 가 있어요. / The girls 는 dog 문장에 있어요. the car 를 찾아봐요. |
| 문제(무엇 · 사) | 지문의 문장 `Dad cooks rice every evening. Now he is cooking chicken.` → `What is Dad cooking now?` soup · rice · corn · **chicken** | 지금 하고 있는 일을 물어요. is cooking 뒤를 봐요. |
| 문제(어디 · 아) | 지문의 문장 `The girls are skating on the lake. Ben is skating on the playground.` → `Where is Ben skating?` on the lake · **on the playground** · on the beach · on the bridge | skating 이 두 번 나와요. Ben is skating 뒤를 봐요. |

- 지문은 한때 한곳의 장면이다. 첫 두 문장에 때와 곳을 적고, 여러 사람이 지금 하는 일을 훑는다. ~ing 문장을 일이 일어난 차례처럼 늘어놓지 않는다.
- 늘 하는 일에는 every morning · every night · in winter 같은 때 말을 붙이고, 두 가지가 함께 나오면 지금 하는 일에 now 를 붙인다. 질문도 `What is Ben playing now?` · `What does Ben play every morning?` 처럼 어느 쪽을 묻는지 드러낸다. every day 는 쓰지 않는다(day 는 단원 5 단어).
- ~ing 붙는 모양: eating · playing · skiing · carrying / e 를 떼고 making · riding · taking · dancing · losing · changing / 끝 글자를 한 번 더 running · swimming · sitting · cutting · putting · winning · stopping.
- ~ing 로 쓰지 않는 말: like · love · want · need · know · have · see · hear · think · forget · remember. 지금 일이어도 `Meg has a kite.` 로 쓴다.
- 쓰지 않는 꼴: `My hobby is drawing.` · `Ben likes running.` · `Swimming is fun.`(9단계. 첫 문장은 검증기가 못 잡는다. hobby 는 `Music is my hobby.` 로) / `Ben isn't running.`(단원 4) / `Ben is going to swim.`(7단계. `Ben is going to the park.` 은 된다).
- `Who is ~ing?` 의 정답은 한 사람이다. 여럿이 답이면 `Who are ~?` 가 되어 질문이 답을 흘린다.
- `What is Ben doing?` 은 수업마다 하나까지 둔다. 보기 넷은 `He is making a cake.` 꼴의 온 문장이고, 정답 문장이 지문에 그대로 있다. `making a cake` 처럼 ~ing 로 시작하는 보기는 검증기가 9단계 꼴로 보고 오류를 낸다(확인함). 이 질문을 쓰는 수업은 본보기(자)를 `What is Dad doing? He is making a cake.` 꼴로 보인다.
- 낱말 쓰기: fall 과 autumn 은 둘 다 '가을'이다. 계절은 autumn 으로 쓰고 fall 은 '떨어지다'(`Snow falls in winter.`)로 쓴다. 배정 7 부터 `The leaves are falling.` 도 된다 / leaf 의 여럿은 leaves(글로서리 lemma 는 leaf, 뜻은 '잎') / tape 는 물건 이름으로만 / point 는 `is pointing at the bird` / lose 는 지다 · 잃어버리다 둘 가운데 한 수업에 하나만.
- 진 사람을 놀리지 않는다. 물놀이 · 얼음판 · 야영 장면에는 어른이 함께 나온다. 형과 나, Ben 과 Meg, the boys · the girls · the children 을 쓴다.
- 장면: 변형 1 은 봄 공원 · 낙엽 줍는 길 · 눈 온 아침 · 야영장 · 화분 돌보기 · 비 오는 도시와 맑은 숲. 변형 2 는 달리기 경주 · 얼음판 · 파티 · 바닷가 공놀이 · 놀이터 · 연 날리는 공원.
- 한국어 줄 예: todayKo '오늘은 지금 하고 있는 일을 찾아 읽어요.' / closeKo '이제 지금 하고 있는 일을 찾아 읽을 수 있어요.' / closeKoPracticed '오늘은 지금 하고 있는 일 찾아 읽기를 배우고 연습했어요.' / todayEn `Ben is playing soccer now.`

### 단원 4 — 누구의 물건 · 학습 요소 '소유격(my · your · 's)'

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `read-4-4-1` | 누구의 것인지 알려 주는 말(my camera · Ben's camera)이 나오는 짧은 일상 이야기를 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 | 사실 정보 찾기 | fact | 이야기 | comprehension | correct |

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | camera(사진기) · album(앨범) · mail(우편, 부치다) · photo(사진) |
| 2 | assigned | video(동영상, 비디오) · comic(만화(책), 웃기는) · movie(영화) · newspaper(신문) |
| 3 | assigned | news(소식, 뉴스) · letter(편지, 글자) · internet(인터넷) · use(쓰다, 사용하다) |
| 4 | assigned | thing(것, 물건) · lot(많음(a lot of)) · present(선물) · singer(가수) |
| 5 | assigned | dancer(춤추는 사람, 무용가) · driver(운전사) · artist(화가, 예술가) · scientist(과학자) |
| 6 | assigned | writer(작가) · pilot(조종사) · person(사람) · kid(아이) |
| 7 | assigned | parent(부모(한 사람)) · adult(어른) · team(팀) · club(동아리, 클럽) |
| 8 | assigned | kitchen(부엌) · skin(피부) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

| 배정 | 단서 | 답이나 단서로 쓰는 새 단어 | 지문에 넣기만 하는 새 단어 |
|---|---|---|---|
| 1 | **차** · 카 | camera: `Who has a new camera?` / album: `Where is Meg's album?` / photo: `What is in Ben's album?` → a photo | mail(`Dad's mail is on the table.`) |
| 2 | 차 · **타** | movie: `What does Ben's brother watch?` → a movie / comic: `What does Meg's sister read?` → a comic / newspaper: `Where is Dad's newspaper?` | video(`Ben has a video of a whale.`) |
| 3 | 카 · **타** | letter: `What does Meg's brother write?` → a letter / use: `Who uses Dad's computer?` / news: `Who has good news?` | internet(`Mom uses the internet.`) |
| 4 | **차** · 라 | present: `What is Ben's present?` / singer: `Who is a singer?` → Meg's aunt | thing · lot(`My bag has a lot of things.`) |
| 5 | **타** · 나 | dancer · driver · artist · scientist: `Who is an artist?` → Ben's uncle | 없음 |
| 6 | **카** · 타 | writer · pilot: `Who is a pilot?` / kid: `Where is the kid's bike?` | person(`She is a kind person.`) |
| 7 | 차 · **타** | club: `Where does Ben's club meet?` → in the library / team: `What does Meg's team need?` / parent: `What do Meg's parents bring?` | adult(`Dad is an adult. I am a kid.`) |
| 8 | **차** · 카 | kitchen: `Where is Mom's phone?` → in the kitchen / skin: `The frog's skin is green.` → `What has green skin?` → the frog | 없음 |

| 자리(단서) | 영어 | 선생님 줄 |
|---|---|---|
| 본보기(차) | `Ben's cap is on the bed. My cap is on the desk.` 벤의 모자는 침대 위에 있어. 내 모자는 책상 위에 있어. | Ben's cap 은 벤의 모자예요. 누구의 것인지 cap 앞을 봐요. |
| 본보기(카) | `Dad and Mom have new phones. His phone is black.` 아빠와 엄마는 새 전화기가 있어. 아빠 전화기는 검은색이야. | His phone 은 누구 거예요? His 는 남자라서 Dad 의 것이에요. |
| 본보기(타) | `Ben plays the drum. Ben's sister plays the piano.` 벤은 북을 쳐. 벤의 누나는 피아노를 쳐. | Ben's sister 는 벤이 아니라 벤의 누나예요. 끝까지 읽어요. |
| 같이 해 보기(차) | `Meg's bag is near the door. My bag is near the window.` → `Where is Meg's bag?` near the window · **near the door**, 띠 `Meg's bag` | bag 이 둘이에요. 누구의 bag 인지 앞을 보고 골라 봐요. / 맞아요! Meg's bag 뒤에 near the door 가 있어요. / near the window 는 My bag 문장에 있어요. Meg's 를 찾아봐요. |
| 같이 해 보기(타) | `Dan cooks fish. Dan's mother cooks rice.` → `Who cooks rice?` Dan · **Dan's mother**, 띠 `Dan's mother` | cooks 가 두 번 나와요. rice 가 있는 문장의 앞을 끝까지 봐요. / 맞아요! 댄이 아니라 댄의 어머니가 밥을 해요. / Dan 은 fish 문장에 있어요. rice 가 있는 문장을 봐요. |
| 문제(어디 · 차) | 지문의 문장 `My album is on the table. Meg's album is on the chair.` → `Where is Meg's album?` on the table · on the bed · on the floor · **on the chair** | album 이 두 번 나와요. 앞에 Meg's 가 있는 문장을 봐요. |
| 문제(누가 · 카) | 지문의 문장 `Ben and Meg have cameras. His camera is old. Her camera is new.` → `Who has a new camera?` Ben · Dan · **Meg** · Tess, `retryHighlight` 는 세 문장 모두 | new 앞에 Her camera 가 있어요. Her 가 누구인지 앞에서 찾아요. |

- 's 는 '~의' 뜻으로만 쓴다. He's · She's · It's · What's · Let's · Here's 와 `Ben's tall.` 같은 줄임말은 이 단원 글 어디에도 쓰지 않는다. 한 글에서 같은 꼴이 두 뜻이면 아이가 가릴 수 없다.
- 's 는 한 사람 · 한 동물 이름 뒤에만 붙인다. Tess 와 Gus 에는 붙이지 않는다(`Tess's` 는 읽기 어렵다). 여럿의 꼴(`the boys' room`)과 두 번 겹친 꼴(`Ben's sister's bag`)도 쓰지 않는다.
- his · her 는 가리킬 수 있는 남자나 여자가 앞에 하나뿐일 때 쓴다. her 는 '그녀의'로만 쓴다. `Ben helps her.` 처럼 '그녀를'로 쓰면 5단계 요소인데 검증기가 못 잡는다.
- my · your 는 말하는 사람이 분명해야 한다. your 는 따옴표 말에서만 쓰고 누가 말하는지 붙인다(`"Is this your camera?" Meg asks.`). 따옴표 말은 지문에 두 문장까지고, 문제의 답은 따옴표 밖 문장에 둔다. our · their 는 배정 4 부터, mine · yours 는 다지기부터 쓴다. its · hers · ours · theirs 는 쓰지 않는다.
- whose(7단계) · which(5단계)로 묻지 않는다. 주인은 `Who has ~?` 나 `Who is ~?` 로 묻는다. 이때 같은 물건을 가진 다른 사람이 글에 없어야 답이 하나다.
- isn't · aren't 가 열린다. 배정 4 부터 라 단서로 `It isn't Ben's bag. It is Dan's bag.` 를 쓸 수 있다.
- 글로서리: 이름은 `Ben` 하나만 넣으면 `Ben's` 도 받는다. `brother's` · `kid's` · `frog's` 처럼 보통 낱말에 's 가 붙은 꼴은 따로 넣는다(surface `brother's`, lemma `brother`, 뜻 '형의'). 넣지 않아도 검증은 통과하지만, 화면에서 그 낱말을 눌러도 뜻이 나오지 않는다.
- 낱말 쓰기: '사진을 찍다'(take a photo)는 7절 뜻 밖이라 쓰지 않는다. `has a photo` · `shows a photo` 로 쓴다 / mail 은 '우편'으로 / news 에는 a 나 -s 의 꼴 변화가 없다(`good news`) / internet 앞에는 the / lot 은 `a lot of things` / team · club 은 하나로 보아 s 를 붙인다(`Ben's team wins.`) / person 의 여럿은 people.
- 직업과 성별을 묶지 않는다. 직업 낱말의 사람에게 그 직업의 일만 시키지 않는다(화가가 그림을 그리는 문장만 있으면 읽지 않고도 맞힌다). 지문에서 지킬 직업(제안): Meg's aunt 가수 · Ben's cousin 춤추는 사람 · Ben's father 운전사 · Ben's uncle 화가 · Meg's mother 과학자 · Meg's father 작가 · Ben's aunt 조종사. 같은 사람의 직업을 답으로 묻는 문제는 변형마다 한 번만 둔다.
- 남의 물건을 몰래 쓰거나 가져가는 이야기를 쓰지 않는다. 찾아 주고 돌려주는 이야기로 쓴다.
- 장면: 변형 1 은 가족 사진첩 · 할머니의 편지 · 부엌에서 물건 찾기 · 동물의 피부와 꼬리 · 선물 상자의 주인 · 바뀐 가방. 변형 2 는 영화 보는 저녁 · 만화책 바꿔 읽기 · 팀의 공 · 동아리 모임 · 비행기 조종사 만나기 · 자전거 주인 찾기.
- 한국어 줄 예: todayKo '오늘은 누구의 물건인지 찾아 읽어요.' / closeKo '이제 누구의 물건인지 찾아 읽을 수 있어요.' / closeKoPracticed '오늘은 누구의 물건인지 찾아 읽기를 배우고 연습했어요.' / todayEn `Ben's camera is on the desk.`

### 단원 5 — 우리 반 시간표 · 학습 요소 '시각 · 요일(at · on)'

| id | 목표 글(ko) | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|
| `read-4-5-1` | 요일과 시각(on Monday · at nine o'clock)이 나오는 짧은 일상 이야기를 읽고 누가 · 무엇 · 어디를 묻는 질문에 답할 수 있다 | 사실 정보 찾기 | fact | 이야기 | comprehension | correct |

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | Monday(월요일) · Tuesday(화요일) · Wednesday(수요일) · Thursday(목요일) |
| 2 | assigned | Friday(금요일) · Saturday(토요일) · Sunday(일요일) · week(주, 일주일) |
| 3 | assigned | weekend(주말) · today(오늘) · tomorrow(내일) · day(날, 낮) |
| 4 | assigned | next(다음의) · soon(곧) · class(수업, 반) · art(미술, 예술) |
| 5 | assigned | science(과학) · difficult(어려운) · English(영어, 영어의) · Korean(한국어, 한국의) |
| 6 | assigned | easy(쉬운) · story(이야기) · page(쪽, 페이지) · word(낱말, 말) |
| 7 | assigned | line(줄, 선) · teach(가르치다) · speak(말하다) · math(수학) |
| 8 | assigned | start(시작하다, 시작) · finish(끝내다, 끝나다) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

| 배정 | 단서 | 답이나 단서로 쓰는 새 단어 | 지문에 넣기만 하는 새 단어 |
|---|---|---|---|
| 1 | **파** · 하 | Monday · Tuesday · Wednesday · Thursday: 때 말로 가른다. `Where does Ben go on Tuesday?` · `Who plays tennis on Wednesday?` | 없음 |
| 2 | **파** · 나 | Friday · Saturday · Sunday: `Who cooks on Sunday?` · `What does Ben play on Saturday?` | week(`We meet every week.`) |
| 3 | **다** · 파 | today · tomorrow: `What do we have tomorrow?` → a soccer game / weekend: `Where does Dad go on the weekend?` | day(`It is a fun day.`) |
| 4 | **하** · 가 | art · class: `Where is the art class?` / next: `What is the next class?` → art | soon(`Mom comes home soon.`) |
| 5 | **파** · 라 | science · English · Korean: `What does Ben study on Friday?` → science | difficult(`The book is difficult.`) |
| 6 | **하** · 카 | story: `What does Meg read at four o'clock?` → a story / page: `What does Ben draw on the page?` / word: `Who writes the word?` | easy(`The word is easy.`) |
| 7 | 가 · **파** | math · teach: `Who teaches math on Monday?` / speak: `Who speaks English?` | line(`The children stand in a line.`) |
| 8 | **하** · 사 | start: `What starts at nine o'clock?` → the math class / finish: `What finishes at three o'clock?` | 없음 |

| 자리(단서) | 영어 | 선생님 줄 |
|---|---|---|
| 본보기(파) | `Ben swims on Monday. He skates on Tuesday.` 벤은 월요일에 수영해. 화요일에는 스케이트를 타. | 요일이 두 번 나와요. on 뒤의 요일을 보고 가려 읽어요. |
| 본보기(하) | `We sing at nine o'clock. We draw at ten o'clock.` 우리는 아홉 시에 노래해. 열 시에는 그림을 그려. | at 뒤에 시각이 있어요. 몇 시인지 보고 가려 읽어요. |
| 같이 해 보기(파) | `Tess rides a bike on Wednesday. She rides a horse on Thursday.` → `What does Tess ride on Thursday?` a bike · **a horse**, 띠 `on Thursday` | rides 가 두 번 나와요. 요일을 보고 골라 봐요. / 맞아요! on Thursday 가 있는 문장에 a horse 가 있어요. / a bike 는 수요일 문장에 있어요. on Thursday 를 찾아봐요. |
| 같이 해 보기(하) | `Dad cooks eggs at seven o'clock. He cooks fish at six o'clock.` → `What does Dad cook at six o'clock?` **fish** · eggs, 띠 `at six o'clock` | cooks 가 두 번 나와요. 몇 시인지 보고 골라 봐요. / 맞아요! at six o'clock 앞에 fish 가 있어요. / eggs 는 일곱 시 문장에 있어요. six 를 찾아봐요. |
| 문제(어디 · 파) | 지문의 문장 `Ben goes to the lake on Monday. He goes to the library on Tuesday.` → `Where does Ben go on Tuesday?` to the lake · to the zoo · **to the library** · to the market | goes 가 두 번 나와요. Tuesday 가 있는 문장을 봐요. |
| 문제(누가 · 파) | 지문의 문장 `Meg plays tennis on Thursday. My brother plays tennis on Wednesday.` → `Who plays tennis on Wednesday?` Meg · **My brother** · Mom · Dan | tennis 가 두 번 나와요. Wednesday 가 있는 문장의 앞을 봐요. |

- 요일과 시각은 글을 가르는 단서이고 답이 아니다. 단계표의 사실 확인은 누가 · 무엇 · 어디라서 언제를 묻는 `When ~?`(6단계) · `What time ~?` · `What day ~?` 를 문제로 두지 않는다.
- 답 문장에 그 요일이나 시각이 쓰여 있어야 한다. '오늘은 월요일, 내일은 미술'에서 화요일을 셈하게 하는 문제는 짐작이라 두지 않는다.
- 같은 요일에 두 사람이 다른 일을 하는 문장을 섞는다(`On Tuesday, Meg goes to the park.`). 질문의 요일이 글에 한 번만 나오면 그 낱말만 찾아도 맞는다. 요일은 on 뒤, 시각은 at 뒤에 두고 한 문장에 때 말은 하나만 둔다.
- 시각은 one~ten 과 o'clock 만 쓴다. eleven · twelve(5단계) · noon(6단계) · half past · 숫자(9:00)를 쓰지 않는다. 학교 수업은 아홉 시~세 시, 토요일 · 일요일에는 학교에 가지 않는다.
- 요일 · English · Korean 은 늘 대문자로 시작한다. `on Mondays` 는 쓰지 않는다. 주말은 `on the weekend` 다.
- 과목과 요일의 짝을 수업마다 바꾼다. 늘 같으면 외워서 맞힌다. 사실이 뒤집히지 않게 누구의 반인지 달리 적는다(`Ben's class has art on Monday.` · `My class has math on Monday.`).
- 낱말 쓰기: start · finish 뒤에는 때나 물건만(`finish reading` · `start to read` 는 9단계) / speak 는 English · Korean 과 함께(speak · say · tell · talk 를 한 문제에 견주지 않음) / line 은 '줄' / next 는 '다음의'(next to 는 '옆에') / day 는 이 단원 배정 3 부터 every day 도 된다 / class 는 '수업'이나 '반' 가운데 한 수업에 한 뜻.
- 학교 이름 · 반 번호 · 선생님 이름을 쓰지 않는다. 선생님은 the teacher · Ben's teacher 로 적는다.
- 장면: 변형 1 은 우리 반의 한 주 · 미술 시간 · 과학 시간의 곤충 · 가족의 주말 · 도서관에서 이야기 읽기 · 줄 서서 가는 동물원. 변형 2 는 운동하는 요일 · 토요일 축구 경기 · 지하철로 가는 학교 · 별을 보는 밤 · 반 놀이 시간 · 자전거 배우는 주말.
- 한국어 줄 예: todayKo '오늘은 요일과 시각을 보고 하는 일을 찾아 읽어요.' / closeKo '이제 요일과 시각을 보고 하는 일을 찾아 읽을 수 있어요.' / closeKoPracticed '오늘은 요일과 시각을 보고 하는 일 찾아 읽기를 배우고 연습했어요.' / todayEn `Ben plays soccer on Monday.`

## 7. 단계 어휘 범위(vocab 4단계)

수업 글(지문 · 문항 · 보기 · 본보기 · 같이 해 보기 · 짝 · 되짚기)은 아래 다섯만 쓴다(제안, 3단계와 같은 기준).

1. 1~2단계 낱말(아래 목록, 활용형 포함. 다만 활용형은 8절에서 열린 꼴만).
2. 읽기 3단계 단원 단어와 3단계 기능어 전부.
3. 4단계 기능어 가운데 그 단원까지 열린 것(아래 표).
4. 읽기 4단계 단원 단어 가운데 이번 수업까지 배정된 것. 배정 n 수업은 그 단원 배정 1~n 의 새 단어와 앞 단원 단어, 다지기 · 보강은 그 단원 단어 전부와 앞 단원 단어다.
5. 이름 표의 이름(10절).

4단계의 다른 단원 단어, 5단계 이상 낱말은 쓰지 않는다. 검증기의 범위 밖 비율은 4단계 범위 전체를 받지만(정본 3.4), 배우지 않은 낱말이 미리보기 없이 나오지 않게 하려는 것이다.

단원 2~5 에서도 쓰지 않는 낱말(괄호는 vocab 단계): always · usually · but · him · them · us · into · which · other · both · eleven · twelve(5) · some · any · because · when · noon · season(6) · then · whose(7). 뒤 단원의 단원 단어도 쓰지 않는다. 글로서리의 뜻은 아래 목록의 뜻으로 적는다. `for an hour` 의 for('~ 동안')는 아래 뜻에 없으므로, 쓰려면 본보기의 한국어 뜻으로 먼저 보인 수업에서만 쓴다.

흔하지만 단원 1 에서 쓰지 않는 낱말(괄호는 vocab 단계 · 읽기 단원): bread(4 · 단원 2) · love(4 · 2) · think(4 · 2) · kitchen(4 · 4) · day(4 · 5) · today(4 · 5) · class(4 · 5) · start(4 · 5) · finish(4 · 5) · his · her · our · their(4 · 단원 4 부터) · always · usually · but · him · them · us · into(5) · some · because · when(6) · then(7).

**1~2단계 기능어 44개**(글로서리에 넣지 않는다): `a` 하나의(셀 수 있는 낱말 앞) · `an` 하나의(모음 소리 앞) · `and` 그리고, ~와 · `be` ~이다, ~에 있다 [am, is, are, was, were, been, being] · `bye` 잘 가, 안녕 · `do` 하다(질문 · 부정을 만듦) [does, did, done, doing] · `goodbye` 안녕(헤어질 때 인사) · `hello` 안녕(만날 때 인사) · `hi` 안녕 · `how` 어떻게, 얼마나 · `I` 나는 · `in` ~ 안에 · `it` 그것 · `many` 많은 · `me` 나를, 나에게 · `my` 나의 · `no` 아니, 없는 · `not` 아니다, ~ 않다 · `oh` 오, 아 · `okay` 좋아, 괜찮은 · `on` ~ 위에 · `please` ~해 주세요, 부디 · `that` 저것, 저 · `the` 그(정해진 것 앞) · `this` 이것, 이 · `to` ~에, ~까지 · `up` 위로 · `what` 무엇 · `wow` 와 · `yes` 응, 네 · `you` 너, 너를 · `your` 너의 · `all` 모든, 모두 · `at` ~에(서), ~을(보다) · `can` ~할 수 있다 · `down` 아래로 · `for` ~을 위해, ~을 위한 · `from` ~에서, ~로부터 · `he` 그는 · `of` ~의 · `or` 또는 · `out` 밖으로, 밖에 · `she` 그녀는 · `with` ~와 함께, ~로

**3단계 기능어 14개**: `behind` ~ 뒤에 · `between` ~ 사이에 · `in front of` ~ 앞에 · `near` ~ 가까이에 · `next to` ~ 옆에 · `off` 떨어져, 벗어 · `there` 거기에, (There is) ~이 있다 · `these` 이것들, 이 · `they` 그들은, 그것들은 · `those` 저것들, 저 · `under` ~ 아래에 · `we` 우리는 · `where` 어디에 · `who` 누구

**4단계 기능어**(열리는 단원은 제안):

| 낱말 | 쓸 수 있는 때 | 까닭 |
|---|---|---|
| `about` ~에 대해 · `above` ~ 위에 · `below` ~ 아래에 · `by` ~ 옆에, ~로 · `every` 모든, ~마다 · `everybody` · `everyone` 모두 · `inside` ~ 안에, 안에서 · `outside` 밖에, ~ 밖에 · `over` ~ 위로, 넘어 · `so` 아주, 그렇게 | 단원 1 부터 | 3.6 요소에 걸리지 않는 낱말이다. `so` 는 '아주' 뜻만(문장을 잇는 so 는 9단계) |
| `after` ~ 뒤에 · `before` ~ 전에 | 단원 1 부터, 뒤에 명사만(`after dinner`) | `after he ~` 처럼 문장을 잇는 꼴은 9단계 단원 5 |
| `his` 그의 · `her` 그녀의 · `our` 우리의 · `their` 그들의 · `mine` 내 것 · `yours` 네 것 | 단원 4 부터(차례는 6절 단원 4) | 단원 4 요소 '소유격'. `my` · `your` 는 1~2단계 낱말이라 쓴다 |
| `its` · `hers` · `ours` · `theirs` | 쓰지 않는다 | 요소 '소유격(my · your · 's)' 밖의 꼴이 한꺼번에 늘지 않게 한다. its 는 it's 와 헷갈린다 |
| `Mr.` · `Mrs.` | 쓰지 않는다 | 이름 표 밖 이름이 필요하다 |

4단계 기능어는 미리보기에 나오지 않는다. 그래서 한 수업에 둘까지만 쓰고, 쓰면 글로서리에 넣는다(제안). his · her 는 단원 4 본보기가 가르치므로 이 셈에서 뺀다.

**1단계 내용어 151개**: `ant` 개미 [ants] · `apple` 사과 [apples] · `arm` 팔 [arms] · `bag` 가방 [bags] · `ball` 공 [balls] · `banana` 바나나 [bananas] · `bank` 은행 [banks] · `bath` 목욕, 욕조 [baths] · `bear` 곰 [bears] · `bed` 침대 [beds] · `bell` 종 [bells] · `big` 큰 [bigger, biggest] · `bike` 자전거 [bikes] · `bird` 새 [birds] · `black` 검은, 검은색 [blacks] · `blue` 파란, 파란색 [blues] · `book` 책 [books] · `box` 상자 [boxes] · `brush` 솔, 붓 [brushes, brushed, brushing] · `bus` 버스 [buses] · `cake` 케이크 [cakes] · `candy` 사탕 [candies] · `cap` (챙 달린) 모자 [caps] · `car` 자동차 [cars] · `cat` 고양이 [cats] · `chair` 의자 [chairs] · `cheese` 치즈 [cheeses] · `chicken` 닭, 닭고기 [chickens] · `clock` 시계 [clocks] · `color` 색, 색깔 [colors] · `cookie` 쿠키, 과자 [cookies] · `cow` 소 [cows] · `cup` 컵 [cups] · `cute` 귀여운 [cuter, cutest] · `desk` 책상 [desks] · `dish` 접시, 요리 [dishes] · `dog` 개 [dogs] · `doll` 인형 [dolls] · `door` 문 [doors] · `drum` 북, 드럼 [drums] · `duck` 오리 [ducks] · `ear` 귀 [ears] · `egg` 달걀 [eggs] · `eight` 8, 여덟 · `elephant` 코끼리 [elephants] · `eye` 눈 [eyes] · `face` 얼굴 [faces] · `fan` 선풍기, 부채 [fans] · `fish` 물고기 · `five` 5, 다섯 · `flower` 꽃 [flowers] · `fork` 포크 [forks] · `four` 4, 넷 · `fox` 여우 [foxes] · `frog` 개구리 [frogs] · `game` 놀이, 게임 [games] · `grape` 포도 [grapes] · `green` 초록의, 초록색 [greens] · `guitar` 기타 [guitars] · `hand` 손 [hands] · `hat` 모자 [hats] · `home` 집 [homes] · `horse` 말 [horses] · `hot` 뜨거운, 더운 [hotter, hottest] · `insect` 곤충 [insects] · `jacket` 재킷, 웃옷 [jackets] · `jam` 잼 [jams] · `juice` 주스 · `key` 열쇠 [keys] · `king` 왕 [kings] · `kite` 연 [kites] · `lake` 호수 [lakes] · `lamp` 램프, 전등 [lamps] · `leg` 다리 [legs] · `like` 좋아하다 [likes, liked, liking] · `lion` 사자 [lions] · `little` 작은, 어린 · `long` 긴 [longer, longest] · `lunch` 점심 · `map` 지도 [maps] · `milk` 우유 · `monkey` 원숭이 [monkeys] · `mouth` 입 [mouths] · `name` 이름 [names] · `neck` 목 [necks] · `nice` 좋은, 멋진 [nicer, nicest] · `nine` 9, 아홉 · `nose` 코 [noses] · `nurse` 간호사 [nurses] · `octopus` 문어 [octopuses] · `old` ~살의, 늙은 [older, oldest] · `one` 1, 하나 · `orange` 오렌지, 주황색 [oranges] · `pen` 펜 [pens] · `pencil` 연필 [pencils] · `piano` 피아노 [pianos] · `pig` 돼지 [pigs] · `pink` 분홍의, 분홍색 [pinks] · `pizza` 피자 [pizzas] · `plane` 비행기 [planes] · `pot` 냄비, 화분 [pots] · `puppy` 강아지 [puppies] · `queen` 여왕 [queens] · `rabbit` 토끼 [rabbits] · `red` 빨간, 빨간색 [reds] · `rice` 밥, 쌀 · `ring` 반지, 울리다 [rings, rang, rung, ringing] · `robot` 로봇 [robots] · `rock` 바위, 돌 [rocks] · `rose` 장미 [roses] · `sand` 모래 · `seven` 7, 일곱 · `sheep` 양 · `shell` 조개껍데기 [shells] · `ship` 배 [ships] · `shirt` 셔츠 [shirts] · `shoe` 신발 [shoes] · `shop` 가게, 쇼핑하다 [shops, shopped, shopping] · `short` 짧은, 키가 작은 [shorter, shortest] · `six` 6, 여섯 · `small` 작은 [smaller, smallest] · `smile` 미소, 웃다 [smiles, smiled, smiling] · `snack` 간식 [snacks] · `snake` 뱀 [snakes] · `sock` 양말 [socks] · `song` 노래 [songs] · `star` 별 [stars] · `sun` 해, 태양 [suns] · `swing` 그네, 흔들다 [swings, swung, swinging] · `tall` 키가 큰, 높은 [taller, tallest] · `ten` 10, 열 · `tent` 텐트 [tents] · `thank` 고마워하다 [thanks, thanked, thanking] · `thick` 두꺼운 [thicker, thickest] · `thin` 얇은, 마른 [thinner, thinnest] · `three` 3, 셋 · `tiger` 호랑이 [tigers] · `tooth` 이, 이빨 [teeth] · `top` 팽이, 꼭대기 [tops] · `toy` 장난감 [toys] · `tree` 나무 [trees] · `truck` 트럭 [trucks] · `two` 2, 둘 · `umbrella` 우산 [umbrellas] · `violin` 바이올린 [violins] · `white` 하얀, 흰색 [whites] · `window` 창문 [windows] · `wing` 날개 [wings] · `yellow` 노란, 노란색 [yellows] · `yo-yo` 요요 [yo-yos] · `zebra` 얼룩말 [zebras]

**2단계 내용어 125개**: `angry` 화난 [angrier, angriest] · `animal` 동물 [animals] · `aunt` 이모, 고모, 숙모 [aunts] · `baby` 아기 [babies] · `bad` 나쁜 [worse, worst] · `badminton` 배드민턴 · `baseball` 야구 · `basketball` 농구 · `beautiful` 아름다운 · `boy` 남자아이 [boys] · `brother` 형, 오빠, 남동생 [brothers] · `busy` 바쁜 [busier, busiest] · `catch` 잡다 [catches, caught, catching] · `chocolate` 초콜릿 [chocolates] · `climb` 오르다 [climbs, climbed, climbing] · `coat` 외투, 코트 [coats] · `cold` 추운, 차가운 [colder, coldest] · `computer` 컴퓨터 [computers] · `cook` 요리하다, 요리사 [cooks, cooked, cooking] · `cool` 시원한, 멋진 [cooler, coolest] · `corn` 옥수수 · `cousin` 사촌 [cousins] · `dad` 아빠 [dads] · `dance` 춤추다, 춤 [dances, danced, dancing] · `doctor` 의사 [doctors] · `dolphin` 돌고래 [dolphins] · `draw` 그리다 [draws, drew, drawn, drawing] · `dress` 드레스, 원피스 [dresses] · `family` 가족 [families] · `farmer` 농부 [farmers] · `fast` 빠른, 빨리 [faster, fastest] · `father` 아버지 [fathers] · `fine` 괜찮은, 좋은 · `finger` 손가락 [fingers] · `fly` 날다 [flies, flew, flown, flying] · `food` 음식 [foods] · `foot` 발 [feet] · `friend` 친구 [friends] · `fruit` 과일 [fruits] · `fun` 재미, 재미있는 · `funny` 웃기는, 재미있는 [funnier, funniest] · `gift` 선물 [gifts] · `giraffe` 기린 [giraffes] · `girl` 여자아이 [girls] · `glad` 기쁜 · `glasses` 안경 · `goat` 염소 [goats] · `good` 좋은, 착한 [better, best] · `grandfather` 할아버지 [grandfathers] · `grandmother` 할머니 [grandmothers] · `great` 아주 좋은, 훌륭한 [greater, greatest] · `hair` 머리카락 [hairs] · `hamburger` 햄버거 [hamburgers] · `happy` 행복한, 기쁜 [happier, happiest] · `have` 가지고 있다 [has, had, having] · `head` 머리 [heads] · `help` 돕다 [helps, helped, helping] · `here` 여기에 · `house` 집 [houses] · `hungry` 배고픈 [hungrier, hungriest] · `ice cream` 아이스크림 [ice creams] · `jeans` 청바지 · `jump` 뛰다, 점프하다 [jumps, jumped, jumping] · `kick` 차다 [kicks, kicked, kicking] · `kind` 친절한 [kinder, kindest] · `knee` 무릎 [knees] · `know` 알다 [knows, knew, known, knowing] · `man` 남자 [men] · `mom` 엄마 [moms] · `mother` 어머니 [mothers] · `music` 음악 · `need` 필요하다 [needs, needed, needing] · `new` 새, 새로운 [newer, newest] · `now` 지금 · `pants` 바지 · `penguin` 펭귄 [penguins] · `pet` 반려동물 [pets] · `phone` 전화(기) [phones] · `play` 놀다, (운동 · 악기를) 하다 [plays, played, playing] · `police` 경찰 · `potato` 감자 [potatoes] · `pretty` 예쁜 [prettier, prettiest] · `read` 읽다 [reads, reading] · `ready` 준비된 · `really` 정말 · `ride` 타다 [rides, rode, ridden, riding] · `room` 방 [rooms] · `run` 달리다 [runs, ran, running] · `sad` 슬픈 [sadder, saddest] · `sandwich` 샌드위치 [sandwiches] · `scarf` 목도리 [scarves] · `shoulder` 어깨 [shoulders] · `sick` 아픈 [sicker, sickest] · `sing` 노래하다 [sings, sang, sung, singing] · `sister` 누나, 언니, 여동생 [sisters] · `skate` 스케이트를 타다 [skates, skated, skating] · `ski` 스키를 타다 [skis, skied, skiing] · `skirt` 치마 [skirts] · `sleepy` 졸린 [sleepier, sleepiest] · `slow` 느린 [slower, slowest] · `smart` 똑똑한 [smarter, smartest] · `soccer` 축구 · `sorry` 미안한 · `strawberry` 딸기 [strawberries] · `strong` 힘센, 강한 [stronger, strongest] · `student` 학생 [students] · `sweater` 스웨터 [sweaters] · `swim` 수영하다 [swims, swam, swum, swimming] · `table` 탁자, 식탁 [tables] · `teacher` 선생님 [teachers] · `tennis` 테니스 · `thirsty` 목마른 [thirstier, thirstiest] · `throw` 던지다 [throws, threw, thrown, throwing] · `tired` 피곤한 · `toe` 발가락 [toes] · `turtle` 거북 [turtles] · `uncle` 삼촌, 이모부, 고모부 [uncles] · `very` 아주, 매우 · `walk` 걷다, 산책 [walks, walked, walking] · `want` 원하다 [wants, wanted, wanting] · `water` 물 · `whale` 고래 [whales] · `woman` 여자 [women] · `write` 쓰다 [writes, wrote, written, writing] · `young` 어린, 젊은 [younger, youngest]

**읽기 3단계 단원 단어 125개**:

- **읽기 3단계 단원 1 (나의 하루)**: `eat` 먹다 [eats, ate, eaten, eating] · `drink` 마시다, 음료 [drinks, drank, drunk, drinking] · `go` 가다 [goes, went, gone, going] · `come` 오다 [comes, came, coming] · `wash` 씻다 [washes, washed, washing] · `sleep` 자다 [sleeps, slept, sleeping] · `study` 공부하다 [studies, studied, studying] · `learn` 배우다 [learns, learned, learning] · `watch` 보다, 손목시계 [watches, watched, watching] · `listen` 듣다 [listens, listened, listening] · `look` 보다 [looks, looked, looking] · `see` 보다, 보이다 [sees, saw, seen, seeing] · `make` 만들다 [makes, made, making] · `squirrel` 다람쥐 [squirrels] · `puzzle` 퍼즐 [puzzles] · `block` 블록, 덩어리 [blocks] · `balloon` 풍선 [balloons] · `soup` 수프, 국 [soups] · `fire` 불 [fires] · `end` 끝 [ends] · `safe` 안전한 [safer, safest] · `quick` 빠른 [quicker, quickest] · `move` 움직이다, 옮기다 [moves, moved, moving] · `push` 밀다 [pushes, pushed, pushing] · `pull` 당기다 [pulls, pulled, pulling]
- **읽기 3단계 단원 2 (우리 동네와 자연)**: `school` 학교 [schools] · `park` 공원 [parks] · `zoo` 동물원 [zoos] · `farm` 농장 [farms] · `store` 가게 [stores] · `market` 시장 [markets] · `library` 도서관 [libraries] · `hospital` 병원 [hospitals] · `garden` 정원 [gardens] · `playground` 놀이터 [playgrounds] · `street` 거리 [streets] · `town` (작은) 도시, 동네 [towns] · `city` 도시 [cities] · `sky` 하늘 [skies] · `sea` 바다 [seas] · `cloud` 구름 [clouds] · `rain` 비, 비가 오다 [rains, rained, raining] · `snow` 눈, 눈이 오다 [snows, snowed, snowing] · `wind` 바람 [winds] · `river` 강 [rivers] · `mountain` 산 [mountains] · `beach` 해변 [beaches] · `grass` 풀, 잔디 [grasses] · `forest` 숲 [forests] · `air` 공기
- **읽기 3단계 단원 3 (내 방 어디에)**: `classroom` 교실 [classrooms] · `bedroom` 침실 [bedrooms] · `bathroom` 욕실, 화장실 [bathrooms] · `living room` 거실 [living rooms] · `restaurant` 식당 [restaurants] · `wall` 벽 [walls] · `floor` 바닥, 층 [floors] · `corner` 구석, 모퉁이 [corners] · `side` 옆, 쪽 [sides] · `front` 앞 [fronts] · `bottom` 바닥, 밑 [bottoms] · `middle` 가운데 [middles] · `child` 아이 [children] · `basket` 바구니 [baskets] · `eraser` 지우개 [erasers] · `ruler` 자 [rulers] · `crayon` 크레용 [crayons] · `scissors` 가위 · `glue` 풀 [glues] · `notebook` 공책 [notebooks] · `textbook` 교과서 [textbooks] · `paper` 종이 [papers] · `picture` 그림, 사진 [pictures] · `bottle` 병 [bottles] · `card` 카드 [cards]
- **읽기 3단계 단원 4 (교실 약속)**: `open` 열다, 열린 [opens, opened, opening] · `close` 닫다 [closes, closed, closing] · `sit` 앉다 [sits, sat, sitting] · `stand` 서다 [stands, stood, standing] · `stop` 멈추다 [stops, stopped, stopping] · `wait` 기다리다 [waits, waited, waiting] · `put` 놓다, 넣다 [puts, putting] · `take` 가지고 가다, 타다 [takes, took, taken, taking] · `give` 주다 [gives, gave, given, giving] · `get` 받다, 가져오다 [gets, got, gotten, getting] · `clean` 청소하다, 깨끗한 [cleans, cleaned, cleaning, cleaner, cleanest] · `turn` 돌다, 차례 [turns, turned, turning] · `left` 왼쪽, 왼쪽의 · `dark` 어두운 [darker, darkest] · `bright` 밝은 [brighter, brightest] · `round` 둥근 [rounder, roundest] · `soft` 부드러운 [softer, softest] · `hard` 단단한, 열심히 [harder, hardest] · `cut` 자르다 [cuts, cutting] · `paint` 칠하다, 물감 [paints, painted, painting] · `fix` 고치다 [fixes, fixed, fixing] · `carry` 나르다, 들고 있다 [carries, carried, carrying] · `pick` 고르다, 따다 [picks, picked, picking] · `drop` 떨어뜨리다, 방울 [drops, dropped, dropping] · `hold` 잡다, 들다 [holds, held, holding]
- **읽기 3단계 단원 5 (누가 어디에)**: `say` 말하다 [says, said, saying] · `talk` 이야기하다 [talks, talked, talking] · `ask` 묻다 [asks, asked, asking] · `answer` 대답하다, 답 [answers, answered, answering] · `meet` 만나다 [meets, met, meeting] · `live` 살다 [lives, lived, living] · `find` 찾다 [finds, found, finding] · `bring` 가져오다 [brings, brought, bringing] · `let` ~하게 하다(Let's ~ 하자) [lets, letting, let's] · `age` 나이 [ages] · `birthday` 생일 [birthdays] · `question` 질문 [questions] · `number` 숫자, 번호 [numbers] · `train` 기차 [trains] · `taxi` 택시 [taxis] · `airplane` 비행기 [airplanes] · `subway` 지하철 [subways] · `bridge` 다리 [bridges] · `road` 길, 도로 [roads] · `way` 길, 방법 [ways] · `far` 먼, 멀리 [farther, farthest] · `high` 높은, 높이 [higher, highest] · `low` 낮은 [lower, lowest] · `large` 큰 [larger, largest] · `back` 뒤로, 등 [backs]

**읽기 4단계 단원 1 단어**(6절 배정 차례): `morning` 아침, 오전 [mornings] · `afternoon` 오후 [afternoons] · `evening` 저녁 [evenings] · `night` 밤 [nights] · `time` 시간, 때 [times] · `hour` 한 시간, 시간 [hours] · `minute` 분 [minutes] · `o'clock` ~시(정각) · `breakfast` 아침밥 · `dinner` 저녁밥 · `homework` 숙제 · `wake` 잠이 깨다, 깨우다 [wakes, woke, woken, waking] · `arrive` 도착하다 [arrives, arrived, arriving] · `early` 이른, 일찍 [earlier, earliest] · `late` 늦은, 늦게 [later, latest] · `together` 함께 · `again` 다시 · `already` 벌써, 이미 · `alone` 혼자, 혼자서 · `almost` 거의 · `also` 또한, ~도 · `just` 그냥, 막 · `only` 오직, ~뿐 · `too` 너무, ~도 · `well` 잘 [better, best] · `enough` 충분한, 충분히 · `away` 멀리, 떨어져 · `return` 돌려주다, 돌아오다 [returns, returned, returning] · `work` 일하다, 일 [works, worked, working] · `try` 해 보다 [tries, tried, trying]

**읽기 4단계 단원 2 단어**(6절 배정 차례): `bread` 빵 · `butter` 버터 · `meat` 고기 · `vegetable` 채소 [vegetables] · `body` 몸 [bodies] · `heart` 심장, 마음 [hearts] · `wear` 입다, 쓰다 [wears, wore, worn, wearing] · `keep` 가지고 있다, 지키다 [keeps, kept, keeping] · `apartment` 아파트 [apartments] · `building` 건물 [buildings] · `build` 짓다, 만들다 [builds, built, building] · `send` 보내다 [sends, sent, sending] · `call` 전화하다, 부르다 [calls, called, calling] · `show` 보여 주다, 공연 [shows, showed, shown, showing] · `tell` 말하다, 알려 주다 [tells, told, telling] · `love` 사랑하다, 아주 좋아하다 [loves, loved, loving] · `think` 생각하다 [thinks, thought, thinking] · `feel` 느끼다 [feels, felt, feeling] · `hear` 듣다, 들리다 [hears, heard, hearing] · `worry` 걱정하다 [worries, worried, worrying] · `forget` 잊다 [forgets, forgot, forgotten, forgetting] · `remember` 기억하다 [remembers, remembered, remembering] · `afraid` 두려워하는 · `sure` 확실한 [surer, surest] · `true` 사실인, 진짜의 [truer, truest] · `right` 맞는, 오른쪽의 · `wrong` 틀린, 잘못된 · `same` 같은 · `favorite` 가장 좋아하는 · `free` 한가한, 무료인 [freer, freest]

**읽기 4단계 단원 3 단어**(6절 배정 차례): `hobby` 취미 [hobbies] · `sport` 운동, 스포츠 [sports] · `race` 경주 [races] · `win` 이기다, 따다 [wins, won, winning] · `lose` 지다, 잃어버리다 [loses, lost, losing] · `party` 파티 [parties] · `touch` 만지다, 촉감 [touches, touched, touching] · `camp` 야영하다, 캠프 [camps, camped, camping] · `ice` 얼음 [ices] · `dream` 꿈, 꿈꾸다 [dreams, dreamed, dreaming] · `point` 점수, 가리키다 [points, pointed, pointing] · `special` 특별한 · `tail` 꼬리 [tails] · `interesting` 재미있는, 흥미로운 · `tape` 테이프 [tapes] · `spring` 봄 [springs] · `summer` 여름 [summers] · `fall` 가을, 떨어지다 [falls, fell, fallen, falling] · `winter` 겨울 [winters] · `autumn` 가을 [autumns] · `weather` 날씨 · `sunny` 맑은, 햇빛이 드는 [sunnier, sunniest] · `rainy` 비 오는 [rainier, rainiest] · `cloudy` 흐린 [cloudier, cloudiest] · `windy` 바람 부는 [windier, windiest] · `snowy` 눈 내리는 [snowier, snowiest] · `warm` 따뜻한 [warmer, warmest] · `leaf` 잎 [leaves] · `grow` 자라다, 기르다 [grows, grew, grown, growing] · `change` 바꾸다, 바뀌다 [changes, changed, changing]

**읽기 4단계 단원 4 단어**(6절 배정 차례): `camera` 사진기 [cameras] · `album` 앨범 [albums] · `mail` 우편, 부치다 [mails, mailed, mailing] · `photo` 사진 [photos] · `video` 동영상, 비디오 [videos] · `comic` 만화(책), 웃기는 [comics] · `movie` 영화 [movies] · `newspaper` 신문 [newspapers] · `news` 소식, 뉴스 · `letter` 편지, 글자 [letters] · `internet` 인터넷 · `use` 쓰다, 사용하다 [uses, used, using] · `thing` 것, 물건 [things] · `lot` 많음(a lot of) [lots] · `present` 선물 [presents] · `singer` 가수 [singers] · `dancer` 춤추는 사람, 무용가 [dancers] · `driver` 운전사 [drivers] · `artist` 화가, 예술가 [artists] · `scientist` 과학자 [scientists] · `writer` 작가 [writers] · `pilot` 조종사 [pilots] · `person` 사람 [people, persons] · `kid` 아이 [kids] · `parent` 부모(한 사람) [parents] · `adult` 어른 [adults] · `team` 팀 [teams] · `club` 동아리, 클럽 [clubs] · `kitchen` 부엌 [kitchens] · `skin` 피부 [skins]

**읽기 4단계 단원 5 단어**(6절 배정 차례): `Monday` 월요일 [Mondays] · `Tuesday` 화요일 [Tuesdays] · `Wednesday` 수요일 [Wednesdays] · `Thursday` 목요일 [Thursdays] · `Friday` 금요일 [Fridays] · `Saturday` 토요일 [Saturdays] · `Sunday` 일요일 [Sundays] · `week` 주, 일주일 [weeks] · `weekend` 주말 [weekends] · `today` 오늘 [todays] · `tomorrow` 내일 [tomorrows] · `day` 날, 낮 [days] · `next` 다음의 · `soon` 곧 [sooner, soonest] · `class` 수업, 반 [classes] · `art` 미술, 예술 · `science` 과학 · `difficult` 어려운 · `English` 영어, 영어의 · `Korean` 한국어, 한국의 · `easy` 쉬운 [easier, easiest] · `story` 이야기 [stories] · `page` 쪽, 페이지 [pages] · `word` 낱말, 말 [words] · `line` 줄, 선 [lines] · `teach` 가르치다 [teaches, taught, teaching] · `speak` 말하다 [speaks, spoke, spoken, speaking] · `math` 수학 · `start` 시작하다, 시작 [starts, started, starting] · `finish` 끝내다, 끝나다 [finishes, finished, finishing]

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

단원 2~5 에서 더해지는 꼴(제안). 앞 단원의 꼴은 모두 이어 쓴다.

| 단원 | 더해지는 꼴 | 예 |
|---|---|---|
| 2 | 한 사람 + doesn't + 하는 일 말(s 없음) · 나 · we · they · 두 사람 + don't | `Meg doesn't eat fish.` · `We don't eat butter.` |
| 2 | Does + 한 사람 ~? 와 대답 · What does · Where does ~?(여럿이면 What do · Where do) · Who doesn't ~? | `Does Ben like bread?` `Yes, he does.` · `Where does Meg live?` |
| 3 | 한 사람 + is + ~ing · 여럿 + are + ~ing · I am ~ing | `Meg is reading.` · `The boys are skating.` |
| 3 | Who is ~ing? · What is · Where is · Where are ~ing? | `Where are the girls camping?` |
| 4 | 한 사람 + 's + 물건이나 사람 · my · your · his · her · our · their + 물건 | `Ben's camera is old.` · `Her brother is tall.` |
| 4 | isn't · aren't | `It isn't my bag.` |
| 5 | on + 요일 · at + 시각 · on the weekend · today · tomorrow | `We have art on Monday.` · `The class starts at nine.` |

검증기가 오류로 잡는 꼴(형태 표 `forms.json`. '열리는 때'보다 앞 단원에서 범위 밖):

| 꼴 | 걸리는 예 | 열리는 때 |
|---|---|---|
| don't · does · doesn't | `He doesn't eat eggs.` · `What does he eat?` | 4단계 단원 2 |
| 현재진행 | `He is eating.` | 4단계 단원 3 |
| be 부정(`isn't running` 도) | `He is not tired.` | 4단계 단원 4 |
| 시각 · 요일 | `at seven` · `at seven o'clock` · `on Monday` | 4단계 단원 5 |
| 빈도부사 · want to · but · 목적격 대명사 | `He always runs.` · `He wants to go.` · `with him` | 5단계 |
| 과거 · because · some | `He ate soup.` · `some soup` | 6 · 7단계 |
| be going to + 하는 일 · likes ~ing · to + 하는 일 | `He is going to swim.` · `He likes running.` · `tries to run` | 7 · 9단계 |

검출기가 못 잡지만 쓰지 않는 꼴: 단원 1~3 에서 이름 뒤 's(`Ben's bike`) · his · her · their · our(단원 4 부터) / 단원 4 · 5 에서 Let's / 다섯 단원 모두에서 줄임말 's(`He's` · `It's`) · 뒤에 문장을 붙인 think(`I think he is kind.`) · `My hobby is drawing.` · 그녀를 뜻의 her · 문장을 잇는 and(5단계. 명사 둘을 잇는 and 는 된다) · 한 사람 뒤의 원형(`My brother eat`, 틀린 문장이다).

He · She 쓰기(제안): He · She 앞 문장에 가리키는 사람이 하나만 나오게 한다. 남자 둘이 이어 나온 뒤에 He 로 시작하지 않는다. 짝 글에서 두 사람이 나오면 남자 하나 · 여자 하나로 두어 He · She 가 한 사람만 가리키게 한다. We 는 누구인지(나와 누구) 글에 나온 뒤에만 쓴다.

**선생님 한국어 줄**(검증기 `teacher-line` · `grammar-term` · `teacher-name`): 해요체, 아이가 아는 말, 문법 용어 없음(13절), 줄마다 문장 `lesson.line_max_sentences` 이하 · 글자 `lesson.teacher_line_max_chars` 이하(빈칸 뺌). 영어 낱말 뒤 조사는 띄어 쓴다(`makes 를`). 가운뎃점(·)을 쓰지 않는다(소리로 읽는 줄이다).

- `todayKo`: 오늘 배울 읽는 법 한 줄. 단원 1 은 '한 사람이 하는 일'을 말하고 3인칭이라는 말은 쓰지 않는다. 단원 2~5 의 예는 6절에 있다. 변형끼리 뜻이 같다.
- 본보기 `lineKo`: 그 본보기가 보이는 단서 하나. '나도 한 사람'이라 헷갈리지 않게 s 를 말할 때는 '다른 한 사람'이라고 한다. 화면에 있는 낱말을 짚는다(예: '나는 ride, Ben 은 rides 예요. 다른 한 사람이 하면 s 가 붙어요.').
- 사람을 물을 때는 '누구일까요'라고 쓴다. '누가일까요'는 틀린 말이라 쓰지 않는다.
- 같이 해 보기 `lineKo` 는 단서를 가리키고, `rightKo` 는 어디를 봐서 맞았는지, `wrongKo` 는 고른 답이 어느 문장에 있는지와 다시 볼 곳을 말한다(예: 'dog 은 오후 문장에 있어요. in the evening 을 찾아봐요.'). 'dog 은 오후에 씻어요'처럼 동물이나 물건이 스스로 한 일로 읽히게 쓰지 않는다.
- 혼자 문항 `whyKo`: 어디를 보면 되는지만 말하고 답은 말하지 않는다. 바로 뒤에 같은 문제 다시가 있고 지문에 띠가 켜지기 때문이다(예: 'goes 가 두 번 나와요. in the evening 이 있는 문장을 봐요.'). 아이가 무엇을 골랐든 맞는 말이어야 한다.
- 짝 `whyKo`: 짝은 다시 하기가 없어 화면이 바른 답을 함께 보인다. 누가 문제는 답을 말해도 된다(예: 'draws 를 찾아요. 바로 앞에 Meg 가 있어요.').
- 마무리 줄 둘: `closeKo` 는 '이제 ~ 읽을 수 있어요' 꼴, `closeKoPracticed` 는 '오늘은 ~를 배우고 연습했어요' 꼴이고 '할 수 있' 같은 숙달 단정을 쓰지 않는다(검증기 `recap-line`). closeKo 가 말하는 능력은 6절 그 단원 목표가 재는 것(단원 1 은 한 사람이 하는 일 찾기)을 넘지 않는다.
- 시간 합(검증기 `teach-seconds`): `todayKo` · `todayEn` · 본보기 `lineKo` · `en` · 되짚기 `frameEn` · 마무리 줄 둘 가운데 긴 것을, 한글은 `speech.speak_chars_per_second_ko`, 영문은 `speech.speak_chars_per_second` 로 나눈 합이 `lesson.teach_seconds_max.4-6` 이하다.

**칩 role**: who(하는 사람 덩어리. `Ben's sister` 도 한 칩) · do(하는 일 말, s 까지 한 칩. `doesn't eat` · `is eating` 도 한 칩) · what(대상, 관사 포함) · where(장소 덩어리: to the park · on the desk). 때 말(in the morning · on Monday · at nine o'clock · now)에는 칩을 달지 않는다. `Ben's cap is on the bed.` 는 `Ben's cap`(what) · `on the bed`(where)이고 is 에는 달지 않는다. 질문 본보기는 묻는 말(What · Where · Who)에 그 role 을, 누가와 하는 일 말에 who · do 를 달고, does · is 와 Yes · No 에는 달지 않는다(`What does Mom cook?` → What(what) · Mom(who) · cook(do)). 칩 role 에 '언제'가 없다. 선생님 줄이 '언제'를 말로 가리킨다. 두 문장 본보기는 칩을 문장 차례대로 이어 둔다.

좋은 줄 · 나쁜 줄: '동사에 s 가 붙으면 주어가 3인칭이에요.'(용어) · '정답은 library 예요.'('왜'가 없음) · '한 사람이면 s 가 붙어요.'(나도 한 사람이라 틀린 말이 됨) · '오늘 연습해서 이제 다 할 수 있어요.'(연습 줄에 숙달 단정)는 쓰지 않는다.

## 9. 그림 규칙

4단계 읽기에는 그림 문제가 없다. 그림은 본보기 옆 사물 그림 하나(`teach.models[].picture`, 선택)뿐이다. 키는 아래 1~2단계 그림 키에서 고르고, 그 본보기 영어 문장에 나온 사물이어야 한다. 색 낱말은 문장과 색이 맞을 때만 쓴다. 4단계 단원 단어에는 그림 키가 없어 새 단어 카드와 지문 위 그림 줄에 그림이 나오지 않는다.

그림 키: angry, ant, apple, arm, baby, badminton, bag, ball, banana, bank, baseball, basketball, bath, bear, bed, bell, bike, bird, black, blue, book, box, boy, brush, bus, cake, candy, cap, car, cat, catch, chair, cheese, chicken, chocolate, climb, clock, coat, computer, cook, cookie, corn, cow, cup, dance, desk, dish, doctor, dog, doll, dolphin, door, draw, dress, drum, duck, ear, egg, eight, elephant, eye, face, family, fan, farmer, finger, fish, five, flower, fly, foot, fork, four, fox, frog, gift, giraffe, girl, glasses, goat, grandfather, grandmother, grape, green, guitar, hair, hamburger, hand, happy, hat, head, horse, house, hungry, ice cream, insect, jacket, jam, jeans, juice, jump, key, kick, king, kite, knee, lake, lamp, leg, lion, man, map, milk, monkey, mouth, neck, nine, nose, nurse, octopus, one, orange, pants, pen, pencil, penguin, phone, piano, pig, pink, pizza, plane, police, pot, potato, queen, rabbit, read, red, rice, ride, ring, robot, rock, rose, run, sad, sand, sandwich, scarf, seven, sheep, shell, ship, shirt, shoe, shop, shoulder, sick, sing, six, skate, ski, skirt, sleepy, smile, snake, soccer, sock, star, strawberry, strong, student, sun, sweater, swim, swing, table, teacher, ten, tennis, tent, thirsty, three, throw, tiger, tired, toe, tooth, top, tree, truck, turtle, two, umbrella, violin, walk, water, whale, white, window, wing, woman, write, yellow, yo-yo, zebra

## 10. 주제 묶음 · 변형 · 인물

- `variant` 1 = 주제 묶음 1(동물 · 자연 · 음식 · 가족), `variant` 2 = 주제 묶음 2(놀이 · 운동 · 게임 · 우주 · 탈것). 묶음 id 와 변형 번호가 같다(C54 (3)). 단원 주제(6절)는 그대로 두고 예시 · 상황만 묶음에 맞춘다.
- 같은 (kind, lessonNo) 의 두 변형은 `newWords` 가 같고 문항 수 · 유형이 같다(검증기 `topic-variants`). todayKo · shiftKo 와 문장 틀의 뜻도 같다.
- 한 단원 수업의 제목과 장면이 서로 겹치지 않게 한다. 만든 제목 · 장면 목록을 적어 가며 만든다. 같은 번호의 말하기 · 회화 수업과도 장소를 다르게 한다. 단원 1 에서 다른 영역이 쓴 장소: 말하기 1 마을 · 2 농장 · 3 강가, 회화 1 공원 · 2 동물원 · 3 바닷가.
- 단원 2~5 의 인물은 나(I) · Ben · Meg 와 그 가족이 뼈대다. 지문에서 지킬 인물의 사실(먹는 것 · 직업)과 장면은 6절 그 단원에 있다. 본보기 · 같이 해 보기 · 짝에는 Dan · Tess · Mom · Dad 도 쓴다.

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

단원 1 표본 수업(배정 1 · 변형 1)에 정해진 사실: 형은 바쁘고, 아침에 수프를 먹고(나는 달걀), 오후에 공원에서 축구를 하고, 저녁에 도서관에 가고, 밤에 내 침대에서 잔다. 아빠가 아침에 수프와 달걀을 만든다. 나는 엄마와 가게에 간다. 엄마는 밤에 노래를 부른다. 같은 변형의 다른 수업은 이 장면을 되풀이하지 않는다.

## 11. 수업 종류별 내용

| kind | 새 단어 | 내용 |
|---|---|---|
| `assigned`(배정 1~8) | 6절 표 | 지문에 그 수업 새 단어를 모두 넣는다. 새 단어 하나 이상이 문제나 짝의 단서 · 답이 되게 한다(제안). 뒤 배정 수업의 단원 단어는 어디에도 쓰지 않는다(경고 `relation-early-use`) |
| `reinforce`(다지기 9~13) | 없음 | 배정 1~8 의 단원 단어를 다시 쓴다. 다지기 다섯을 합쳐 단원 단어가 모두 한 번 이상 나온다(경고 `relation-not-reused`). 나누기(제안): 9 는 배정 1 · 2, 10 은 3 · 4, 11 은 5 · 6, 12 는 7 · 8, 13 은 앞에서 문제의 답이나 단서가 되지 못한 단어. `preview` 는 빈 목록 |
| `remedial`(보강 1~4) | 없음 | (제안) 보강 1 은 배정 1~4 단어, 보강 2 는 배정 5~8 단어, 보강 3 은 배정 1 · 3 · 5 · 7 단어, 보강 4 는 배정 2 · 4 · 6 · 8 단어를 다룬다. 이렇게 하면 단원 단어마다 두 번이고 `seed.remedial_coverage.4-6` 을 채운다. `preview` 는 빈 목록 |

- 새 단어를 답이나 단서로 쓰는 자리는 6절 표(단원 1 은 '남은 배정의 단서와 새 단어', 단원 2~5 는 셋째 표)를 따른다. 표의 예는 후보다. 네 문제에 다 쓰지 않아도 되고 짝에 나누어도 된다. 표에서 '지문에 넣기만 하는' 단어나 끝내 쓰지 못한 단어는 지문에 자연스럽게 넣고 16절 보고에 적는다. 단서로 쓰려고 어색한 문장을 만들지 않는다.
- 모든 수업에 teach 를 둔다. 한 수업에 문장 틀 하나(C170 (8)): 단원 1 의 틀은 '한 사람 + 하는 일 말(-s) + 무엇 · 어디'다. 때 말은 이 틀에 덧붙는 말이다. 단원 2 는 '한 사람 + doesn't + 하는 일 말 + 무엇 · 어디', 단원 3 은 '누가 + is · are + ~ing + 무엇 · 어디', 단원 4 는 '누구의 물건이나 사람 + is · 하는 일 말 + 무엇 · 어디', 단원 5 는 '누가 + 하는 일 말 + 무엇 · 어디 + on 요일 · at 시각'이다.
- `unitWords` 에는 본문에 나온 단원 단어를 빠짐없이 적는다(빠지면 경고 `unit-words-unlisted`, 단원 밖이면 오류 `unit-words`). `targetWords` 는 지문에 나온 단원 단어 가운데 이 수업이 다루는 것이다.
- 글로서리(`content.glossary`): 지문 · 같이 해 보기 글 · 짝 글에 나온 기능어 밖 모든 낱말 표기마다 하나다. 4단계는 -s 꼴이 많아 원형과 -s 꼴을 따로 넣는다(`go` 와 `goes`, lemma 는 둘 다 `go`). ~ing 꼴도 따로 넣고(`running`, lemma `run`), 's 붙은 보통 낱말은 6절 단원 4 를 따른다. `meaningKo` 는 7절 뜻 가운데 그 글에 맞는 것만 적는다. 7절 뜻에 없는 뜻으로 쓰인 낱말은 글에서 뺀다. 뜻을 문장에 넣어 읽어 보고 말이 되는지 확인한다. 예: opens an umbrella(열다)는 holds an umbrella(들다)로, eats fish(물고기)는 eats pizza(피자)로 쓴다.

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
| `teach.goals` · `teach.shiftKo` | `["read-4-<단원>-1"]` · `{ "before", "after" }` | 6절 · 5절. 문항 `goal` 도 같은 id |
| `teach.todayKo` · `teach.todayEn` | 한국어 줄 · 영어 문장 | 8절 |
| `teach.models[]` | `{ "en", "ko", "chips": [{ "text", "role" }], "lineKo", "picture"? }` | 5 · 8 · 9절 |
| `teach.together[]` | `{ "kind": "text", "type": "fact", "textEn", "prompt", "askRole"?, "choices", "answerNo", "highlight", "lineKo", "rightKo", "wrongKo" }` | 5절 |
| `teach.recap` | `{ "frameEn", "chips", "closeKo", "closeKoPracticed" }` | 8절 |
| `content.passage` · `targetWords` · `glossary` | 영어 · 낱말 id 목록 · `[{ "surface", "lemma", "meaningKo", "proper"? }]` | 3 · 11절 |
| `content.questions[]` | `{ "kind": "text", "type": "fact", "prompt", "askRole"?, "options", "answerNo", "goal", "whyKo", "retryHighlight", "spare" }` | 5절. `askRole` 은 빈칸 문장에만(What · Where · Who 질문에는 없음) |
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
- 단원마다 더 조심할 것: 단원 2 는 안 먹는 아이 놀리기 · 알레르기 · 몸무게, 단원 3 은 진 사람 놀리기 · 어른 없는 물놀이와 얼음판, 단원 4 는 남의 물건 몰래 쓰기 · 직업과 성별 묶기, 단원 5 는 학교 이름 · 반 번호 · 선생님 이름.
- 설계 숫자를 글에 쓰지 않는다(예: '오늘 네 개 배워요'). `{NAME}` · 실제 아이 이름 · 선생님 이름을 쓰지 않는다.

## 14. 스스로 확인과 검증 명령

시작하기 전에 쓸 파일이 이미 있으면 사본을 둔다. 다 쓴 뒤 있던 수업이 그대로인지 맞대 본다. 다르면 사본의 수업으로 되돌린다.

```sh
cp <뿌리>/lessons/reading/4/<단원>.json <임시 폴더>/before.json   # 시작 전
python3 -c 'import json,sys; a,b=[json.load(open(p))["lessons"] for p in sys.argv[1:]]; assert b[:len(a)]==a, "있던 수업이 바뀌었다"; print("있던 수업", len(a), "그대로")' <임시 폴더>/before.json <뿌리>/lessons/reading/4/<단원>.json   # 다 쓴 뒤
```

**단원 1 만:** 파일을 다 쓴 뒤 먼저 표본 수업을 첫 자리에 붙인다. 단원 2~5 에서는 이 명령을 돌리지 않는다. 명령은 저장소의 시드 파일에서 표본 수업을 가져오고, 12절 JSON 과 같은지 대조한다. 다르면 멈추고 보고한다.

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
3. 배정 수업의 `newWords` · `preview` 가 그 단원 배정표와 같고 새 단어가 지문에 나온다. preview 의 example 은 빈 글이다.
4. 모든 영어 글이 7절 범위 안이고, 지문 · 같이 해 보기 글 · 짝 글의 기능어 밖 낱말이 -s · ~ing 꼴까지 글로서리에 다 있다(이름은 proper).
5. 8절 꼴 밖의 형태가 없다(단원 1 은 does · don't · is eating · at seven · on Monday · Ben's · his · her. 단원 2~5 는 그 단원까지 열리지 않은 것과 6절 '쓰지 않는 꼴'). 한 사람 뒤의 하는 일 말에 -s 가 모두 붙었고, I · we · they · 두 사람 뒤에는 붙지 않았다.
6. 문제 넷에 누가 · 무엇 · 어디가 하나 이상씩 있고, 가려 읽는 문제가 둘 이상이다. 그 단서를 본보기가 모두 보였다. 새로 가르치는 단서가 둘 이하이고, 더 어려운 쪽을 같이 해 보기에서 썼다.
7. 빈칸 문장에는 빈칸 하나와 askRole 이 있고, Who · What · Where 질문에는 askRole 이 없다. 정답이 글로 하나만 맞고, 짐작으로 맞을 수 있는 오답이 없다.
8. He · She 마다 가리키는 사람이 바로 앞 문장(이어지는 He 는 그 앞)에서 하나로 정해진다. He · She 로 시작하는 빈칸 문장은 같은 성별의 다른 사람으로 읽어도 오답이 맞는 말이 되지 않는다.
9. 문제마다 goal · whyKo · retryHighlight · spare 가 있고, 혼자 문항 whyKo 가 답을 말하지 않는다. 짝은 같은 꼴 · 같은 단서다.
10. 본보기 수 · 같이 해 보기 수가 설정값 안, 칩 role 이 맞고, 때 말에 칩이 없다. 마무리 줄 둘이 있고 closeKoPracticed 에 숙달 단정이 없다.
11. 선생님 줄마다 글자 · 문장 상한 안, 문법 용어 · 선생님 이름 · {NAME} · 가운뎃점 없음. 시간 합이 `lesson.teach_seconds_max.4-6` 안이다.
12. 혼자 문항 · 짝의 글이 본보기 · 같이 해 보기 글과 다르고, 인물 · 낱말 짝도 다르다. 짝끼리도 다르다.
13. 다지기 다섯에 단원 단어가 모두 다시 나오고, 보강 넷에 단원 단어마다 `seed.remedial_coverage.4-6` 번 이상 나온다(변형마다).
14. 두 변형의 같은 칸끼리 새 단어 · 문항 수가 같고 todayKo · shiftKo 의 뜻이 같다. 제목이 서로 다르다. 표본 수업의 장면을 되풀이하지 않았다.
15. 13절 금지 목록에 걸리는 말이 없다.
16. 배정 수업의 단서가 6절 표와 같고 둘을 넘지 않는다. 문제 꼴 · 보기의 앞말 · 같은 뜻 낱말이 5절 '문제 꼴' 대로다.
17. 지문에서 지킬 인물의 사실이 단원 안에서 뒤집히지 않고, 같은 사실을 답으로 묻는 문제가 변형마다 한 번뿐이다.

내용 확인 명령. 검증기가 보지 않는 것(아직 안 배운 단원 단어 · 's 와 ~ing 와 her 의 쓰임 · 질문 꼴 · 비슷한 문장의 수 · 답을 말하는 '왜')을 본다. `문제 0` 이 나와야 한다. 문제마다 답 문장을 함께 찍으므로 그 줄을 읽으며 다시 푼다.

```sh
python3 - <뿌리> <단원> <<'PY'
import json, re, sys
root, unit = sys.argv[1], int(sys.argv[2])
V = {x["word"]: x for x in json.load(open("seed/vocab.json"))["vocab"]}
UNIT = {x["unit"]: x["words"] for x in json.load(open("seed/unit-specs.json"))["unitSpecs"] if x["area"] == "reading" and x["level"] == 4}
NAMES = set("Momo Tori Ben Meg Dan Tess Max Ted Gus".split())
PEOPLE = set("mom dad mother father brother sister aunt uncle cousin friend".split())
STILL = set("like love want need know have see hear think forget remember".split())
DAYS = set("Monday Tuesday Wednesday Thursday Friday Saturday Sunday today tomorrow weekend morning afternoon evening night one two three four five six seven eight nine ten".split())
FORMS = {}
for w, x in V.items():
    for f in [w, *x["forms"]]: FORMS.setdefault(f.lower(), set()).add(w)
MULTI = sorted((f for f in FORMS if " " in f), key=len, reverse=True)
func = lambda w: "function" in V[w]["pos"]
sents = lambda t: [s.strip() for s in re.findall(r'[^.!?]+[.!?]+"?', t)]
def tokens(t):
    for m in MULTI: t = re.sub(rf"\b{m}\b", m.replace(" ", "_"), t, flags=re.I)
    return re.findall(r"[A-Za-z_]+(?:'[A-Za-z]+)*", t.replace("___", " "))
def heads(tok):
    tok = {"can't": "can", "won't": "will"}.get(tok.lower(), re.sub(r"(n't|'s)$", "", tok))
    return FORMS.get(tok.replace("_", " ").lower(), set())
def open_word(w, n):
    x = V[w]
    if x["level"] <= 3: return True
    if x["level"] > 4 or w in ("Mr.", "Mrs.", "its", "hers", "ours", "theirs"): return False
    if w in ("his", "her", "our", "their", "mine", "yours"): return unit >= 4
    if func(w): return True
    for u, words in UNIT.items():
        if w in words: return u < unit or (u == unit and words.index(w) // 4 + 1 <= n)
    return False
total = 0
for l in json.load(open(f"{root}/lessons/reading/4/{unit}.json"))["lessons"]:
    name = f'{l["kind"]} {l["lessonNo"]}-{l["variant"]}'; bad = []; say = bad.append
    n = l["lessonNo"] if l["kind"] == "assigned" else 99
    t, c = l["teach"], l["content"]; Q = c["questions"]; T = t["together"]
    gloss = {g["surface"].lower() for g in c["glossary"]}
    texts = [t["todayEn"], t["recap"]["frameEn"], c["passage"]] + [m["en"] for m in t["models"]] + [x["textEn"] for x in T] + [q["spare"]["textEn"] for q in Q]
    asks = [(q, c["passage"], f"문제 {i}") for i, q in enumerate(Q, 1)] + [(q["spare"], q["spare"]["textEn"], f"짝 {i}") for i, q in enumerate(Q, 1)] + [(x, x["textEn"], "같이 해 보기") for x in T]
    lines = texts + [x for q, _, _ in asks for x in [q["prompt"], *(q.get("options") or q["choices"])]]
    extra = set()
    for text in [s for x in lines for s in (sents(x) or [x])]:
        toks = tokens(text)
        for i, tok in enumerate(toks):
            base = re.sub(r"'s$", "", tok)
            if tok.endswith("'s") and not (unit < 4 and tok.lower() == "let's"):
                if unit < 4 or base in ("Tess", "Gus") or base.lower() in "he she it that what where who here there let how".split(): say(f"'{tok}' 를 쓰지 않는다: {text}")
                elif base not in NAMES and tok.lower() not in gloss and tok in c["passage"]: say(f"글로서리에 '{tok}' 꼴이 없다")
            if base in NAMES: continue
            hs = heads(tok)
            if not any(open_word(w, n) for w in hs): say(f"아직 안 배운 낱말 {tok}: {text}")
            extra |= {w for w in hs if V[w]["level"] == 4 and func(w)} - {"his", "her"}
            if tok.lower().endswith("ing") and tok.lower() not in V and any("verb" in V[w]["pos"] for w in hs):
                if hs & STILL or "hobby" in toks[:i] or not {"is", "are", "am"} & {x.lower() for x in toks[max(0, i - 5):i]}: say(f"~ing 쓰임을 본다: {text}")
        if re.search(r"\bher(?=[.!?,\"]|\s+(?:to|in|at|on|with|and|for|from|about)\b)", text): say(f"her 를 '그녀를'로 썼다: {text}")
        if re.search(r"[a-z]s'(?![a-z])", text): say(f"여럿의 s' 꼴: {text}")
    if len(extra) > 2: say(f"4단계 기능어가 셋 이상: {sorted(extra)}")
    kinds, close = [], 0
    for q, text, where in asks:
        p, opts = q["prompt"], q.get("options") or q["choices"]; a = opts[q["answerNo"] - 1]; blank = "___" in p; first = p.split()[0]
        if blank != ("askRole" in q): say(f"{where} 빈칸 문장에만 askRole 을 단다")
        if not blank and (first not in ("Who", "What", "Where") or re.match(r"What (time|day)\b", p)): say(f"{where} 질문 꼴을 본다: {p}")
        if first == "Where" and len({o.split()[0] for o in opts}) > 1: say(f"{where} 어디 보기의 앞말이 다르다: {opts}")
        if re.search(rf"\b{re.escape(a)}(?![\w'])", p): say(f"{where} 정답이 질문에 있다")
        toks = [w for w in tokens(p) if w not in NAMES]
        keys = {w for x in toks for w in heads(x) if not func(w) and "verb" in V[w]["pos"] and w != "have"} or {w for x in toks for w in heads(x) if not func(w) and w not in PEOPLE | {"have"}}
        keys |= {w for x in toks for w in heads(x) if w in DAYS} if unit == 5 else set()
        hit = [s for s in sents(text) if keys & {w for x in tokens(s) for w in heads(x)}]
        right = [s for s in hit if a.lower() in s.lower()]
        if right and "n't" not in p and all("n't" in s for s in right): say(f"{where} 정답이 안 하는 일 문장에만 있다: {p}")
        if where.startswith("문제"):
            kinds.append(q.get("askRole") or first.lower()); others = [s for s in hit if s not in q["retryHighlight"]]; close += bool(others or len(hit) > 1)
            if tokens(a)[-1].lower() in q["whyKo"].lower(): say(f"{where} '왜'가 답을 말한다: {q['whyKo']}")
            print(f"  {name} {where} | {p} | {a} | {q['retryHighlight']} | 비슷한 문장 {len(others)}")
    if not {"who", "what", "where"} <= set(kinds): say(f"누가 · 무엇 · 어디가 다 있지 않다: {kinds}")
    if close < 2: say("가려 읽는 문제가 둘보다 적다")
    bad = list(dict.fromkeys(bad)); total += len(bad)
    print(name, l["title"], "" if bad else "걸림 없음"); [print("  !", x) for x in bad]
print("문제", total)
PY
```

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

읽기 4단계는 A1 의 첫 단계다. CEFR A1 읽기는 아주 짧고 쉬운 글을 한 문장씩 읽으며 아는 이름 · 낱말 · 기본 표현을 찾고 필요하면 다시 읽는 수준이고, 2022 개정 영어과 초5~6 성취기준은 일상생활 주제 글의 세부 정보 · 중심 내용 · 순서를 파악한다([6영01-04] ~ [6영01-06], 정본 3.1 이 인용한 번호). 4단계는 그 가운데 세부 정보만 다룬다. 그래서 글을 이야기 하나로 늘리되 묻는 것은 글에 쓰인 사실에 두고, 비슷한 문장 둘을 가르는 단서(단원 1 은 누가와 s · He, She · 때 말, 단원 2~5 는 안 하는 일 · 지금 하는 일 · 누구의 것 · 요일과 시각)를 한 수업에 둘까지 먼저 보인 뒤 스스로 찾게 한다. 단계별 분량과 유형은 정본 3.3 단계표, 학습 요소는 3.6 을 따른다.

## 16. 보고 꼴

마지막 답장(파일로 쓰지 않는다)에 이 차례로 쓴다.

```
상태: DONE | DONE_WITH_CONCERNS | BLOCKED
모델 ID: <자기 모델 ID> · effort: <호출 값>
파일: <뿌리>/lessons/reading/4/<단원>.json · 수업 <n>(정규 <n> · 보강 <n>) · <바이트>
시각: 시작 <date> · 끝 <date> · <분>
있던 수업: 사본과 맞댄 결과 · 단원 1 은 표본 붙이기 명령 결과
첫 검증: 칸 <n> · 오류 칸 <n> · 규칙별 <rule n, …> · 경고 <n>
고침: <회차마다 고친 칸 · 남은 오류>
보강 덮기: 변형마다 단원 단어 가운데 2번 이상 <n> / 30
선생님 말 추정: 가장 긴 수업 <n>초 · 평균 <n>초
내용 확인 명령: 첫 결과의 '문제' 수 · 고친 뒤
단서: 수업마다 쓴 단서(가 ~ 하)와 가려 읽는 문제 수
새 단어: 배정마다 답이나 단서로 쓴 낱말 · 지문에만 나온 낱말
스스로 확인: 14절 각 줄 확인함 · 못 함(까닭)
근거가 약한 곳 · 브리프로 풀리지 않은 것: …
```

## 17. 제안 모음(정본에 없는 값)

| 절 | 제안 | 까닭 |
|---|---|---|
| 3 | 다섯 단원 모두 일상 이야기만, 안내문은 뒤로 | 지문 화면이 줄 바꿈을 그리지 않는다 |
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
| 5 | 단원 2~5 의 단서 열하나(라 ~ 하)와 수업마다 둘 | 단원 1 과 같은 틀(L2 표의 견주는 본보기 짝, 한 수업 둘까지)을 이어 간다. 단원 학습 요소가 글에서 뜻을 가르는 자리를 단서로 삼았다 |
| 5 | 마 · 자(질문을 읽는 단서)는 배정 3 부터 단서로 세지 않음 | 거의 모든 문제가 이 꼴이다 |
| 5 | 단원 2~5 에서 나(He · She)는 답이 그 사람일 때만 단서로 셈 | 단원 1 에서 배웠고, 이어지는 문장의 He 까지 세면 거의 모든 글이 단서 셋이 된다 |
| 5 | 단원 2~5 는 무엇 · 어디도 질문으로, 빈칸 문장은 하나까지 | 단계표 can-do 가 '질문에 답할 수 있다'이고, 글과 질문의 꼴이 달라 글자 맞추기로 풀리지 않는다 |
| 5 | 질문의 낱말이 다른 문장에도 나오는 문제가 둘 이상 | 찾기만 해도 맞는 문제를 막는다. 단원 1 의 '가려 읽는 문제 둘 이상'을 셀 수 있게 적은 것이다 |
| 5 | 보기의 앞말을 맞추고 같은 뜻 낱말을 함께 두지 않음 | 글을 보지 않고 고르거나 답이 둘이 되는 것을 막는다 |
| 6 | 단원 1 배정 5~8 의 단서와 새 단어 쓰는 자리 | 덧붙이는 말도 답이나 단서로 쓸 길을 찾아 '먼저 하나 만들어 보기'를 풀었다 |
| 6 | 단원 2~5 의 목표 하나씩 | 네 단원 모두 과제가 사실 확인 하나뿐이다 |
| 6 | 안 먹는 음식 · 직업의 고정 사실, 같은 사실은 변형마다 한 번만 묻기 | 이야기끼리 사실이 뒤집히지 않으면서 외워서 맞히지 않게 한다 |
| 6 | 단원 5 에서 언제를 묻지 않음 | 단계표의 사실 확인은 누가 · 무엇 · 어디다. When 의문문은 6단계 요소다 |
| 6 | Tess · Gus 에 's 를 붙이지 않음, 줄임말 's 를 쓰지 않음 | 아이가 's 의 뜻을 하나로 배우게 한다 |
| 7 | its · hers · ours · theirs 를 4단계 읽기에서 쓰지 않음 | 요소 이름은 my · your · 's 까지다 |
| 11 | 다지기 9~13 이 다룰 단어 묶음 | 단원 단어가 다지기에 모두 다시 나오게 한다 |
| 14 | 내용 확인 명령 | 검증기는 4단계 낱말이면 뒤 단원 단어도 받고 질문 꼴의 정답을 보지 않는다 |
