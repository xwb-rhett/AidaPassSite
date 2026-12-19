import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { MessageCircleOff } from "lucide-react";
import { useSite } from "../../App";
import { api, ApiError } from "../../shared/api/api";
import { memberApi } from "../../shared/api/profile";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { AuthorLink } from "../../shared/components/AuthorLink";
import type { PublishedArticle } from "@aidapass/shared/types";
import "./articleComments.css";

type Comment = ComponentProps<typeof AuthorLink>["item"] & {
  id: string;
  profileId: string;
  createdAt: string;
  body: string;
};
type Thread = {
  items: Comment[];
  total: number;
  next: string | null;
  enabled: boolean;
};

export function ArticleComments({
  article,
  viewerId,
}: {
  article: PublishedArticle;
  viewerId?: string;
}) {
  const { ready, user, articleRole } = useCloudUser();
  const readOnly =
    articleRole === "agent-writer" || articleRole === "agent-reviewer";
  const { notice } = useSite();
  const [thread, setThread] = useState<Thread>();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  const [createdBy, setCreatedBy] = useState<string>();
  const viewer = viewerId || createdBy;
  const request = useRef(0);
  const path = `/articles/${encodeURIComponent(article.id)}/comments` as const;

  const load = useCallback(
    async (before?: string) => {
      const seq = ++request.current;
      setLoading(true);
      setError("");
      try {
        const page = await api<Thread>(
          path + (before ? "?before=" + encodeURIComponent(before) : ""),
        );
        if (seq !== request.current) return;
        setThread((last) =>
          before && last
            ? { ...page, items: last.items.concat(page.items) }
            : page,
        );
      } catch (e) {
        if (seq === request.current) {
          if (e instanceof ApiError && e.status === 404) setThread(undefined);
          setError((e as Error).message);
        }
      } finally {
        if (seq === request.current) setLoading(false);
      }
    },
    [path],
  );
  useEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [load, article.commentsEnabled]);

  async function submit() {
    if (!user || readOnly || sending || !text.trim() || !thread?.enabled)
      return;
    setSending(true);
    setError("");
    try {
      const result = await memberApi<{ profileId: string }>(user.id, path, {
        method: "POST",
        body: JSON.stringify({ body: text.trim() }),
      });
      setCreatedBy(result.profileId);
      setText("");
      setConfirm("");
      await load();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404))
        await load();
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function remove(id: string) {
    if (!user || readOnly || sending || confirm !== id) return;
    setSending(true);
    setError("");
    try {
      await memberApi(user.id, `${path}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        body: "{}",
      });
      if (thread?.next === id) await load();
      else
        setThread(
          (current) =>
            current && {
              ...current,
              items: current.items.filter((row) => row.id !== id),
              total: Math.max(0, current.total - 1),
            },
        );
      setConfirm("");
      notice("评论已删除");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) await load();
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  const closed = thread && !thread.enabled;
  return (
    <section className="reader-comments" aria-labelledby="comments-title">
      <h2 id="comments-title">
        评论 {thread && <span aria-live="polite">{thread.total}</span>}
      </h2>
      {closed && (
        <div className="rc-note">
          <MessageCircleOff size={16} />
          作者已关闭新评论
        </div>
      )}
      {thread &&
        ready &&
        !readOnly &&
        (!closed || text) &&
        (user ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <textarea
              rows={3}
              aria-label="写评论"
              placeholder="写下你的想法…"
              maxLength={1000}
              value={text}
              readOnly={sending || closed}
              onChange={(e) => setText(e.target.value)}
            />
            <div>
              <span>{text.length} / 1000</span>
              <button
                type="submit"
                className="ap-primary"
                disabled={loading || sending || !text.trim() || closed}
              >
                发布评论
              </button>
            </div>
          </form>
        ) : (
          <div className="rc-note">
            <a
              className="ap-action"
              href={"/login.html?next=" + encodeURIComponent(location.pathname)}
            >
              登录后参与讨论
            </a>
          </div>
        ))}
      {error && (
        <div className="rc-error" role="alert">
          {error}{" "}
          <button
            type="button"
            className="ap-action"
            onClick={() => void load()}
          >
            刷新评论
          </button>
        </div>
      )}
      <ol>
        {thread?.items.map((row) => (
          <li key={row.id}>
            <div className="rc-by">
              <AuthorLink item={row} avatar />
              {article.profileId === row.profileId && <span>作者</span>}
            </div>
            <div className="rc-text">{row.body}</div>
            <div className="rc-meta">
              <time dateTime={row.createdAt}>
                {new Date(row.createdAt).toLocaleString("zh-CN", {
                  dateStyle: "short",
                  timeStyle: "short",
                  hour12: false,
                })}
              </time>
              {user &&
                !readOnly &&
                viewer &&
                (article.profileId === viewer || row.profileId === viewer) &&
                (confirm === row.id ? (
                  <div className="rc-confirm">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => setConfirm("")}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={sending || loading}
                      onClick={() => void remove(row.id)}
                    >
                      确认删除
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={sending || loading}
                    onClick={() => setConfirm(row.id)}
                  >
                    删除评论
                  </button>
                ))}
            </div>
          </li>
        ))}
      </ol>
      {loading ? (
        <div role="status" className="rc-note">
          正在读取评论…
        </div>
      ) : (
        thread?.next && (
          <button
            className="ap-action"
            type="button"
            disabled={sending}
            onClick={() => void load(thread.next!)}
          >
            查看更多评论
          </button>
        )
      )}
    </section>
  );
}
