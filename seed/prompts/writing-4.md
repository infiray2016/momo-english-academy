# 생성 브리프 — 쓰기 4단계(`writing-4`)

이 파일은 쓰기 4단계 묶음의 프롬프트 판이다(정본 6.3). 시드 생성자(`seed-generator`)는 이 파일과 호출이 넘긴 값만 보고 수업을 만든다. 다른 문서 · 코드 · 시드 파일은 읽지 않는다. 3단계 브리프(`writing-3.md`)를 바탕으로 4단계에서 달라지는 것을 바꿔 적었다. 숫자와 규칙은 저장소 파일에서 옮겼고, 정본에 없는 값은 '(제안)'으로 적고 17절에 모았다. 이 파일을 고치면 프롬프트 판이 바뀐다.

## 0. 판 정보

| 칸 | 값 |
|---|---|
| 영역 · 단계 | `writing` · 4 · CEFR A1 · 구간 `4-6` |
| 만든 날 · 만든 이 | 2026-12-23 · 학습 설계자(4단계 세 영역 표본). 같은 날 단원 2~5 로 넓힘 |
| 옮긴 곳 | `seed/level-specs.json` · `unit-specs.json` · `settings.json` · `vocab.json` · `lists/grammar-terms.json` · `lists/forms.json` · `src/core/vocab/allocate.ts` · `src/core/seed/schema/lesson.ts` · `check-lesson.ts` · `src/components/session/writing-guided.tsx` · `src/core/writing/guided.ts` · `boxed.ts` · `src/core/ai/calls/writing.ts` · 정본 3.3 · 3.6 · 6.3 · 13절 C64 · C86 · C124 · C174 · C177 · C184 · C270 · C273 · C275 · C276 |
| 이 판으로 만드는 것 | 단원 1~5 에서 호출이 넘긴 '만들 수업 목록'의 수업만. 단원 2~5 는 배정 1 · 변형 1 하나를 먼저 만들고, 그 수업의 검토가 끝난 뒤 나머지를 만든다(13절 C276) |
| 여섯 자리 | 수업마다 `teach`(오늘 배울 것 · 본보기 · 같이 해 보기 · 되짚기)와 문장마다 짝 · 까닭 · 목표를 채운다(5절, 정본 02-2 '4~12단계' 표 · 13절 C270) |

3단계와 달라지는 것 한눈에:

| 무엇 | 3단계 | 4단계 |
|---|---|---|
| 아이가 하는 일 | 주어진 카드를 모두 차례로 놓음 | 문장 틀의 빈칸마다 단어 상자에서 **골라** 넣음. 상자에는 쓰지 않는 말도 있다 |
| 답의 수 | 정답 문장 하나 | 뜻을 나르는 칸은 여러 답이 맞고, 배우는 칸만 답이 하나 |
| 문장 수 | 5 | 3(이어지는 소개 글 하나) |
| 대문자 · 마침표 | 아이가 붙임 | 틀에 이미 들어 있음 |
| 확인 | 앱이 정답과 비교 | 앱이 칸별 맞는 말(`answers`)로 맞고 틀림과 고칠 곳 하나를 정한다(보기에서 고르기). AI 는 칭찬 한 줄과 고친 뒤 까닭 한 문장만 맡고, 못 부르면 정해진 칭찬과 시드 '왜'를 쓴다(C273). 모범 답안은 보이지 않음 |
| 시드 꼴 | `content.shape: "items"` | `content.shape: "guided"` |
| 미리보기 예문 | 빈 글 | 채운다. 여섯 자리 수업의 새 단어 화면은 예문을 보이지 않고, 화면 밖 자료로 남는다 |
| 같이 해 보기 | 빈칸에 카드 놓기 2문항 | 틀 문장 한 칸을 보기에서 고르기 1문항 |
| 짝 | 문항마다 짝 문장, 앱이 채점 | 문장마다 짝 틀. 틀린 문장의 짝만 한 화면에 모아 같은 확인을 한 번 더 한다 |

## 1. 호출이 넘기는 값과 쓸 파일

| 값 | 예 | 쓰는 곳 |
|---|---|---|
| 단원 번호 | `1` | 파일 이름, 6절 |
| 만들 수업 목록 | `assigned 1 · 변형 1` | 이 목록의 수업만 만든다. 목록 밖 수업은 만들지 않고, 파일에 이미 있으면 그대로 둔다 |
| 뿌리 폴더 | `seed` 또는 비교용 폴더 | 쓸 파일 `<뿌리>/lessons/writing/4/<단원>.json` |
| briefHash · agentHash | 소문자 16진 64자 | `generation` |
| effort · createdOn | `xhigh` · 날짜 | `generation` |
| revision · correction | `1` · `0` | 수업마다 |

`generation.model` 에는 자기 모델 ID 를 적는다. 파일은 하나만 쓴다.

## 2. 할 일 한눈에

1. 6절에서 단원의 목표 · 단어 · 배정표 · 조심할 것을, 5절 끝에서 단원별 배우는 칸을, 11절에서 그 수업의 문장 틀을 찾는다.
2. 5절 차례로 수업을 만든다: 배우는 칸 정하기 → 틀 셋 → 단어 상자 셋 → 문장마다 까닭 · 짝 → 과제 · 예시 → `teach` → 미리보기 예문 → 힌트 · 채점 기준.
3. 파일 `{ "area": "writing", "level": 4, "unit": <단원>, "lessons": [ … ] }` 을 쓴다.
4. 14절 스스로 확인 → 검증 명령 → 오류 칸 고침 → 16절 보고.

## 3. 단계 규격(`level-specs` writing 4)

| 칸 | 값 |
|---|---|
| can-do | 문장 틀에 단어 상자의 낱말을 골라 넣어 3문장을 완성할 수 있다 |
| CEFR · 목표 시간 | A1 · 5분 |
| 문장 길이 상한 `sentenceMaxWords` | 8낱말((제안) 4~6낱말이 알맞다) |
| 분량 `amount` | 문장 틀 3개, 넣는 꼴 `word-box`(틀마다 단어 상자) |
| 고칠 곳 `maxCorrections` | 최대 1곳 |
| 단계 평가 유형 | `fill-blank` 12 · `fix-sentence` 8 |

아이는 문장을 처음부터 지어내지 않는다. 틀과 상자를 보고 고르며, 자판으로 치지 않는다(자판으로 바꿀 칸을 채우는 것은 5단계다).

## 4. 단원 틀(`settings` 구간 4-6)

| 설정 키 | 값 | 뜻 |
|---|---|---|
| `unit.vocab_count.4-6` | 30 | 단원 단어 수 |
| `unit.new_words_per_lesson.4-6` | 4 | 배정 수업마다 새 단어 수(마지막 배정 수업은 나머지 둘) |
| `unit.regular_lessons.4-6` | 13 | 정규 수업 = 배정 8 + 다지기 5 |
| `seed.remedial_per_unit.4-6` | 4 | 보강 수업 수 |
| `seed.topic_variants.4-6` | 2 | 주제 변형 수 |
| `seed.remedial_coverage.4-6` | 2 | 변형마다 보강 수업들을 합쳐 단원 단어마다 나와야 하는 횟수(틀 · 상자 · `model` · 예시 · 힌트에서 센다) |
| `seed.max_retries` | 2 | 검증 뒤 고침 회차 상한 |

수업 번호(검증기 `layout`): `assigned` 1~8 · `reinforce` 9~13 · `remedial` 1~4 · `variant` 1~2. 이 수는 설정값이라 아이가 보는 글에 적지 않는다.

## 5. 수업 구성

화면의 차례: 오늘 배울 것 → 새 단어(낱말 · 뜻) → 본보기 → 같이 해 보기(틀 문장 한 칸 고르기) → 과제(과제 글 · 예시 · 세 상자를 합친 단어 상자) → 문장 틀 쓰기(문장 셋이 한 화면) → 확인(칭찬 · 고칠 곳 하나 · 고친 뒤 까닭) → 짝(틀린 문장이 있을 때만, 그 문장의 짝 틀과 확인 한 번) → 내 문장 듣고 따라 말하기(선택) → 결과와 되짚기.

### 배우는 칸과 뜻 칸

빈칸은 두 가지로 나눈다. 이 나눔이 4단계 수업의 뼈대다.

| 칸 | 무엇을 넣나 | 상자에 둘 말 | 틀릴 수 있나 |
|---|---|---|---|
| 배우는 칸 | 단원 학습 요소(단원 1 은 am · is · are, 단원 2~5 는 이 절 끝의 표) | 정답 하나 + 헷갈리는 말 하나((제안) 둘까지) | 예 |
| 뜻 칸 | 아이가 자기 사실대로 고르는 낱말. I 로 시작하는 틀에는 아이가 사실대로 말할 수 있는 낱말만 둔다(driver · pilot · parent · adult 는 두지 않는다) | 둘 이상, **어느 것을 넣어도 문법과 뜻이 맞는 말**만 | 말을 잘못 골라 틀리지는 않는다. 상자가 하나라 배우는 칸과 자리를 바꿔 넣으면 틀린다 |

까닭: 고칠 곳은 한 문장만 보인다. 틀릴 수 있는 곳이 배우는 칸에 모여 있어야 그 하나가 늘 단원 학습 요소가 된다. 한 문장의 두 칸이 모두 틀리면(자리를 바꿔 넣음) 앱이 두 칸을 한 번에 고치게 한다.

### 문장 틀 `sentences[].frame`

- 틀 셋이 이어진 소개 글 하나가 된다. (제안) 셋 모두 배우는 칸을 하나씩 두고, 셋 가운데 적어도 하나는 답이 다르다(am · is · is). 셋이 모두 같으면 보지 않고 같은 말만 넣어도 맞는다.
- 빈칸은 밑줄 셋 `___` 이고 틀마다 하나나 둘이다(제안). 첫 낱말의 대문자와 끝 마침표는 틀에 적는다. 첫 낱말 자리를 빈칸으로 두지 않는다(상자의 말이 소문자라 문장이 소문자로 시작한다).
- 누르는 말은 **비어 있는 첫 칸**으로 들어간다. 빈칸 둘이 이웃하면(`My ___ ___ a good driver.`) 앞 칸이 무엇을 부르는 말인지 틀만 보고 알 수 있어야 한다.
- 관사는 틀에 적고, 상자의 어느 말을 넣어도 `a` · `an` 이 맞게 한다. 관사 고르기는 6단계에서 배운다. `a good ___` 처럼 사이에 꾸미는 말을 두면 artist 같은 모음 소리 낱말도 넣을 수 있다.
- 틀 하나는 문장 하나나 둘이다(단원 4 의 `I swim. I also skate. I ___ ___.` 처럼 아주 짧으면 셋까지). 배우는 칸이 없는 문장은 배우는 칸의 답을 하나로 정하는 단서거나 새 단어가 나오는 자리다(`I ___ a ___ camera. I have no camera.`). 문장마다 8낱말까지이고, (제안) 틀 하나는 모두 합쳐 12낱말까지다.
- 고칠 곳은 아이 문장에서 낱말 단위로 앞에서부터 찾아 칠한다. 배우는 칸의 헷갈리는 말이 같은 틀의 앞쪽에 따로 선 낱말로 또 나오지 않게 한다. family 속의 am 처럼 낱말 속 글자는 걸리지 않는다.

### 단어 상자 `sentences[].wordBox`

- 틀마다 상자가 따로 있고 (제안) 네다섯 장이다. 남는 말이 있어야 고르기가 된다.
- 소문자로 적는다. 요일 이름과 English · Korean 만 대문자로 적는다. 같은 말을 한 상자에 두 번 두지 않는다. 한 말이 두 칸에 모두 맞는 상자를 만들지 않는다.
- 정답 차례대로 늘어놓지 않고, 배우는 칸의 정답이 늘 같은 자리에 오지 않게 섞는다.
- 배정 수업의 새 단어는 모두 틀이나 상자에 나온다. (제안) 절반 넘게 상자에 두어 아이가 직접 고르게 한다.
- `model` 은 상자의 말로 만들 수 있는 문장 하나다. 아이와 AI 는 보지 않고, 시드 검토와 보강 덮기 셈에 쓴다. 검증기가 `model` 을 틀과 상자로 만들 수 있는지 본다(규칙 `answer`).
- 틀과 상자는 AI 쓰기 확인에도 그대로 간다. 고칠 곳과 보기는 앱이 이 상자에서 만든다.

### 칸별 맞는 말 `sentences[].answers`(13절 C273)

- 앱은 이 칸만 보고 맞고 틀림 · 고칠 곳 · 고친 말을 정한다. 여기에 빠진 말은 바른 문장이어도 틀렸다고 나온다.
- 빈칸 차례대로, 칸마다 맞는 말을 **빠짐없이** 적는다. 예: `My ___ ___ a good driver.` → `[["dad", "teacher", "mom"], ["is"]]`. 짝에도 적는다.
- 배우는 칸은 맞는 말이 하나다(보기와 고칠 문장을 고를 때 앱이 맞는 말이 가장 적은 칸을 배우는 칸으로 본다). 뜻 칸은 둘 이상이다.
- 상자의 말은 한 칸에만 맞거나, 어느 칸에도 맞지 않는 헷갈리는 말이다. 한 칸의 답이 다른 칸의 답에 따라 달라지는 틀은 만들지 않는다.
- 검증기가 칸 수 · 상자 안의 말인지 · `model` 이 바른 답인지 본다(규칙 `answer`). 빠진 말은 검증기가 못 잡으니 14절처럼 모두 넣어 읽어 본다.

### 과제 · 예시 · 힌트 · 채점 기준

| 칸 | 쓰는 법 |
|---|---|
| `task` | 한국어 해요체 두 문장까지. 첫 문장은 누구에게 무엇을 쓰는지를, 틀 셋이 말하는 뜻이 드러나게 적는다(예 '나와 친구, 그리고 어른이 무엇을 잘하는지 다른 나라 아이에게 쪽지로 알려 줘요.'). '소개해요'만으로는 뜻을 알 수 없다. 둘째는 하는 일. 문장 틀 셋의 '누구'가 드러나야 한다. 틀 화면에는 우리말 뜻이 없어 이 글이 뜻을 아는 유일한 단서다 |
| `example` | 같은 꼴의 영어 두 문장. 배우는 칸의 답이 서로 다른 짝으로 두고(단원 1 은 I am … ↔ My sister is …, 단원 2~5 는 이 절 끝의 표), 틀 셋의 문장과 같은 글을 쓰지 않는다. AI 쓰기 확인에도 그대로 간다 |
| `hints` | 문장을 여는 말 둘(단원 1 은 `I am` · `My friend is`, 단원 2~5 는 이 절 끝의 표). 지금 화면에는 나오지 않는다 |
| `rubric` | 한국어 셋: 배우는 칸 · 다 채움 · 뜻이 전해짐. 지금 화면과 AI 입력에는 나오지 않고 시드 검토가 쓴다 |

