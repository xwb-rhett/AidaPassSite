import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bookmark,
  Eye,
  LockKeyhole,
  PencilLine,
  Pin,
  Settings2,
  SquarePen,
  Trash2,
} from "lucide-react";
import { Link, useSite } from "../../App";
import { useCloudUser } from "../../shared/auth/useCloudUser";
import { ApiError } from "../../shared/api/api";
import { useArticleBookmarks } from "../../shared/auth/articleBookmarks";
import {
  getMyProfile,
  getPublicProfile,
  updateProfile,
  type ManagedArticle,
  type ManagedDetail,
  type ProfileArticle,
  type ProfileChange,
  type ProfilePageData,
} from "../../shared/api/profile";
import { ActiveMarker } from "../../shared/components/ActiveMarker";
import { BrandMark } from "../../shared/components/BrandMark";
import { useGearBookmarks } from "../gear/GearBookmark";
import { gearInventory } from "../gear/gearInventory";
import { ArticleMenu } from "../site/ArticleMenu";
import { inReview, publicationMode } from "../site/articlePolicy";
import { draftHref, listProfileDrafts } from "../write/useDrafts";
import { EditProfile, ProfileAvatar } from "./EditProfile";
import { ProfileShare } from "./ProfileShare";
import { observeProfile } from "./observeProfile";
import { AccountIssue } from "../../shared/components/AccountIssue";
import "./profile.css";

const tabs = {
  published: "我的发布",
  drafts: "草稿",
  saved: "收藏",
  trash: "回收站",
} as const;
type Tab = keyof typeof tabs;
type Owner = {
  userId: string;
  onChanged: (row?: ManagedDetail | null) => Promise<void>;
};
const articleHref = (item: ProfileArticle) =>
  "/" + item.section + "/" + encodeURIComponent(item.id);

function Stamp({ date, prefix }: { date: string | number; prefix?: string }) {
  const time = new Date(date);
  if (!date || !Number.isFinite(time.getTime())) return null;
  return (
    <time dateTime={time.toISOString()}>
      {prefix}
      {time.toLocaleDateString("zh-CN", {
        year:
          time.getFullYear() !== new Date().getFullYear()
            ? "numeric"
            : undefined,
        month: "long",
        day: "numeric",
      })}
    </time>
  );
}

function FirstSteps({ login = false }: { login?: boolean }) {
  const Title = login ? "h1" : "h2";
  return (
    <section className={"pf-start" + (login ? " pf-login" : "")}>
      <div>
        <Title>
          {login ? (
            <>
              我的<em>主页</em>
            </>
          ) : (
            <>
              最近在<em>折腾什么？</em>
            </>
          )}
        </Title>
        <p>
          {login
            ? "登录后可管理投稿、展示代表作，继续写草稿或查看收藏。"
            : "晒张成品照，分享工具和步骤。"}
        </p>
        <div className="pf-actions">
          {login ? (
            <a href="/login.html?next=profile" className="ap-primary">
              登录或注册 <ArrowRight size={17} />
            </a>
          ) : (
            <Link to="/write/literacy?template=project" className="ap-primary">
              从作品模板开始 <ArrowRight size={17} />
            </Link>
          )}
          <Link to="/literacy" className="ap-action">
            去基地逛逛 <ArrowRight size={15} />
          </Link>
        </div>
        {login && (
          <p className="pf-guest-note">
            登录后可投稿和上传配图，游客草稿只保留在本机。
          </p>
        )}
      </div>
      <div className="pf-art" aria-hidden="true">
        <div className="pf-pass">
          <BrandMark interactive={false} showWordmark={false} size="md" />
          <b>
            AIDA<span>·</span>PASS
          </b>
          <i />
        </div>
      </div>
    </section>
  );
}

