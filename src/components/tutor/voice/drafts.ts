// 아직 보내지 않은 글(쓰기 종이 · '선생님께 쓰기' 칸)과 만들던 문장(카드의 자리) · 고르기만 한 답을 브라우저 저장소에 둔다. 서버로는 보내지 않는다.
// 저장소를 쓸 수 없으면 조용히 건너뛴다. 저장소는 밖에서 받으므로 시험에서는 가짜를 넣는다.

import type { LiveParent, LiveView } from "@/core/tutor/reading/contract";
import { deskIdIn, type Edit, NO_EDIT, papersOf, sortedEdits } from "../papers";
import type { Paper } from "../parts/player";
import { piecesOf, splitTail } from "../parts/text";

/** 한 활동에 넣던 것. */
type Saved = {
  /** 어느 책상의 것인가(deskId 로 시작한다, papers.ts 의 deskKeyOf). */
  deskKey: string | null;
  /** 쓰기 종이의 글. */
  write: string | null;
  /** 만들던 문장: 칸마다 놓인 카드의 번호. */
  build: (number | null)[] | null;
  /** 고르기만 하고 내지 않은 답. 앞 판이 저장한 값에는 없다. */
  picked?: string | null;
};
export type Kept = Saved & {
  lessonId: string;
  /** 덮여서 앱이 지키는 활동에 넣던 것. 앞 판이 저장한 값에는 없다. */
  aside?: Saved[];
  /** '선생님께 쓰기' 칸의 글과, 그 칸이 열려 있었는가. */
  talk: string;
  isTalkOpen: boolean;
  /** 그 글이 질문 예시 카드에서 온 것이면 그 카드의 글. 앞 판이 저장한 값에는 없다. */
  talkCard?: string | null;
};
/** 화면이 들고 있는 쓰던 것. */
export type Unsent = {
  edit: Edit;
  /** 덮여서 앱이 지키는 활동에 넣던 것. 그 활동이 돌아오면 edit 이 된다. */
  aside: Edit[];
  talkText: string;
  isTalkOpen: boolean;
  /** 칸에 마지막으로 채운 질문 예시 카드의 글(LiveAct 의 cardKo). 카드를 쓰지 않았거나 칸을 모두 비웠으면 null. */
  talkCard: string | null;
};
export const NO_UNSENT: Unsent = {
  edit: NO_EDIT,
  aside: [],
  talkText: "",
  isTalkOpen: false,
  talkCard: null,
};

const isOpen = ({ phase }: LiveView) =>
  phase === "child" || phase === "teacher" || phase === "stalled";

const savedOf = ({ key: deskKey, draft }: Edit): Saved => ({
  deskKey,
  write: draft.text ?? null,
  build: draft.slots ?? null,
  picked: draft.picked ?? null,
});
const hasAny = ({ write, build, picked }: Saved) =>
  write !== null || build !== null || picked !== null;

/** 저장할 것. 쓰던 것이 없거나 수업이 열려 있지 않으면 null(저장한 것을 지운다). */
export function keptOf(
  view: LiveView,
  { edit, aside: asideEdits, talkText, isTalkOpen, talkCard }: Unsent,
): Kept | null {
  if (view.lessonId === null || !isOpen(view)) return null;
  const saved = savedOf(edit);
  const aside = asideEdits.map(savedOf).filter(hasAny);
  if (!hasAny(saved) && aside.length === 0 && !talkText) return null;
  const { lessonId } = view;
  return {
    ...saved,
    lessonId,
    aside,
    talk: talkText,
    isTalkOpen,
    ...(talkCard !== null && { talkCard }),
  };
}

/** 저장해 둔 것 가운데 지금 화면에 다시 넣을 것. 서버가 이미 받은 글은 다시 넣지 않는다. */
export function restoredOf(view: LiveView, kept: Kept | null): Unsent {
  if (!kept || kept.lessonId !== view.lessonId || !isOpen(view))
    return NO_UNSENT;
  const talk = kept.talk.trim();
  const last = view.trail.at(-1);
  // 응답 없이 닫힌 말은 고쳐서 다시 보낼 수 있게 칸에 넣어 둔 것이라 남긴다
  const got = view.pending ?? (last?.noReply === null ? last : null);
  const isTaken =
    got?.given.kind === "talk" && !got.given.isOffer && got.given.text === talk;
  const talkText = isTaken ? "" : kept.talk;
  const edits = [kept, ...(kept.aside ?? [])].map((s) => editOf(view, s));
  return {
    ...sortedEdits(view, edits),
    talkText,
    isTalkOpen: view.phase === "child" && kept.isTalkOpen && talkText !== "",
    talkCard: talkText.trim() ? (kept.talkCard ?? null) : null,
  };
}
/** 그 종이에서 고를 수 있는 답인가. */
function canPick({ stage, story }: Paper, picked: string): boolean {
  if (stage.kind === "choose")
    return stage.choose?.options.includes(picked) ?? false;
  if (stage.kind === "find")
    return story?.sentences.some((s) => s.id === picked) ?? false;
  if (stage.kind !== "compare" || !stage.compare?.answerWord) return false;
  const { leftEn, rightEn } = stage.compare;
  return [leftEn, rightEn].some((en) =>
    piecesOf(en, []).some((piece) => splitTail(piece.text)[0] === picked),
  );
}
/** 저장해 둔 것이 그 활동의 가장 나중 종이에 맞으면 넣던 것으로 되돌린다. */
function editOf(view: LiveView, saved: Saved): Edit {
  const { deskKey, write, build, picked = null } = saved;
  const id = deskIdIn(deskKey);
  const paper = papersOf(view).list.findLast((p) => p.id === id);
  if (!paper) return NO_EDIT;
  const { stage, draft } = paper;
  if (stage.kind === "write" && write !== null && write.trim() !== draft.text)
    return { ...NO_EDIT, key: deskKey, draft: { text: write } };
  if (picked !== null && picked !== draft.picked && canPick(paper, picked))
    return { ...NO_EDIT, key: deskKey, draft: { picked } };
  if (stage.kind !== "build" || !stage.build || !build) return NO_EDIT;
  const { tiles } = stage.build;
  const cards = build.filter((t) => t !== null);
  const isFit =
    build.length === draft.slots.length &&
    new Set(cards).size === cards.length &&
    cards.every((t) => t in tiles);
  const isSame = build.every((t, i) => t === draft.slots[i]);
  return isFit && !isSame
    ? { ...NO_EDIT, key: deskKey, draft: { slots: build } }
    : NO_EDIT;
}