### 미리보기 `preview`

- 배정 수업은 새 단어를 배정표 차례대로 넣고 `meaningKo` 는 6절 뜻 그대로 적는다. 다지기 · 보강은 빈 목록이다.
- `example` 은 반드시 채운다. 3~6낱말의 단원 꼴 문장으로 쓰고, (제안) 단원 1 은 예문끼리 '누구'를 바꿔 I am → She is → He is 가 차례로 보이게 하고, 단원 2~5 는 배우는 칸의 말이 둘 넘게 보이게 한다(단원 4 는 don't 와 isn't 를 번갈아). 바꿀 칸을 보이는 몫은 `teach.models` 가 맡는다.
- 예문을 틀 셋의 `model` 과 같게 쓰지 않는다.

### 문장마다의 목표 · 까닭 · 짝 `goal` · `whyKo` · `spare`

| 칸 | 쓰는 법 |
|---|---|
| `goal` | 그 단원의 목표 ID(6절). 틀 셋 모두에 적는다 |
| `whyKo` | 그 문장의 배우는 칸이 왜 그 답인지 한국어 한두 문장. AI 의 까닭이 없거나(실패 · 하루 상한) 앱의 판정과 어긋날 때 대신 보인다. 정답을 고친 뒤에 보이므로 답을 말해도 된다. 답을 정하는 단서(누구인지 · 뒤의 말 · 둘째 문장 · Yes 와 No · 누구나 아는 사실)와 정답을 함께 말한다. 'go 를 써요'만 적으면 왜 틀렸는지 알 수 없다 |
| `spare.frame` · `wordBox` · `answers` · `model` | 그 문장과 배우는 칸의 답이 같은 다른 문장. 틀을 다르게 쓰고 빈칸 수는 같게 한다. 틀의 글자가 혼자 문장과 같으면 상자의 말만 바꿔도 오류다(`spare`). 혼자 문장 · 본보기 · 같이 해 보기와 같은 문장을 만들지 않는다. 단어 상자 규칙은 혼자 문장과 같다 |
| `spare.whyKo` | 짝의 까닭 한두 문장 |

짝의 이웃 · 가족 칸도 상자에서 고르게 하고 가족이 아닌 말을 함께 둔다. 짝 화면에는 과제 글이 없으므로, 틀만 보고 누구를 소개하는지 알 수 있어야 한다.

### 여섯 자리 `teach`

| 자리 | 칸 | 쓰는 법 |
|---|---|---|
| 목표 | `goals` · `shiftKo` | 단원 목표 ID 목록, 수업 전후에 달라지는 것 두 문장(화면에 나오지 않음) |
| 오늘 배울 것 | `todayKo` · `todayEn` | 한국어 한 줄 + 틀 문장 하나. (제안) `todayEn` 에 혼자 문장의 `model` 을 쓰지 않는다. 답을 미리 보이게 된다 |
| 보여 주기 | `models[]` 둘 | 바꿀 칸만 달라지는 본보기 짝(`I am a good cook.` ↔ `My brother is a good cook.`). `ko` 는 틀에서 쓰는 꼴의 뜻이 드러나게 쓴다. `a good cook` 은 '좋은 요리사'가 아니라 '요리를 잘하는 사람'이고, 같이 해 보기의 `meaningKo` 도 같은 꼴로 맞춘다. `lineKo` 는 칩 이름을 불러 바뀐 까닭을 말한다(예 "'누가' 자리가 I 이면, '이에요' 자리에는 am 을 써요."). 칩은 선생님 말에 제 이름이 나올 때 켜지고, 이름이 없으면 줄이 끝날 때 한꺼번에 켜진다 |
| 같이 해 보기 | `together[]` 하나 | `type` 은 `"fill-blank"`. 빈칸 하나인 `frame`, 보기 둘 이상 `choices`, `answerNo`(1부터), 뜻 `meaningKo`, `lineKo` · `rightKo` · `wrongKo` |
| 되짚기 | `recap` | 틀 문장 `frameEn` 과 칩, 마무리 줄 `closeKo`(할 수 있어요) · `closeKoPracticed`(배우고 연습했어요) |

- 선생님 줄은 한 줄 40자(빈칸 뺌) · 두 문장까지다(`lesson.teacher_line_max_chars` · `lesson.line_max_sentences`).
- 칩은 `who`(누가) · `be`(이에요) · `what`(무엇)을 문장 차례대로 붙인다. `be` 는 뒤 칩이 `what` 일 때만 쓴다. 뒤 칩이 `how`(어때요) · `where`(어디)이면 am · is · are 의 이름표를 그 낱말 그대로 둔다(role `am` · `is` · `are`). I am afraid. 는 '무서워요'라 '이에요'가 들어갈 자리가 없다. 검증기가 본다.
- 본보기 · 같이 해 보기 문장은 혼자 문장 · 짝의 `model` 과 같으면 안 된다(오류 `teach-differ`). 틀에 문장이 둘이면 문장마다 따로 맞댄다. 본보기에 `It is my toy.` 를 썼으면 혼자 문장의 단서 문장은 다르게 쓴다.

### 단원별 배우는 칸과 예

단원마다 배우는 칸에 넣는 말과 답을 정하는 단서가 다르다. 위의 규칙은 모든 단원에 같다.

| 단원 | 배우는 칸에 넣는 말 | 답을 하나로 정하는 것 | 헷갈리는 말 | 칩 |
|---|---|---|---|---|
| 1 | am · is · are | 빈칸 앞의 '누가' | 셋 가운데 다른 말 | 위 '여섯 자리'의 칩 줄 |
| 2 | 하는 일 말(go · eat · wear …) | 빈칸 뒤의 '무엇 · 어디' | 배정 1 은 am · are, 배정 2 부터는 뒤의 말과 맞지 않는 하는 일 말 하나 | `who` · `do` · `what` · `where` |
| 3 | have · like · want | 같은 틀의 다른 문장(6절 단원 3 의 단서 표) | 6절 단원 3 의 단서 표에 있는 말만 | `who` · `do` · `what`. 단서 문장에는 칩을 달지 않는다 |
| 4 | don't · isn't | 빈칸 뒤가 '하는 일'인지, '어때요 · 무엇 · 어디'인지 | 둘 가운데 다른 말 | `who`(물건이면 `thing`) · `do` · `how` · `what` · `where` |
| 5 | can · can't | 문장 머리의 Yes · No, 또는 누구나 아는 사실 | 둘 가운데 다른 말. can 이 답인 틀에는 그 대신 am · are 를 두어도 된다 | `who` · `do` · `what` · `where` |

- don't · isn't · can · can't 와 때 말(in the morning)에는 칩을 달지 않는다. 맞는 이름표가 없다(`is` 이름표는 낱말 is 에만 붙는다). 칩 사이를 비워 두어도 검증기와 화면이 받는다. 선생님 줄은 옆 칩의 이름을 부른다("'하는 일' 앞에는 don't 를 써요.").
- 본보기 짝과 같이 해 보기의 예다. 예가 붙은 수업에는 그대로 써도 되고, 다른 수업은 같은 꼴로 새로 쓴다.

| 단원 · 수업 | 본보기 짝(`en` · `ko`) | 선생님 줄 `lineKo`(앞 · 뒤) |
|---|---|---|
| 2 · 배정 1 | `I am sleepy.` 나는 졸려. ↔ `I sleep at night.` 나는 밤에 자. | '어때요' 앞에는 am 을 써요. ↔ '하는 일' 자리에는 am 없이 sleep 을 써요. |
| 2 · 배정 2 | `I eat an apple.` 나는 사과를 먹어. ↔ `I drink juice.` 나는 주스를 마셔. | '무엇' 자리가 an apple 이면 '하는 일' 자리에 eat 를 써요. ↔ '무엇' 자리가 juice 이면 '하는 일' 자리에 drink 를 써요. |
| 3 · 배정 1 | `I have a ball. It is my toy.` 나는 공이 있어. 그건 내 장난감이야. ↔ `I want a ball. I have no toys.` 나는 공을 갖고 싶어. 나는 장난감이 없어. | 벌써 내 것이에요. '하는 일' 자리에 have 를 써요. ↔ 아직 없어요. '하는 일' 자리에 want 를 써요. |
| 3 · 배정 2 | `I like yellow. Yellow is my favorite color.` 나는 노란색을 좋아해. 노란색은 내가 가장 좋아하는 색이야. ↔ `I have a yellow bag. It is my bag.` 나는 노란 가방이 있어. 그건 내 가방이야. | 좋아하는 색이에요. '하는 일' 자리에 like 를 써요. ↔ 벌써 내 것이에요. '하는 일' 자리에 have 를 써요. |
| 4 · 배정 1 | `I don't like soup.` 나는 수프를 좋아하지 않아. ↔ `The soup isn't hot.` 수프는 뜨겁지 않아. | '하는 일' 앞에는 don't 를 써요. ↔ '어때요' 앞에는 isn't 를 써요. |
| 4 · 배정 2 | `I don't have a dog.` 나는 개가 없어. ↔ `It isn't a dog.` 그건 개가 아니야. | '하는 일' 앞에는 don't 를 써요. ↔ '무엇' 앞에는 isn't 를 써요. |
| 5 · 배정 1 | `Yes, I can jump.` 응, 나는 뛸 수 있어. ↔ `No, I can't jump.` 아니, 나는 뛸 수 없어. | Yes 로 시작해요. '하는 일' 앞에 can 을 써요. ↔ No 로 시작해요. '하는 일' 앞에 can't 를 써요. |
| 5 · 배정 2 | `A dog can run.` 개는 달릴 수 있어. ↔ `A tree can't run.` 나무는 달릴 수 없어. | 개는 달릴 수 있어요. '하는 일' 앞에 can 을 써요. ↔ 나무는 달릴 수 없어요. '하는 일' 앞에 can't 를 써요. |

| 단원 · 수업 | 같이 해 보기 틀 · 보기(정답) · 뜻 | 맞았을 때 `rightKo` | 틀렸을 때 `wrongKo` |
|---|---|---|---|
| 2 · 배정 1 | `We ___ to the lake.` · are, go(go) · 우리는 호수에 가. | 맞아요! 가는 일이라 go 를 써요. | are 는 '하는 일' 말이 아니에요. 다시 골라 봐요. |
| 2 · 배정 2 | `I ___ a song.` · sing, drink(sing) · 나는 노래를 불러. | 맞아요! 노래는 부르는 거라 sing 이에요. | 노래는 마실 수 없어요. 다시 골라 봐요. |
| 3 · 배정 1 | `I ___ a kite. I have no kites.` · have, want(want) · 나는 연을 갖고 싶어. 나는 연이 없어. | 맞아요! 아직 없어서 want 를 써요. | 연이 없다고 했어요. 다시 골라 봐요. |
| 3 · 배정 2 | `I ___ pink. Pink is my favorite color.` · like, have(like) · 나는 분홍색을 좋아해. 분홍색은 내가 가장 좋아하는 색이야. | 맞아요! 가장 좋아하는 색이라 like 예요. | 가장 좋아하는 색이라고 했어요. 다시 골라 봐요. |
| 4 · 배정 1 | `My sister ___ sleepy.` · don't, isn't(isn't) · 내 여동생은 졸리지 않아. | 맞아요! '어때요' 앞에는 isn't 예요. | sleepy 는 '하는 일' 말이 아니에요. 다시 골라 봐요. |
| 4 · 배정 2 | `We ___ eat candy.` · don't, isn't(don't) · 우리는 사탕을 먹지 않아. | 맞아요! '하는 일' 앞에는 don't 예요. | eat 는 '하는 일' 말이에요. 다시 골라 봐요. |
| 5 · 배정 1 | `No, I ___ fix this bike.` · can, can't(can't) · 아니, 나는 이 자전거를 고칠 수 없어. | 맞아요! No 로 시작해서 can't 를 써요. | No 로 시작해요. 할 수 없다는 말이에요. |
| 5 · 배정 2 | `A snake ___ walk.` · can't, can(can't) · 뱀은 걸을 수 없어. | 맞아요! 뱀은 다리가 없어서 can't 예요. | 뱀은 다리가 없어요. 다시 골라 봐요. |

| 단원 | `todayKo` 예 | '왜' 두 꼴 | `example` 예 | `hints` 예 |
|---|---|---|---|---|
| 2 | 오늘은 매일 하는 일을 말하는 낱말을 골라 써요. | 학교에 가는 일이에요. am 이 아니라 go 를 써요. / breakfast 는 먹는 거예요. 그래서 eat 를 써요. | `I eat lunch at home. We walk to the park.` | `I go` · `We eat` |
| 3 | 오늘은 있는 것과 갖고 싶은 것을 have, want 로 써요. | 카메라가 없다고 했어요. 아직 없으니 want 예요. / 내 앨범이라고 했어요. 벌써 내 것이라 have 예요. | `I want a robot. I have no robots. I have a kite. It is my kite.` | `I have` · `I want` |
| 4 | 오늘은 하지 않는 일을 don't, isn't 로 써요. | play 는 하는 일이에요. 그 앞에는 don't 를 써요. / hot 은 '뜨거운'이에요. 하는 일이 아니라서 isn't 를 써요. | `I don't eat eggs. My room isn't big.` | `I don't` · `It isn't` |
| 5 | 오늘은 할 수 있는 일과 없는 일을 can, can't 로 써요. | No 로 시작해요. 할 수 없다는 말이라 can't 예요. / 고양이는 글을 못 읽어요. 그래서 can't 를 써요. | `Yes, I can run fast. No, I can't ski.` | `Yes, I can` · `No, I can't` |

## 6. 단원 규격과 배정표(`unit-specs` · 배정 함수)

배정표는 앱의 배정 함수가 단원 단어를 차례대로 나눈 결과다. `newWords` 는 표와 낱말 모음이 같아야 한다(검증기 `vocab-allocation`).

