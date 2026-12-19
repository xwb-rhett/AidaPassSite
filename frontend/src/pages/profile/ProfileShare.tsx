import { useEffect, useState } from "react";
import { Check, Link2 } from "lucide-react";

export function ProfileShare({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const url = location.origin + "/u/" + encodeURIComponent(id);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <button
        className="ap-secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setManual(true);
          }
        }}
      >
        {copied ? <Check size={16} /> : <Link2 size={16} />}
        <span aria-live="polite">{copied ? "已复制" : "复制主页链接"}</span>
      </button>
      {manual && (
        <input
          className="pf-url"
          aria-label="公开主页链接"
          readOnly
          value={url}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </>
  );
}
