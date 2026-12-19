import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, PageHeader, SampleNotice, useSite } from "../../App";
import { orbital, core, hangar } from "./Dashboards";
const storyImage = (id: string) =>
  id.includes("desk") ? core : id.includes("university") ? hangar : orbital;
export default function News() {
  const { catalog, path } = useSite();
  const [filter, setFilter] = useState("全部");
  const id = path.split("/")[2],
    article = catalog.news.find((a) => a.id === id);
  if (id)
    return article ? (
      <>
        <PageHeader
          title={article.title}
          description={`${article.category} · ${article.date} · ${article.readTime}`}
        />
        <article className="container reading section">
          <Link to="/news">返回 前线</Link>
          <SampleNotice />
          <img
            className="restored-banner"
            src={storyImage(article.id)}
            alt="文章主题的未来机甲概念视觉，非新闻实拍"
            width="1200"
            height="500"
          />
          <p className="lead">{article.dek}</p>
          <p className="muted">
            {article.author} · 示例编辑内容，尚未提供可核验原始来源。
          </p>
          {article.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <h2>值得带走的想法</h2>
          <ul>
            {article.takeaways.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <div className="reading-next">
            <h2>把新知变成实践</h2>
            <Link to="/literacy">
              到基地选一个项目
              <ArrowRight size={16} />
            </Link>
          </div>
        </article>
      </>
    ) : (
      <NotFound />
    );
  const rows = catalog.news.filter(
      (a) => filter === "全部" || a.category === filter,
    ),
    featured = rows[0];
  return (
    <>
      <PageHeader
        title="前线"
        description="看懂技术的新变化，发现下一份创造灵感。"
      />
      <div className="container section">
        <SampleNotice />
        <div className="filter-row" role="group" aria-label="资讯分类">
          {["全部", ...new Set(catalog.news.map((a) => a.category))].map(
            (c) => (
              <button
                key={c}
                className="filter"
                aria-pressed={filter === c}
                onClick={() => setFilter(c)}
              >
                {c}
              </button>
            ),
          )}
        </div>
        {featured ? (
          <>
            <article className="featured-story">
              <div>
                <span className="status-badge">
                  本期关注 · {featured.category}
                </span>
                <h2>
                  <Link to={`/news/${featured.id}`} className="title-link">
                    {featured.title}
                  </Link>
                </h2>
                <p>{featured.dek}</p>
                <Link to={`/news/${featured.id}`}>
                  阅读全文
                  <ArrowRight size={16} />
                </Link>
              </div>
              <aside className="story-visual">
                <img
                  src={storyImage(featured.id)}
                  alt="未来机甲与空间站概念视觉"
                  width="960"
                  height="720"
                />
                <p>保持好奇，也保持判断。</p>
                <span>关注来源、验证结论，再决定怎样用到自己的项目里。</span>
              </aside>
            </article>
            <div className="news-list">
              {rows.slice(1).map((a) => (
                <article key={a.id}>
                  <div className="article-meta">
                    <img
                      className="news-thumb"
                      src={storyImage(a.id)}
                      alt="文章主题概念图"
                      width="160"
                      height="110"
                      loading="lazy"
                    />
                    {a.category}
                    <br />
                    {a.date}
                  </div>
                  <div>
                    <h2>
                      <Link to={`/news/${a.id}`} className="title-link">
                        {a.title}
                      </Link>
                    </h2>
                    <p>{a.dek}</p>
                    <span className="small muted">
                      {a.author} · {a.readTime}
                    </span>
                  </div>
                  <Link to={`/news/${a.id}`} className="article-arrow">
                    <span className="sr-only">阅读 {a.title}</span>
                    <ArrowRight size={20} />
                  </Link>
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="empty">
            <h2>这个分类暂时没有内容</h2>
            <button
              className="button secondary"
              onClick={() => setFilter("全部")}
            >
              查看全部
            </button>
          </div>
        )}
      </div>
    </>
  );
}
export function NotFound() {
  return (
    <div className="container empty">
      <h1 tabIndex={-1}>没有找到这份内容</h1>
      <p>链接可能已变更，返回栏目继续探索。</p>
      <Link to="/">返回首页</Link>
    </div>
  );
}