단원 목표(`unit-specs` 의 `goals`). 단원마다 하나이고 틀 셋 모두 이 ID 를 `goal` 에 적는다.

| 단원 | id | 글 `ko` | core | tasks | home | needs | accept |
|---|---|---|---|---|---|---|---|
| 1 | `write-4-1-1` | am, is, are 를 알맞게 골라 나와 내 둘레의 사람 · 물건을 소개하는 문장을 완성할 수 있다 | 문장 꼴 바르게 쓰기 | `fill-blank` · `fix-sentence` | 편지와 쪽지 | `form` | `correct` |
| 2 | `write-4-2-1` | go, eat, wear 같은 말을 뒤에 오는 말에 맞게 골라 매일 하는 일을 나타내는 문장을 완성할 수 있다 | 문장 꼴 바르게 쓰기 | `fill-blank` · `fix-sentence` | 편지와 쪽지 | `form` | `correct` |
| 3 | `write-4-3-1` | have, like, want 를 뜻에 맞게 골라 있는 것 · 좋아하는 것 · 갖고 싶은 것을 나타내는 문장을 완성할 수 있다 | 문장 꼴 바르게 쓰기 | `fill-blank` · `fix-sentence` | 편지와 쪽지 | `form` | `correct` |
| 4 | `write-4-4-1` | don't, isn't 를 알맞게 골라 하지 않는 일과 그렇지 않은 것을 나타내는 문장을 완성할 수 있다 | 문장 꼴 바르게 쓰기 | `fill-blank` · `fix-sentence` | 편지와 쪽지 | `form` | `correct` |
| 5 | `write-4-5-1` | can, can't 를 알맞게 골라 할 수 있는 일과 할 수 없는 일을 나타내는 문장을 완성할 수 있다 | 문장 꼴 바르게 쓰기 | `fill-blank` · `fix-sentence` | 편지와 쪽지 | `form` | `correct` |

### 단원 1 — 나를 소개해요 · 학습 요소 'be 동사 문장'

- 단원 단어 30개(배정 차례 그대로): singer, dancer, driver, artist, scientist, writer, pilot, person, kid, parent, adult, team, club, kitchen, skin, special, interesting, early, late, alone, easy, difficult, afraid, sure, true, right, wrong, same, favorite, free
- 배정 4~8 의 단어 차례는 13절 C275 로 바뀐 것이다. 하는 말 일곱(love · think · feel · hear · worry · forget · remember)은 뒤 단원으로 갔으니 단원 1 에서 쓰지 않는다.

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | singer(가수) · dancer(춤추는 사람, 무용가) · driver(운전사) · artist(화가, 예술가) |
| 2 | assigned | scientist(과학자) · writer(작가) · pilot(조종사) · person(사람) |
| 3 | assigned | kid(아이) · parent(부모(한 사람)) · adult(어른) · team(팀) |
| 4 | assigned | club(동아리, 클럽) · kitchen(부엌) · skin(피부) · special(특별한) |
| 5 | assigned | interesting(재미있는, 흥미로운) · early(이른, 일찍) · late(늦은, 늦게) · alone(혼자, 혼자서) |
| 6 | assigned | easy(쉬운) · difficult(어려운) · afraid(두려워하는) · sure(확실한) |
| 7 | assigned | true(사실인, 진짜의) · right(맞는, 오른쪽의) · wrong(틀린, 잘못된) · same(같은) |
| 8 | assigned | favorite(가장 좋아하는) · free(한가한, 무료인) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

### 단원 2 — 매일 하는 일 · 학습 요소 '일반동사 현재'

- 단원 단어 30개(배정 차례 그대로): morning, afternoon, evening, night, time, hour, minute, o'clock, breakfast, dinner, homework, wake, arrive, feel, hear, bread, butter, meat, vegetable, body, heart, wear, keep, apartment, building, build, send, call, show, tell

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | morning(아침, 오전) · afternoon(오후) · evening(저녁) · night(밤) |
| 2 | assigned | time(시간, 때) · hour(한 시간, 시간) · minute(분) · o'clock(~시(정각)) |
| 3 | assigned | breakfast(아침밥) · dinner(저녁밥) · homework(숙제) · wake(잠이 깨다, 깨우다) |
| 4 | assigned | arrive(도착하다) · feel(느끼다) · hear(듣다, 들리다) · bread(빵) |
| 5 | assigned | butter(버터) · meat(고기) · vegetable(채소) · body(몸) |
| 6 | assigned | heart(심장, 마음) · wear(입다, 쓰다) · keep(가지고 있다, 지키다) · apartment(아파트) |
| 7 | assigned | building(건물) · build(짓다, 만들다) · send(보내다) · call(전화하다, 부르다) |
| 8 | assigned | show(보여 주다, 공연) · tell(말하다, 알려 주다) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

조심할 것:

- **뒤의 말이 답을 정한다.** `[eat / read] breakfast` 처럼 뒤의 '무엇'과 어울리지 않는 말을 헷갈리는 말로 둔다. 둘 다 말이 되는 짝은 두지 않는다: `eat · wash` + 채소, `send · show` + 카드, `build · draw` + 집, `wake · get` + up, `eat · have` + 밥.
- **am · are 를 헷갈리는 말로 두는 곳은 배정 1 꼴뿐이다.** 빈칸 뒤가 `to + 곳` 이거나 물건 낱말일 때만 둔다. 뒤가 at · in · up · home 이거나 '어때요' 낱말이면 am · are 도 맞는 문장이 된다(`We are at the park.` · `I am up.` · `I am happy.`). feel 과 arrive 의 틀에는 두지 않는다.
- '누가'는 I · We · You · They 와 여럿(My friends · Mom and dad)만 쓴다. 한 사람 · He · She 뒤에는 s 가 붙고, 그것은 5단계다. 상자에 eats · eating · ate 도 두지 않는다.
- 때 말은 `in the morning` · `in the afternoon` · `in the evening` · `at night` 이다. `at seven o'clock` 은 검증기가 단원 5 요소(`time-at`)로 막는다. 시각은 `It is seven o'clock.` 을 앞 문장으로 쓴다. 때 말은 어느 것을 넣어도 맞으므로 뜻 칸에만 둔다.
- have 는 단원 3 의 말이다. 배우는 칸의 답으로도 헷갈리는 말로도 쓰지 않는다.
- wake 는 up 을 틀에 적어 `wake up` 으로 쓴다. hear 뒤에는 들리는 것(새 · 개 · 심장)을, feel 뒤에는 '어때요' 낱말을 둔다. build(짓다)와 building(건물)은 글자가 비슷하니 build 는 배우는 칸, building 은 뜻 칸에만 둔다. heart 는 '심장'으로만 쓴다.

### 단원 3 — 갖고 싶은 것 · 학습 요소 'have · like · want 문장'

- 단원 단어 30개(배정 차례 그대로): camera, album, mail, photo, video, comic, movie, newspaper, news, letter, internet, use, thing, lot, present, hobby, sport, race, win, lose, party, touch, camp, ice, dream, point, love, tail, think, tape

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | camera(사진기) · album(앨범) · mail(우편, 부치다) · photo(사진) |
| 2 | assigned | video(동영상, 비디오) · comic(만화(책), 웃기는) · movie(영화) · newspaper(신문) |
| 3 | assigned | news(소식, 뉴스) · letter(편지, 글자) · internet(인터넷) · use(쓰다, 사용하다) |
| 4 | assigned | thing(것, 물건) · lot(많음(a lot of)) · present(선물) · hobby(취미) |
| 5 | assigned | sport(운동, 스포츠) · race(경주) · win(이기다, 따다) · lose(지다, 잃어버리다) |
| 6 | assigned | party(파티) · touch(만지다, 촉감) · camp(야영하다, 캠프) · ice(얼음) |
| 7 | assigned | dream(꿈, 꿈꾸다) · point(점수, 가리키다) · love(사랑하다, 아주 좋아하다) · tail(꼬리) |
| 8 | assigned | think(생각하다) · tape(테이프) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

**단서 표.** `I ___ a camera.` 에는 have · like · want 가 모두 맞는다. 그래서 같은 틀의 다른 문장이 답을 하나로 정하게 하고, 헷갈리는 말은 이 표에서만 고른다.

| 답 | 단서 문장(빈칸 뒤에 둔다) | 둘 수 있는 헷갈리는 말 |
|---|---|---|
| want | `I have no ~.` 아직 없다 | have |
| have | `It is my ~.` 벌써 내 것이다 | want |
| like | `It is my favorite ~.` · `Soccer is my favorite ~.` · `It is my hobby.` 이고, '무엇'이 운동 · 색처럼 손에 가질 수 없는 것 | have |
| have · like · want | 위의 단서가 없는 틀 | am · are · go 만. have · like · want 가운데 다른 말을 두지 않는다 |

조심할 것:

- 단서 문장은 빈칸 뒤에 둔다. `I have no ~` 가 앞에 오면 고칠 곳이 앞 문장의 have 에 걸려 문장 전체가 칠해진다.
- want 와 have 를 함께 둔 틀에는 `a` 나 관사 없는 말을 쓰고 `this` · `the` 를 쓰지 않는다. `I want this camera. It is my camera.` 는 말이 된다.
- `It is in my room.` 은 have 의 단서로 쓰지 않는다. `I want a ball. It is in my room.` 도 말이 된다.
- 헷갈리는 말이 am · are 이면 '무엇'에 사람 · 동물 · 로봇 · 팀을 두지 않는다. `We are a strong team.` 은 맞는 문장이다. party 와 news 의 틀에는 go 를 둔다.
- love 는 like 와 뜻이 겹치므로 배우는 칸이 있는 문장에 두지 않고 다른 문장에 쓴다(`I love it.`). think 는 `think of ~` 로 다른 문장에 쓴다.
- want 뒤에는 '무엇'만 둔다. `want to ~` 는 검증기는 받지만 쓰지 않는다. 배우는 것이 둘이 된다.
- '누가'는 I · We · You · They 와 여럿만 쓴다. has · likes · wants 는 5단계다. 꼬리는 `Cats have ~` 처럼 여럿으로 쓴다.
- news · mail · tape · ice 앞에는 a 를 두지 않는다. lot 은 `a lot of ~` 나 `a lot` 으로만 쓴다. some · any · them 은 쓰지 않는다.

### 단원 4 — 하지 않는 일 · 학습 요소 '부정문(don't · isn't)'

- 단원 단어 30개(배정 차례 그대로): together, again, already, worry, almost, also, just, only, too, well, enough, away, return, work, try, Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday, week, weekend, today, tomorrow, day, next, soon, class

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | together(함께) · again(다시) · already(벌써, 이미) · worry(걱정하다) |
| 2 | assigned | almost(거의) · also(또한, ~도) · just(그냥, 막) · only(오직, ~뿐) |
| 3 | assigned | too(너무, ~도) · well(잘) · enough(충분한, 충분히) · away(멀리, 떨어져) |
| 4 | assigned | return(돌려주다, 돌아오다) · work(일하다, 일) · try(해 보다) · Monday(월요일) |
| 5 | assigned | Tuesday(화요일) · Wednesday(수요일) · Thursday(목요일) · Friday(금요일) |
| 6 | assigned | Saturday(토요일) · Sunday(일요일) · week(주, 일주일) · weekend(주말) |
| 7 | assigned | today(오늘) · tomorrow(내일) · day(날, 낮) · next(다음의) |
| 8 | assigned | soon(곧) · class(수업, 반) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

조심할 것:

- **'누가'를 먼저 맞춘다.** don't 의 틀은 I · We · You · They 와 여럿(Mom and dad · My friends)만, isn't 의 틀은 It · Tomorrow · 한 사람 · 하나만 쓴다. `My dad ___ work.` 는 doesn't(6단계), `My friends ___ here.` 는 aren't, `I ___ sick.` 은 am not 이 답이라 상자에 맞는 말이 없다.
- isn't 뒤에는 하는 일 말로도 쓰는 낱말(open · clean · cool · cook)을 두지 않는다. don't 를 넣어도 맞는 듯 보인다. hot · big · busy · long 처럼 '어때요'로만 쓰는 말을 둔다.
- 요일은 `It is Monday.` · `It isn't Monday.` · `Tomorrow isn't Monday.` 로 쓴다. `on Monday` 는 검증기가 단원 5 요소(`time-at`)로 막는다. 요일 이름은 상자에서도 대문자로 적는다.
- already · almost · also · just · only · again · soon 은 '아니다' 문장에 넣으면 어색하다. 같은 틀의 '그렇다' 문장에 둔다(`It isn't a bear. It is just a toy.`). too · well · enough · away · together 는 '아니다' 문장에 그대로 쓴다.
- too 는 '너무'로만 쓴다. '~도'는 '아니다' 문장에서 다른 말이 된다.
- next week · tomorrow · this weekend 는 정해진 일에만 쓴다(`We don't have a race next week.`). `We don't swim next week.` 는 쓰지 않는다. 앞날을 말하는 꼴은 8단계다.
- 상자에 not · doesn't · aren't · didn't 를 두지 않는다. `Don't ~` 로 시작하는 문장(하지 말라는 말)도 쓰지 않는다.

### 단원 5 — 할 수 있는 일 · 학습 요소 'can · can't'

- 단원 단어 30개(배정 차례 그대로): art, science, remember, English, Korean, forget, story, page, word, line, teach, speak, math, start, finish, spring, summer, fall, winter, autumn, weather, sunny, rainy, cloudy, windy, snowy, warm, leaf, grow, change

| 수업 번호 | kind | newWords(배정표, 이 차례 그대로) |
|---|---|---|
| 1 | assigned | art(미술, 예술) · science(과학) · remember(기억하다) · English(영어, 영어의) |
| 2 | assigned | Korean(한국어, 한국의) · forget(잊다) · story(이야기) · page(쪽, 페이지) |
| 3 | assigned | word(낱말, 말) · line(줄, 선) · teach(가르치다) · speak(말하다) |
| 4 | assigned | math(수학) · start(시작하다, 시작) · finish(끝내다, 끝나다) · spring(봄) |
| 5 | assigned | summer(여름) · fall(가을, 떨어지다) · winter(겨울) · autumn(가을) |
| 6 | assigned | weather(날씨) · sunny(맑은, 햇빛이 드는) · rainy(비 오는) · cloudy(흐린) |
| 7 | assigned | windy(바람 부는) · snowy(눈 내리는) · warm(따뜻한) · leaf(잎) |
| 8 | assigned | grow(자라다, 기르다) · change(바꾸다, 바뀌다) |
| 9~13 | reinforce | [] (새 단어 없음) |
| 보강 1~4 | remedial | [] (새 단어 없음) |

조심할 것:

- **can 과 can't 는 어느 문장에나 들어간다.** 답을 하나로 정하는 것은 셋뿐이다.
  1. 문장이 `Yes,` 나 `No,` 로 시작한다. Yes 는 can, No 는 can't 다.
  2. 초등학생이면 누구나 아는 사실이다(`A cat can't read a story.`). 예외가 있는 사실(새는 난다 · 아기는 말을 못 한다)은 1 과 함께 쓴다.
  3. 답이 can 이고 헷갈리는 말이 can't 가 아니라 am · are 다(`I [can / am] study art at home.`).