function ContentLine({
  to,
  tag,
  title,
  date,
  datePrefix,
  status,
  children,
  gear,
}: {
  to?: string;
  tag: string;
  title: string;
  date?: string | number;
  datePrefix?: string;
  status?: ReactNode;
  children?: ReactNode;
  gear?: boolean;
}) {
  const content = (
    <>
      <span className="pf-tag" data-gear={gear}>
        {tag}
      </span>
      <strong>
        {title}
        {status && <span className="pf-state">{status}</span>}
      </strong>
      {date && <Stamp date={date} prefix={datePrefix} />}
    </>
  );
  return (
    <li className="pf-line">
      {to ? (
        <Link to={to} className="pf-line-link">
          {content}
        </Link>
      ) : (
        <div className="pf-line-link">{content}</div>
      )}
      {children}
    </li>
  );
}

function SavedEntries() {
  const { catalog } = useSite();
  const bookmarks = useGearBookmarks();
  const { items, toggle } = useArticleBookmarks();
  const gear = gearInventory(catalog.gear).filter((item) =>
    bookmarks.saved.has(item.id),
  );
  return (
    <>
      <p className="pf-local">
        <LockKeyhole size={14} />
        仅在此浏览器的当前账号下显示
      </p>
      {!items.length && !gear.length ? (
        <div className="pf-blank">
          <h2>还没有收藏</h2>
          <p>在资讯、帖子或装备详情页点收藏，就能在这里找到它。</p>
          <Link className="ap-action" to="/news">
            浏览前线
            <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <ul>
          {items.map((item) => (
            <ContentLine
              key={item.section + item.id}
              to={articleHref(item)}
              tag={item.tag}
              title={item.title}
              date={item.savedAt}
            >
              <button
                className="pf-quiet"
                aria-label={"取消收藏 " + item.title}
                onClick={() => toggle(item)}
              >
                <Bookmark fill="currentColor" size={16} />
                取消收藏
              </button>
            </ContentLine>
          ))}
          {gear.map((item) => (
            <ContentLine
              key={item.id}
              to={"/gear/" + encodeURIComponent(item.id)}
              tag="装备"
              title={item.name + " " + item.subtitle}
              gear
            >
              <button
                className="pf-quiet"
                aria-label={"取消收藏 " + item.name}
                onClick={() => bookmarks.toggle(item.id)}
              >
                <Bookmark fill="currentColor" size={16} />
                取消收藏
              </button>
            </ContentLine>
          ))}
        </ul>
      )}
    </>
  );
}

