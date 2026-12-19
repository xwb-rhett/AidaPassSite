import { useCallback, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useSite } from "../../App";
import { type Dispatch } from "../../data/brandContent";
import { api, ApiError } from "../../shared/api/api";
import {
  getMyCard,
  getManagedArticle,
  type ManagedDetail,
} from "../../shared/api/profile";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { ArticleMenu } from "./ArticleMenu";
import { articlePath, hasPublicCopy, inReview } from "./articlePolicy";
import { useArticleUpdates } from "./useLiveFeed";
import type { ArticleSection, PublishedArticle } from "@aidapass/shared/types";
import { Illustration, Missing, Outbound } from "./BrandCommon";
import { ArticleBookmark, Reader } from "./Reader";
import { AuthorImages } from "../../shared/components/UploadImage";
import { AccountIssue } from "../../shared/components/AccountIssue";

export function Article({ item, base }: { item: Dispatch; base: string }) {
  const sectionName =
    base === "/news" ? "前线" : base === "/literacy" ? "基地" : "装备";
  return (
    <article className="ap-reading">
      <div className="ap-reading-main">
        <div className="reader-bar">
          <Link to={base} className="ap-action">
            ← 返回{sectionName}
          </Link>
          <ArticleBookmark
            article={{
              id: item.id,
              section: base === "/news" ? "news" : "literacy",
              title: item.title,
              summary: item.intro,
              cover: item.image,
              tag: item.tag,
              author: item.author || "AidaPass 编辑部",
              createdAt: item.createdAt || "",
            }}
          />
        </div>
        <div className="ap-kicker">{item.tag} / AIDAPASS 编辑选题</div>
        <h1 tabIndex={-1}>{item.title}</h1>
        <p className="ap-lede">{item.intro}</p>
        {item.id !== "mint-tin-cyberdeck" && <Illustration src={item.image} />}
        {item.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        {item.prompt && <PromptExample text={item.prompt} />}
        {item.source && (
          <div className="ap-note">
            <p style={{ margin: 0 }}>
              资料核对：2026-11-21。产品状态以官方页面为准。
            </p>
            <Outbound href={item.source}>{item.sourceLabel}</Outbound>
          </div>
        )}
        <Link to={item.next} className="ap-primary">
          {item.nextLabel}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      <aside className="ap-rail" aria-label="文章信息">
        <span className="ap-rail-label">READING / 文章信息</span>
        <dl>
          <div>
            <dt>栏目</dt>
            <dd>{sectionName}</dd>
          </div>
          <div>
            <dt>分类</dt>
            <dd>{item.tag}</dd>
          </div>
          <div>
            <dt>出处</dt>
            <dd>{item.source ? "官方资料 + 编辑整理" : "AIDAPASS 编辑整理"}</dd>
          </div>
          <div>
            <dt>下一站</dt>
            <dd>{item.nextLabel}</dd>
          </div>
        </dl>
        <Link to={base} className="ap-action">
          ← 返回栏目索引
        </Link>
      </aside>
    </article>
  );
}

export function PublishedArticleView({
  id,
  section,
}: {
  id: string;
  section: ArticleSection;
}) {
  const { user } = useCloudUser();
  return (
    <ArticleScreen
      key={id + ":" + user?.id}
      id={id}
      section={section}
      userId={user?.id}
    />
  );
}

export function PrivateArticleView({ id }: { id: string }) {
  const { ready, user, issue } = useCloudUser();
  if (issue) return <AccountIssue issue={issue} />;
  if (!ready)
    return (
      <div className="ap-state" role="status">
        正在确认登录状态…
      </div>
    );
  if (!user)
    return (
      <div className="ap-state">
        <h1>仅作者本人可查看</h1>
        <a className="ap-primary" href="/login.html?next=profile">
          登录后查看我的主页
        </a>
      </div>
    );
  return (
    <AuthorImages key={id + ":" + user.id} userId={user.id}>
      <ArticleScreen id={id} userId={user.id} />
    </AuthorImages>
  );
}

// Replace old bookmarks when an edit moved the post to a different section.
function replaceRoute(path: string) {
  history.replaceState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
function ArticleScreen({
  id,
  section,
  userId,
}: {
  id: string;
  section?: ArticleSection;
  userId?: string;
}) {
  const { go } = useSite();
  const [article, setArticle] = useState<PublishedArticle>();
  const [own, setOwn] = useState<ManagedDetail>();
  const [viewer, setViewer] = useState<{
    id: string;
    pinnedId: string | null;
  }>();
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);

  const invalidate = useCallback(() => reload((v) => v + 1), []);
  useArticleUpdates(section, invalidate);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setError("");
    async function read() {
      if (section) {
        const row = await api<PublishedArticle>(
          "/articles/" + encodeURIComponent(id),
        );
        if (!alive) return;
        if (row.section !== section) {
          replaceRoute("/" + row.section + "/" + encodeURIComponent(id));
          return;
        }
        setArticle(row);
        if (!userId || !row.profileId) return;
        const { profile } = await getMyCard(userId);
        if (!alive || !profile) return;
        setViewer(profile);
        if (profile.id !== row.profileId) return;
      }
      if (!userId) return;
      const detail = await getManagedArticle(userId, id);
      if (!alive) return;
      if (section && hasPublicCopy(detail)) {
        // The author's newer submission can differ from the public story.
        // Keep the reader, bookmarks and comments on the public snapshot.
        setOwn(detail);
        return;
      }
      if (articlePath(detail) !== location.pathname) {
        replaceRoute(articlePath(detail));
        return;
      }
      setArticle(detail);
      setOwn(detail);
    }
    void read().catch((e) => {
      if (!alive) return;
      if (e instanceof ApiError && e.status === 404) {
        setArticle(undefined);
        setOwn(undefined);
        setFailed(true);
      } else setError((e as Error).message);
    });
    return () => {
      alive = false;
    };
  }, [id, section, userId, revision]);

  if (failed) return <Missing />;
  const retry = error && (
    <div role="alert" className="ap-note">
      {error}{" "}
      <button className="ap-action" onClick={() => reload((v) => v + 1)}>
        重试
      </button>
    </div>
  );
  if (!article && retry) return <div className="ap-state">{retry}</div>;
  if (!article)
    return (
      <div className="ap-state" role="status">
        <p>正在打开玩家投稿…</p>
      </div>
    );

  function changed(row?: ManagedDetail | null) {
    if (row === null) return go("/profile?tab=trash");
    if (!row) {
      reload((v) => v + 1);
      return;
    }
    const target = articlePath(row);
    if (location.pathname !== target) return go(target);
    setOwn(row);
    setArticle(row);
  }
  return (
    <>
      {retry}
      {own && inReview(own) && (
        <div className="ap-note">
          当前为公开版。
          {own.state === "pending" ? "新版正在审核。" : "新版已退回。"}{" "}
          <Link to="/profile" className="ap-action">
            查看投稿进度
          </Link>
        </div>
      )}
      <Reader
        article={article}
        privatePost={!section}
        viewerId={viewer?.id}
        management={
          own && userId ? (
            <ArticleMenu
              key={own.version}
              item={own}
              userId={userId}
              pinned={viewer?.pinnedId === id}
              onChanged={changed}
            />
          ) : null
        }
      />
    </>
  );
}

function PromptExample({ text }: { text: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="prompt-example">
      <h2>试试这段提示词</h2>
      <p>{text}</p>
      <button
        className="ap-secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setMessage("已复制，粘贴后补上你的设备笔记。");
          } catch {
            setMessage("请选中上方提示词，手动复制。");
          }
        }}
      >
        复制提示词
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
