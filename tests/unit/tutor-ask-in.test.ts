// 물음의 말(askIn)에 따라 갈리는 안내문(읽기 수업을 앱으로 물음 8, AC-R15).
import { describe, expect, it } from "vitest";
import type { PackJson } from "@/core/tutor/reading/material";
import { inPack } from "@/core/tutor/reading/pack";
import { materialsTextNow } from "@/core/tutor/reading/source";
import {
  askChooseEn,
  askChooseKo,
  askNoteEn,
  askRuleEn,
  askRuleKo,
  askStoryEn,
  askStoryKo,
  longTextAskEn,
} from "@/server/tutor/prompts/slots";
import {
  areaOf,
  seedSource,
  sourceFor,
  systemFor,
} from "../fixtures/tutor/engine/seed-lesson";
import KO_JSON from "../fixtures/tutor/reading/4/1-1.json";

const koContent = KO_JSON as unknown as PackJson;
const koSource = sourceFor(koContent);
const enSource = seedSource("six-story");
/** 영어로 물으라는 글. */
const EN_ONLY = [askRuleEn, askNoteEn, longTextAskEn].map((t) => t.trim());

describe("우리말로 묻는 수업", () => {
  const sent = `${systemFor(koSource)}\n${koSource.startText}`;
  const shelf = inPack(koSource.lesson, () =>
    materialsTextNow(koSource.lesson.shelf),
  );

  it("안내문과 시작 글에 영어로 물으라는 문장이 없고, 우리말로 묻는 글이 있다", () => {
    expect(koContent.askIn).toBe("ko");
    for (const text of EN_ONLY) expect(sent).not.toContain(text);
    for (const text of [askRuleKo, askChooseKo, askStoryKo])
      expect(sent).toContain(text);
    expect(sent).not.toMatch(
      /보기도 영어로|영어 물음|물음과 보기는 영어|물음은 영어로/,
    );
  });
  it("영어로 묻는 수업에는 그 문장들이 있고, 우리말로 묻는 글이 없다", () => {
    const own = `${systemFor(enSource)}\n${enSource.startText}`;
    for (const text of [...EN_ONLY, askChooseEn, askStoryEn])
      expect(own).toContain(text);
    for (const text of [askRuleKo, askChooseKo, askStoryKo])
      expect(own).not.toContain(text);
  });
  it("재료의 물음이 우리말 칸에 들고, 물음의 뜻을 따로 적은 줄이 없다", () => {
    const { lesson } = koSource;
    expect(lesson.asksInEn).toBe(false);
    for (const { stage } of [...lesson.materials, ...lesson.shelf]) {
      if (stage.kind === "choose") {
        expect(stage.choose?.stemEn ?? null).toBeNull();
        expect(stage.choose?.stemKo).toMatch(/[가-힣]/);
      }
      if (stage.kind === "find")
        expect(stage.find?.questionKo).toMatch(/[가-힣]/);
    }
    expect(koSource.startText + shelf).not.toContain('"askKo"');
    expect(enSource.startText).toContain('"askKo"');
  });
  it("답이 보였는지 볼 우리말은 보기에서 만들지 않는다", () => {
    expect(Object.keys(koSource.lesson.shownCues)).toEqual([]);
    expect(Object.keys(enSource.lesson.shownCues).length).toBeGreaterThan(0);
  });
  it("그 단계의 CEFR 과 문장 길이와 아는 낱말이 들어간다", () => {
    const area = areaOf(koContent);
    const system = systemFor(koSource);
    expect(system).toContain(
      `- 단계: ${koContent.level}단계(CEFR ${area.cefr})`,
    );
    expect(system).toContain(
      `영어 한 문장은 ${area.sentenceMaxWords}낱말을 넘지 않는다`,
    );
    expect(system).toContain(area.knownWords.slice(0, 20).join(", "));
  });
});