function DraftEntries({
  owner,
  managed = [],
}: {
  owner: Owner;
  managed?: ManagedArticle[];
}) {
  const { userId } = owner;
  const items = managed.filter((item) => item.state === "draft");
  const editHint = managed.some(
    (item) => item.state === "published" || item.state === "private",
  ) && (
    <p className="pf-local pf-edit-hint">
      要继续修改已发布的内容，请在「我的发布」中打开原文的「···」，选择「编辑内容与设置」。
    </p>
  );
  const [drafts, setDrafts] = useState(() => listProfileDrafts(userId));
  useEffect(() => {
    const refresh = () => setDrafts(listProfileDrafts(userId));
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [userId]);
  if (!items.length && !drafts.length)
    return (
      <div className="pf-blank">
        <h2>还没有草稿</h2>
        <p>撤回的内容会保存在账号里，新建的草稿会自动保存在本机。</p>
        {editHint}
        <Link className="ap-action" to="/write/literacy?new=1">
          写一篇帖子 <ArrowRight size={16} />
        </Link>
      </div>
    );
  return (
    <>
      {items.length > 0 && (
        <section className="pf-recent">
          <h2>
            已撤回 <small>点标题继续编辑，可保存草稿或重新发布</small>
          </h2>
          <ul>
            {items.map((item) => (
              <ContentLine
                key={item.id}
                to={
                  "/write/" +
                  item.section +
                  "?edit=" +
                  encodeURIComponent(item.id)
                }
                tag={item.tag}
                title={item.title}
                date={item.updatedAt}
                datePrefix="更新于 "
              >
                <ArticleMenu {...owner} item={item} pinned={false} />
              </ContentLine>
            ))}
          </ul>
        </section>
      )}
      {drafts.length > 0 && (
        <section className="pf-recent">
          <h2>
            本机草稿 <small>仅在此浏览器中保存</small>
          </h2>
          <ul>
            {drafts.map((draft) => (
              <ContentLine
                key={draft.id}
                to={draftHref(draft)}
                tag={draft.tag}
                title={draft.title.trim() || "未命名草稿"}
                date={draft.updatedAt}
              >
                <Link className="pf-quiet" to={draftHref(draft)}>
                  <PencilLine size={15} />
                  继续编辑
                </Link>
              </ContentLine>
            ))}
          </ul>
        </section>
      )}
      {editHint}
    </>
  );
}

function TrashEntries({
  owner,
  items,
}: {
  owner: Owner;
  items: ManagedArticle[];
}) {
  const { articleRole } = useCloudUser();
  if (!items.length)
    return (
      <div className="pf-blank">
        <h2>回收站是空的</h2>
        <p>移入回收站的帖子和资讯可以在这里恢复或永久删除。</p>
      </div>
    );
  const restoreLabels = {
    published: "恢复后公开",
    private: "恢复后仅自己可见",
    draft: "恢复到草稿",
  };
  return (
    <>
      <p className="pf-local">
        <Trash2 size={15} aria-hidden="true" />
        永久删除后无法找回。
      </p>
      <ul>
        {items.map((item) => (
          <ContentLine
            key={item.id}
            tag={item.tag}
            title={item.title}
            status={
              item.previousState === "published" &&
              publicationMode(item.section, articleRole) === "review"
                ? "恢复后重新送审"
                : item.previousState && restoreLabels[item.previousState]
            }
            date={item.updatedAt}
            datePrefix="删除于 "
          >
            <ArticleMenu {...owner} item={item} pinned={false} />
          </ContentLine>
        ))}
      </ul>
    </>
  );
}

function Featured({
  item,
  children,
}: {
  item: ProfileArticle;
  children?: ReactNode;
}) {
  const [missing, setMissing] = useState(false);
  return (
    <article className="pf-feature">
      <Link className="pf-work" to={articleHref(item)}>
        {item.cover && !missing && (
          <div className="pf-cover">
            <img src={item.cover} alt="" onError={() => setMissing(true)} />
          </div>
        )}
        <div className="pf-story">
          <div className="pf-kind">
            <Pin size={16} />
            代表作<span>{item.tag}</span>
          </div>
          <h2>{item.title}</h2>
          {item.summary && <p>{item.summary}</p>}
          <span className="ap-action">
            {item.tag === "作品展示"
              ? "查看作品"
              : item.tag === "AI 工作流"
                ? "查看工作流"
                : "阅读全文"}
            <ArrowRight size={16} />
          </span>
        </div>
      </Link>
      {children && <div className="pf-feature-menu">{children}</div>}
    </article>
  );
}

function ReviewEntries({
  items,
  published,
  owner,
}: {
  items: ManagedArticle[];
  published: ProfileArticle[];
  owner: Owner;
}) {
  const live = new Map(published.map((post) => [post.id, post]));
  return (
    <section className="pf-recent pf-reviews">
      <h2>投稿进度</h2>
      <ul>
        {items.map((item) => {
          const visible = item.hasPublishedVersion && live.get(item.id);
          const edit =
            "/write/" + item.section + "?edit=" + encodeURIComponent(item.id);
          return (
            <li key={item.id} className="pf-line">
              <div className="pf-submission">
                <div>
                  <span className="pf-state" data-state={item.state}>
                    {item.state === "pending" ? "审核中" : "已退回"}
                  </span>
                  <Stamp date={item.updatedAt} />
                </div>
                <Link to={edit} className="pf-submission-title">
                  {item.title}
                </Link>
                {item.reviewNote && <p>退回原因　{item.reviewNote}</p>}
                <div>
                  <Link to={edit} className="ap-action">
                    {item.state === "rejected" ? "修改后重提" : "修改投稿"}
                  </Link>
                  {visible && (
                    <Link to={articleHref(visible)} className="pf-quiet">
                      查看当前公开版
                    </Link>
                  )}
                </div>
              </div>
              <ArticleMenu
                {...owner}
                key={item.version}
                item={item}
                pinned={false}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Posts({ data, owner }: { data: ProfilePageData; owner?: Owner }) {
  const [limit, setLimit] = useState(12);
  const reviews = owner ? (data.managed?.filter(inReview) ?? []) : [];
  // The public snapshot may have a different title, cover and section.
  // Never put the submitted replacement into the pinned story.
  const publicPin = data.articles.find(
    (item) => item.id === data.profile.pinnedId,
  );
  const posts: (ProfileArticle | ManagedArticle)[] =
    owner && data.managed
      ? data.managed.filter(
          (item) => item.state === "published" || item.state === "private",
        )
      : data.articles;
  const managedPin = posts.find(
    (item) =>
      item.id === data.profile.pinnedId &&
      (!("state" in item) || item.state === "published"),
  );
  const pinned = managedPin ?? publicPin;
  const recent = posts.filter((item) => item !== pinned);
  if (!posts.length && !reviews.length)
    return owner ? (
      <FirstSteps />
    ) : (
      <div className="pf-blank">
        <h2>还没有公开内容</h2>
        <Link className="ap-action" to="/literacy">
          去基地逛逛 <ArrowRight size={16} />
        </Link>
      </div>
    );
  return (
    <>
      {owner && reviews.length > 0 && (
        <ReviewEntries
          items={reviews}
          published={data.articles}
          owner={owner}
        />
      )}
      {pinned && (
        <Featured key={pinned.id} item={pinned}>
          {owner && managedPin && "state" in managedPin && (
            <ArticleMenu {...owner} item={managedPin} pinned />
          )}
        </Featured>
      )}
      {recent.length > 0 && (
        <section className="pf-recent">
          <h2>最近发布</h2>
          <ul>
            {recent.slice(0, limit).map((item) => {
              const privatePost = "state" in item && item.state === "private";
              return (
                <ContentLine
                  key={item.id}
                  to={
                    privatePost
                      ? "/mine/" + encodeURIComponent(item.id)
                      : articleHref(item)
                  }
                  tag={item.tag}
                  title={item.title}
                  status={
                    privatePost && (
                      <>
                        <LockKeyhole size={13} aria-hidden="true" />
                        仅自己可见
                      </>
                    )
                  }
                  date={item.createdAt}
                >
                  {owner && "state" in item && (
                    <ArticleMenu {...owner} item={item} pinned={false} />
                  )}
                </ContentLine>
              );
            })}
          </ul>
          {recent.length > limit && (
            <button
              className="ap-secondary pf-more"
              onClick={() => setLimit((v) => v + 12)}
            >
              加载更多
            </button>
          )}
        </section>
      )}
    </>
  );
}

function ProfileContent({
  initial,
  userId,
}: {
  initial: ProfilePageData;
  userId?: string;
}) {
  const { notice } = useSite();
  const [data, setData] = useState(initial);
  const [preview, setPreview] = useState(false);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const latest = useRef(0);
  const [tab, setTab] = useState<Tab>(() => {
    const initialTab = new URLSearchParams(location.search).get("tab");
    return userId &&
      (initialTab === "saved" ||
        initialTab === "drafts" ||
        initialTab === "trash")
      ? initialTab
      : "published";
  });
  const editButton = useRef<HTMLButtonElement>(null);
  const canEdit = !!userId && !preview;
  const { profile } = data;
  const visiblePlate = profile.plate && profile.plateVisible !== false;
  const owner =
    userId && canEdit
      ? {
          userId,
          onChanged: async (row?: ManagedDetail | null) => {
            if (row && inReview(row)) chooseTab("published");
            await refresh();
          },
        }
      : undefined;
  const active = owner ? tab : "published";
  const poll =
    !owner || !!data.managed?.some((item) => item.state === "pending");
  useEffect(() => {
    if (busy || edit) return;
    return observeProfile(refresh, poll);
  }, [userId, profile.id, poll, busy, edit]);

  function chooseTab(key: Tab) {
    const next = new URL(location.href);
    if (key === "published") next.searchParams.delete("tab");
    else next.searchParams.set("tab", key);
    history.replaceState(history.state, "", next);
    setTab(key);
  }

  async function refresh() {
    const request = ++latest.current;
    try {
      const updated = userId
        ? await getMyProfile(userId)
        : await getPublicProfile(profile.id);
      if (request !== latest.current) return;
      setData(updated);
      setRefreshFailed(false);
    } catch {
      if (request === latest.current) setRefreshFailed(true);
    }
  }

  async function save(changes: ProfileChange) {
    if (!userId || busy) return;
    setBusy(true);
    const request = ++latest.current;
    try {
      const updated = await updateProfile(userId, changes);
      if (request === latest.current) {
        setData(updated);
        setRefreshFailed(false);
      }
    } finally {
      setBusy(false);
    }
  }
  function closeEdit() {
    setEdit(false);
    requestAnimationFrame(() =>
      editButton.current?.focus({ preventScroll: true }),
    );
  }
  return (
    <>
      {preview && (
        <div className="pf-preview">
          <span>
            <Eye size={17} />
            访客视角
          </span>
          <button onClick={() => setPreview(false)}>退出预览</button>
        </div>
      )}
      <header className="pf-head">
        <ProfileAvatar value={profile} />
        <div className="pf-id">
          <div className="pf-name">
            <h1 tabIndex={-1}>{profile.nickname}</h1>
            {visiblePlate && (
              <span
                className="ap-plate"
                aria-label={"极客铭牌 " + profile.plate}
              >
                {profile.plate}
              </span>
            )}
          </div>
          {profile.bio && (canEdit || profile.bioVisible !== false) ? (
            <p>
              {profile.bio}
              {canEdit && profile.bioVisible === false && (
                <small className="pf-hidden">仅自己可见</small>
              )}
            </p>
          ) : (
            canEdit && (
              <button className="pf-quiet" onClick={() => setEdit(true)}>
                写一句介绍，让大家认识你 <PencilLine size={14} />
              </button>
            )
          )}
        </div>
        <div className="pf-actions">
          {canEdit ? (
            <>
              <button
                ref={editButton}
                className="ap-secondary"
                disabled={busy}
                onClick={() => setEdit(true)}
              >
                <PencilLine size={16} />
                编辑资料
              </button>
              <button className="ap-secondary" onClick={() => setPreview(true)}>
                <Eye size={17} />
                访客视角
              </button>
              <Link className="ap-secondary pf-settings" to="/account">
                <Settings2 size={18} />
                <span>账号设置</span>
              </Link>
            </>
          ) : (
            <ProfileShare id={profile.id} />
          )}
        </div>
      </header>
      {(canEdit || profile.listVisible !== false) && (
        <>
          <div className="pf-bar">
            <div className="pf-tabs" role="group" aria-label="主页内容">
              {canEdit ? (
                (Object.keys(tabs) as Tab[]).map((key) => (
                  <button
                    type="button"
                    key={key}
                    onClick={() => chooseTab(key)}
                    aria-pressed={tab === key}
                  >
                    {key === "trash" ? (
                      <Trash2 size={15} aria-hidden="true" />
                    ) : (
                      key !== "published" && (
                        <LockKeyhole size={14} aria-hidden="true" />
                      )
                    )}
                    {tabs[key]}
                    {tab === key && <ActiveMarker group="profile-content" />}
                  </button>
                ))
              ) : (
                <h2>公开发布</h2>
              )}
            </div>
            {canEdit && (
              <Link className="pf-write" to="/write/literacy?new=1">
                <SquarePen size={16} />
                写帖子
              </Link>
            )}
          </div>
          <div className="pf-body" key={active}>
            {canEdit &&
              active === "published" &&
              profile.listVisible === false && (
                <p className="pf-local pf-hidden-list">
                  <LockKeyhole size={15} />
                  访客在主页看不到发布列表，公开内容仍可在栏目中查看。
                </p>
              )}
            {refreshFailed && active !== "saved" ? (
              <p className="pf-local pf-refresh" role="alert">
                未能刷新内容，请重新加载。
                <button className="pf-quiet" onClick={refresh}>
                  重试
                </button>
              </p>
            ) : active === "published" || !owner ? (
              <Posts data={data} owner={owner} />
            ) : active === "drafts" ? (
              <DraftEntries owner={owner} managed={data.managed} />
            ) : active === "trash" ? (
              <TrashEntries
                owner={owner}
                items={
                  data.managed?.filter((item) => item.state === "trashed") ?? []
                }
              />
            ) : (
              <SavedEntries />
            )}
          </div>
        </>
      )}
      {edit && canEdit && (
        <EditProfile
          profile={profile}
          busy={busy}
          close={closeEdit}
          save={async (changes) => {
            await save(changes);
            closeEdit();
            notice("个人资料已更新");
          }}
        />
      )}
    </>
  );
}

function LoadProfile({
  userId,
  publicId,
}: {
  userId?: string;
  publicId?: string;
}) {
  const [data, setData] = useState<ProfilePageData>();
  const [error, setError] = useState<Error>();
  const [retry, reload] = useState(0);
  useEffect(() => {
    if (!data) return;
    const title = data.profile.nickname + " 的主页 · AidaPass";
    const previous = document.title;
    document.title = title;
    return () => {
      if (document.title === title) document.title = previous;
    };
  }, [data]);
  useEffect(() => {
    let current = true;
    setError(undefined);
    const request = publicId
      ? getPublicProfile(publicId)
      : getMyProfile(userId!);
    request
      .then((result) => {
        if (!current) return;
        setData(result);
      })
      .catch((err) => {
        if (current) setError(err);
      });
    return () => {
      current = false;
    };
  }, [publicId, userId, retry]);
  if (error)
    return (
      <div className="pf-blank" role="alert">
        <h1>{error.message}</h1>
        <div className="pf-actions">
          <button className="ap-secondary" onClick={() => reload((n) => n + 1)}>
            重试
          </button>
          {userId && error instanceof ApiError && error.status === 401 ? (
            <a className="ap-primary" href="/login.html?next=profile&reauth=1">
              重新登录
            </a>
          ) : userId ? (
            <Link className="ap-action" to="/account">
              账号设置
            </Link>
          ) : (
            <Link to="/literacy" className="ap-action">
              返回基地
            </Link>
          )}
        </div>
      </div>
    );
  if (!data) return <Loading />;
  return <ProfileContent initial={data} userId={userId} />;
}

function Loading() {
  return (
    <div className="ap-state" role="status">
      <div className="ap-skeleton" />
      正在打开主页…
    </div>
  );
}

export default function ProfilePage({ publicId }: { publicId?: string }) {
  const { user, ready, issue } = useCloudUser();
  if (issue && !publicId) return <AccountIssue issue={issue} />;
  return (
    <div className="pf-page">
      {publicId ? (
        <LoadProfile publicId={publicId} />
      ) : !ready ? (
        <Loading />
      ) : !user ? (
        <FirstSteps login />
      ) : (
        <LoadProfile key={user.id} userId={user.id} />
      )}
    </div>
  );
}
