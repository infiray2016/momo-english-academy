// 수업 화면이 붙기 전에 소리를 깨우는 자리(spec 물음 6 'iPad 의 첫 소리'). Web Audio 는 누름을 처리하는 안에서 깨워야 소리가 난다.
// 수업 목록의 카드가 부르고, 같은 문서 안에서 수업 화면으로 바뀌면 재생기가 그대로 이어진다. 수업 화면 안의 누름은 watchPage(voice-page.ts)가 맡는다.
import { player, sleepUnheld } from "./voice-page";

let startedAt: number | null = null;
/**
 * 수업을 여는 누름을 처리하는 안에서, 첫 await 보다 앞에 부른다. 소리 출력을 깨우고, 여는 인사를 스스로 읽어도 된다고 적는다.
 * 이것을 부르지 않고 연 수업(새로 고침)에서는 여는 인사를 글로만 보인다. 여러 번 불러도 되고, 던지지 않는다.
 */
export function wakeTutorVoice(): void {
  startedAt = performance.now();
  player.stop();
  player.wake();
}
/** 수업 화면이 붙기 전에 떠났다(코드를 받는 동안 '홈'을 눌렀다). 목록의 누름이 깨운 소리 출력을 재운다. */
export const sleepTutorVoice = sleepUnheld;
/** 수업을 여는 누름의 때. 한 번만 준다. 이 쪽에서 누르지 않았으면(새로 고침) null. */
export function takeStart(): number | null {
  const at = startedAt;
  startedAt = null;
  return at;
}
