// 실제 화면 조각을 esbuild 로 묶어 브라우저에서 바로 여는 쪽(pages/<쪽>/index.html + bundle.js)을 만든다.
// 조각이 기대는 무거운 조각(말풍선 · 판 · 공용 꼴)은 stubs/ 의 대역으로 바꾸고, 나머지 '@/…' 는 저장소의 src/ 에서 그대로 가져온다.
// 바꿔 끼우기(swaps): 조각 하나를 다른 파일(예: git show 로 뽑은 옛 판)로 바꿔 묶는다. 작업 트리의 src/ 는 건드리지 않는다.
import { existsSync, realpathSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));
const STUBS = join(HERE, "stubs");

/** 쪽 목록: 진입 조각 · 쪽 HTML · 대역 조각('@/…' 경로 → stubs/ 안의 파일). 새 쪽은 여기에 한 줄을 더한다. */
export const PAGES = {
  "talk-log": {
    dir: join(HERE, "pages", "talk-log"),
    stubs: {
      "@/components/conversation/child-turn": "child-turn.tsx",
      "@/components/conversation/tori": "tori.ts",
      "@/components/activities/common": "common.ts",
      "@/components/board/board": "board.ts",
      // 기록 칸이 닿는 조각(ko-help-bubble · sound-retry · mic-blocked)이 음성 층 · next/link 를 가져온다(b5-fix2 — 없으면 묶기 · 쪽에서 멈춤)
      "client-only": "empty.ts",
      "next/link": "next-link.tsx",
      "next/image": "next-image.tsx",
    },
  },
  // 수업 화면의 배치(S5 fix 7): 실제 조각(아이 화면 한 장 · 위 띠 · 선생님 창 · 기록 칸 · 말풍선 · 아이 차례 · 정리)과 앱의 실제 스타일(Tailwind)
  "talk-lesson": {
    dir: join(HERE, "pages", "talk-lesson"),
    tailwind: true,
    stubs: {
      "next/image": "next-image.tsx",
      "next/link": "next-link.tsx",
      "client-only": "empty.ts",
      "@/server/actions/conversation": "server-conversation.ts",
    },
  },
  // 이야기 방식 화면(회화 대화 구조 R 묶음 W): 실제 수업 틀(talk-frame)과 실제 스타일 — 서버 액션 · 턴 요청 · 음성만 쪽 안의 가짜
  "talk-chat": {
    dir: join(HERE, "pages", "talk-chat"),
    tailwind: true,
    stubs: {
      "next/image": "next-image.tsx",
      "next/link": "next-link.tsx",
      "next/navigation": "next-navigation.ts",
      "client-only": "empty.ts",
      "@/server/actions/conversation": "chat-actions.ts",
      "@/server/actions/session": "chat-actions.ts",
      "@/server/actions/teacher": "chat-actions.ts",
    },
  },
  // 문장 틀 쓰기의 여섯 자리(쓰기 4단계, 장면 write-guided-flow): 실제 세션 틀과 정규 시드 — 서버 액션 · 음성만 쪽 안의 가짜
  "write-guided": {
    dir: join(HERE, "pages", "write-guided"),
    tailwind: true,
    stubs: {
      "next/image": "next-image.tsx",
      "next/link": "next-link.tsx",
      "next/navigation": "next-navigation.ts",
      "client-only": "empty.ts",
      "@/server/actions/session": "write-actions.ts",
      "@/server/actions/speaking": "write-actions.ts",
      "@/server/actions/writing": "write-actions.ts",
      "@/server/actions/teacher": "write-actions.ts",
    },
  },
  // 말하기 · 쓰기 세션의 마이크 보호(13절 C292, 장면 session-mic-*): 실제 세션 틀 · 음성 사슬과 정규 시드 — 서버 액션 · 음성만 쪽 안의 가짜
  "session-mic": {
    dir: join(HERE, "pages", "session-mic"),
    tailwind: true,
    stubs: {
      "next/image": "next-image.tsx",
      "next/link": "next-link.tsx",
      "next/navigation": "next-navigation.ts",
      "client-only": "empty.ts",
      "@/server/actions/session": "write-actions.ts",
      "@/server/actions/speaking": "write-actions.ts",
      "@/server/actions/writing": "write-actions.ts",
      "@/server/actions/teacher": "write-actions.ts",
    },
  },
  // iPad 범위 안 음성 사슬(iPad Google 음성 묶음 아, 장면 ios-voice-wake): 실제 음성 접점 · 감싸개 · 층 · 문서 단위 객체와 진짜 Web Audio — 회화 틀은 없다
  "ios-voice": {
    dir: join(HERE, "pages", "ios-voice"),
    stubs: { "client-only": "empty.ts" },
  },
};
// 자리 재현 화면(회화 대화 구조 R G (나), 장면 chat-spots): talk-chat 쪽과 같은 대역 표를 함께 가리킨다(둘이 갈라지지 않게)
PAGES["talk-chat-spots"] = {
  dir: join(HERE, "pages", "talk-chat-spots"),
  tailwind: true,
  stubs: PAGES["talk-chat"].stubs,
};

