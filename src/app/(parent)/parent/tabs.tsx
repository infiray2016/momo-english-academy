// 부모 화면의 탭 목록 · 조각 배치 · 탭 틀(부모 화면 1차 spec 설계 2, 13절 C280). 탭을 더하거나 조각을 옮길 때는 PARENT_TABS 만 고친다.
// 조각은 ParentContext 하나를 받아 그 안에서 자료를 읽고 그림을 돌려주는 함수다. 컴포넌트로 쓰지 않고 바로 부른다. DB 연결이 든 문맥을
// 속성으로 넘기면 개발 서버가 속성을 브라우저로 보내기 때문이다. 조각 하나가 실패하면 그 자리에만 안내를 두고 다른 조각은 그대로 보인다.
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { type ReactNode, Suspense } from "react";
import { FOCUS_RING, SmallButton } from "@/components/board/board";
import { ScreenChildProvider } from "@/components/child/screen-child";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { DOOR_TEXT, TAB_TEXT, TROUBLE_TEXT } from "@/core/parent/text/door";
import { cn } from "@/lib/utils";
import { closeParentDoor } from "@/server/actions/parent-door";
import {
  logPanelFailure,
  type ParentContext,
  readParentContext,
  screenChildOf,
} from "@/server/parent/context";
import { runEntryWork } from "@/server/parent/entry";
import { childRow } from "./child-row";
import { AlertsPanel } from "./panels/alerts";
import { ChildPanel } from "./panels/child";
import { ConditionsPanel } from "./panels/conditions";
import { DevicesPanel } from "./panels/devices";
import { FamiliesPanel } from "./panels/families";
import { FamilyNoticePanel } from "./panels/family-notice";
import { FamilySelfPanel } from "./panels/family-self";
import { GoalsPanel } from "./panels/goals";
import { GrowthPanel } from "./panels/growth";
import { LevelChangePanel } from "./panels/level-change";
import { LevelGuidePanel } from "./panels/level-guide";
import { LevelHistoryPanel } from "./panels/level-history";
import { MistakesPanel } from "./panels/mistakes";
import { NeedPanel } from "./panels/need";
import { PinPanel } from "./panels/pin";
import { PositionPanel } from "./panels/position";
import { ProgressCellsPanel } from "./panels/progress-cells";
import { ReadingPanel } from "./panels/reading";
import { RecentPanel } from "./panels/recent";
import { SkillsPanel } from "./panels/skills";
import { TalksPanel } from "./panels/talks";
import { TeacherPanel } from "./panels/teacher";
import { TodayPanel } from "./panels/today";
import { TopicPanel } from "./panels/topic";
import { UsageAiPanel } from "./panels/usage-ai";
import { UsageLearningPanel } from "./panels/usage-learning";
import { UsageStoragePanel } from "./panels/usage-storage";
import { VoicePanel } from "./panels/voice";
import { WeekPanel } from "./panels/week";
import { WeeklyFullPanel } from "./panels/weekly-full";
import { WeeklySummaryPanel } from "./panels/weekly-summary";
import { TabBadge } from "./tab-badge";

export const FIRST_RUN_PATH = "/first-run";

export type ParentPanel = (ctx: ParentContext) => Promise<ReactNode>;
export type ParentTabId = keyof typeof TAB_TEXT.tabs;
export type ParentTabGroup = keyof typeof TAB_TEXT.groups;
export type ParentTab = {
  id: ParentTabId;
  group: ParentTabGroup;
  href: string;
  /** 아직 만들지 않은 탭. 빈 화면으로 가지 않게 이름을 보이지 않는다. 조각을 채우는 묶음이 이 줄을 지운다. */
  unbuilt?: true;
  /** 요청자의 집에만 이름을 보이는 탭(13절 C366). 여는 것은 쪽 파일이 requireHomeFamily() 로 막는다. */
  homeOnly?: true;
  /** 탭 이름 옆 수. */
  badge?: ParentPanel;
  /** 위에서부터 보이는 차례. */
  panels: readonly (readonly [id: string, panel: ParentPanel])[];
};

const TAB_GROUPS: readonly ParentTabGroup[] = ["study", "manage"];

