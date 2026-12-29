// 화면 자료를 줄이고 되돌리는 한 쌍. 책상마다 들어 있는 글 전체를 고정 자료(LiveFixed)의 id 로 바꾼다.
// 화면이 되돌리는 쪽을 쓰므로 contract 말고는 아무것도 가져오지 않는다.
import type {
  LiveDesk,
  LiveFixed,
  LiveView,
  SlimDesk,
  SlimView,
  Story,
  StoryRef,
} from "./contract";

type Slim = SlimDesk["story"];
/** 고정 자료에 글자까지 같은 글이 있으면 그 id 로. 선생님이 수업 중에 만든 글은 그대로 둔다. */
function slimmerOf({ stories }: LiveFixed): (story: Story | null) => Slim {
  const idOf = new Map(
    Object.entries(stories).map(([id, story]) => [JSON.stringify(story), id]),
  );
  return (story) => {
    if (story === null) return null;
    const storyId = idOf.get(JSON.stringify(story));
    return storyId === undefined ? story : { storyId };
  };
}
const isRef = (story: Story | StoryRef): story is StoryRef =>
  "storyId" in story;
const fullerOf =
  ({ stories }: LiveFixed) =>
  (story: Slim): Story | null => {
    if (story === null || !isRef(story)) return story;
    const own = stories[story.storyId];
    if (!own) throw new Error(`고정 자료에 없는 글: ${story.storyId}`);
    return own;
  };

/** 책상 하나의 글 두 자리(함께 보이는 글 · 활동의 글)를 바꾼다. */
function slimDesk(
  { stage, story, ...rest }: LiveDesk,
  slim: (story: Story | null) => Slim,
): SlimDesk {
  return {
    ...rest,
    stage:
      stage.kind === "write" ? stage : { ...stage, story: slim(stage.story) },
    story: slim(story),
  };
}
function fullDesk(
  { stage, story, ...rest }: SlimDesk,
  full: (story: Slim) => Story | null,
): LiveDesk {
  return {
    ...rest,
    stage:
      stage.kind === "write" ? stage : { ...stage, story: full(stage.story) },
    story: full(story),
  };
}

export function slimOf(view: LiveView, fixed: LiveFixed): SlimView {
  const { lesson: _, desk, trail, ...rest } = view;
  const slim = slimmerOf(fixed);
  return {
    ...rest,
    desk: desk && slimDesk(desk, slim),
    trail: trail.map((item) => ({ ...item, desk: slimDesk(item.desk, slim) })),
  };
}
export function fullOf(slim: SlimView, fixed: LiveFixed): LiveView {
  const { desk, trail, ...rest } = slim;
  const full = fullerOf(fixed);
  return {
    ...rest,
    lesson: fixed.lesson,
    desk: desk && fullDesk(desk, full),
    trail: trail.map((item) => ({ ...item, desk: fullDesk(item.desk, full) })),
  };
}