- 날씨나 마음으로 미루어 알게 하지 않는다. `It is rainy. We ___ play outside.` 는 비가 와도 놀 수 있어 둘 다 맞는다.
- 틀에 `Can you ~?` 를 넣지 않는다. 고칠 곳이 앞의 Can 에 걸려 문장 전체가 칠해진다. 친구가 무엇을 물었는지는 `task` 에 한국어로 적는다.
- can · can't 뒤의 하는 일 말은 누구 뒤에서나 그대로다(`My sister can swim.`). 상자에 swims 같은 말을 두지 않는다.
- `Yes, I can ~` · `No, I can't ~` 의 뜻 칸에는 말을 셋 두어 아이가 사실대로 고를 수 있게 한다. 셋을 두기 어려우면 '누가'를 we · you 나 동물로 바꾸거나 인물이 되어 쓰게 한다(10절).
- English · Korean 은 상자에서도 대문자다. art · science · math · English · Korean 앞에는 관사를 두지 않는다.
- fall 과 autumn 은 뜻이 같다. 한 상자에 두면 둘 다 같은 칸의 맞는 말로 적는다. fall 은 '가을'로만 쓴다.
- remember · forget · start · finish 뒤에는 '무엇'만 둔다. 뒤에 to ~ 나 -ing 말을 두지 않는다.

## 7. 단계 어휘 범위

수업의 영어 글(틀 · 상자 · 예시 · 힌트 · `model` · 미리보기 예문)은 아래만 쓴다(제안, 3단계 브리프와 같은 기준).

1. 1~3단계 낱말(활용형 포함).
2. 이 단원 단어 가운데 이번 수업까지 배정된 것. 배정 n 수업은 배정 1~n, 다지기 · 보강은 단원 단어 전부다.
3. 단원 2~5 는 같은 쓰기 4단계에서 앞에 나온 단원의 단어(6절 목록). 앞 단원에서 새 단어로 배웠기 때문이다. `unitWords` 에는 이번 단원의 단어만 적는다.

뒤 단원의 단어와 5단계 이상 낱말은 쓰지 않는다. 검증기는 4단계 범위 전체를 받지만, 미리보기에 나오지 않은 새 말을 틀에서 처음 만나지 않게 하려는 것이다. 4단계 기능어 25개(`about` · `above` · `after` · `before` · `below` · `by` · `every` · `everybody` · `everyone` · `her` · `hers` · `his` · `inside` · `its` · `mine` · `Mr.` · `Mrs.` · `our` · `ours` · `outside` · `over` · `so` · `their` · `theirs` · `yours`)도 단원 1~5 에서 모두 쓰지 않는다. 새 단어 화면에 나오지 않는 말이기 때문이다. '매일'은 `every day` 가 아니라 `in the morning` 같은 때 말로 나타낸다. 그 가운데 his · her · our · their 는 6단계에서 배우는 말이다.

**1~3단계 기능어 58개**: `a` 하나의(셀 수 있는 낱말 앞) · `an` 하나의(모음 소리 앞) · `and` 그리고, ~와 · `be` ~이다, ~에 있다 [am, is, are, was, were, been, being] · `bye` 잘 가, 안녕 · `do` 하다(질문 · 부정을 만듦) [does, did, done, doing] · `goodbye` 안녕(헤어질 때 인사) · `hello` 안녕(만날 때 인사) · `hi` 안녕 · `how` 어떻게, 얼마나 · `I` 나는 · `in` ~ 안에 · `it` 그것 · `many` 많은 · `me` 나를, 나에게 · `my` 나의 · `no` 아니, 없는 · `not` 아니다, ~ 않다 · `oh` 오, 아 · `okay` 좋아, 괜찮은 · `on` ~ 위에 · `please` ~해 주세요, 부디 · `that` 저것, 저 · `the` 그(정해진 것 앞) · `this` 이것, 이 · `to` ~에, ~까지 · `up` 위로 · `what` 무엇 · `wow` 와 · `yes` 응, 네 · `you` 너, 너를 · `your` 너의 · `all` 모든, 모두 · `at` ~에(서), ~을(보다) · `can` ~할 수 있다 · `down` 아래로 · `for` ~을 위해, ~을 위한 · `from` ~에서, ~로부터 · `he` 그는 · `of` ~의 · `or` 또는 · `out` 밖으로, 밖에 · `she` 그녀는 · `with` ~와 함께, ~로 · `behind` ~ 뒤에 · `between` ~ 사이에 · `in front of` ~ 앞에 · `near` ~ 가까이에 · `next to` ~ 옆에 · `off` 떨어져, 벗어 · `there` 거기에, (There is) ~이 있다 · `these` 이것들, 이 · `they` 그들은, 그것들은 · `those` 저것들, 저 · `under` ~ 아래에 · `we` 우리는 · `where` 어디에 · `who` 누구

**1단계 내용어 151개**: `ant` 개미 [ants] · `apple` 사과 [apples] · `arm` 팔 [arms] · `bag` 가방 [bags] · `ball` 공 [balls] · `banana` 바나나 [bananas] · `bank` 은행 [banks] · `bath` 목욕, 욕조 [baths] · `bear` 곰 [bears] · `bed` 침대 [beds] · `bell` 종 [bells] · `big` 큰 [bigger, biggest] · `bike` 자전거 [bikes] · `bird` 새 [birds] · `black` 검은, 검은색 [blacks] · `blue` 파란, 파란색 [blues] · `book` 책 [books] · `box` 상자 [boxes] · `brush` 솔, 붓 [brushes, brushed, brushing] · `bus` 버스 [buses] · `cake` 케이크 [cakes] · `candy` 사탕 [candies] · `cap` (챙 달린) 모자 [caps] · `car` 자동차 [cars] · `cat` 고양이 [cats] · `chair` 의자 [chairs] · `cheese` 치즈 [cheeses] · `chicken` 닭, 닭고기 [chickens] · `clock` 시계 [clocks] · `color` 색, 색깔 [colors] · `cookie` 쿠키, 과자 [cookies] · `cow` 소 [cows] · `cup` 컵 [cups] · `cute` 귀여운 [cuter, cutest] · `desk` 책상 [desks] · `dish` 접시, 요리 [dishes] · `dog` 개 [dogs] · `doll` 인형 [dolls] · `door` 문 [doors] · `drum` 북, 드럼 [drums] · `duck` 오리 [ducks] · `ear` 귀 [ears] · `egg` 달걀 [eggs] · `eight` 8, 여덟 · `elephant` 코끼리 [elephants] · `eye` 눈 [eyes] · `face` 얼굴 [faces] · `fan` 선풍기, 부채 [fans] · `fish` 물고기 · `five` 5, 다섯 · `flower` 꽃 [flowers] · `fork` 포크 [forks] · `four` 4, 넷 · `fox` 여우 [foxes] · `frog` 개구리 [frogs] · `game` 놀이, 게임 [games] · `grape` 포도 [grapes] · `green` 초록의, 초록색 [greens] · `guitar` 기타 [guitars] · `hand` 손 [hands] · `hat` 모자 [hats] · `home` 집 [homes] · `horse` 말 [horses] · `hot` 뜨거운, 더운 [hotter, hottest] · `insect` 곤충 [insects] · `jacket` 재킷, 웃옷 [jackets] · `jam` 잼 [jams] · `juice` 주스 · `key` 열쇠 [keys] · `king` 왕 [kings] · `kite` 연 [kites] · `lake` 호수 [lakes] · `lamp` 램프, 전등 [lamps] · `leg` 다리 [legs] · `like` 좋아하다 [likes, liked, liking] · `lion` 사자 [lions] · `little` 작은, 어린 · `long` 긴 [longer, longest] · `lunch` 점심 · `map` 지도 [maps] · `milk` 우유 · `monkey` 원숭이 [monkeys] · `mouth` 입 [mouths] · `name` 이름 [names] · `neck` 목 [necks] · `nice` 좋은, 멋진 [nicer, nicest] · `nine` 9, 아홉 · `nose` 코 [noses] · `nurse` 간호사 [nurses] · `octopus` 문어 [octopuses] · `old` ~살의, 늙은 [older, oldest] · `one` 1, 하나 · `orange` 오렌지, 주황색 [oranges] · `pen` 펜 [pens] · `pencil` 연필 [pencils] · `piano` 피아노 [pianos] · `pig` 돼지 [pigs] · `pink` 분홍의, 분홍색 [pinks] · `pizza` 피자 [pizzas] · `plane` 비행기 [planes] · `pot` 냄비, 화분 [pots] · `puppy` 강아지 [puppies] · `queen` 여왕 [queens] · `rabbit` 토끼 [rabbits] · `red` 빨간, 빨간색 [reds] · `rice` 밥, 쌀 · `ring` 반지, 울리다 [rings, rang, rung, ringing] · `robot` 로봇 [robots] · `rock` 바위, 돌 [rocks] · `rose` 장미 [roses] · `sand` 모래 · `seven` 7, 일곱 · `sheep` 양 · `shell` 조개껍데기 [shells] · `ship` 배 [ships] · `shirt` 셔츠 [shirts] · `shoe` 신발 [shoes] · `shop` 가게, 쇼핑하다 [shops, shopped, shopping] · `short` 짧은, 키가 작은 [shorter, shortest] · `six` 6, 여섯 · `small` 작은 [smaller, smallest] · `smile` 미소, 웃다 [smiles, smiled, smiling] · `snack` 간식 [snacks] · `snake` 뱀 [snakes] · `sock` 양말 [socks] · `song` 노래 [songs] · `star` 별 [stars] · `sun` 해, 태양 [suns] · `swing` 그네, 흔들다 [swings, swung, swinging] · `tall` 키가 큰, 높은 [taller, tallest] · `ten` 10, 열 · `tent` 텐트 [tents] · `thank` 고마워하다 [thanks, thanked, thanking] · `thick` 두꺼운 [thicker, thickest] · `thin` 얇은, 마른 [thinner, thinnest] · `three` 3, 셋 · `tiger` 호랑이 [tigers] · `tooth` 이, 이빨 [teeth] · `top` 팽이, 꼭대기 [tops] · `toy` 장난감 [toys] · `tree` 나무 [trees] · `truck` 트럭 [trucks] · `two` 2, 둘 · `umbrella` 우산 [umbrellas] · `violin` 바이올린 [violins] · `white` 하얀, 흰색 [whites] · `window` 창문 [windows] · `wing` 날개 [wings] · `yellow` 노란, 노란색 [yellows] · `yo-yo` 요요 [yo-yos] · `zebra` 얼룩말 [zebras]

**2단계 내용어 125개**: `angry` 화난 [angrier, angriest] · `animal` 동물 [animals] · `aunt` 이모, 고모, 숙모 [aunts] · `baby` 아기 [babies] · `bad` 나쁜 [worse, worst] · `badminton` 배드민턴 · `baseball` 야구 · `basketball` 농구 · `beautiful` 아름다운 · `boy` 남자아이 [boys] · `brother` 형, 오빠, 남동생 [brothers] · `busy` 바쁜 [busier, busiest] · `catch` 잡다 [catches, caught, catching] · `chocolate` 초콜릿 [chocolates] · `climb` 오르다 [climbs, climbed, climbing] · `coat` 외투, 코트 [coats] · `cold` 추운, 차가운 [colder, coldest] · `computer` 컴퓨터 [computers] · `cook` 요리하다, 요리사 [cooks, cooked, cooking] · `cool` 시원한, 멋진 [cooler, coolest] · `corn` 옥수수 · `cousin` 사촌 [cousins] · `dad` 아빠 [dads] · `dance` 춤추다, 춤 [dances, danced, dancing] · `doctor` 의사 [doctors] · `dolphin` 돌고래 [dolphins] · `draw` 그리다 [draws, drew, drawn, drawing] · `dress` 드레스, 원피스 [dresses] · `family` 가족 [families] · `farmer` 농부 [farmers] · `fast` 빠른, 빨리 [faster, fastest] · `father` 아버지 [fathers] · `fine` 괜찮은, 좋은 · `finger` 손가락 [fingers] · `fly` 날다 [flies, flew, flown, flying] · `food` 음식 [foods] · `foot` 발 [feet] · `friend` 친구 [friends] · `fruit` 과일 [fruits] · `fun` 재미, 재미있는 · `funny` 웃기는, 재미있는 [funnier, funniest] · `gift` 선물 [gifts] · `giraffe` 기린 [giraffes] · `girl` 여자아이 [girls] · `glad` 기쁜 · `glasses` 안경 · `goat` 염소 [goats] · `good` 좋은, 착한 [better, best] · `grandfather` 할아버지 [grandfathers] · `grandmother` 할머니 [grandmothers] · `great` 아주 좋은, 훌륭한 [greater, greatest] · `hair` 머리카락 [hairs] · `hamburger` 햄버거 [hamburgers] · `happy` 행복한, 기쁜 [happier, happiest] · `have` 가지고 있다 [has, had, having] · `head` 머리 [heads] · `help` 돕다 [helps, helped, helping] · `here` 여기에 · `house` 집 [houses] · `hungry` 배고픈 [hungrier, hungriest] · `ice cream` 아이스크림 [ice creams] · `jeans` 청바지 · `jump` 뛰다, 점프하다 [jumps, jumped, jumping] · `kick` 차다 [kicks, kicked, kicking] · `kind` 친절한 [kinder, kindest] · `knee` 무릎 [knees] · `know` 알다 [knows, knew, known, knowing] · `man` 남자 [men] · `mom` 엄마 [moms] · `mother` 어머니 [mothers] · `music` 음악 · `need` 필요하다 [needs, needed, needing] · `new` 새, 새로운 [newer, newest] · `now` 지금 · `pants` 바지 · `penguin` 펭귄 [penguins] · `pet` 반려동물 [pets] · `phone` 전화(기) [phones] · `play` 놀다, (운동 · 악기를) 하다 [plays, played, playing] · `police` 경찰 · `potato` 감자 [potatoes] · `pretty` 예쁜 [prettier, prettiest] · `read` 읽다 [reads, reading] · `ready` 준비된 · `really` 정말 · `ride` 타다 [rides, rode, ridden, riding] · `room` 방 [rooms] · `run` 달리다 [runs, ran, running] · `sad` 슬픈 [sadder, saddest] · `sandwich` 샌드위치 [sandwiches] · `scarf` 목도리 [scarves] · `shoulder` 어깨 [shoulders] · `sick` 아픈 [sicker, sickest] · `sing` 노래하다 [sings, sang, sung, singing] · `sister` 누나, 언니, 여동생 [sisters] · `skate` 스케이트를 타다 [skates, skated, skating] · `ski` 스키를 타다 [skis, skied, skiing] · `skirt` 치마 [skirts] · `sleepy` 졸린 [sleepier, sleepiest] · `slow` 느린 [slower, slowest] · `smart` 똑똑한 [smarter, smartest] · `soccer` 축구 · `sorry` 미안한 · `strawberry` 딸기 [strawberries] · `strong` 힘센, 강한 [stronger, strongest] · `student` 학생 [students] · `sweater` 스웨터 [sweaters] · `swim` 수영하다 [swims, swam, swum, swimming] · `table` 탁자, 식탁 [tables] · `teacher` 선생님 [teachers] · `tennis` 테니스 · `thirsty` 목마른 [thirstier, thirstiest] · `throw` 던지다 [throws, threw, thrown, throwing] · `tired` 피곤한 · `toe` 발가락 [toes] · `turtle` 거북 [turtles] · `uncle` 삼촌, 이모부, 고모부 [uncles] · `very` 아주, 매우 · `walk` 걷다, 산책 [walks, walked, walking] · `want` 원하다 [wants, wanted, wanting] · `water` 물 · `whale` 고래 [whales] · `woman` 여자 [women] · `write` 쓰다 [writes, wrote, written, writing] · `young` 어린, 젊은 [younger, youngest]

