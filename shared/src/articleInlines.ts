/** Shared by the contentEditable renderer, the article renderer and plain-text extraction.
 * Only a small set of Markdown tokens become elements. Raw HTML stays literal text. */
export type Inline =
  | string
  | { tag: "strong" | "em"; children: Inline[] }
  | { tag: "a"; href: string; children: Inline[] }
  | { tag: "code"; text: string }
  | { tag: "br" };

export function safeArticleHref(value: string): string | null {
  const href = value.trim();
  if (!href || /[\u0000-\u0020\u007f\\]/.test(href)) return null;
  if (/^\/(?!\/)|^#[^#]/.test(href)) return href;
  if (/^(?:https?:\/\/|mailto:)/i.test(href)) {
    try {
      const u = new URL(href);
      if (
        !u.username &&
        !u.password &&
        (u.protocol !== "mailto:" || u.pathname.includes("@"))
      )
        return href;
    } catch {
      return null;
    }
  }
  return null;
}

type Run = { marker: string; children: Inline[] };

export function inlineNodes(input: string, links = true): Inline[] {
  const stack: Run[] = [{ marker: "", children: [] }];
  const current = () => stack[stack.length - 1];
  function push(part: Inline) {
    if (part !== "") current().children.push(part);
  }
  // The delimiter stack also handles adjacent bold/italic ranges like ***x***.
  const tokens =
    /\\([\\`*_[\]#>!.+\-])|`+|\*+|_+|\n|\[((?:[^\][\\\n]|\\.)*)\]\(((?:[^\s()]|\([^\s()]*\))+)\)/g;
  let cursor = 0;
  let token: RegExpExecArray | null;
  while ((token = tokens.exec(input))) {
    push(input.slice(cursor, token.index));
    cursor = tokens.lastIndex;
    const raw = token[0];
    if (token[1]) push(token[1]);
    else if (raw === "\n") push({ tag: "br" });
    else if (raw[0] === "`") {
      const end = input.indexOf(raw, cursor);
      if (end === -1) {
        push(raw);
        continue;
      }
      let text = input.slice(cursor, end);
      if (text.startsWith(" ") && text.endsWith(" ") && text.trim())
        text = text.slice(1, -1);
      push({ tag: "code", text });
      tokens.lastIndex = cursor = end + raw.length;
    } else if (raw[0] === "[") {
      const href = links && safeArticleHref(token[3]);
      if (href && input[token.index - 1] !== "!")
        push({
          tag: "a",
          href,
          children: inlineNodes(token[2] || href, false),
        });
      else push(raw);
    } else {
      const prev = input[token.index - 1] ?? "";
      const next = input[cursor] ?? "";
      if (raw[0] === "_" && /[\w]/.test(prev) && /[\w]/.test(next)) {
        push(raw);
        continue;
      }
      let n = raw.length;
      while (n > 0) {
        const mark = current().marker;
        if (
          mark &&
          mark[0] === raw[0] &&
          mark.length <= n &&
          !(mark.length === 1 && n === 2) &&
          prev &&
          !/\s/.test(prev)
        ) {
          const { children } = stack.pop()!;
          push({ tag: mark.length === 2 ? "strong" : "em", children });
          n -= mark.length;
        } else if (next && !/\s/.test(next) && stack.length < 7 && n <= 3) {
          const marker = raw[0].repeat(Math.min(2, n));
          stack.push({ marker, children: [] });
          n -= marker.length;
        } else {
          push(raw[0].repeat(n));
          break;
        }
      }
    }
  }
  push(input.slice(cursor));
  while (stack.length > 1) {
    const { marker, children } = stack.pop()!;
    push(marker);
    for (const child of children) push(child);
  }
  return current().children;
}

export function plainInline(nodes: Inline[]): string {
  return nodes
    .map((part) =>
      typeof part === "string"
        ? part
        : part.tag === "code"
          ? part.text
          : part.tag === "br"
            ? "\n"
            : plainInline(part.children),
    )
    .join("");
}

export function codeFence(code: string, minimum: number) {
  let count = minimum;
  for (const run of code.matchAll(/`+/g))
    count = Math.max(count, run[0].length + 1);
  return "`".repeat(count);
}

export function languageId(language: string) {
  return /^[a-zA-Z0-9_+#.-]{1,32}$/.test(language)
    ? language.toLowerCase()
    : "";
}

const keywords = new Set(
  "as async await break case catch class const continue def do elif else enum export extends false finally for from function if import in instanceof let new not null of or pass print raise return self static switch this throw true try type typeof undefined var void while with yield and interface public private package select join insert into values where order by group limit on update set distinct".split(
    " ",
  ),
);

/** Tiny, non-executing lexer. It never writes innerHTML or loads external grammar files. */
export function codeParts(text: string, lang: string) {
  if (lang === "text") return [{ kind: "", text }];
  const tokens: { kind: string; text: string }[] = [];
  const hashComments =
    /^(py|python|bash|sh|zsh|shell|ruby|yaml|yml|toml)$/.test(lang);
  const pattern =
    /(?:\/\/|#|--)[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\\n])*`|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*/g;
  let last = 0;
  for (const token of text.matchAll(pattern)) {
    const raw = token[0];
    let kind = "";
    if (
      raw.startsWith("//") ||
      (hashComments && raw[0] === "#") ||
      (lang === "sql" && raw.startsWith("--"))
    )
      kind = "comment";
    else if (/^["'`]/.test(raw)) kind = "string";
    else if (/^\d/.test(raw)) kind = "number";
    else if (keywords.has(raw.toLowerCase())) kind = "keyword";
    if (!kind) continue;
    if (token.index > last)
      tokens.push({ kind: "", text: text.slice(last, token.index) });
    tokens.push({ kind, text: raw });
    last = token.index + raw.length;
  }
  if (last < text.length) tokens.push({ kind: "", text: text.slice(last) });
  return tokens;
}
