import { useEffect, useRef, useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { Link, useSite } from "../../App";
import { exportProfile } from "../../shared/api/profile";
import { confirmAccount } from "../../shared/auth/session";
import { useArticleBookmarks } from "../../shared/auth/articleBookmarks";
import { useGearBookmarks } from "../gear/GearBookmark";
import { gearInventory } from "../gear/gearInventory";
import { listProfileDrafts } from "../write/useDrafts";

function download(data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download =
    "AidaPass-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function DataPanel({
  userId,
  count,
}: {
  userId: string;
  count: number;
}) {
  const { catalog } = useSite();
  const { items } = useArticleBookmarks();
  const { saved } = useGearBookmarks();
  const gear = gearInventory(catalog.gear).filter((g) => saved.has(g.id));
  const [drafts, setDrafts] = useState(() => listProfileDrafts(userId));
  const [include, select] = useState({
    profile: true,
    drafts: false,
    saved: false,
  });
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const refresh = () => setDrafts(listProfileDrafts(userId));
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [userId]);

  const rows = [
    [
      "profile",
      "个人资料和发布内容",
      "隐私设置和 " + count + " 篇公开内容的正文",
      "/profile",
    ],
    [
      "drafts",
      "本机草稿",
      drafts.length + " 篇草稿，仅保留最新版本",
      "/profile?tab=drafts",
    ],
    [
      "saved",
      "本机收藏",
      items.length + " 篇内容、" + gear.length + " 件装备",
      "/profile?tab=saved",
    ],
  ] as const;
  return (
    <form
      ref={form}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !Object.values(include).some(Boolean)) return;
        const source = event.currentTarget;
        setBusy(true);
        report("");
        setError("");
        try {
          // A local-only export still needs a live verified account.
          const profileData = include.profile ? await exportProfile(userId) : null;
          await confirmAccount(userId);
          if (form.current !== source) return;
          download({
            exportedAt: new Date().toISOString(),
            profile: profileData?.profile,
            articles: profileData?.articles,
            drafts: include.drafts
              ? drafts.map(
                  ({
                    section,
                    title,
                    body,
                    tag,
                    cover,
                    summary,
                    author,
                    updatedAt,
                  }) => ({
                    section,
                    title,
                    body,
                    tag,
                    cover,
                    summary,
                    author,
                    updatedAt,
                  }),
                )
              : undefined,
            bookmarks: include.saved
              ? {
                  articles: items.map(
                    ({ id, section, title, author, savedAt }) => ({
                      id,
                      section,
                      title,
                      author,
                      savedAt,
                    }),
                  ),
                  gear: gear.map(({ id, name, subtitle }) => ({
                    id,
                    name,
                    subtitle,
                  })),
                }
              : undefined,
          });
          report("已生成文件，请在浏览器下载列表查看。");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="ac-note">下载文件不含私密投稿、已撤回稿和回收站内容。</p>
      <div className="ac-list">
        {rows.map(([key, title, description, to]) => (
          <div className="ac-row" key={key}>
            <label className="ac-check">
              <input
                type="checkbox"
                aria-label={title}
                checked={include[key]}
                disabled={busy}
                onChange={(e) => {
                  select({ ...include, [key]: e.target.checked });
                  report("");
                  setError("");
                }}
              />
              <span>
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
            </label>
            <Link to={to} className="ac-link">
              查看<span className="sr-only">{title}</span>
              <ChevronRight size={16} />
            </Link>
          </div>
        ))}
      </div>
      <div className="ac-download">
        <button
          className="ap-primary"
          disabled={busy || !Object.values(include).some(Boolean)}
        >
          <Download size={17} />
          {busy ? "正在准备…" : "下载所选数据"}
        </button>
        <p className="ac-note">
          JSON 格式，文章配图仅保留链接。文件可能包含私密内容，请妥善保管。
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="ac-result" role="status">
        {message}
      </p>
    </form>
  );
}
