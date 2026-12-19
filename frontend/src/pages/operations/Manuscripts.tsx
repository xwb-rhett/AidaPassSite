import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  History,
  Undo2,
} from "lucide-react";
import { isSafeImageSrc } from "@aidapass/shared/articleImages";
import {
  type AgentReview,
  type Article,
  type Detail,
  type Page,
  pageUrl,
  reviewMatches,
  reviewSources,
} from "../../shared/api/operations";
import type { ManagedArticle, ManagedDetail } from "../../shared/api/profile";
import { AuthorImages, UploadImage } from "../../shared/components/UploadImage";
import { ArticleBody, visibleSummary } from "../site/ArticleBody";
import { SampleControl } from "./SampleControl";
import {
  Pager,
  Pending,
  SearchBox,
  Toolbar,
  useDesk,
  useResource,
  When,
} from "./desk";

const sections = { news: "前线", literacy: "基地" };

export function Manuscripts({ review }: { review: boolean }) {
  const { operator, revision } = useDesk();
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [status, setStatus] = useState("published");
  const [offset, setOffset] = useState(0);
  const [choice, choose] = useState<{ id: string; revision: number }>();
  const last = useRef<HTMLButtonElement>(null);
  const search = useCallback((q: string) => {
    setQuery(q);
    setOffset(0);
    choose(undefined);
  }, []);
  const path = review
    ? "/reviews"
    : pageUrl("articles", offset, { status, section, q: query });
  const { data, error } = useResource<
    Page<Article> | { items: ManagedArticle[] }
  >(path);
  const rows =
    data &&
    ("total" in data
      ? data.items
      : data.items.filter((row) => reviewMatches(row, query, section)));
  const total = data && ("total" in data ? data.total : rows!.length);
  const selected =
    choice?.revision === revision &&
    rows?.find((item) => item.id === choice.id);
  const current = selected || rows?.[0];
  function close() {
    choose(undefined);
    requestAnimationFrame(() => last.current?.focus());
  }
  const empty =
    !query && !section
      ? review
        ? "待审稿件已处理完毕"
        : status === "taken_down"
          ? "暂无已下架文章"
          : status === "withdraw_requested"
            ? "暂无撤稿申请"
            : "暂无已发布文章"
      : "未找到匹配的稿件，试试其他关键词或筛选条件。";
  return (
    <section className="op-split" data-open={!!selected} data-empty={!current}>
      <div className="op-inbox">
        <div className="op-tools">
          <Toolbar label={review ? "待审稿件" : "文章管理"} total={total} />
          {!review && operator.role === "admin" && <SampleControl />}
          <SearchBox label="搜索标题、作者或 ID" search={search} />
          {!review && (
            <div className="op-filters">
              {operator.role === "admin" && (
                <select
                  aria-label="文章状态"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setOffset(0);
                    choose(undefined);
                  }}
                >
                  <option value="published">已发布</option>
                  <option value="withdraw_requested">有撤稿申请</option>
                  <option value="taken_down">已下架</option>
                </select>
              )}
              <select
                aria-label="栏目"
                value={section}
                onChange={(e) => {
                  setSection(e.target.value);
                  setOffset(0);
                  choose(undefined);
                }}
              >
                <option value="">全部栏目</option>
                <option value="news">前线</option>
                <option value="literacy">基地</option>
              </select>
            </div>
          )}
        </div>
        {!rows ? (
          <Pending error={error} />
        ) : (
          <>
            <div className="op-list">
              {rows.map((item) => (
                <button
                  key={item.id}
                  className="op-item"
                  aria-current={item === current ? "true" : undefined}
                  onClick={(e) => {
                    last.current = e.currentTarget;
                    choose({ id: item.id, revision });
                  }}
                >
                  <span className="op-meta">
                    <span className="op-column">{sections[item.section]}</span>
                    {item.id.startsWith("sample-") && <span>排版样稿</span>}
                    {"hasPublishedVersion" in item &&
                      item.hasPublishedVersion && <span>修订稿</span>}
                    {"hasProposal" in item && item.hasProposal && (
                      <span>有修改稿</span>
                    )}
                    {"withdrawalRequested" in item &&
                      item.withdrawalRequested && (
                        <span className="op-status op-held">申请撤稿</span>
                      )}
                    <When value={item.updatedAt} short />
                  </span>
                  <strong>{item.title}</strong>
                  <span className="op-meta">
                    {item.author} <span>v{item.version}</span>
                  </span>
                  <ChevronRight size={17} aria-hidden />
                </button>
              ))}
            </div>
            {!review && (
              <Pager
                offset={offset}
                total={total!}
                change={(n) => {
                  setOffset(n);
                  choose(undefined);
                }}
              />
            )}
          </>
        )}
      </div>
      {current ? (
        <Preview
          key={current.id}
          id={current.id}
          review={review}
          opened={!!selected}
          close={close}
        />
      ) : (
        rows && (
          <div className="op-empty" role="status">
            {empty}
          </div>
        )
      )}
    </section>
  );
}

