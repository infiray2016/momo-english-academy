// next/headers 자리에 두는 가짜 쿠키 통. 읽고 쓴 것을 남기고, 요청 밖(closed)이면 Next 처럼 던진다. 서버 모듈을 가져오지 않는다 — vi.mock 의
// 재료가 서버 모듈을 거쳐 next/headers 를 다시 기다리면 시험이 멈춘다.

export type CookieSet = { name: string; value: string; options: unknown };
export const jar = {
  values: new Map<string, string>(),
  /** 읽은 이름(차례대로). */
  read: [] as string[],
  written: [] as CookieSet[],
  /** 응답 뒤 · 요청 밖(cookies() 가 던진다). */
  closed: false,
};

/** next/headers 자리에 두는 가짜. */
export const fakeHeaders = {
  cookies: async () => {
    if (jar.closed) throw new Error("요청 밖에서 쿠키를 읽었다");
    return {
      get: (name: string) => {
        jar.read.push(name);
        const value = jar.values.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string, options: unknown) => {
        jar.values.set(name, value);
        jar.written.push({ name, value, options });
      },
      delete: ({ name }: { name: string }) => jar.values.delete(name),
    };
  },
  headers: async () => new Headers({ origin: "https://academy.example" }),
};
