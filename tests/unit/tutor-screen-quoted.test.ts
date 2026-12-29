// 따옴표로 시작하는 낱말을 묶어 그려도, '듣기'가 읽는 글자는 처음 글과 같다.
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { plainOf, quotedKo } from "@/components/tutor/quoted";

const KO =
  "궁금하면 '질문하기'를 누르고, '계속해요'를 누르면 문제를 낼게요. don't 는 '하지 않다'예요.";
const draw = (ko: string) =>
  renderToStaticMarkup(createElement(Fragment, null, quotedKo(ko)));

it("따옴표로 시작하는 낱말만 한 덩이로 묶는다", () => {
  const html = draw(KO).replaceAll("&#x27;", "'");
  expect(html.match(/<span class="quoted">.*?<\/span>/g)).toEqual([
    `<span class="quoted">'질문하기'를</span>`,
    `<span class="quoted">'계속해요'를</span>`,
    `<span class="quoted">'하지</span>`,
  ]);
  expect(html.replace(/<[^>]+>/g, "")).toBe(KO);
});
it("맨 앞의 따옴표도 묶고, 따옴표가 없으면 글 그대로다", () => {
  expect(draw("'집'이에요.")).toContain("<span");
  expect(draw("집이에요.")).toBe("집이에요.");
});
it("그린 꼴에서 꺼낸 글자는 처음 글과 같다", () => {
  for (const ko of [KO, "'집'이에요.", "집이에요."])
    expect(plainOf(quotedKo(ko))).toBe(ko);
  expect(plainOf(KO)).toBe(KO);
});
