import { useRef, useState, type RefObject } from "react";
import { buildEditorFragment, serializeEditor } from "./editorDom";
import { useUploadReader } from "../../shared/components/UploadImage";

type Position = { path: number[]; offset: number };
type Frame = { body: string; position?: Position };

function locationAt(root: HTMLElement): Position | undefined {
  const sel = window.getSelection();
  let node = sel?.focusNode;
  if (!node || !sel || !root.contains(node)) return;
  const path: number[] = [];
  while (node !== root && node.parentNode) {
    path.unshift(
      Array.prototype.indexOf.call(node.parentNode.childNodes, node),
    );
    node = node.parentNode;
  }
  return { path, offset: sel.focusOffset };
}
function moveBack(root: HTMLElement, position?: Position) {
  let node: Node = root;
  for (const index of position?.path ?? [])
    node = node.childNodes[index] ?? node;
  const range = document.createRange();
  const limit =
    node.nodeType === Node.TEXT_NODE
      ? (node.textContent?.length ?? 0)
      : node.childNodes.length;
  range.setStart(node, Math.min(position?.offset ?? limit, limit));
  range.collapse(true);
  root.focus({ preventScroll: true });
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  const rect = range.getBoundingClientRect();
  if (rect.height && (rect.top < 145 || rect.bottom > innerHeight - 90)) {
    (node instanceof Element ? node : node.parentElement)?.scrollIntoView({
      block: "center",
    });
  }
}

export function refreshPlaceholder(root: HTMLElement) {
  root.dataset.empty =
    !root.textContent?.trim() && !root.querySelector("[data-img],hr,pre")
      ? "true"
      : "false";
}
export function useBodyHistory(
  ref: RefObject<HTMLDivElement | null>,
  onReplace: () => void,
  preserveSource = false,
) {
  const rendered = useRef<string | null>(null);
  const [body, setBody] = useState("");
  const read = useUploadReader();
  const frames = useRef<Frame[]>([{ body: "" }]),
    cursor = useRef(0);
  const last = useRef({ time: 0, kind: "" });
  function display(frame: Frame, focus: boolean) {
    onReplace();
    const root = ref.current;
    if (root) {
      root.replaceChildren(
        buildEditorFragment(frame.body, root.ownerDocument, read),
      );
      if (!root.childNodes.length) {
        const p = document.createElement("p");
        p.append(document.createElement("br"));
        root.append(p);
      }
      refreshPlaceholder(root);
      // An untouched imported Markdown document may serialize differently.
      // Focus changes and the settings panel must not rewrite its source.
      rendered.current = preserveSource ? serializeEditor(root) : null;
      if (focus) moveBack(root, frame.position);
    }
    setBody(frame.body);
    last.current = { time: 0, kind: "" };
  }
  function reset(value: string) {
    frames.current = [{ body: value }];
    cursor.current = 0;
    display(frames.current[0], false);
  }
  function sync(kind = "command") {
    const root = ref.current;
    if (!root) return frames.current[cursor.current].body;
    refreshPlaceholder(root);
    const value = serializeEditor(root);
    const prev = frames.current[cursor.current];
    if (value === rendered.current) return prev.body;
    rendered.current = null;
    if (prev.body === value) return value;
    const frame = { body: value, position: locationAt(root) };
    const time = performance.now();
    const merge =
      kind !== "command" &&
      kind === last.current.kind &&
      (time - last.current.time < 620 || kind.startsWith("resize-")) &&
      cursor.current > 0;
    const stack = frames.current;
    stack.splice(cursor.current + (merge ? 0 : 1));
    stack.push(frame);
    if (stack.length > 100) stack.shift();
    cursor.current = stack.length - 1;
    last.current = { time, kind };
    setBody(value);
    return value;
  }
  function travel(by: number) {
    const index = cursor.current + by,
      frame = frames.current[index];
    if (!frame) return;
    cursor.current = index;
    display(frame, true);
  }
  return {
    body,
    reset,
    sync,
    undo: () => travel(-1),
    redo: () => travel(1),
    canUndo: cursor.current > 0,
    canRedo: cursor.current < frames.current.length - 1,
  };
}
