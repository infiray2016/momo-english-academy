// 가족이 걸린 표를 만지는 문장을 코드의 글에서 찾는다(다른 가족 spec 설계 4 '빠뜨린 곳이 드러나게 하는 방법 셋' 의 첫째). tests/unit/family-scope.test.ts 가 쓴다.
// 읽기 · 고치기 · 지우기는 가족 · 아이 · 수업 · 줄의 id 를 정해진 값으로 좁혀야 하고, 넣기는 가족을 적어야 한다. 알아볼 수 없는 꼴(표를 다른 이름으로
// 넘김, 나눠 쓴 질의, 다른 파일의 함수가 만든 조건)은 모두 위반으로 센다. 글로 쓴 SQL 도 본다.
import ts from "typescript";

/** 표마다 줄 하나나 한 집으로 좁히는 칸. codeLookup · ipHash 는 표에서 유일한 값이다. */
export const FAMILY_TABLES: Readonly<Record<string, readonly string[]>> = {
  profiles: ["id", "familyId"],
  parentAuth: ["id", "familyId", "ipHash"],
  parentAlerts: ["id", "familyId", "profileId"],
  aiCalls: ["id", "familyId", "profileId", "sessionId"],
  ttsCalls: ["id", "familyId", "profileId", "sessionId"],
  families: ["id", "codeLookup"],
  familyConsents: ["id", "familyId"],
};
/** 이어 읽는 다른 표에서 한 아이나 한 수업으로 좁히는 칸. */
const OTHER_KEYS = ["profileId", "sessionId"];
const OTHER_ID_TABLES = ["sessions", "attempts"];
/** 넣을 때 가족을 적지 않아도 되는 표(가족 줄 자체). */
const NO_FAMILY_COLUMN = ["families"];
const SQL_NAMES: Readonly<Record<string, string>> = {
  profiles: "profiles",
  parent_auth: "parentAuth",
  parent_alerts: "parentAlerts",
  ai_calls: "aiCalls",
  tts_calls: "ttsCalls",
  families: "families",
  family_consents: "familyConsents",
};
const SCHEMA_PATH = /(?:^|\/)db\/schema(?:\/|$)/;
const JOIN = /^(?:inner|left|right|full|cross)Join(?:Lateral)?$/;

export type Finding = {
  path: string;
  line: number;
  /** 문장을 품은 함수의 이름(없으면 '파일'). */
  within: string;
  /** read · update · delete · insert · move(가족을 바꿔 적음) · raw · unclear(표를 어떻게 쓰는지 알 수 없음). */
  kind: "read" | "update" | "delete" | "insert" | "move" | "raw" | "unclear";
  table: string;
};

/** 허용 목록의 열쇠. 줄 번호는 쉽게 바뀌므로 넣지 않는다. */
export const keyOf = ({ path, within, kind, table }: Finding): string =>
  `${path} ${within} ${kind} ${table}`;

const unwrap = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) ||
  ts.isAsExpression(node) ||
  ts.isNonNullExpression(node) ||
  ts.isSatisfiesExpression(node) ||
  ts.isAwaitExpression(node)
    ? unwrap(node.expression)
    : node;

const nameOf = (name: ts.Node | undefined): string | undefined =>
  name && (ts.isIdentifier(name) || ts.isStringLiteral(name))
    ? name.text
    : undefined;

/** 이 문장을 품은 가장 가까운 이름 있는 함수. */
function withinOf(node: ts.Node): string {
  for (let at: ts.Node | undefined = node; at; at = at.parent) {
    if ((ts.isFunctionDeclaration(at) || ts.isMethodDeclaration(at)) && at.name)
      return nameOf(at.name) ?? "?";
    if (
      (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) &&
      ts.isVariableDeclaration(at.parent)
    )
      return nameOf(at.parent.name) ?? "?";
    if (
      ts.isVariableDeclaration(at) &&
      ts.isSourceFile(at.parent.parent.parent)
    )
      return nameOf(at.name) ?? "?";
  }
  return "파일";
}