**3단계 내용어 125개**: `age` 나이 [ages] · `air` 공기 · `airplane` 비행기 [airplanes] · `answer` 대답하다, 답 [answers, answered, answering] · `ask` 묻다 [asks, asked, asking] · `back` 뒤로, 등 [backs] · `balloon` 풍선 [balloons] · `basket` 바구니 [baskets] · `bathroom` 욕실, 화장실 [bathrooms] · `beach` 해변 [beaches] · `bedroom` 침실 [bedrooms] · `birthday` 생일 [birthdays] · `block` 블록, 덩어리 [blocks] · `bottle` 병 [bottles] · `bottom` 바닥, 밑 [bottoms] · `bridge` 다리 [bridges] · `bright` 밝은 [brighter, brightest] · `bring` 가져오다 [brings, brought, bringing] · `card` 카드 [cards] · `carry` 나르다, 들고 있다 [carries, carried, carrying] · `child` 아이 [children] · `city` 도시 [cities] · `classroom` 교실 [classrooms] · `clean` 청소하다, 깨끗한 [cleans, cleaned, cleaning, cleaner, cleanest] · `close` 닫다 [closes, closed, closing] · `cloud` 구름 [clouds] · `come` 오다 [comes, came, coming] · `corner` 구석, 모퉁이 [corners] · `crayon` 크레용 [crayons] · `cut` 자르다 [cuts, cutting] · `dark` 어두운 [darker, darkest] · `drink` 마시다, 음료 [drinks, drank, drunk, drinking] · `drop` 떨어뜨리다, 방울 [drops, dropped, dropping] · `eat` 먹다 [eats, ate, eaten, eating] · `end` 끝 [ends] · `eraser` 지우개 [erasers] · `far` 먼, 멀리 [farther, farthest] · `farm` 농장 [farms] · `find` 찾다 [finds, found, finding] · `fire` 불 [fires] · `fix` 고치다 [fixes, fixed, fixing] · `floor` 바닥, 층 [floors] · `forest` 숲 [forests] · `front` 앞 [fronts] · `garden` 정원 [gardens] · `get` 받다, 가져오다 [gets, got, gotten, getting] · `give` 주다 [gives, gave, given, giving] · `glue` 풀 [glues] · `go` 가다 [goes, went, gone, going] · `grass` 풀, 잔디 [grasses] · `hard` 단단한, 열심히 [harder, hardest] · `high` 높은, 높이 [higher, highest] · `hold` 잡다, 들다 [holds, held, holding] · `hospital` 병원 [hospitals] · `large` 큰 [larger, largest] · `learn` 배우다 [learns, learned, learning] · `left` 왼쪽, 왼쪽의 · `let` ~하게 하다(Let's ~ 하자) [lets, letting, let's] · `library` 도서관 [libraries] · `listen` 듣다 [listens, listened, listening] · `live` 살다 [lives, lived, living] · `living room` 거실 [living rooms] · `look` 보다 [looks, looked, looking] · `low` 낮은 [lower, lowest] · `make` 만들다 [makes, made, making] · `market` 시장 [markets] · `meet` 만나다 [meets, met, meeting] · `middle` 가운데 [middles] · `mountain` 산 [mountains] · `move` 움직이다, 옮기다 [moves, moved, moving] · `notebook` 공책 [notebooks] · `number` 숫자, 번호 [numbers] · `open` 열다, 열린 [opens, opened, opening] · `paint` 칠하다, 물감 [paints, painted, painting] · `paper` 종이 [papers] · `park` 공원 [parks] · `pick` 고르다, 따다 [picks, picked, picking] · `picture` 그림, 사진 [pictures] · `playground` 놀이터 [playgrounds] · `pull` 당기다 [pulls, pulled, pulling] · `push` 밀다 [pushes, pushed, pushing] · `put` 놓다, 넣다 [puts, putting] · `puzzle` 퍼즐 [puzzles] · `question` 질문 [questions] · `quick` 빠른 [quicker, quickest] · `rain` 비, 비가 오다 [rains, rained, raining] · `restaurant` 식당 [restaurants] · `river` 강 [rivers] · `road` 길, 도로 [roads] · `round` 둥근 [rounder, roundest] · `ruler` 자 [rulers] · `safe` 안전한 [safer, safest] · `say` 말하다 [says, said, saying] · `school` 학교 [schools] · `scissors` 가위 · `sea` 바다 [seas] · `see` 보다, 보이다 [sees, saw, seen, seeing] · `side` 옆, 쪽 [sides] · `sit` 앉다 [sits, sat, sitting] · `sky` 하늘 [skies] · `sleep` 자다 [sleeps, slept, sleeping] · `snow` 눈, 눈이 오다 [snows, snowed, snowing] · `soft` 부드러운 [softer, softest] · `soup` 수프, 국 [soups] · `squirrel` 다람쥐 [squirrels] · `stand` 서다 [stands, stood, standing] · `stop` 멈추다 [stops, stopped, stopping] · `store` 가게 [stores] · `street` 거리 [streets] · `study` 공부하다 [studies, studied, studying] · `subway` 지하철 [subways] · `take` 가지고 가다, 타다 [takes, took, taken, taking] · `talk` 이야기하다 [talks, talked, talking] · `taxi` 택시 [taxis] · `textbook` 교과서 [textbooks] · `town` (작은) 도시, 동네 [towns] · `train` 기차 [trains] · `turn` 돌다, 차례 [turns, turned, turning] · `wait` 기다리다 [waits, waited, waiting] · `wall` 벽 [walls] · `wash` 씻다 [washes, washed, washing] · `watch` 보다, 손목시계 [watches, watched, watching] · `way` 길, 방법 [ways] · `wind` 바람 [winds] · `zoo` 동물원 [zoos]

## 8. 학습 요소 범위와 문장 꼴(정본 3.6 · C64)

앞 단계 전부와 이번 단원까지의 요소만 쓴다. 쓰기 3단계까지 아이가 만난 꼴은 `주어 + be + 형용사` · `주어 + 동사 + 목적어` · `대문자 · 마침표 · 물음표` · `There is ~` · `can 문장` 이다. 단원 1 은 `be 동사 문장` 이다.

| 단원 1 에서 쓰는 꼴(제안) | 예 |
|---|---|
| I am + 누구 · 어때요 | `I am a good singer.` · `I am right.` |
| He · She · It · My + 한 사람(무엇) + is + 누구 · 어때요 | `My friend is a good artist.` · `It is true.` |
| We · You · They + are + 누구 · 어때요 | `We are a good team.` |

단원 2~5 에서 새로 쓰는 꼴(제안). 앞 단원의 꼴은 계속 쓴다.

| 단원 | 새로 쓰는 꼴 | 예 | 그 단원에서 조심할 꼴 |
|---|---|---|---|
| 2 | 누가(I · We · You · They · 여럿) + 하는 일 말 + 무엇 · 어디, 뒤에 때 말 | `We eat breakfast in the kitchen.` · `I wake up in the morning.` | 한 사람 뒤의 s · `at seven o'clock` · have |
| 3 | 누가 + have · like · want + 무엇, 옆에 단서 문장 | `I want a new camera. I have no camera.` · `Cats have long tails.` | `want to ~` · has |
| 4 | 누가 + don't + 하는 일 말 ~ / 한 사람 · 하나 + isn't + 어때요 · 무엇 · 어디 | `We don't play together.` · `Tomorrow isn't Sunday.` | `on Monday` · 여럿 뒤의 aren't · `am not` |
| 5 | (Yes, · No,) 누가 + can · can't + 하는 일 말 ~ | `Yes, I can remember your name.` · `A cat can't tell a story.` | `Can you ~?` · cannot · could |

뒤 단원의 꼴은 쓰지 않는다: have · like · want 문장(단원 3. like 는 앞 단계 낱말이지만 단원 1 · 2 의 배우는 칸에 답으로 쓰지 않는다) · don't · isn't(단원 4) · can · can't(단원 5. can 은 3단계 말이지만 단원 5 앞에서는 쓰지 않는다).

모든 단원에서 쓰지 않는 꼴: There are(5단계) · 3인칭 -s 동사(She plays, 5단계) · -ing 문장(5단계) · would like(5단계) · but(5단계) · doesn't(6단계) · some · any · him · us · them · his · her · our(6단계) · always 같은 말(6단계) · because(6단계) · 지난 일 · 앞날을 말하는 꼴(7 · 8단계) · 견주는 꼴(8단계) · 물음표 문장. aren't · am not 은 검증기가 단원 4 부터 받지만, 정본 3.6 의 요소가 don't · isn't 라서 쓰지 않는다. 명사 복수형도 5단계에서 다시 배우므로 틀에서 고르게 하지 않는다. 틀에 적거나, 뜻 칸에 모두 맞는 꼴로 두는 것은 된다.

## 9. 그림 규칙

그림이 없다. 문장 틀 화면과 과제 화면에 그림 자리가 없고 4단계 단원 단어에도 그림이 없다.

## 10. 주제 묶음 · 변형 · 인물

- `variant` 1 = 주제 묶음 1(동물 · 자연 · 음식 · 가족), `variant` 2 = 주제 묶음 2(놀이 · 운동 · 게임 · 우주 · 탈것). 단원 주제는 그대로 두고 예시와 상황만 맞춘다. 같은 (kind, lessonNo) 의 두 변형은 새 단어 · 문장 틀 수 · 배우는 칸이 같다.
- 한 단원 수업의 제목과 장면이 서로 겹치지 않게 한다.
- **아이 형편을 단정하지 않는다.** 소개 글이라 아이는 자기 이야기로 읽는다. 특정 가족이 있어야만 쓸 수 있는 틀을 두지 않는다. 가족이 나오는 칸은 상자에서 고르게 하고 가족이 아닌 말(friend · teacher)을 함께 둔다(제안).
- 단원 3 의 `I have no ~` 와 단원 5 의 `No, I can't ~` 는 형편이나 못 하는 일을 아이 말로 단정한다. 그런 틀이 있는 수업은 이야기 속 인물이 되어 쓰게 한다(제안). `task` 의 첫 문장에서 누가 되어 누구에게 쓰는지 밝힌다(예 '숲으로 이사 온 아기 곰이 되어, 갖고 싶은 것을 할머니께 쪽지로 알려 줘요.'). 인물에도 이름을 붙이지 않는다. 짝 화면에는 과제 글이 없으니 짝은 틀만 보고도 답이 정해져야 한다.
- 단원 2~5 의 쪽지 장면(제안). 한 단원 안에서는 이 장면을 나누어 쓰고, 같은 장면을 두 수업에 쓰지 않는다.

| 단원 | 변형 1(동물 · 자연 · 음식 · 가족) | 변형 2(놀이 · 운동 · 게임 · 우주 · 탈것) |
|---|---|---|
| 2 | 시골 할머니께 우리 집 하루 · 농장 친구에게 아침 이야기 · 새 이웃에게 저녁 이야기 | 우주 비행사에게 지구의 하루 · 새 팀 친구에게 운동하는 날 · 먼 나라 친구에게 노는 시간 |
| 3 | 이사 온 아기 곰의 쪽지 · 바닷가 펭귄의 생일 쪽지 · 숲속 토끼의 쪽지 | 지구에 온 외계인의 쪽지 · 장난감 가게 인형의 쪽지 · 달에 사는 아이의 쪽지 |
| 4 | 동물 친구에게 우리 집 약속 · 식당 요리사에게 안 먹는 것 · 숲 친구에게 쉬는 날 | 같은 팀 친구에게 쉬는 요일 · 우주 정거장 친구에게 안 하는 놀이 · 버스를 기다리는 친구에게 |
| 5 | 숲 친구의 물음에 답하기 · 아기 고양이를 소개하기 · 계절마다 할 수 있는 일 | 로봇의 물음에 답하기 · 운동장 친구의 물음에 답하기 · 눈 오는 별에서 온 물음에 답하기 |

