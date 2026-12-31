// 부모 화면 첫 주소(정본 03 PIN 문단, 부모 화면 1차 spec 설계 1 · 2). 세션이 없으면 PIN 화면, 있으면 '학습 현황' 탭이다.
// 이 쪽이 PIN 화면이라 둘째 문장이 requireParent() 가 아니다(access-gate 시험의 허용 목록). 세션이 열린 때만 탭을 그린다.
import { redirect } from "next/navigation";
import { expiredMessage, lockedMessage } from "@/core/parent/text/door";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { canResetPin, readDoorView } from "@/server/parent/pin";
import { readParentSession } from "@/server/parent/session";
import { PinForm } from "./pin-form";
import { PinLinkGate } from "./pin-link";
import { FIRST_RUN_PATH, ParentTabView } from "./tabs";

export default async function ParentPage() {
  const { isHome } = await requireAccess();
  const session = await readParentSession();
  if (session === "no_pin") redirect(FIRST_RUN_PATH);
  if (session === "open")
    return (
      <PinLinkGate
        recovery={await canResetPin({ now: now() })}
        isGuest={!isHome}
      >
        <ParentTabView tab="home" />
      </PinLinkGate>
    );
  const door = await readDoorView({ now: now() });
  const notice = door.lockedUntil
    ? lockedMessage(door.lockedUntil)
    : session === "expired"
      ? expiredMessage(door.sessionMinutes)
      : "";
  return (
    <PinLinkGate recovery={door.recovery} isGuest={!isHome}>
      <PinForm recovery={door.recovery} isGuest={!isHome} notice={notice} />
    </PinLinkGate>
  );
}