/** 워크트리의 node_modules 에서 @tailwindcss/node · @tailwindcss/oxide 를 찾는다(@tailwindcss/turbopack 이 가진 것 — 새 의존을 더하지 않는다). */
function loadTailwind() {
  const at = join(ROOT, "node_modules", "@tailwindcss", "turbopack");
  if (!existsSync(at))
    throw new Error(
      "워크트리의 node_modules 에 @tailwindcss/turbopack 이 없어요",
    );
  const req = createRequire(realpathSync(join(at, "package.json")));
  return { node: req("@tailwindcss/node"), oxide: req("@tailwindcss/oxide") };
}

/**
 * 앱의 실제 스타일(src/app/globals.css)을 src/ 와 쪽 폴더의 클래스로 묶는다. 글꼴은 next/font 가 만든 것이라 globals.css 에 없다 — 마지막 빌드
 * (.next/static)의 @font-face · 글꼴 변수를 가져오고, 없으면 대체 글꼴로 둔다(돌려준 글이 그 사실을 알린다).
 */
async function buildTailwind(pageDir, outDir) {
  const { node, oxide } = loadTailwind();
  const appDir = join(ROOT, "src", "app");
  const css = await readFile(join(appDir, "globals.css"), "utf8");
  const compiler = await node.compile(css, {
    base: appDir,
    onDependency() {},
  });
  const scanner = new oxide.Scanner({
    sources: [
      { base: join(ROOT, "src"), pattern: "**/*", negated: false },
      { base: pageDir, pattern: "**/*", negated: false },
    ],
  });
  await writeFile(join(outDir, "app.css"), compiler.build(scanner.scan()));
  const chunks = join(ROOT, ".next", "static", "chunks");
  // 글꼴 선언(@font-face)과 글꼴 변수(--font-jua …)의 정의는 next/font 가 만든 css 조각에 있고, 앱 css 조각에는 그 변수를 쓰는 줄만 있다.
  // 변수 이름이 든 첫 조각에서 뽑고 멈추면(조각 이름의 차례는 빌드마다 다르다) 선언 없이 대체 글꼴로 그리면서도 글꼴을 썼다고 알리게 된다
  // (화면 검토 des-talk-c I-1). 모든 조각에서 모으고, 선언과 변수가 둘 다 있을 때만 글꼴을 썼다고 알린다
  const faces = [];
  const vars = [];
  if (existsSync(chunks)) {
    const media = pathToFileURL(join(ROOT, ".next", "static", "media")).href;
    for (const f of (await readdir(chunks)).sort()) {
      if (!f.endsWith(".css")) continue;
      const text = await readFile(join(chunks, f), "utf8");
      for (const r of text.match(/@font-face\{[^}]*\}/g) ?? [])
        faces.push(r.replaceAll("url(../media/", `url(${media}/`));
      for (const r of text.match(/\{--font-(?:jua|gowun|fredoka):[^}]*\}/g) ??
        [])
        vars.push(`:root${r}`);
    }
  }
  const fonts =
    faces.length > 0 && vars.length > 0
      ? `${faces.join("\n")}\n${vars.join("\n")}\n`
      : "";
  await writeFile(join(outDir, "fonts.css"), fonts);
  return fonts
    ? "글꼴: 마지막 빌드(.next/static)의 Jua · Gowun Dodum · Fredoka"
    : "글꼴: 빌드한 글꼴이 없어 대체 글꼴(글줄 너비가 실제와 다를 수 있음)";
}

/** 워크트리의 node_modules 에서 esbuild 를 찾는다(직접 의존이 아니면 tsx · vite 가 가진 것). 새 의존을 더하지 않는다. */
function loadEsbuild() {
  const rootRequire = createRequire(join(ROOT, "package.json"));
  for (const via of [null, "tsx", "vite"]) {
    try {
      const req = via
        ? createRequire(rootRequire.resolve(`${via}/package.json`))
        : rootRequire;
      return req("esbuild");
    } catch {
      // 다음 길로
    }
  }
  throw new Error("워크트리의 node_modules 에서 esbuild 를 찾지 못했어요");
}

