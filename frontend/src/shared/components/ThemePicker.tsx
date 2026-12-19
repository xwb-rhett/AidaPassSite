import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";

const modes = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "system", label: "跟随系统", icon: Monitor },
] as const;

type ThemeMode = (typeof modes)[number]["value"];

declare global {
  interface Window {
    aidaTheme: {
      subscribe: (notify: () => void) => () => void;
      set: (mode: ThemeMode) => void;
    };
  }
}

export function ThemePicker() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const mode = useSyncExternalStore(
    window.aidaTheme.subscribe,
    () => document.documentElement.dataset.themeMode,
  );
  const label = modes.find((item) => item.value === mode)?.label;

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function dismiss() {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={container}
      className="theme-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") dismiss();
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="theme-toggle"
        aria-label={`切换外观，当前为${label}`}
        title={`外观 · ${label}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Sun size={19} aria-hidden />
        <Moon size={19} aria-hidden />
      </button>
      {open && (
        <div className="theme-options" role="group" aria-label="外观">
          {modes.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => {
                window.aidaTheme.set(value);
                dismiss();
              }}
            >
              <Icon size={17} aria-hidden />
              {label}
              {mode === value && <Check size={16} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
