import { describe, expect, it } from "vitest";
import { edgesOf } from "@/components/tutor/talk-edges";

describe("말풍선의 잘린 쪽", () => {
  const at = (scrollTop: number, scrollHeight: number) =>
    edgesOf({ scrollTop, scrollHeight, clientHeight: 330 });
  it("말이 자리에 다 들어가면 어느 쪽도 아니다", () => {
    expect(at(0, 330)).toEqual({ above: false, below: false });
    // 위아래의 빈 자리만 밀린 것은 글이 가려진 것이 아니다
    expect(at(20, 350)).toEqual({ above: false, below: false });
  });
  it("말이 길면 안 보이는 말이 있는 쪽을 안다", () => {
    expect(at(0, 900)).toEqual({ above: false, below: true });
    expect(at(200, 900)).toEqual({ above: true, below: true });
    expect(at(570, 900)).toEqual({ above: true, below: false });
  });
});