- 이름을 쓰지 않는다(제안). '누구' 자리는 I · My friend 같은 말로 채운다. 이름이 나온 수업 수는 0 이다. 회화 선생님 이름, 실제 사람 · 상표 · 작품 속 인물, `{NAME}` 도 쓰지 않는다.
- 읽기 · 말하기 4단계와 새 단어가 겹치는 수업이 있다(말하기 · 회화 단원 1 배정 1 의 새 단어가 이 수업과 같다). 쓰기에 이름을 쓰지 않으므로 인물 사실이 어긋날 일은 없다.

## 11. 수업 종류별 내용

한 수업에 문장 틀 하나를 지킨다(C170 (8)). 틀 셋은 '누구'와 낱말이 달라도 꼴은 같다.

틀의 예를 읽는 법. `I [go / am] to school in the [morning · afternoon].` 에서 `[go / am]` 은 배우는 칸이다. 빗금 앞이 맞는 말, 뒤가 헷갈리는 말이다. `[morning · afternoon]` 은 뜻 칸이고 안의 말이 모두 맞는 말이다. 수업에는 대괄호 자리를 `___` 로 적고, 안의 말을 섞어 상자에, 맞는 말을 `answers` 에 적는다.

예를 쓰는 법(제안). 변형 1 의 혼자 문장에는 그대로 옮겨도 된다. 셋이 한 쪽지로 이어지게 '누가'와 뜻 칸의 말을 맞춘다. 예가 넷이면 새 단어가 모두 나오고 답이 섞이게 셋을 고른다. 남은 하나는 답이 같은 문장의 짝이나 변형 2 에 쓴다. 변형 2 와 나머지 짝은 같은 꼴로 새로 쓴다. 새로 쓴 틀은 6절의 '조심할 것'으로 다시 본다.

### 단원 1 수업 표(제안)

| 수업 | 새 단어 | 틀 | 배우는 칸 |
|---|---|---|---|
| 배정 1 | singer · dancer · driver · artist | 누구 + am · is + a good + 사람 낱말. | am ↔ is |
| 배정 2 | scientist · writer · pilot · person | I · He · She + am · is + a + 어때요 + 사람 낱말. He · She 틀은 앞 문장을 함께 둔다(`This is my uncle. He ___ a good ___.`) — 짝은 한 문장씩 따로 나와 앞 문장이 없으면 누구인지 알 수 없다. pilot 은 He · She 틀에만 둔다 | am ↔ is(He · She 로 넓힘) |
| 배정 3 | kid · parent · adult · team | I · You · We + am · are + a + 어때요 + 누구. parent · adult 는 I 틀에 두지 않는다. is 의 규칙은 '나도 너도 아닌 한 사람'으로 말한다(You 도 '다른 한 사람'으로 들릴 수 있다) | am ↔ are. team 은 are 뒤에 둔다 |
| 배정 4 | club · kitchen · skin · special | `I [am / is] in the [music · soccer · dance] club.` / `This [club · kitchen · room] [is / are] special to me.` / `Elephant skin [is / am] very [thick · strong · special].` 사람이 아닌 곳 · 물건도 하나면 is 다. skin 은 동물 피부로 쓰면 사람 생김새를 평하지 않는다 | am ↔ is. 뒤가 '어디 · 어때요'라 이름표는 그 낱말 그대로 |
| 배정 5 | interesting · early · late · alone | `We [are / is] [early · late · ready] for school.` / `This book [is / are] very [interesting · funny · long].` / `I [am / is] alone in the [garden · kitchen · room].` alone 은 사람 낱말 앞에 두지 않는다 | am · is · are |
| 배정 6 | easy · difficult · afraid · sure | `This puzzle [is / am] very [easy · difficult · interesting].` / `I [am / is] afraid of [tigers · snakes · bears].` / `The answer is ten. We [are / am] [sure · happy].` afraid of 뒤는 여럿으로 적는다. 앞 문장에 is 가 있으면 is 를 헷갈리는 말로 두지 않는다 | am · is · are |
| 배정 7 | true · right · wrong · same | 누구 · 무엇 + am · is · are + 어때요. same 은 `the same` 이므로 the 를 틀에 적는다 | am · is · are |
| 배정 8 | favorite · free | 누구 · 무엇 + am · is · are + 어때요(my favorite ~). | am · is · are |
| 다지기 9~13 | 없음 | 앞 수업의 틀 하나씩 | 다섯을 합쳐 단원 단어가 모두 다시 나온다(경고 `relation-not-reused`) |
| 보강 1~4 | 없음 | 몰아 다룰 단어의 틀 | 넷을 합쳐 단원 단어마다 `seed.remedial_coverage.4-6` 번 이상. 상자의 말도 센다 |

### 단원 2 수업 표(제안)

