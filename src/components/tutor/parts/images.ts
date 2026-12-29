// 시제품이 묶을 때 만들어 넣던 모듈(virtual:images)의 자리. 그림을 글자로 싣는 대신 public 의 주소를 적는다.
/** 낱말 → 그림. 낱말의 그림은 옮기지 않아 비어 있다. */
export const words: Record<string, string> = {};
export const portraits: { mina: string } = {
  mina: "/teachers/mina.fdc5f7f2.webp",
};
/** 선생님의 표정 그림(public/teachers/mina-face 의 파일 이름 → 주소). */
export const faces: Record<string, string> = {
  "mina-explain-a": "/teachers/mina-face/mina-explain-a.webp",
  "mina-explain-b": "/teachers/mina-face/mina-explain-b.webp",
  "mina-glad": "/teachers/mina-face/mina-glad.webp",
  "mina-listen": "/teachers/mina-face/mina-listen.webp",
  "mina-point": "/teachers/mina-face/mina-point.webp",
  "mina-prepare": "/teachers/mina-face/mina-prepare.webp",
  "mina-reroute": "/teachers/mina-face/mina-reroute.webp",
  "mina-wait-blink": "/teachers/mina-face/mina-wait-blink.webp",
  "mina-wait": "/teachers/mina-face/mina-wait.webp",
  "mina-watch": "/teachers/mina-face/mina-watch.webp",
};