export const PARENT_TABS: readonly ParentTab[] = [
  {
    id: "home",
    group: "study",
    href: "/parent",
    panels: [
      ["family-notice", FamilyNoticePanel],
      ["need", NeedPanel],
      ["today", TodayPanel],
      ["week", WeekPanel],
      ["progress-cells", ProgressCellsPanel],
      ["weekly-summary", WeeklySummaryPanel],
      ["topic", TopicPanel],
    ],
  },
  {
    id: "analysis",
    group: "study",
    href: "/parent/analysis",
    unbuilt: true,
    panels: [
      ["weekly-full", WeeklyFullPanel],
      ["skills", SkillsPanel],
      ["mistakes", MistakesPanel],
      ["growth", GrowthPanel],
      ["goals", GoalsPanel],
    ],
  },
  {
    id: "progress",
    group: "study",
    href: "/parent/progress",
    panels: [
      ["position", PositionPanel],
      ["conditions", ConditionsPanel],
      ["level-change", LevelChangePanel],
      ["level-history", LevelHistoryPanel],
      ["level-guide", LevelGuidePanel],
    ],
  },
  {
    id: "usage",
    group: "manage",
    href: "/parent/usage",
    panels: [
      ["usage-learning", UsageLearningPanel],
      ["usage-ai", UsageAiPanel],
      ["usage-storage", UsageStoragePanel],
    ],
  },
  {
    id: "records",
    group: "manage",
    href: "/parent/records",
    badge: TabBadge,
    panels: [
      ["recent", RecentPanel],
      ["talks", TalksPanel],
      ["alerts", AlertsPanel],
    ],
  },
  {
    id: "settings",
    group: "manage",
    href: "/parent/settings",
    panels: [
      ["teacher", TeacherPanel],
      ["voice", VoicePanel],
      ["reading", ReadingPanel],
      ["child", ChildPanel],
      ["pin", PinPanel],
      ["family-self", FamilySelfPanel],
      ["devices", DevicesPanel],
    ],
  },
  {
    id: "family",
    group: "manage",
    href: "/parent/family",
    homeOnly: true,
    panels: [["families", FamiliesPanel]],
  },
];

/** 조각 하나를 그린다. 실패하면 이름과 코드만 로그에 남기고 fallback 을 둔다. */
export async function renderPanel(
  id: string,
  panel: ParentPanel,
  ctx: ParentContext,
  fallback: Awaited<ReactNode>,
): Promise<Awaited<ReactNode>> {
  try {
    return await panel(ctx);
  } catch (error) {
    // Next 의 이동 · 401 신호는 실패가 아니다
    unstable_rethrow(error);
    logPanelFailure(id, error);
    return fallback;
  }
}

function PanelTrouble({ id }: { id: string }) {
  return (
    <p
      data-panel-trouble={id}
      className="rounded-board border-(length:--paper-edge) border-ink bg-paper p-5"
    >
      {TROUBLE_TEXT.panel}
    </p>
  );
}

function tabNav(current: ParentTabId, ctx: ParentContext): ReactNode {
  return (
    <nav aria-label={TAB_TEXT.nav} className="flex flex-wrap gap-x-8 gap-y-4">
      {TAB_GROUPS.map((group) => (
        <div key={group} className="flex flex-col gap-2">
          <p
            id={`parent-tabs-${group}`}
            className="text-sm font-bold text-ink-soft"
          >
            {TAB_TEXT.groups[group]}
          </p>
          <ul
            aria-labelledby={`parent-tabs-${group}`}
            className="flex flex-wrap gap-2"
          >
            {PARENT_TABS.filter(
              (tab) =>
                tab.group === group &&
                !tab.unbuilt &&
                (!tab.homeOnly || ctx.familyId === HOME_FAMILY_ID),
            ).map((tab) => (
              <li key={tab.id}>
                <Link
                  href={tab.href}
                  aria-current={tab.id === current ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-md border-2 border-ink px-4 text-lg",
                    FOCUS_RING,
                    tab.id === current ? "bg-ink text-paper" : "bg-paper",
                  )}
                >
                  {TAB_TEXT.tabs[tab.id]}
                  {tab.badge ? (
                    <Suspense fallback={null}>
                      {renderPanel(`${tab.id}-badge`, tab.badge, ctx, null)}
                    </Suspense>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** 탭 하나의 화면. 부르는 쪽(쪽 파일)이 접근 쿠키와 PIN 세션을 먼저 확인한다. */
export async function ParentTabView({ tab }: { tab: ParentTabId }) {
  const ctx = await readParentContext();
  if (!ctx) redirect(FIRST_RUN_PATH);
  after(() => runEntryWork("parent", { familyId: ctx.familyId }));
  const { panels } = PARENT_TABS.find(({ id }) => id === tab) ?? { panels: [] };
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">
          {DOOR_TEXT.screen}
        </h1>
        <form action={closeParentDoor}>
          <SmallButton type="submit">{DOOR_TEXT.toChild}</SmallButton>
        </form>
      </header>
      {childRow(ctx)}
      {tabNav(tab, ctx)}
      {/* 보는 아이가 바뀌면 칸을 새로 만든다. 고르던 단계나 적던 이름이 다른 아이의 칸에 남지 않는다 */}
      <ScreenChildProvider key={ctx.profileId} value={screenChildOf(ctx)}>
        <div data-parent-tab={tab} className="flex flex-col gap-6">
          {panels.map(([id, panel]) => (
            <Suspense key={id} fallback={null}>
              {renderPanel(id, panel, ctx, <PanelTrouble id={id} />)}
            </Suspense>
          ))}
        </div>
      </ScreenChildProvider>
    </>
  );
}