function Preview({
  id,
  review,
  opened,
  close,
}: {
  id: string;
  review: boolean;
  opened: boolean;
  close: () => void;
}) {
  const { operator, historyFor, decide, userId } = useDesk();
  const [original, setOriginal] = useState(false);
  const [broken, setBroken] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const path =
    (review && !original ? "/reviews/" : "/operations/articles/") +
    encodeURIComponent(id);
  const { data, error } = useResource<
    ((ManagedDetail & { sources?: string[] }) | Detail) & AgentReview
  >(path);
  useEffect(() => {
    if (opened && back.current?.offsetWidth) back.current.focus();
  }, [opened, id]);
  useEffect(() => setBroken(false), [path]);
  const held = data && "status" in data && data.status === "taken_down";
  const summary = data && visibleSummary(data.body, data.summary);
  const cover = data?.cover && isSafeImageSrc(data.cover) ? data.cover : null;
  const sources =
    review && !original && data && "sources" in data
      ? reviewSources(data.sources)
      : [];
  return (
    <div className="op-preview">
      <button className="op-back" onClick={close} ref={back}>
        <ArrowLeft size={18} />
        返回列表
      </button>
      {review &&
        (original ||
          (data &&
            "hasPublishedVersion" in data &&
            data.hasPublishedVersion)) && (
          <div className="op-switch">
            <button aria-pressed={!original} onClick={() => setOriginal(false)}>
              待审稿
            </button>
            <button aria-pressed={original} onClick={() => setOriginal(true)}>
              当前公开版
            </button>
          </div>
        )}
      {!data ? (
        <Pending error={error} />
      ) : (
        <>
          <article
            className="op-scroll"
            tabIndex={0}
            aria-label="阅读稿件"
            key={path}
          >
            <AuthorImages userId={userId}>
              <div className="op-paper">
                <div className="op-meta">
                  <span className={"op-status " + (held ? "op-held" : "")}>
                    {held
                      ? "已下架"
                      : review && !original
                        ? "待审核"
                        : "已发布"}
                  </span>
                  <span>v{data.version}</span>
                  <span>
                    {sections[data.section]} / {data.tag}
                  </span>
                  {"status" in data &&
                    data.status === "published" &&
                    !data.id.startsWith("sample-") && (
                      <a
                        className="op-link op-column op-public-link"
                        href={
                          "/" + data.section + "/" + encodeURIComponent(data.id)
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        在前台查看
                        <ExternalLink size={15} />
                      </a>
                    )}
                </div>
                <h2>{data.title}</h2>
                <div className="op-meta">
                  <strong>{data.author}</strong>
                  <When value={data.updatedAt} />
                  <span>
                    {data.commentsEnabled ? "允许评论" : "评论已关闭"}
                  </span>
                </div>
                {held && <p className="op-reason">下架理由　{data.reason}</p>}
                {review && !original && data.frozen && (
                  <p className="op-reason op-frozen" role="alert">
                    关联 Agent 已冻结，暂停发布。可退回稿件或联系管理员核查。
                  </p>
                )}
                <AgentNotes notes={data.agentNotes} />
                {(summary || cover) && (
                  <div className="op-abstract">
                    {cover &&
                      (broken ? (
                        <p className="op-error" role="status">
                          封面加载失败，请刷新后重试。
                        </p>
                      ) : (
                        <details className="op-cover">
                          <summary>
                            <UploadImage
                              src={cover}
                              alt="稿件封面"
                              onError={() => setBroken(true)}
                            />
                            <span>查看封面</span>
                            <span>收起封面</span>
                          </summary>
                          <UploadImage src={cover} alt="完整封面" />
                        </details>
                      ))}
                    {summary && (
                      <p className="op-summary">
                        <b>摘要</b> {summary}
                      </p>
                    )}
                  </div>
                )}
                {sources.length > 0 && (
                  <section className="op-sources" aria-label="稿件来源">
                    <h3>稿件来源</h3>
                    {sources.map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                      >
                        {url}
                      </a>
                    ))}
                  </section>
                )}
                <ArticleBody body={data.body} />
                <footer>
                  稿件 ID　{data.id}
                  {data.profileId && <div>作者 ID　{data.profileId}</div>}
                </footer>
              </div>
            </AuthorImages>
          </article>
          <div className="op-command">
            <button
              className="op-link"
              onClick={() => historyFor({ id: data.id, title: data.title })}
            >
              <History size={17} />
              操作记录
            </button>
            {review ? (
              original ? (
                <button
                  className="op-button"
                  onClick={() => setOriginal(false)}
                >
                  返回待审稿
                </button>
              ) : (
                <>
                  <button
                    className="op-button"
                    onClick={() => decide({ action: "reject", target: data })}
                  >
                    <Undo2 size={16} />
                    退回
                  </button>
                  <button
                    className="op-button op-primary"
                    disabled={data.frozen}
                    onClick={() => decide({ action: "approve", target: data })}
                  >
                    <Check size={16} />
                    {data.frozen ? "已冻结" : "通过"}
                  </button>
                </>
              )
            ) : (
              operator.role === "admin" && (
                <button
                  className={"op-button " + (held ? "op-primary" : "op-warn")}
                  onClick={() =>
                    decide({
                      action: held ? "restore" : "take_down",
                      target: data,
                    })
                  }
                >
                  {held ? "恢复发布" : "下架"}
                </button>
              )
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function AgentNotes({ notes }: { notes: AgentReview["agentNotes"] }) {
  if (!notes?.length) return null;
  return (
    <section className="op-agent-notes" aria-label="Agent 意见">
      {notes.map(
        ({ type, clientId, note, decision, version, at, historical }, i) => (
          <div key={i}>
            <div className="op-meta">
              <strong>
                {type === "withdraw-request"
                  ? historical
                    ? "历史撤稿申请"
                    : "Agent 申请撤稿"
                  : decision === "approve"
                    ? "AI 建议通过"
                    : "AI 建议退回"}
              </strong>
              <span>v{version}</span>
              <When value={at} />
            </div>
            <p>{note}</p>
            <div className="op-meta">客户端 ID　{clientId}</div>
          </div>
        ),
      )}
    </section>
  );
}
