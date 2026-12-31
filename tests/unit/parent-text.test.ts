// 부모 화면의 글 검사(AC-P8, 부모 화면 1차 spec 설계 7 · 13절 C278 · C280).
// (1) 글 폴더의 모든 글이 쓰지 않는 말 검사를 지난다. (2) 부모 화면 파일에 한글이 박혀 있지 않다. (3) '해 줄 일'이라는 이름이 없다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { plainWordsHits } from "@/core/parent/plain-words";
import {
  DOOR_TEXT,
  doorMessage,
  expiredMessage,
  lockedMessage,
  TAB_TEXT,
} from "@/core/parent/text/door";
import { TEST_SETTINGS } from "../fixtures/settings";

const REPO_ROOT = join(import.meta.dirname, "../..");
const TEXT_DIR = "src/core/parent/text";
/** 글을 박으면 안 되는 화면 폴더. */
const SCREEN_DIRS = ["src/app/(parent)", "src/components/parent"];
const HANGUL = /[\p{Script=Hangul}]/u;

function filesUnder(dir: string): string[] {
  return readdirSync(join(REPO_ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(REPO_ROOT, path)).isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(name)
      ? [relative(".", path).split(sep).join("/")]
      : [];
  });
}

/** 소스 안의 글 조각(글자 그대로 · 틀 글 · JSX 글)과 줄. 주석은 들지 않는다. */
function textPiecesOf(
  path: string,
  text: string,
): { line: number; text: string }[] {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const pieces: { line: number; text: string }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source),
      );
      pieces.push({ line: line + 1, text: node.text });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return pieces;
}

const read = (path: string) => readFileSync(join(REPO_ROOT, path), "utf8");

const wordViolations = (path: string, text: string) =>
  textPiecesOf(path, text).flatMap((piece) =>
    plainWordsHits(piece.text).map((hit) => `${path}:${piece.line} ${hit}`),
  );
const hangulViolations = (path: string, text: string) =>
  textPiecesOf(path, text)
    .filter((piece) => HANGUL.test(piece.text))
    .map((piece) => `${path}:${piece.line} ${piece.text.trim()}`);

describe("쓰지 않는 말(plainWordsHits)", () => {
  it("부모 화면 글 검사(AC-P8): 꾸밈말 · 격려 · 비교 · 쓰지 않는 용어 · 느낌표 · 물결표 · 이모지를 잡는다", () => {
    const samples: [text: string, hit: string][] = [
      ["대단한 한 주였습니다", "대단"],
      ["훌륭합니다", "훌륭"],
      ["놀라운 변화", "놀라"],
      ["최고 기록", "최고"],
      ["완벽하게 말함", "완벽"],
      ["멋진 문장", "멋진"],
      ["빛나는 노력", "빛나"],
      ["성장  여정", "성장 여정"],
      ["한 걸음 더", "한 걸음"],
      ["한걸음 더", "한 걸음"],
      ["응원합니다", "응원"],
      ["해 줄 일", "해 줄 일"],
      ["해줄 일 3건", "해 줄 일"],
      ["반 등수", "등수"],
      ["또래보다 빠름", "등수"],
      ["읽기 트랙", "트랙"],
      ["유닛 3", "유닛"],
      ["레벨 4", "레벨"],
      ["수업 끝!", "느낌표"],
      ["3~5회", "물결표"],
      ["수업 \u{1F389}", "이모지"],
    ];
    for (const [text, hit] of samples) {
      expect(plainWordsHits(text), text).toContain(hit);
    }
  });

  it("부모 화면 글 검사(AC-P8): 사실과 숫자로 쓴 글과 비슷한 낱말은 잡지 않는다", () => {
    for (const text of [
      "학습일 4일 · 끝낸 수업 9개",
      "대단원 3 · 최대 단원 수 5",
      "12-15 – 12-21",
      "진도·단계",
      "읽기 3단계 단원 2 · 최근 5회 78%",
    ]) {
      expect(plainWordsHits(text), text).toEqual([]);
    }
  });
});

describe("부모 화면의 글", () => {
  it("부모 화면 글 검사(AC-P8): 글 폴더의 모든 글에 쓰지 않는 말이 없다", () => {
    const files = filesUnder(TEXT_DIR);
    expect(files).toContain(`${TEXT_DIR}/door.ts`);
    expect(files.flatMap((path) => wordViolations(path, read(path)))).toEqual(
      [],
    );
  });

  it("부모 화면 글 검사(AC-P8): 부모 화면 파일에 한글이 박혀 있지 않다(글은 src/core/parent/text 에만)", () => {
    const files = SCREEN_DIRS.flatMap(filesUnder);
    expect(files).toEqual(
      expect.arrayContaining([
        "src/app/(parent)/parent/pin-form.tsx",
        "src/app/(parent)/parent/panels/today.tsx",
        "src/components/parent/card.tsx",
      ]),
    );
    expect(files.flatMap((path) => hangulViolations(path, read(path)))).toEqual(
      [],
    );
  });

  it("부모 화면 글 검사(AC-P8): 박힌 글과 쓰지 않는 말이 든 견본을 잡고 주석은 보지 않는다", () => {
    const sample = [
      "// 주석의 한글과 최고!",
      `export const A = () => <p title="제목">본문 {\`틀 \${1} 글\`}</p>;`,
    ].join("\n");
    expect(
      hangulViolations("src/app/(parent)/parent/panels/x.tsx", sample),
    ).toEqual(
      ["제목", "본문", "틀", "글"].map(
        (text) => `src/app/(parent)/parent/panels/x.tsx:2 ${text}`,
      ),
    );
    expect(
      wordViolations(
        `${TEXT_DIR}/x.ts`,
        `// 최고\nexport const T = { a: "이번 주 최고", b: (n: number) => \`\${n}일 연속!\` };`,
      ),
    ).toEqual([`${TEXT_DIR}/x.ts:2 최고`, `${TEXT_DIR}/x.ts:2 느낌표`]);
  });
});

describe("PIN 화면의 글", () => {
  const MAX_ATTEMPTS = TEST_SETTINGS["parent.pin_max_attempts"].value;
  const LOCK_MINUTES = TEST_SETTINGS["parent.lock_minutes"].value;
  const SESSION_MINUTES = TEST_SETTINGS["parent.session_minutes"].value;

  it("AC-12a PIN 화면의 안내는 남은 횟수 · 잠금 시간 · 풀리는 시각을 받은 값으로 쓴다", () => {
    const wrong = {
      reason: "wrong",
      remaining: MAX_ATTEMPTS - 1,
      lockMinutes: LOCK_MINUTES,
    } as const;
    expect(doorMessage(wrong, "PIN")).toBe(
      `PIN 불일치 · ${MAX_ATTEMPTS - 1}번 더 틀리면 ${LOCK_MINUTES}분 잠김`,
    );
    expect(doorMessage(wrong, DOOR_TEXT.recoveryCode)).toMatch(
      /^복구 코드 불일치/,
    );
    expect(doorMessage({ reason: "locked", until: "15:42" }, "PIN")).toBe(
      lockedMessage("15:42"),
    );
    expect(expiredMessage(SESSION_MINUTES)).toContain(`${SESSION_MINUTES}분`);
  });

  it("탭 이름은 일곱이고 학습 · 관리 두 묶음이다(C280)", () => {
    expect(Object.values(TAB_TEXT.tabs)).toEqual([
      "학습 현황",
      "분석",
      "진도·단계",
      "사용량",
      "기록",
      "설정",
      "가족",
    ]);
    expect(Object.values(TAB_TEXT.groups)).toEqual(["학습", "관리"]);
  });
});