const NAME = "momo-live1-unsent";
export type KeepStore = {
  read: () => Kept | null;
  /** 앞에 쓴 것과 같으면 다시 쓰지 않는다(다른 탭이 쓴 것을 덮지 않게). null 이면 지운다. */
  write: (kept: Kept | null) => void;
};
type Storage = Pick<
  globalThis.Storage,
  "getItem" | "setItem" | "removeItem"
> | null;

const isText = (value: unknown) => value === null || typeof value === "string";
const isSlots = (value: unknown) =>
  value === null ||
  (Array.isArray(value) &&
    value.every((t) => t === null || Number.isInteger(t)));
function isSaved(value: unknown): value is Saved {
  if (typeof value !== "object" || value === null) return false;
  const saved = value as Record<keyof Saved, unknown>;
  const { deskKey, write, build, picked = null } = saved;
  return isText(deskKey) && isText(write) && isSlots(build) && isText(picked);
}
function isKept(value: unknown): value is Kept {
  if (!isSaved(value)) return false;
  const kept = value as Record<keyof Kept, unknown>;
  const { aside = [], talkCard = null } = kept;
  return (
    typeof kept.lessonId === "string" &&
    Array.isArray(aside) &&
    aside.every(isSaved) &&
    typeof kept.talk === "string" &&
    typeof kept.isTalkOpen === "boolean" &&
    isText(talkCard)
  );
}

/** 저장소로 하는 일. 막힌 저장소(사생활 보호 창 등)에서는 아무 일도 하지 않는다. */
const quietlyOn =
  (open: () => Storage) =>
  <T>(work: (storage: NonNullable<Storage>) => T): T | null => {
    try {
      const storage = open();
      return storage && work(storage);
    } catch {
      return null;
    }
  };
export function keepStoreOf(open: () => Storage): KeepStore {
  let last: string | null = null;
  const quietly = quietlyOn(open);
  return {
    read: () =>
      quietly((storage) => {
        last = storage.getItem(NAME);
        const value: unknown = JSON.parse(last ?? "null");
        return isKept(value) ? value : null;
      }),
    write: (kept) => {
      const text = kept && JSON.stringify(kept);
      if (text === last) return;
      quietly((storage) => {
        if (text === null) storage.removeItem(NAME);
        else storage.setItem(NAME, text);
        last = text;
      });
    },
  };
}

// ── 부모님이 정하는 것(13절 C333) ──
// 시제품에서는 DB 에 쓰지 않고 이 브라우저에만 기억한다. 수업을 시작할 때 서버로 함께 간다.

export const CHECK_BASES = [
  3, 5, 7,
] as const satisfies LiveParent["checkBase"][];
export const DEFAULT_PARENT: LiveParent = { checkBase: 3, allowMore: true };
const PARENT_NAME = "momo-live1-parent";
export type ParentStore = {
  /** 읽지 못했거나 꼴이 어긋났으면 기본값. */
  read: () => LiveParent;
  write: (parent: LiveParent) => void;
};
function isParent(value: unknown): value is LiveParent {
  if (typeof value !== "object" || value === null) return false;
  const { checkBase, allowMore } = value as Record<keyof LiveParent, unknown>;
  return (
    CHECK_BASES.some((base) => base === checkBase) &&
    typeof allowMore === "boolean"
  );
}
export function parentStoreOf(open: () => Storage): ParentStore {
  const quietly = quietlyOn(open);
  return {
    read: () =>
      quietly((storage) => {
        const value: unknown = JSON.parse(
          storage.getItem(PARENT_NAME) ?? "null",
        );
        return isParent(value)
          ? { checkBase: value.checkBase, allowMore: value.allowMore }
          : null;
      }) ?? DEFAULT_PARENT,
    write: (parent) => {
      quietly((storage) =>
        storage.setItem(PARENT_NAME, JSON.stringify(parent)),
      );
    },
  };
}