/**
 * 글에 가족 표의 이름이나 스키마를 통째로 가져오는 문장이 있는가. 둘 다 없으면 걸릴 것이 없어 코드를 풀지 않는다. 파일을 모두 풀면 단위 시험이 한꺼번에
 * 돌 때 몇 초가 걸린다.
 */
const MAY_TOUCH = new RegExp(
  [
    ...Object.keys(FAMILY_TABLES),
    ...Object.keys(SQL_NAMES),
    "\\* as \\w+ from [\"'][^\"']*db/schema",
    "import\\(\\s*[\"'][^\"']*db/schema",
  ].join("|"),
  "i",
);

export function familyFindings(path: string, text: string): Finding[] {
  if (!MAY_TOUCH.test(text)) return [];
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: Finding[] = [];
  const report = (node: ts.Node, kind: Finding["kind"], table: string) => {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    found.push({ path, line: line + 1, within: withinOf(node), kind, table });
  };

  // ── 이름 ──
  /** 이 파일에서 부르는 이름 → 스키마의 이름. 스키마의 표는 모두 넣는다(칸끼리 견주는 조건을 가리려고). */
  const tables = new Map<string, string>();
  /** `import * as schema` 의 이름. */
  const spaces = new Set<string>();
  /** 이 파일의 상수와 함수(조건을 따로 만든 것을 따라가려고). 같은 이름이 둘이면 따라가지 않는다. */
  const values = new Map<string, ts.Node | null>();
  const remember = (name: string | undefined, node: ts.Node | undefined) => {
    if (name && node) values.set(name, values.has(name) ? null : node);
  };
  const collect = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      SCHEMA_PATH.test(node.moduleSpecifier.text)
    ) {
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings))
        spaces.add(bindings.name.text);
      if (bindings && ts.isNamedImports(bindings))
        for (const { name, propertyName } of bindings.elements)
          tables.set(name.text, nameOf(propertyName) ?? name.text);
    }
    if (ts.isVariableDeclaration(node)) {
      // const { profiles } = await import("…/db/schema/…")
      const from = node.initializer && unwrap(node.initializer);
      const isSchema =
        from !== undefined &&
        ((ts.isCallExpression(from) &&
          from.expression.kind === ts.SyntaxKind.ImportKeyword &&
          from.arguments[0] !== undefined &&
          ts.isStringLiteral(from.arguments[0]) &&
          SCHEMA_PATH.test(from.arguments[0].text)) ||
          (ts.isIdentifier(from) && spaces.has(from.text)));
      if (isSchema && ts.isObjectBindingPattern(node.name))
        for (const { name, propertyName } of node.name.elements) {
          const local = nameOf(name);
          if (local) tables.set(local, nameOf(propertyName) ?? local);
        }
      else if (isSchema && ts.isIdentifier(node.name))
        spaces.add(node.name.text);
      else remember(nameOf(node.name), node.initializer);
    }
    if (ts.isFunctionDeclaration(node)) remember(nameOf(node.name), node);
    ts.forEachChild(node, collect);
  };
  collect(source);

  /** 표를 가리키는 식이면 스키마의 이름. */
  const tableOf = (raw: ts.Expression | undefined): string | undefined => {
    if (!raw) return undefined;
    const node = unwrap(raw);
    if (ts.isIdentifier(node))
      return (
        tables.get(node.text) ??
        // 가져온 곳을 모르는 이름도 가족이 걸린 표의 이름이면 표로 본다
        (node.text in FAMILY_TABLES && !values.has(node.text)
          ? node.text
          : undefined)
      );
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      spaces.has(node.expression.text)
    )
      return node.name.text;
    return undefined;
  };
  /** 칸을 가리키는 식이면 [표, 칸]. */
  const columnOf = (
    raw: ts.Expression | undefined,
  ): [string, string] | undefined => {
    if (!raw) return undefined;
    const node = unwrap(raw);
    if (!ts.isPropertyAccessExpression(node)) return undefined;
    const table = tableOf(node.expression);
    return table ? [table, node.name.text] : undefined;
  };
  const isKey = (raw: ts.Expression | undefined): boolean => {
    const column = columnOf(raw);
    if (!column) return false;
    const [table, name] = column;
    return table in FAMILY_TABLES
      ? (FAMILY_TABLES[table] ?? []).includes(name)
      : OTHER_KEYS.includes(name) ||
          (OTHER_ID_TABLES.includes(table) && name === "id");
  };

  // ── 조건 ──
  /** 부분 질의가 스스로 좁혀져 있는가. */
  const isNarrowQuery = (node: ts.Expression): boolean => {
    let at = unwrap(node);
    while (
      ts.isCallExpression(at) &&
      ts.isPropertyAccessExpression(at.expression)
    ) {
      if (at.expression.name.text === "where" && narrows(at.arguments[0]))
        return true;
      at = unwrap(at.expression.expression);
    }
    return false;
  };
  const hasFrom = (node: ts.Expression): boolean => {
    let at = unwrap(node);
    while (
      ts.isCallExpression(at) &&
      ts.isPropertyAccessExpression(at.expression)
    ) {
      if (at.expression.name.text === "from") return true;
      at = unwrap(at.expression.expression);
    }
    return false;
  };
  /** 견주는 값이 정해진 값인가. 다른 칸이면 두 표를 잇기만 한 것이다. */
  const isFixed = (raw: ts.Expression | undefined): boolean => {
    if (!raw || columnOf(raw)) return false;
    const node = unwrap(raw);
    if (node.kind === ts.SyntaxKind.UndefinedKeyword) return false;
    if (ts.isIdentifier(node)) {
      if (node.text === "undefined") return false;
      const made = values.get(node.text);
      if (made && ts.isExpression(made) && hasFrom(made))
        return isAwaited(made) || isNarrowQuery(made);
      return true;
    }
    return hasFrom(node) ? isNarrowQuery(node) : true;
  };
  /** 먼저 읽어 온 값인가(부분 질의가 아니다). 읽은 문장은 따로 본다. */
  const isAwaited = (node: ts.Expression): boolean =>
    ts.isAwaitExpression(node) ||
    (ts.isParenthesizedExpression(node) && isAwaited(node.expression));

  const seen = new Set<ts.Node>();
  function narrows(raw: ts.Node | undefined): boolean {
    if (!raw || !ts.isExpression(raw)) return false;
    const node = unwrap(raw);
    if (ts.isConditionalExpression(node))
      return narrows(node.whenTrue) && narrows(node.whenFalse);
    if (ts.isIdentifier(node)) return narrowsMade(values.get(node.text));
    if (ts.isTaggedTemplateExpression(node)) return narrowsSql(node.template);
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression))
      return false;
    const name = node.expression.text;
    const [left, right] = node.arguments;
    if (name === "and") return node.arguments.some(narrows);
    if (name === "or")
      return node.arguments.length > 0 && node.arguments.every(narrows);
    if (name === "eq")
      return (isKey(left) && isFixed(right)) || (isKey(right) && isFixed(left));
    if (name === "inArray") return isKey(left) && isFixed(right);
    return narrowsMade(values.get(name));
  }
  /** 이 파일에서 따로 만든 조건(상수나 함수). 돌려주는 값이 모두 좁혀야 한다. */
  function narrowsMade(made: ts.Node | null | undefined): boolean {
    if (!made || seen.has(made)) return false;
    seen.add(made);
    try {
      const fn = ts.isExpression(made) ? unwrap(made) : made;
      if (
        ts.isArrowFunction(fn) ||
        ts.isFunctionExpression(fn) ||
        ts.isFunctionDeclaration(fn)
      ) {
        if (!fn.body) return false;
        if (!ts.isBlock(fn.body)) return narrows(fn.body);
        const returned: (ts.Expression | undefined)[] = [];
        const walk = (node: ts.Node): void => {
          if (ts.isReturnStatement(node)) returned.push(node.expression);
          if (!ts.isFunctionLike(node)) ts.forEachChild(node, walk);
        };
        walk(fn.body);
        return returned.length > 0 && returned.every(narrows);
      }
      return narrows(made);
    } finally {
      seen.delete(made);
    }
  }
  /** `${칸} = ${값}` 이 든 SQL. or · not 이 들면 알 수 없으므로 받지 않는다. */
  function narrowsSql(template: ts.TemplateLiteral): boolean {
    if (ts.isNoSubstitutionTemplateLiteral(template)) return false;
    const texts = [
      template.head.text,
      ...template.templateSpans.map((span) => span.literal.text),
    ];
    if (texts.some((piece) => /\b(?:or|not)\b/i.test(piece))) return false;
    return template.templateSpans.some(
      (span, i) =>
        isKey(span.expression) &&
        /^\s*=\s*$/.test(texts[i + 1] ?? "") &&
        isFixed(template.templateSpans[i + 1]?.expression),
    );
  }

  // ── 문장 ──
  /** 이 부르기 뒤로 이어진 부르기들. */
  const after = (call: ts.CallExpression): ts.CallExpression[] => {
    const out: ts.CallExpression[] = [];
    let node: ts.Node = call;
    while (
      ts.isPropertyAccessExpression(node.parent) &&
      ts.isCallExpression(node.parent.parent) &&
      node.parent.parent.expression === node.parent
    ) {
      node = node.parent.parent;
      out.push(node as ts.CallExpression);
    }
    return out;
  };
  const methodOf = (call: ts.CallExpression): string | undefined =>
    ts.isPropertyAccessExpression(call.expression)
      ? call.expression.name.text
      : undefined;
  const isScoped = (call: ts.CallExpression): boolean =>
    after(call).some(
      (next) => methodOf(next) === "where" && narrows(next.arguments[0]),
    );
  /** 이어 읽는 조건이 그 표의 열쇠를 다른 표의 칸이나 값에 맞추는가. */
  const isLinked = (table: string, on: ts.Expression | undefined): boolean => {
    if (!on) return false;
    const node = unwrap(on);
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression))
      return false;
    if (node.expression.text === "and")
      return node.arguments.some((one) => isLinked(table, one));
    return (
      node.expression.text === "eq" &&
      node.arguments.some((one) => columnOf(one)?.[0] === table && isKey(one))
    );
  };

  /** 넣는 줄에 가족이 적혀 있는가. */
  const hasFamily = (raw: ts.Expression | undefined): boolean => {
    if (!raw) return false;
    const node = unwrap(raw);
    if (ts.isArrayLiteralExpression(node))
      return node.elements.length > 0 && node.elements.every(hasFamily);
    if (ts.isObjectLiteralExpression(node))
      return node.properties.some(
        (one) =>
          (ts.isShorthandPropertyAssignment(one) &&
            one.name.text === "familyId") ||
          (ts.isPropertyAssignment(one) &&
            nameOf(one.name) === "familyId" &&
            nameOf(unwrap(one.initializer)) !== "undefined"),
      );
    if (
      ts.isCallExpression(node) &&
      methodOf(node) === "map" &&
      node.arguments[0] &&
      (ts.isArrowFunction(node.arguments[0]) ||
        ts.isFunctionExpression(node.arguments[0])) &&
      !ts.isBlock(node.arguments[0].body)
    )
      return hasFamily(node.arguments[0].body);
    if (ts.isIdentifier(node)) {
      const made = values.get(node.text);
      return made !== null && made !== undefined && ts.isExpression(made)
        ? hasFamily(made)
        : false;
    }
    return false;
  };
  const setsFamily = (raw: ts.Expression | undefined): boolean =>
    raw !== undefined &&
    /\bfamilyId\b/.test(
      (() => {
        const node = unwrap(raw);
        const made = ts.isIdentifier(node) ? values.get(node.text) : undefined;
        return (made ?? node).getText(source);
      })(),
    );

  /** 문장으로 읽은 표의 자리(나머지 자리는 unclear 로 센다). */
  const known = new Set<ts.Node>();
  const visitCall = (call: ts.CallExpression): void => {
    const method = methodOf(call);
    const [first, second] = call.arguments;
    const table = tableOf(first);
    if (!method || !first || !table) return;
    const isFamily = table in FAMILY_TABLES;
    const isStatement =
      ["from", "update", "delete", "insert", "$count"].includes(method) ||
      JOIN.test(method);
    if (!isStatement) return;
    known.add(unwrap(first));
    if (!isFamily) return;
    const at = (call.expression as ts.PropertyAccessExpression).name;
    if (method === "$count") {
      if (!narrows(second)) report(at, "read", table);
    } else if (method === "from") {
      if (!isScoped(call)) report(at, "read", table);
    } else if (JOIN.test(method)) {
      if (!isLinked(table, second) || !isScoped(call))
        report(at, "read", table);
    } else if (method === "update") {
      if (!isScoped(call)) report(at, "update", table);
      const set = after(call).find((next) => methodOf(next) === "set");
      if (setsFamily(set?.arguments[0])) report(at, "move", table);
    } else if (method === "delete") {
      if (!isScoped(call)) report(at, "delete", table);
    } else if (!NO_FAMILY_COLUMN.includes(table)) {
      const put = after(call).find((next) => methodOf(next) === "values");
      if (!hasFamily(put?.arguments[0])) report(at, "insert", table);
    }
  };

  const TABLE_WORDS = Object.keys(SQL_NAMES).join("|");
  const RAW = new RegExp(
    `\\b(?:from|join|update|into|table|only)\\s+(?:"?public"?\\.)?"?(${TABLE_WORDS})"?(?![\\w"])`,
    "gi",
  );
  const visitText = (node: ts.TemplateLiteral | ts.StringLiteral): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      for (const [, name] of node.text.matchAll(RAW))
        report(node, "raw", SQL_NAMES[name?.toLowerCase() ?? ""] ?? "?");
      return;
    }
    const pieces = [
      node.head.text,
      ...node.templateSpans.map((span) => span.literal.text),
    ];
    for (const piece of pieces)
      for (const [, name] of piece.matchAll(RAW))
        report(node, "raw", SQL_NAMES[name?.toLowerCase() ?? ""] ?? "?");
    // `from ${profiles}` 처럼 표를 자리에 넣은 SQL
    for (const [i, span] of node.templateSpans.entries()) {
      const table = tableOf(span.expression);
      if (!table) continue;
      known.add(unwrap(span.expression));
      if (!(table in FAMILY_TABLES)) continue;
      // 한 줄로 좁힌 부분 질의: from ${표} where ${표.칸} = ${값}
      const column = columnOf(node.templateSpans[i + 1]?.expression);
      const isOneRow =
        /^\s*where\s*$/i.test(span.literal.text) &&
        column?.[0] === table &&
        isKey(node.templateSpans[i + 1]?.expression) &&
        /^\s*=\s*$/.test(node.templateSpans[i + 1]?.literal.text ?? "") &&
        isFixed(node.templateSpans[i + 2]?.expression);
      if (!isOneRow || !/\bfrom\s*$/i.test(pieces[i] ?? ""))
        report(node, "raw", table);
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCallExpression(node)) visitCall(node);
    if (ts.isTemplateLiteral(node) || ts.isStringLiteral(node)) visitText(node);
    // db.query.profiles.findFirst() 꼴
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text in FAMILY_TABLES &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "query"
    )
      report(node.name, "read", node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(source);

  // 표를 배열에 담거나 함수에 넘기거나 다른 이름을 붙이면 뒤의 문장을 알아볼 수 없다
  const rest = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) ||
      ts.isTypeNode(node) ||
      ts.isExportDeclaration(node)
    )
      return;
    if (ts.isExpression(node) && !known.has(node)) {
      const table = tableOf(node);
      const parent = node.parent;
      const isColumn =
        ts.isPropertyAccessExpression(parent) && parent.expression === node;
      const isName =
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isBindingElement(parent) && parent.initializer !== node) ||
        (ts.isVariableDeclaration(parent) && parent.name === node) ||
        ts.isParameter(parent);
      if (table && table in FAMILY_TABLES && !isColumn && !isName) {
        report(node, "unclear", table);
        return;
      }
    }
    ts.forEachChild(node, rest);
  };
  rest(source);
  return found;
}
