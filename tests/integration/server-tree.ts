// 쪽 하나가 화면에 보내는 글을 모두 모은다. 서버 컴포넌트는 불러 그 답을 따라가고, 클라이언트 컴포넌트는 넘기는 값(props)을 모은다. HTML 로 그리면
// 클라이언트에 넘겼지만 화면에 보이지 않는 값이 빠지므로 그리지 않고 나무를 걷는다.
import { isValidElement } from "react";

/** 화면 밖(훅을 쓸 수 없는 곳)에서 불린 클라이언트 컴포넌트가 던지는 오류. */
const HOOK_ERROR =
  /reading 'use\w*'|Invalid hook call|only works in a? ?Client Component/i;

export async function treeText(root: unknown): Promise<string> {
  const texts: string[] = [];
  const seen = new WeakSet<object>();

  async function call(type: unknown, props: unknown): Promise<void> {
    if (typeof type !== "function") return;
    let made: unknown;
    try {
      made = await (type as (props: unknown) => unknown)(props);
    } catch (error) {
      if (error instanceof Error && HOOK_ERROR.test(error.message)) return;
      throw error;
    }
    await walk(made);
  }

  async function walk(value: unknown): Promise<void> {
    if (typeof value === "string" || typeof value === "number") {
      texts.push(String(value));
      return;
    }
    if (value === null || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (isValidElement(value)) {
      await walk(value.props);
      await call(value.type, value.props);
    } else if (value instanceof Promise) await walk(await value);
    else if (value instanceof Date) texts.push(value.toISOString());
    else if (
      value instanceof Map ||
      value instanceof Set ||
      Array.isArray(value)
    )
      for (const one of value as Iterable<unknown>) await walk(one);
    else
      for (const [name, one] of Object.entries(value)) {
        texts.push(name);
        await walk(one);
      }
  }

  await walk(root);
  return texts.join("\n");
}