| 수업 | 새 단어 | 틀의 예 | 조심할 것 |
|---|---|---|---|
| 배정 1 | morning · afternoon · evening · night | `I [go / am] to school in the [morning · afternoon].` / `We [play / are] soccer in the [morning · afternoon · evening].` / `I [wash / am] my [face · hands · feet] at night.` | 단원 1 의 '이에요 말'과 '하는 일 말'을 가르는 첫 수업이다. 헷갈리는 말은 am · are 다 |
| 배정 2 | time · hour · minute · o'clock | `It is [seven · eight · nine] o'clock. We [go / eat] to school.` / `We [play / drink] tennis for one [hour · minute].` / `It is time for lunch. I [eat / drink] [pizza · chicken · apples].` | 여기부터 헷갈리는 말은 하는 일 말이다 |
| 배정 3 | breakfast · dinner · homework · wake | `I [wake / like] up in the [morning · afternoon · evening].` / `We [eat / read] [breakfast · lunch · dinner] in the kitchen.` / `I [do / eat] my homework in the [morning · afternoon · evening].` | up 앞에 get · stand 를 두지 않는다(`stand up` 도 맞다) |
| 배정 4 | arrive · feel · hear · bread | `We [arrive / make] at the [park · zoo · farm] in the morning.` / `I [feel / hear] [happy · hungry · tired] there.` / `We [eat / hear] bread and [cheese · jam · eggs] there.` / `I [hear / go] a [bird · frog · cow] there.` | 이 수업에는 am · are 를 두지 않는다 |
| 배정 5 | butter · meat · vegetable · body | `I [put / drink] [butter · jam · cheese] on my bread.` / `We [eat / read] meat and [vegetables · potatoes · rice] for dinner.` / `I [wash / read] my [body · hair · face] at night.` | 고기 · 채소의 틀에 wash 를 두지 않는다 |
| 배정 6 | heart · wear · keep · apartment | `I [wear / eat] a [sweater · scarf · jacket] in the apartment.` / `I [keep / wear] my [cards · crayons · puzzles] in a box.` / `I [hear / wear] [my · your] heart at night.` / `We [live / wear] in a [big · small · new] apartment.` | keep 의 뜻 칸에 옷이나 반지를 두지 않는다(wear 도 맞다) |
| 배정 7 | building · build · send · call | `We [build / drink] a [house · bridge · building] with blocks.` / `I [send / wear] a [card · gift · picture] to my friend.` / `I [call / wear] my [mom · uncle · friend] on the phone.` | send 옆에 show · give 를 두지 않는다 |
| 배정 8 | show · tell | `I [show / tell] my [picture · puzzle · notebook] to my teacher.` / `We [tell / wear] the [answer · number · name] to the teacher.` / `My friends [show / wake] me a [card · toy · book].` | tell 이 답인 틀에 show 를 두지 않는다(답 · 이름은 보여 줄 수도 있다) |

### 단원 3 수업 표(제안)

| 수업 | 새 단어 | 틀의 예 | 조심할 것 |
|---|---|---|---|
| 배정 1 | camera · album · mail · photo | `I [have / am] a small [camera · album · photo] in my bag.` / `I [want / have] mail from my [friend · aunt · uncle]. I have no mail now.` / `I [have / want] a [red · blue · big] album. It is my album.` / `I [want / have] a [new · nice · small] camera. I have no camera.` | have 와 want 를 가르는 첫 수업이다 |
| 배정 2 | video · comic · movie · newspaper | `I [like / am] this [video · comic · movie]. It is funny.` / `We [have / are] [old · two · many] newspapers at home.` / `I [like / have] [blue · red · green]. It is my favorite color.` / `I [want / have] a [new · funny · long] comic. I have no comics.` | like 를 더한다. 영상 · 만화 · 영화는 가질 수도 있으니 like 옆에 have 를 두지 않는다 |
| 배정 3 | news · letter · internet · use | `I [like / am] the [internet · computer · phone]. I use it at home.` / `We [have / go] good [news · milk · bread] for you.` / `I [want / have] a [long · short · nice] letter. I have no letters.` | news 의 틀에 are 를 두지 않는다 |
| 배정 4 | thing · lot · present · hobby | `I [have / am] a lot of [things · presents · balls]. They are in my room.` / `I [like / have] [soccer · tennis · baseball]. It is my hobby.` / `I [want / have] a [big · small · nice] present. I have no presents.` | They are in my room. 은 단서가 아니라서 want 를 두지 않는다 |
| 배정 5 | sport · race · win · lose | `I [like / am] this [sport · race · game]. I win a lot.` / `I [have / am] a [race · game] with my cousin. I lose a lot.` / `I [like / have] [soccer · tennis · badminton]. It is my favorite sport.` / `We [want / have] a [new · strong · good] team. We have no team.` | win · lose 는 둘째 문장에 둔다 |
| 배정 6 | party · touch · camp · ice | `It is my birthday. We [have / go] a [big · small · fun] party.` / `I [like / am] [ice · snow · sand]. I touch it a lot.` / `We [like / are] the [forest · beach · lake]. We camp there.` / `We [want / have] a [new · big · small] tent. We have no tent.` | party 의 틀에 want · are 를 두지 않는다 |
| 배정 7 | dream · point · love · tail | `Cats [have / are] [long · short · soft] tails.` / `I [have / am] a [big · good · nice] dream. I love it.` / `I [want / have] [two · five · ten] points. I have no points.` | point 는 '점수', dream 은 '꿈'으로 쓴다 |
| 배정 8 | think · tape | `I [want / have] [blue · white · yellow] tape. I have no tape.` / `I [like / am] this [song · picture · puzzle]. I think of it at night.` / `We [have / go] a [new · good · fun] game. We think of it a lot.` | think 는 둘째 문장에 둔다 |

### 단원 4 수업 표(제안)

| 수업 | 새 단어 | 틀의 예 | 조심할 것 |
|---|---|---|---|
| 배정 1 | together · again · already · worry | `The [bus · train · taxi] is late again. It [isn't / don't] here.` / `It is already night. We [don't / isn't] [play · run · study] together.` / `My [friends · cousins · teachers] [don't / isn't] worry a lot.` / `It is already night. The [street · park · store] [isn't / don't] busy.` | don't 와 isn't 를 가르는 첫 수업이다 |
| 배정 2 | almost · also · just · only | `It [isn't / don't] a bear. It is [just · only] a toy.` / `The [plane · ship · train] is almost here. It [isn't / don't] late.` / `I swim. I also skate. I [don't / isn't] [ski · dance · climb].` / `I only drink water. I [don't / isn't] drink [milk · juice].` | 네 낱말 모두 '그렇다' 문장에 둔다 |
| 배정 3 | too · well · enough · away | `This [coat · cap · sweater] [isn't / don't] too big.` / `We [don't / isn't] sleep [well · enough].` / `The [school · park · zoo] [isn't / don't] far away.` / `I [don't / isn't] [sing · dance · swim] well.` | sleep 과 together 를 한 틀에 두지 않는다 |
| 배정 4 | return · work · try · Monday | `It [isn't / don't] Monday. We go to the [zoo · park · beach].` / `Mom and dad [don't / isn't] work in the [morning · afternoon · evening].` / `I [don't / isn't] [try · return · like] this game.` | 한 사람을 '누가'에 두지 않는다 |
| 배정 5 | Tuesday · Wednesday · Thursday · Friday | `It is [Tuesday · Wednesday · Thursday]. I [don't / isn't] play the piano.` / `It [isn't / don't] [Friday · Tuesday · Thursday]. I am very busy.` / `It is Friday. We [don't / isn't] [study · swim · work].` | 요일을 넣는 칸은 어느 요일이나 맞다 |
| 배정 6 | Saturday · Sunday · week · weekend | `It is [Saturday · Sunday]. We [don't / isn't] go to school.` / `This [week · weekend · movie] [isn't / don't] long.` / `I [don't / isn't] have a [race · party · game] this weekend.` | 학교에 안 가는 날의 뜻 칸은 토요일 · 일요일뿐이다 |
| 배정 7 | today · tomorrow · day · next | `I [don't / isn't] feel [sick · tired · sad] today.` / `Tomorrow [isn't / don't] a [hot · cold · bad] day.` / `We [don't / isn't] have a [race · party · game] next week.` / `Tomorrow [isn't / don't] [Monday · Friday · Sunday].` | 내일 · 다음 주는 정해진 일만 |
| 배정 8 | soon · class | `My [birthday · party · race] is soon. It [isn't / don't] today.` / `We [don't / isn't] have [music · dance · computer] class today.` / `This class [isn't / don't] very [long · easy · interesting].` | class 는 '수업'으로 쓴다 |

### 단원 5 수업 표(제안)

| 수업 | 새 단어 | 틀의 예 | 조심할 것 |
|---|---|---|---|
| 배정 1 | art · science · remember · English | `Yes, I [can / can't] remember your [name · birthday · face].` / `No, I [can't / can] [sing · write · talk] in English.` / `I [can / am] study [art · science · English] at home.` | Yes 와 No 를 보고 고르는 첫 수업이다 |
| 배정 2 | Korean · forget · story · page | `Yes, I [can / can't] [read · write · study] Korean.` / `No, I [can't / can] forget this [story · song · day].` / `Yes, we [can / can't] read this [page · story · book].` / `A cat [can't / can] [read · write · tell] a story.` | 누구나 아는 사실을 더한다 |
| 배정 3 | word · line · teach · speak | `Yes, I [can / can't] speak [English · Korean].` / `A baby [can't / can] [read · write · teach] this word.` / `Yes, I [can / can't] draw a [long · short · thick] line.` / `No, a dog [can't / can] teach [English · science · art].` | 아기의 틀에 say · speak 를 두지 않는다(할 수 있는 아기도 있다) |
| 배정 4 | math · start · finish · spring | `Yes, we [can / can't] start the [game · race · movie] now.` / `No, I [can't / can] finish my [math · homework · puzzle] today.` / `Yes, we [can / can't] [camp · run · climb] in spring.` / `A puppy [can't / can] [study · teach · do] math.` | start · finish 뒤는 '무엇' |
| 배정 5 | summer · fall · winter · autumn | `No, you [can't / can] ski in [summer · fall · autumn].` / `Yes, you [can / can't] [ski · skate · play] in winter.` / `Yes, we [can / can't] camp in the [summer · fall · winter].` | 계절도 Yes · No 와 함께 쓴다 |
| 배정 6 | weather · sunny · rainy · cloudy | `Yes, we [can / can't] play on a [sunny · rainy · cloudy] day.` / `No, we [can't / can] [camp · swim · climb] in this weather.` / `No, you [can't / can] [swim · ski · camp] on a rainy day.` | 날씨만으로 답을 짐작하게 하지 않는다 |
| 배정 7 | windy · snowy · warm · leaf | `Yes, we [can / can't] [ski · skate · play] on a snowy day.` / `No, I [can't / can] sleep on a [windy · warm · hot] night.` / `No, a leaf [can't / can] [sing · walk · talk].` | leaf 는 하나로 쓴다. leaves 는 5단계에서 배우는 꼴이다 |
| 배정 8 | grow · change | `Yes, flowers [can / can't] grow in the [garden · forest · park].` / `No, a [rock · pencil · doll] [can't / can] grow.` / `Yes, I [can / am] change my [hat · shirt · socks].` | 다지기 · 보강에서 다시 쓸 때도 Yes · No 를 지운 틀을 만들지 않는다(누구나 아는 사실만 예외) |

### 다지기와 보강(모든 단원)

| 수업 | 다시 쓸 단어(제안) | 틀 |
|---|---|---|
| 다지기 9 · 10 · 11 · 12 | 차례로 배정 1 · 2 / 3 · 4 / 5 · 6 / 7 · 8 의 단어 | 그 배정 수업들의 틀 꼴 하나 |
| 다지기 13 | 앞 넷에서 뜻 칸에 한 번도 못 든 단어 | 단원에서 가장 많이 쓴 꼴 |
| 보강 1 · 2 · 3 · 4 | 차례로 배정 1 · 2 / 3 · 4 / 5 · 6 / 7 · 8 의 단어. 혼자 문장에 한 번, 짝이나 예시에 한 번 넘게 나와 `seed.remedial_coverage.4-6` 을 채운다 | 그 배정 수업들의 틀 꼴 하나 |

- 다지기는 다섯을 합쳐 단원 단어가 모두 다시 나와야 한다(경고 `relation-not-reused`). 보강은 넷을 합쳐 단어마다 정한 횟수를 채워야 한다(`remedial-coverage`). 한 수업이 여덟 단어를 맡으므로 혼자 문장 셋의 뜻 칸과 틀, 짝, 예시에 나누어 둔다.
- 다지기 · 보강의 본보기 둘은 그 단원에서 가르는 두 말을 나란히 보인다(단원 3 의 다지기는 셋까지 보여도 된다).

- 이 수업보다 뒤 배정 수업의 단원 단어는 어디에도 쓰지 않는다(경고 `relation-early-use`).
- `unitWords` 에는 본문(틀 · 상자 · 예시 · 힌트 · `model`)에 나온 단원 단어를 빠짐없이 적는다(오류 `unit-words` · 경고 `unit-words-unlisted`).

## 12. 출력 규격(Zod `WritingLessonSchema`, 문장 틀 꼴)

모르는 키는 거부된다. 파일 겉: `{ "area": "writing", "level": 4, "unit": <단원>, "lessons": [ … ] }`.

| 필드 | 꼴 | 설명 |
|---|---|---|
| `kind` · `lessonNo` · `variant` · `revision` · `correction` | `"assigned"` · 1 · 1 · 1 · 0 | 4절 · 1절 |
| `generation` | `{ "method": "generated", "model", "effort", "briefHash", "agentHash", "createdOn", "retries"? }` | 1절. 고친 칸이면 `retries` |
| `title` | 한국어 | 단원 안에서 겹치지 않게 |
| `newWords` · `unitWords` | `[낱말]` | 6절 · 11절 |
| `preview[]` | `{ "word", "meaningKo", "example" }` | 5절. 예문을 비우지 않는다 |
| `content` | `{ "shape": "guided", "task", "example", "hints": [], "rubric": [], "sentences": [] }` | 5절 |
| `teach` | `{ "goals": [], "shiftKo": {}, "todayKo", "todayEn", "models": [], "together": [], "recap": {} }` | 5절 |
| `content.sentences[]` | `{ "frame", "wordBox": [], "answers": [[]], "model", "goal", "whyKo", "spare": { "frame", "wordBox": [], "answers": [[]], "model", "whyKo" } }` | 5절. 셋 |

### 예시(단원 1 배정 1 · 변형 1, `generation` 은 뺐다)

이 수업은 정규 시드 `seed/lessons/writing/4/1.json` 에 있다. 새 수업은 이 문장 · 제목을 옮기지 않는다.

```json
{
 "kind": "assigned",
 "lessonNo": 1,
 "variant": 1,
 "revision": 1,
 "correction": 0,
 "title": "나와 친구를 소개해요",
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
   "example": "I am a singer."
  },
  {
   "word": "dancer",
   "meaningKo": "춤추는 사람, 무용가",
   "example": "She is a dancer."
  },
  {
   "word": "driver",
   "meaningKo": "운전사",
   "example": "He is a driver."
  },
  {
   "word": "artist",
   "meaningKo": "화가, 예술가",
   "example": "My friend is an artist."
  }
 ],
 "teach": {
  "goals": [
   "write-4-1-1"
  ],
  "shiftKo": {
   "before": "주어진 카드를 모두 차례로 놓아 'The classroom is big.' 은 만들지만, 사람이 바뀔 때 am 과 is 가운데 무엇을 쓸지 고르지 못한다",
   "after": "문장의 앞을 보고 am, is 를 골라 넣고 사람을 나타내는 말을 넣어, 나와 다른 사람을 소개하는 세 문장을 스스로 완성한다"
  },
  "todayKo": "오늘은 문장 앞을 보고 am, is 를 골라 소개해요.",
  "todayEn": "I am a good cook.",
  "models": [
   {
    "en": "I am a good cook.",
    "ko": "나는 요리를 잘하는 사람이야.",
    "chips": [
     {
      "text": "I",
      "role": "who"
     },
     {
      "text": "am",
      "role": "be"
     },
     {
      "text": "a good cook",
      "role": "what"
     }
    ],
    "lineKo": "'누가' 자리가 I 이면, '이에요' 자리에는 am 을 써요."
   },
   {
    "en": "My brother is a good cook.",
    "ko": "내 남동생은 요리를 잘하는 사람이야.",
    "chips": [
     {
      "text": "My brother",
      "role": "who"
     },
     {
      "text": "is",
      "role": "be"
     },
     {
      "text": "a good cook",
      "role": "what"
     }
    ],
    "lineKo": "'누가' 자리가 다른 한 사람이면, '이에요' 자리에는 is 를 써요."
   }
  ],
  "together": [
   {
    "type": "fill-blank",
    "frame": "My sister ___ a good dancer.",
    "meaningKo": "내 여동생은 춤을 잘 추는 사람이야.",
    "choices": [
     "am",
     "is"
    ],
    "answerNo": 2,
    "lineKo": "누구를 소개하는지 보고 빈칸의 말을 골라 봐요.",
    "rightKo": "맞아요! 다른 한 사람 뒤에는 is 예요.",
    "wrongKo": "I 가 아니라 My sister 예요. 다시 골라 봐요."
   }
  ],
  "recap": {
   "frameEn": "I am a good cook.",
   "chips": [
    {
     "text": "I",
     "role": "who"
    },
    {
     "text": "am",
     "role": "be"
    },
    {
     "text": "a good cook",
     "role": "what"
    }
   ],
   "closeKo": "이제 am, is 를 골라 사람을 소개할 수 있어요.",
   "closeKoPracticed": "오늘은 am, is 를 골라 소개하는 문장을 배우고 연습했어요."
  }
 },
 "content": {
  "shape": "guided",
  "task": "나와 친구, 그리고 어른이 무엇을 잘하는지 다른 나라 아이에게 쪽지로 알려 줘요. 단어 상자의 말을 빈칸에 알맞게 넣어 봐요.",
  "example": "I am a good cook. My sister is a good dancer.",
  "hints": [
   "I am",
   "My friend is"
  ],
  "rubric": [
   "I 뒤에는 am, 다른 한 사람 뒤에는 is 를 썼다",
   "빈칸마다 단어 상자의 말을 알맞은 자리에 넣어 세 문장을 모두 완성했다",
   "나와 친구, 어른 한 사람이 무엇을 잘하는지 드러난다"
  ],
  "sentences": [
   {
    "frame": "I ___ a good ___.",
    "wordBox": [
     "singer",
     "is",
     "artist",
     "am",
     "dancer"
    ],
    "answers": [
     [
      "am"
     ],
     [
      "singer",
      "artist",
      "dancer"
     ]
    ],
    "model": "I am a good singer.",
    "goal": "write-4-1-1",
    "whyKo": "I 뒤에는 am 을 써요.",
    "spare": {
     "frame": "I ___ a great ___.",
     "wordBox": [
      "student",
      "is",
      "friend",
      "am"
     ],
     "answers": [
      [
       "am"
      ],
      [
       "student",
       "friend"
      ]
     ],
     "model": "I am a great friend.",
     "whyKo": "I 는 나예요. I 뒤에는 am 이에요."
    }
   },
   {
    "frame": "My friend ___ a good ___.",
    "wordBox": [
     "am",
     "dancer",
     "singer",
     "is",
     "artist"
    ],
    "answers": [
     [
      "is"
     ],
     [
      "dancer",
      "singer",
      "artist"
     ]
    ],
    "model": "My friend is a good artist.",
    "goal": "write-4-1-1",
    "whyKo": "My friend 는 다른 한 사람이에요. 뒤에 is 를 써요.",
    "spare": {
     "frame": "My teacher ___ a great ___.",
     "wordBox": [
      "singer",
      "am",
      "cook",
      "is",
      "driver"
     ],
     "answers": [
      [
       "is"
      ],
      [
       "singer",
       "cook",
       "driver"
      ]
     ],
     "model": "My teacher is a great singer.",
     "whyKo": "My teacher 는 다른 한 사람이에요. 뒤에 is 를 써요."
    }
   },
   {
    "frame": "My ___ ___ a good driver.",
    "wordBox": [
     "is",
     "dad",
     "teacher",
     "am",
     "mom"
    ],
    "answers": [
     [
      "dad",
      "teacher",
      "mom"
     ],
     [
      "is"
     ]
    ],
    "model": "My mom is a good driver.",
    "goal": "write-4-1-1",
    "whyKo": "누구를 골라도 다른 한 사람이에요. 그래서 is 를 써요.",
    "spare": {
     "frame": "My ___ ___ a great artist.",
     "wordBox": [
      "friend",
      "am",
      "aunt",
      "is",
      "uncle"
     ],
     "answers": [
      [
       "friend",
       "aunt",
       "uncle"
      ],
      [
       "is"
      ]
     ],
     "model": "My aunt is a great artist.",
     "whyKo": "누구를 골라도 다른 한 사람이에요. 그래서 is 예요."
    }
   }
  ]
 }
}
```

이 예시에서 볼 것:

- 배우는 칸은 am · is 하나이고 셋의 답이 am · is · is 다. 뜻 칸의 singer · dancer · artist 와 mom · dad · teacher 는 어느 것을 넣어도 맞고, `answers` 에 모두 적혀 있다.
- `a good` 이 사이에 있어 artist 를 넣어도 관사가 틀리지 않는다.
- 셋째 틀은 가족 셋 가운데 하나를 요구하지 않고 teacher 도 고를 수 있다.
- 짝 셋은 배우는 칸의 답이 딸린 문장과 같고(am · is · is) 틀과 뜻 칸의 말이 다르다. I 로 시작하는 짝에는 driver 를 두지 않았다.
- 본보기의 뜻 · 같이 해 보기의 뜻 · 과제 글이 모두 '잘하는 사람'을 말하고, `lineKo` 가 칩 이름 '누가' · '이에요'를 부른다.
- `todayEn` 과 되짚기 문장은 세 `model` 과 다르다.

## 13. 금지 목록

- 폭력 · 술 · 담배 · 약물 · 욕설 낱말(예: kill · gun · bomb · weapon · beer · wine · drunk · cigarette · drugs · stupid · idiot · dumb · shut up · hell · damn). 검증기 `forbidden` 이 전체 목록으로 본다.
- 개인 정보를 묻거나 쓰게 하는 글(사는 곳 · 주소 · 전화번호 · 학교 이름 · 반 · 전체 이름 · 이메일). 소개 단원이라 특히 조심한다. 나이 · 생김새 · 몸무게를 평하는 글도 쓰지 않는다(skin 은 색이나 생김새를 견주지 않고 `soft` 같은 느낌으로만 쓴다).
- 지시문 · 자기 설명 말투(the child · the student · as an AI · I will now).
- 아이가 보는 한국어(`title` · `task`)에 문법 용어를 쓰지 않는다: 주어(예외: 주어진 · 주어요 · 주어서 · 주어야 · 주어도 · 주어라 · 주어지 · 주어져 · 주어졌 · 주어집) · 동사 · 목적어 · 형용사 · 부사(예외: 부사장) · 명사 · 대명사 · 관사 · 전치사 · 조동사 · be동사 · 단수 · 복수 · 인칭 · 시제 · 현재형 · 과거형 · 진행형 · 의문문 · 부정문 · 명령문 · 품사 · 일반동사 · 동사원형 · 현재진행 · 과거진행 · 현재완료 · 현재시제 · 과거시제 · 빈도부사 · 비교급 · 최상급 · 소유격 · 목적격 · 주격 · 동명사 · 부정사 · 현재분사 · 과거분사 · 관계대명사 · 관계부사 · 접속사 · 의문사 · 수동태 · 감탄문 · 평서문 · 어순 · 보어 · 수식어 · 타동사 · 자동사 · 규칙동사 · 불규칙 · 정관사 · 부정관사 · 미래시제 · 미래형 · 능동태 · 청유문 · 부가의문문 · 간접의문문 · 감탄사 · 가산명사 · 지시대명사 · 소유대명사 · 관계절 · 주절 · 종속절.
- 직업이나 하는 일을 성별과 묶지 않는다(제안). he · she 와 직업의 짝을 한쪽으로 몰지 않는다.
- 갖고 싶은 것(단원 3)에 상표 · 값 · 비싼 물건 자랑을 쓰지 않는다. 하지 않는 일(단원 4)과 못 하는 일(단원 5)로 아이나 친구를 흉보지 않는다(`I don't help my mom.` · `My friend can't read.`).
- 설계 숫자를 글에 쓰지 않는다(예: '오늘 네 개 배워요'). `{NAME}` · 실제 아이 이름 · 선생님 이름을 쓰지 않는다.

## 14. 스스로 확인과 검증 명령

먼저 문장 틀 꼴을 확인한다. 검증기가 보지 않는 것들이다(`model` 이 틀 · 상자와 맞는지는 검증기도 본다). `문제 0` 이 나와야 한다.

```sh
python3 - <뿌리>/lessons/writing/4/<단원>.json <<'PY'
import json, re, sys
bad = []
d = json.load(open(sys.argv[1]))
unit = d["unit"]
has = lambda w, text: re.search(rf"(?<![A-Za-z']){re.escape(w)}(?![A-Za-z'])", text, re.I)
def trap(right, wrongs, frame, front, after):
    who = front.split(".")[-1].strip()
    many = re.search(r"\b(I|We|You|They|children|people|and \w+|(?!(?:bus|class|dress|grass|glass|news|tennis)$)\w+s)$", who)
    if unit == 2:
        if wrongs & {"am", "are"} and re.match(r"(at|in|on|up|home|here|there|with|for)\b", after): return "am · are 도 맞는 자리다"
        if {right, *wrongs} & {"have", "want"}: return "have · want 는 단원 3 의 말이다"
    if unit == 3:
        if right not in {"have", "like", "want"}: return "배우는 칸의 답이 have · like · want 가 아니다"
        clue = {"want": r"have no ", "have": r"\. (It is|They are) my ", "like": r"\. (It is|They are|\w+ is) my (favorite|hobby)"}[right]
        if wrongs & {"have", "like", "want"} and not re.search(clue, after): return f"{right} 의 단서 문장이 빈칸 뒤에 없다"
        if wrongs & {"have", "like", "want"} and not (right, *wrongs) in {("want", "have"), ("have", "want"), ("like", "have")}: return "단서 표에 없는 짝이다"
    if unit == 4:
        if {right, *wrongs} != {"don't", "isn't"}: return "don't · isn't 말고 다른 말이 있다"
        if who and bool(many) != (right == "don't"): return f"'{who}' 와 {right} 가 맞는지 본다"
    if unit == 5:
        if right not in {"can", "can't"}: return "배우는 칸의 답이 can · can't 가 아니다"
        lead = "can" if frame.startswith("Yes,") else "can't" if frame.startswith("No,") else None
        if lead and right != lead: return "Yes · No 와 답이 어긋난다"
        if not lead and right == "can" and "can't" in wrongs: return "can · can't 를 가를 단서가 없다"
for l in d["lessons"]:
    c, at = l["content"], f'{l["kind"]} {l["lessonNo"]} 변형 {l["variant"]}'
    say = lambda m: bad.append(f"{at}: {m}")
    if "teach" not in l: say("teach 칸이 없다"); continue
    if any(not p["example"].strip() for p in l["preview"]): say("미리보기 예문이 비었다")
    learned, english = {}, []
    rows = [(str(i), s) for i, s in enumerate(c["sentences"], 1)]
    rows += [(f"{i} 짝", s["spare"]) for i, s in rows if "spare" in s]
    if len(rows) != 2 * len(c["sentences"]): say("짝이 없는 문장이 있다")
    for i, s in rows:
        frame, box, model = s["frame"], s.get("wordBox", []), s["model"]
        english += [frame, *box]
        parts = frame.split("___")
        if not 1 <= len(parts) - 1 <= 2: say(f"틀 {i} 빈칸 {len(parts)-1}개")
        if parts[0].strip() == "" or not parts[0][0].isupper() or frame[-1] != ".": say(f"틀 {i} 첫 낱말 · 마침표")
        if len(frame.split()) > 12: say(f"틀 {i} 낱말이 12개를 넘는다")
        if len(set(box)) != len(box): say(f"틀 {i} 상자에 같은 말이 둘")
        m = re.fullmatch("(.+?)".join(re.escape(p) for p in parts), model)
        if not m: say(f"틀 {i} model 이 틀과 다르다"); continue
        picked = list(m.groups())
        if any(p not in box for p in picked): say(f"틀 {i} model 의 말이 상자에 없다")
        if box[: len(picked)] == picked: say(f"틀 {i} 상자가 정답 차례 그대로다")
        if len(box) <= len(picked): say(f"틀 {i} 남는 말이 없다")
        ans = s.get("answers", [])
        if len(ans) != len(picked): say(f"틀 {i} 칸별 맞는 말의 칸 수가 다르다"); continue
        flat = [w for a in ans for w in a]
        if len(set(flat)) != len(flat): say(f"틀 {i} 두 칸에 모두 맞는 말이 있다")
        if any(w not in box for w in flat) or any(p not in a for p, a in zip(picked, ans)): say(f"틀 {i} 맞는 말이 상자 · model 과 다르다")
        wrongs = set(box) - set(flat)
        if not 1 <= len(wrongs) <= 2: say(f"틀 {i} 헷갈리는 말이 {len(wrongs)}개다")
        ones = [j for j, a in enumerate(ans) if len(a) == 1]
        if len(ones) != 1: say(f"틀 {i} 배우는 칸(맞는 말 하나)이 {len(ones)}개다"); continue
        j = ones[0]; learned[i] = ans[j][0]
        fronts = [parts[0]]
        for k in range(j):
            fronts = [f + w + parts[k + 1] for f in fronts for w in ans[k]]
        for wrong in wrongs:
            for f in fronts:
                if has(wrong, f): say(f"틀 {i} 배우는 칸 앞에 {wrong} 이 또 있다: '{f.strip()}'")
        note = trap(learned[i], wrongs, frame, fronts[0], "___".join(parts[j + 1:]).strip())
        if note: say(f"틀 {i} {note}")
    if len({v for k, v in learned.items() if "짝" not in k}) < 2: say("배우는 칸의 답이 모두 같다")
    for i in range(1, len(c["sentences"]) + 1):
        if learned.get(str(i)) != learned.get(f"{i} 짝"): say(f"틀 {i} 짝의 배우는 칸 답이 다르다")
    for w in l["newWords"]:
        if not has(w, " ".join(english)) and not has(w + "s", " ".join(english)): say(f"새 단어 {w} 가 틀 · 상자에 없다")
    models = {s["model"] for _, s in rows}
    if len(models) != len(rows): say("model 이 같은 틀이 있다")
    if l["teach"].get("todayEn") in models: say("오늘 배울 것의 영어가 model 과 같다")
    if models & ({p["example"] for p in l["preview"]} | set(re.findall(r"[^.]+\.", c["example"].replace(". ", ".")))): say("예문 · 예시가 model 과 같다")
print("\n".join(bad)); print("문제", len(bad))
PY
```

`trap` 은 6절 '조심할 것' 가운데 코드로 잡히는 함정만 본다. 통과했다고 답이 하나인 것은 아니다. 아래 눈 확인을 거르지 않는다.

그다음 눈으로 확인한다.

1. 빈칸마다 상자의 말을 모두 넣어 읽어 본다(짝도). `answers` 에 적은 말은 모두 맞는 문장이고 아이가 할 만한 말이며, 적지 않은 말은 모두 분명히 틀린 문장이다.
2. 배우는 칸에 헷갈리는 말을 넣으면 분명히 틀린 문장이다(둘 다 맞을 수 있으면 상자를 바꾼다). 뜻 칸의 말을 하나씩 바꿔 가며 본다. '보통은 안 그렇다'로는 모자란다. 6절 '조심할 것'의 함정을 하나씩 대 본다.
3. `task` 만 읽고 문장 틀 셋의 뜻을 짐작할 수 있다.
4. 영어 글이 모두 7절 범위와 8절 꼴 안이다.
5. 13절에 걸리는 말이 없고, 아이의 가족 · 사는 곳을 단정하지 않는다.

검증 명령(호출이 다른 명령을 주면 그것을 쓴다):

```sh
pnpm -s seed:validate --root <뿌리> --areas writing --json | python3 -c 'import json,sys; d=json.load(sys.stdin); f="lessons/writing/4/<단원>.json"; xs=[x for x in d["errors"]+d["warnings"] if x.get("file")==f]; print(d["summary"]); [print(x["rule"], x.get("cell",""), x.get("path",""), x["message"]) for x in xs]'
```

- 오류가 있으면 그 칸만 고치고 다시 검증한다. 고친 칸의 `generation.retries` 에 회차를 적는다. `seed.max_retries` 회까지다.
- 만들지 않은 수업은 빈 칸(`empty`)으로 세고 오류가 아니다. 단원 규격 파일의 `unit-goals` 경고는 이 파일 밖의 일이다.

## 15. 근거 한 줄

쓰기 4단계는 2022 개정 영어과 초등 5~6학년군 [6영02-08](예시문을 참고해 간단한 글 쓰기)의 첫걸음으로, 예시문과 문장 틀을 보고 자신과 주변 사람을 소개하는 세 문장을 완성한다. 앞 단계의 [4영02-05](소개 · 묘사를 쉽고 간단한 문장으로 말하거나 보고 쓰기)를 잇는다(정본 3.3 이 인용한 번호). CEFR A1 쓰기는 자신과 다른 사람에 대해 단순한 구와 문장을 쓰는 수준이다. 단원 2~5 도 같은 근거 위에 있고, 단원마다 쓰는 내용만 다르다: 매일 하는 일(2) · 있는 것과 갖고 싶은 것(3) · 하지 않는 일(4) · 할 수 있는 일(5). 학습 요소와 차례는 정본 3.6 의 쓰기 4단계 행이다.

## 16. 보고 꼴

마지막 답장에 이 차례로 쓴다.

```
상태: DONE | DONE_WITH_CONCERNS | BLOCKED
모델 ID: <자기 모델 ID> · effort: <호출 값>
파일: <뿌리>/lessons/writing/4/<단원>.json · 수업 <n> · <바이트>
첫 검증: 칸 <n> · 오류 칸 <n> · 규칙별 <rule n, …> · 경고 <n>
고침: <회차마다 고친 칸 · 남은 오류>
틀 확인: 14절 확인 명령 문제 <n>
뜻 칸: 넣어 본 문장 <n> · 어색해서 바꾼 것 <n>
근거가 약한 곳 · 브리프로 풀리지 않은 것: …
```

## 17. 제안 모음(정본에 없는 값)

| 절 | 제안 | 까닭 |
|---|---|---|
| 5 | 배우는 칸 하나 + 뜻 칸(어느 것을 넣어도 맞음) | 고칠 곳 하나가 늘 단원 학습 요소를 가리킨다 |
| 5 | 틀마다 빈칸 하나나 둘, 상자 네다섯 장, 셋의 답이 모두 같지 않게 | iPad 세로 화면에서 틀 셋과 상자가 한 화면에 들어가고, 같은 말만 넣어서는 맞지 않는다 |
| 5 | `todayEn` 에 혼자 문장의 `model` 을 쓰지 않음 | 혼자 해 보기의 답을 먼저 보이지 않는다 |
| 5 | am · is · are 칩의 이름표: 뒤가 '무엇'이면 '이에요', '어때요 · 어디'면 그 낱말 그대로(C273) | 문법 용어가 아니고, 우리말 뜻과 어긋나지 않는다 |
| 5 | 미리보기 예문으로 I am → She is → He is 를 보임 | 여섯 자리 화면에는 나오지 않지만 시드 검토와 단어장 자료로 남는다 |
| 7 | 낱말을 1~3단계 + 배정된 단원 단어로 좁힘, 4단계 기능어를 쓰지 않음 | 미리보기 없이 새 말을 만나지 않게 한다 |
| 10 | 이름 없음, 가족 칸은 고르게 함 | 아이 형편을 단정하지 않고 다른 영역의 인물 사실과 어긋나지 않는다 |
| 11 | 단원 1~5 수업 표와 틀의 예 | 한 수업에 문장 틀 하나를 단원에 편 것. 예 틀은 모두 앱의 판정 함수와 검증기에 넣어 보았고, 실제 수업으로 만든 것은 단원 1 배정 1 뿐이다 |
| 11 | 다지기 · 보강마다 맡을 단어를 배정 수업 둘씩으로 나눔 | 수업마다 따로 만들어도 단원 단어가 빠지지 않게 한다 |
| 5 | 틀 하나에 문장 둘, 모두 12낱말까지 | 단원 3 은 단서 문장이 없으면 답이 하나로 정해지지 않는다 |
| 5 · 6 | 단원 2 의 배우는 칸은 하는 일 말이고, 뒤의 말이 답을 정함 | -s 는 5단계라 꼴을 고르게 할 것이 없다. 하는 일 말과 뒤의 말을 맞추는 것이 이 단원에서 잴 수 있는 것이다 |
| 6 | 단원 3 의 단서 표 | have · like · want 는 한 문장만으로는 모두 맞는다 |
| 6 | 단원 5 의 답을 Yes · No 와 누구나 아는 사실로만 정함 | can 과 can't 는 어느 문장에나 들어가 문법이 맞는다 |
| 7 | 단원 2~5 는 앞 단원 단어를 써도 됨 | 새 단어로 이미 배웠고, 앞 단원 낱말을 다시 만난다 |
| 8 | `want to ~` 를 쓰지 않음 | 정본 3.6 은 'have · like · want 문장'이고 to 는 다른 영역에서 5단계다. 검증기는 단원 3 부터 받는다 |
| 10 | 단원 3 · 5 는 이야기 속 인물이 되어 쓰기 | 형편이나 못 하는 일을 아이 말로 단정하지 않는다 |
| 10 | 단원 2~5 의 쪽지 장면 표 | 단원 파일마다 생성자가 달라도 변형의 주제 묶음과 어긋나지 않고 장면이 겹치지 않는다 |
| 13 | 직업과 성별을 묶지 않음 | 사람 낱말이 많은 단원이다 |
