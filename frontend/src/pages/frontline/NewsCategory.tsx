import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown } from "lucide-react";
import "./newsCategory.css";

type Props = {
  tags: string[];
  value: string;
  onChange: (tag: string) => void;
};

export function NewsCategory({ tags, value, onChange }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = menu.current;
    const button = trigger.current;
    if (!open || !panel || !button) return;
    function place() {
      if (!panel || !button) return;
      const { top, bottom } = button.getBoundingClientRect();
      const header = document.querySelector(".site-header");
      const above = top - (header?.getBoundingClientRect().bottom ?? 0);
      const below = window.innerHeight - bottom;
      const flip = below < panel.scrollHeight + 18 && above > below;
      panel.toggleAttribute("data-above", flip);
      panel.style.maxHeight = Math.max(64, (flip ? above : below) - 16) + "px";
    }
    place();
    const selected = panel.querySelector<HTMLButtonElement>(
      '[aria-selected="true"]',
    );
    selected?.focus({ preventScroll: true });
    if (selected)
      panel.scrollTop =
        selected.offsetTop - (panel.clientHeight - selected.offsetHeight) / 2;

    function closeOutside(event: Event) {
      const target = event.target as Node;
      if (
        !trigger.current?.contains(target) &&
        !menu.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (open && (event.key === "Escape" || event.key === "Tab")) {
      if (event.key === "Escape") event.preventDefault();
      dismiss();
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!menu.current) return setOpen(true);
    const items = Array.from(menu.current.querySelectorAll("button"));
    const index = items.indexOf(event.target as HTMLButtonElement);
    const next = {
      Home: 0,
      End: items.length - 1,
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index + items.length - 1) % items.length,
    };
    items[next[event.key]].focus();
  }

  return (
    <div className="news-category" onKeyDown={navigate}>
      <button
        type="button"
        ref={trigger}
        className="news-category-trigger"
        aria-label={"资讯分类，" + (value || "全部")}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {value || "全部"}
        <ChevronDown size={16} strokeWidth={2.3} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="news-category-menu"
          id={id}
          ref={menu}
          role="listbox"
          aria-label="资讯分类"
        >
          {["", ...tags].map((tag) => (
            <button
              key={tag}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={tag === value}
              onClick={() => {
                dismiss();
                onChange(tag);
              }}
            >
              {tag || "全部"}
              {tag === value && (
                <Check size={17} strokeWidth={2.2} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
