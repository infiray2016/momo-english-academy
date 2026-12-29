// 낮은 휴대폰에서 문제 종이의 무엇을 밀지 정하는 셈. 실제 자리와 겹침은 그림으로 본다.
import { describe, expect, it } from "vitest";
import { fitOf } from "@/components/tutor/paper-fit";

/** 휴대폰에서 잰 값: 글의 제목 34, 문장 한 줄 57, 그 위아래의 빈 자리 10. */
const seven = { title: 34, line: 57, gap: 10, isOnly: false };
const one = { title: 0, line: 112, gap: 10, isOnly: true };

describe("문제 종이에서 미는 곳", () => {
  it("제목과 첫 문장이 다 보이면 다른 크기처럼 글만 민다", () => {
    expect(fitOf({ ...seven, room: 147 })).toBe("roomy");
    expect(fitOf({ ...seven, room: 400 })).toBe("roomy");
  });
  it("조금 모자라면 제목과 빈 자리를 접고 글만 민다", () => {
    expect(fitOf({ ...seven, room: 146 })).toBe("tight");
    expect(fitOf({ ...seven, room: 85 })).toBe("tight");
  });
  it("문장 하나가 보일 자리도 없으면 종이의 속을 한 번에 민다", () => {
    expect(fitOf({ ...seven, room: 84 })).toBe("whole");
    // 물음과 보기가 종이보다 높으면 남는 자리가 0 보다 작다
    expect(fitOf({ ...seven, room: -60 })).toBe("whole");
  });
  it("긴 글에서는 자리가 모자라도 글만 민다. 물음과 보기가 글의 끝까지 밀려나지 않는다", () => {
    const long = { ...seven, isLong: true };
    expect(fitOf({ ...long, room: 147 })).toBe("roomy");
    expect(fitOf({ ...long, room: 84 })).toBe("tight");
    expect(fitOf({ ...long, room: -60 })).toBe("tight");
  });
  it("문장이 하나뿐이면 그 문장이 다 보여야 하고, 접을 제목이 없다", () => {
    expect(fitOf({ ...one, room: 134 })).toBe("roomy");
    expect(fitOf({ ...one, room: 133 })).toBe("whole");
  });
});
