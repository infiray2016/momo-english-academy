// 듣기 기록이 '어느 화면의 언제 것인지'를 적는 표지(13절 C378, 듣기 요약의 dt · at). 문서를 새로 불러올 때마다 새로 정하는 짧은 난수와 기기 시계뿐이라
// 아이 · 기기를 알아보는 값이 아니다. 기록에만 쓰고 듣기의 동작에는 쓰지 않는다.

export type ListenPage = {
  /** 이 문서의 표지(영어 소문자 · 숫자 여덟 자리). */
  tag: string;
  /** performance.now() 의 때를 기기 시계(1970년부터의 ms)로. */
  wall(at: number): number;
};

const TAG_DIGITS = 8;
const HEX = 16;
let tag: string | undefined;

/** 지금 문서의 표지. 화면을 옮겨 음성 접점을 새로 만들어도 같은 문서면 같다. */
export function listenPage(): ListenPage {
  tag ??= Math.floor(Math.random() * HEX ** TAG_DIGITS)
    .toString(HEX)
    .padStart(TAG_DIGITS, "0");
  return {
    tag,
    // 기기가 자는 동안 performance.now() 가 멈출 수 있어 문서를 연 때가 아니라 지금에서 거꾸로 잰다
    wall: (at) => Math.round(Date.now() - (performance.now() - at)),
  };
}
