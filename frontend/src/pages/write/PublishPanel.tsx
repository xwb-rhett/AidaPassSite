import { useState, type ReactNode } from "react";
import { Check, Crop, ChevronDown, ImagePlus, Send } from "lucide-react";
import { categories } from "@aidapass/shared/sections";
import type { Draft } from "./useDrafts";
import type { ArticleSection } from "@aidapass/shared/types";
import { art } from "../../data/brandContent";
import { Modal } from "./ComposerTools";
import { parseImages } from "@aidapass/shared/articleImages";
import { UploadImage } from "../../shared/components/UploadImage";
import type { ArticleRole } from "../../shared/api/profile";
import { publicationMode } from "../site/articlePolicy";

type Props = {
  editorial?: ReactNode;
  textOnly?: boolean;
  draft: Draft;
  member?: { name: string | null; retry: () => void };
  articleRole?: ArticleRole;
  hasPublishedVersion?: boolean;
  reviewNote?: string | null;
  onExport: () => void;
  saveDraft: boolean;
  setSaveDraft?: (value: boolean) => void;
  submitLabel: string;
  change: (next: Partial<Draft>) => void;
  excerpt: string;
  consent: boolean;
  confirm: (value: boolean) => void;
  busy: boolean;
  onCover: (src?: string) => void;
  onSubmit: () => void;
};
export function PublishPanel({
  editorial,
  textOnly,
  draft: d,
  member,
  articleRole,
  hasPublishedVersion,
  reviewNote,
  onExport,
  saveDraft,
  setSaveDraft,
  submitLabel,
  change,
  excerpt,
  consent,
  confirm,
  busy,
  onCover,
  onSubmit,
}: Props) {
  const [more, setMore] = useState(false),
    [picking, pick] = useState(false);
  const [auto, toggle] = useState(!d.summary);
  if (!member) {
    const hasText = !!(d.title.trim() || d.body.trim());
    return (
      <div className="write-publish">
        <h1>登录后投稿</h1>
        <p className="wc-doc-title">投稿和上传图片需要登录。</p>
        {hasText && (
          <p>
            当前草稿只保存在本机游客空间。请先导出
            Markdown，登录后在编辑器中导入，继续写作。
          </p>
        )}
        <div className="wc-row wc-actions wc-guest-actions">
          {hasText && (
            <button className="wc-btn" onClick={onExport}>
              导出 Markdown
            </button>
          )}
          <a
            className="ap-primary"
            href={"/login.html?next=/write/" + d.section}
          >
            登录或注册
          </a>
        </div>
      </div>
    );
  }
  const mode = publicationMode(d.section, articleRole);
  const tags = categories[d.section];
  const sources = Array.from(new Set(parseImages(d.body).map((i) => i.src)));
  const covers = editorial
    ? sources
    : Array.from(
        new Set([
          ...sources,
          art.orbit,
          art.cockpit,
          art.core,
          art.cube,
          art.keyboard,
          art.pet,
        ]),
      );
  const list: ArticleSection[] = ["news", "literacy"];
  const visibility = d.visibility ?? "public";
  const switchTo = (section: ArticleSection) => {
    if (section === d.section) return;
    change({
      section,
      tag: (categories[section] as readonly string[]).includes(d.tag)
        ? d.tag
        : categories[section][0],
    });
    setMore(false);
    confirm(false);
  };
  return (
    <div className="write-publish">
      <h1>{editorial ? "稿件设置" : "发布设置"}</h1>
      <p className="wc-doc-title">{d.title}</p>
      {reviewNote && <p className="wc-review-note">退回原因　{reviewNote}</p>}
      {!editorial && (
        <div className="wc-field">
          <b>发布到</b>
          <div className="wc-row wc-chips">
            {list.map((s) => (
              <button
                key={s}
                className="write-chip"
                aria-pressed={s === d.section}
                onClick={() => switchTo(s)}
              >
                {s === "news" ? "前线资讯" : "玩家基地"}
                {s === d.section && <Check size={15} />}
              </button>
            ))}
          </div>
        </div>
      )}
      {!textOnly && (
        <>
          <div className="wc-field">
            <b>内容分类</b>
            <div className="wc-row wc-chips">
              {tags
                .filter((tag, i) => more || i < 4 || tag === d.tag)
                .map((tag) => (
                  <button
                    className="write-chip"
                    key={tag}
                    aria-pressed={d.tag === tag}
                    onClick={() => change({ tag })}
                  >
                    {tag}
                  </button>
                ))}
              <button
                className="wc-link"
                aria-expanded={more}
                onClick={() => setMore(!more)}
              >
                {more ? "收起" : "更多"}
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
          <div className="wc-field">
            <b>封面</b>
            <div className="wc-row wc-cover">
              {d.cover ? (
                <UploadImage src={d.cover} alt="当前封面" />
              ) : (
                <button className="wc-blank" onClick={() => pick(true)}>
                  <ImagePlus size={21} />
                  选择封面
                </button>
              )}
              <div>
                {d.cover
                  ? sources.includes(d.cover)
                    ? "来自正文第 " + (sources.indexOf(d.cover) + 1) + " 张图片"
                    : "自选封面"
                  : "纯文字展示"}
                <div className="wc-row wc-cover-options">
                  {!d.cover && sources.length > 0 && (
                    <button
                      className="wc-link"
                      onClick={() => change({ cover: sources[0] })}
                    >
                      使用首图
                    </button>
                  )}
                  {d.cover && (
                    <button
                      className="wc-link"
                      onClick={() => onCover(d.cover!)}
                    >
                      <Crop size={15} />
                      调整裁切
                    </button>
                  )}
                  {d.cover ? (
                    <>
                      <button className="wc-link" onClick={() => pick(true)}>
                        更换
                      </button>
                      <button
                        className="wc-link"
                        onClick={() => change({ cover: null })}
                      >
                        移除
                      </button>
                    </>
                  ) : (
                    <button className="wc-link" onClick={() => onCover()}>
                      上传封面
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      <div className="wc-field">
        <label htmlFor="wc-summary">
          <b>摘要</b>
        </label>
        <div>
          <textarea
            id="wc-summary"
            rows={3}
            className="write-summary"
            maxLength={160}
            value={auto ? excerpt : d.summary}
            placeholder="用一句话介绍这篇内容"
            onChange={(e) => {
              toggle(false);
              change({ summary: e.target.value });
            }}
          />
          <div className="wc-row wc-summary-status">
            <button
              className="wp-follow"
              role="switch"
              aria-checked={auto}
              onClick={() => {
                change({ summary: auto ? excerpt : "" });
                toggle(!auto);
              }}
            >
              <span className="wc-toggle" />
              随正文更新
            </button>
            <span>{(auto ? excerpt : d.summary).length}/160</span>
          </div>
        </div>
      </div>
      {editorial ?? (
        <>
          <div className="wc-field">
            <b>公开署名</b>
            <div className="wc-row" role="status">
              {member.name === null ? (
                "正在读取公开昵称…"
              ) : member.name ? (
                <span style={{ overflowWrap: "anywhere" }}>
                  {member.name} · 与个人主页同步
                </span>
              ) : (
                <>
                  未能读取公开昵称
                  <button
                    type="button"
                    className="wc-link"
                    onClick={member.retry}
                  >
                    重试
                  </button>
                </>
              )}
            </div>
          </div>
          {setSaveDraft && (
            <div className="wc-field">
              <b>撤回稿</b>
              <div
                className="wc-row wc-chips"
                role="group"
                aria-label="撤回稿操作"
              >
                {[false, true].map((save) => (
                  <button
                    key={String(save)}
                    className="write-chip"
                    aria-pressed={saveDraft === save}
                    onClick={() => {
                      setSaveDraft(save);
                      confirm(false);
                    }}
                  >
                    {save
                      ? "仅保存草稿"
                      : mode === "review" && visibility === "public"
                        ? "重新送审"
                        : "重新发布"}
                    {saveDraft === save && <Check size={15} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="wc-field">
            <b>{saveDraft ? "发布后可见" : "可见范围"}</b>
            <div>
              <div
                className="wc-row wc-chips"
                role="group"
                aria-label="可见范围"
              >
                {(["public", "private"] as const).map((value) => (
                  <button
                    key={value}
                    className="write-chip"
                    aria-pressed={visibility === value}
                    onClick={() => {
                      change({ visibility: value });
                      confirm(false);
                    }}
                  >
                    {value === "public" ? "公开" : "仅自己可见"}
                    {visibility === value && <Check size={15} />}
                  </button>
                ))}
              </div>
              {(visibility === "private" || saveDraft) && (
                <p className="wc-setting-note">
                  其他公开稿件共用的图片仍可见，已下载或缓存的副本无法收回。
                </p>
              )}
            </div>
          </div>
          <div className="wc-field">
            <b>评论设置</b>
            <div className="wc-row wc-chips">
              <button
                className="wp-follow wc-comments"
                role="switch"
                aria-checked={d.commentsEnabled !== false}
                onClick={() =>
                  change({ commentsEnabled: d.commentsEnabled === false })
                }
              >
                <span className="wc-toggle" />
                允许评论
              </button>
              {(visibility === "private" || saveDraft) && (
                <span className="wc-setting-note">公开后生效</span>
              )}
            </div>
          </div>
          <label className="write-consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => confirm(e.target.checked)}
            />
            <span>
              我确认内容为原创或已获授权，且不含他人隐私。
              <small>
                {mode === "blocked"
                  ? "该账号不能向此栏目投稿。"
                  : saveDraft
                    ? "保存到个人主页的草稿中，其他人不可见。"
                    : visibility === "private"
                      ? hasPublishedVersion
                        ? "原公开版本将撤下，仅自己可见。"
                        : "仅自己可见，可在个人主页管理。"
                      : mode === "review"
                        ? hasPublishedVersion
                          ? "审核通过后替换公开版本，审核期间原版仍可见。"
                          : "前线投稿审核通过后公开。可在「我的发布」查看进度。"
                        : "发布后所有人可见，可在个人主页管理。"}
              </small>
            </span>
          </label>
          <div className="wc-actions wc-row wc-publish-actions">
            <button
              className="wc-btn prime ap-primary"
              disabled={busy || !consent || !member.name || mode === "blocked"}
              onClick={onSubmit}
            >
              <Send size={15} />
              {submitLabel}
            </button>
          </div>
        </>
      )}
      {picking && (
        <Modal title="选择封面" close={() => pick(false)}>
          <div className="wc-choices">
            <button
              onClick={() => {
                pick(false);
                onCover();
              }}
            >
              <ImagePlus />
              上传封面
            </button>
            {covers.map((src, i) => (
              <button
                key={src}
                onClick={() => {
                  change({ cover: src });
                  pick(false);
                }}
              >
                <UploadImage src={src} alt="" />
                {i < sources.length
                  ? "正文图 " + (i + 1)
                  : "预设图 " + (i - sources.length + 1)}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