/**
 * 쪽 하나를 outDir 에 묶는다.
 * @param {string} name PAGES 의 이름
 * @param {{ outDir: string, swaps?: Array<{ from: string, to: string }> }} options
 *   swaps 의 from 은 저장소 안의 조각 경로(절대 경로), to 는 그 자리에 묶을 파일(절대 경로)
 * @returns {Promise<string>} 묶은 쪽의 index.html 경로
 */
export async function buildPage(name, { outDir, swaps = [] }) {
  const page = PAGES[name];
  if (!page) throw new Error(`없는 쪽이에요: ${name}`);
  const esbuild = loadEsbuild();
  const swapOf = new Map(swaps.map((s) => [s.from, s.to]));
  const originOf = new Map(swaps.map((s) => [s.to, s.from]));
  const used = new Set();
  const pick = (r) => {
    const to = swapOf.get(r.path);
    if (to) {
      used.add(r.path);
      return { path: to };
    }
    return {
      path: r.path,
      external: r.external,
      namespace: r.namespace,
      sideEffects: r.sideEffects,
    };
  };
  const dir = join(outDir, name);
  await mkdir(dir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(page.dir, "entry.tsx")],
    bundle: true,
    outfile: join(dir, "bundle.js"),
    format: "iife",
    platform: "browser",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    nodePaths: [join(ROOT, "node_modules")],
    plugins: [
      {
        name: "browser-check-alias",
        setup(build) {
          // '@/…' 밖의 꾸러미(next/image · next/link · client-only)도 대역 표에 있으면 바꾼다
          build.onResolve({ filter: /^(next\/|client-only$)/ }, (args) => {
            const stub = page.stubs[args.path];
            return stub ? { path: join(STUBS, stub) } : undefined;
          });
          build.onResolve({ filter: /^@\// }, async (args) => {
            const stub = page.stubs[args.path];
            if (stub) return { path: join(STUBS, stub) };
            const r = await build.resolve(`./${args.path.slice(2)}`, {
              resolveDir: join(ROOT, "src"),
              kind: args.kind,
              pluginData: { plain: true },
            });
            if (r.errors.length > 0) return { errors: r.errors };
            return pick(r);
          });
          if (swaps.length === 0) return;
          // 바꿔 끼운 파일의 상대 경로는 원래 자리를 기준으로 풀고, src 안의 상대 경로가 바꿀 조각을 가리키면 바꿔 끼운다
          build.onResolve({ filter: /^\.\.?\// }, async (args) => {
            if (args.pluginData?.plain) return undefined;
            const origin = originOf.get(args.importer);
            const r = await build.resolve(args.path, {
              resolveDir: origin ? dirname(origin) : args.resolveDir,
              kind: args.kind,
              pluginData: { plain: true },
            });
            if (r.errors.length > 0) return { errors: r.errors };
            return pick(r);
          });
        },
      },
    ],
    logLevel: "warning",
  });
  const unused = swaps.filter((s) => !used.has(s.from));
  if (unused.length > 0) {
    throw new Error(
      `바꿔 끼울 조각을 묶음에서 만나지 못했어요(쪽 ${name}): ${unused.map((s) => s.from).join(", ")}`,
    );
  }
  await copyFile(join(page.dir, "index.html"), join(dir, "index.html"));
  if (page.tailwind)
    console.log(`쪽 ${name} · ${await buildTailwind(page.dir, dir)}`);
  return join(dir, "index.html");
}

/** '조각 경로=파일 경로' 꼴을 절대 경로 둘로 푼다. 조각 경로는 저장소 뿌리, 파일 경로는 명령을 친 자리 기준이다. */
export function parseSwap(text, cwd) {
  const at = text.indexOf("=");
  if (at <= 0 || at === text.length - 1) {
    throw new Error(
      `--swap 은 '조각 경로=파일 경로' 꼴이에요(예: src/components/conversation/talk-log.tsx=/tmp/old/talk-log.tsx): ${text}`,
    );
  }
  const real = (p) => {
    if (!existsSync(p)) throw new Error(`--swap 의 파일이 없어요: ${p}`);
    return realpathSync(p);
  };
  return {
    from: real(resolve(ROOT, text.slice(0, at))),
    to: real(resolve(cwd, text.slice(at + 1))),
  };
}
