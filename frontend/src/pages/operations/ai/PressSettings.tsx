import {
  artStyles,
  artTextLimit,
  type ArtDirection,
} from "@aidapass/shared/artDirection";
import {
  imageProviders,
  type AiStatus,
  type ToolConfig,
} from "../../../shared/api/ai";
import type { PressOptions } from "../../../shared/api/aiJobs";

export const defaultPress: PressOptions = {
  query: "",
  days: 3,
  sites: [],
  count: 1,
  length: "standard",
  images: "commons",
  imageCount: 1,
};
const lengths = {
  brief: "简讯 · 400–600 字",
  standard: "标准 · 800–1200 字",
  deep: "深度 · 1500–2200 字",
};
const images = {
  none: "不配图",
  commons: "Wikimedia Commons",
  generate: "AI 生图",
  auto: "优先图库，AI 补图",
};
const sites = {
  "github.com": "GitHub",
  "reddit.com": "Reddit",
  "x.com": "X",
  "youtube.com": "YouTube",
  "kickstarter.com": "Kickstarter",
};

const artFields = [
  ["prompt", "生图提示词", "例如，蓝白配色，简洁的几何造型"],
  ["negative", "反向提示词", "填写要避免的元素，例如霓虹光效、拥挤的背景"],
  ["cover", "封面图要求", "例如，突出一个主体，四周留白"],
  ["inline", "正文插图要求", "例如，用不同场景展示技术的实际用途"],
] as const;

type PressFieldProps = {
  options: PressOptions;
  change: (p: PressOptions) => void;
};

export function generatesImages(options: PressOptions) {
  return options.images === "generate" || options.images === "auto";
}

function ArtFields({ options, change }: PressFieldProps) {
  const art = options.art;
  const update = (patch: ArtDirection) =>
    change({ ...options, art: { ...art, ...patch } });
  return (
    <>
      <label>
        图片风格
        <select
          value={art?.style ?? "flat"}
          onChange={(e) =>
            update({ style: e.target.value as ArtDirection["style"] })
          }
        >
          {Object.entries(artStyles).map(([style, label]) => (
            <option key={style} value={style}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p className="op-help">
        {art?.style === "custom" && "自定义时可在生图提示词里描述画风。"}
        以下各项选填，每项最多 {artTextLimit} 字，仅发送给生图服务。生成 16:9
        横图，避免文字、品牌标志和真实新闻现场。
      </p>
      <div className="op-grant ai-art">
        {artFields.map(([key, label, placeholder]) =>
          key === "inline" && options.imageCount === 1 ? null : (
            <label key={key}>
              {label}
              <textarea
                rows={2}
                maxLength={artTextLimit}
                placeholder={placeholder}
                value={art?.[key] ?? ""}
                onChange={(e) => update({ [key]: e.target.value })}
              />
            </label>
          ),
        )}
      </div>
      {options.imageCount === 1 && (
        <p className="op-help">每篇选 2 或 3 张图片时，可设置正文插图要求。</p>
      )}
    </>
  );
}

export function SearchKeywords({ options, change }: PressFieldProps) {
  return (
    <label>
      搜索关键词
      <input
        required
        minLength={2}
        maxLength={160}
        placeholder="例如，开源 AI 智能体、端侧推理"
        value={options.query}
        onChange={(e) => change({ ...options, query: e.target.value })}
      />
    </label>
  );
}

export function ArticleCount({ options, change }: PressFieldProps) {
  return (
    <label>
      每次篇数
      <select
        value={options.count}
        onChange={(e) => change({ ...options, count: Number(e.target.value) })}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n} 篇
          </option>
        ))}
      </select>
    </label>
  );
}

export function ArticleLength({ options, change }: PressFieldProps) {
  return (
    <label>
      文章篇幅
      <select
        value={options.length}
        onChange={(e) =>
          change({
            ...options,
            length: e.target.value as PressOptions["length"],
          })
        }
      >
        {Object.entries(lengths).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PressFields({ options, change }: PressFieldProps) {
  const selected = options.sites;
  return (
    <>
      <SearchKeywords options={options} change={change} />
      <div className="op-grant">
        <label>
          检索范围
          <select
            value={options.days}
            onChange={(e) =>
              change({
                ...options,
                days: Number(e.target.value) as PressOptions["days"],
              })
            }
          >
            {[1, 3, 7].map((day) => (
              <option key={day} value={day}>
                近 {day} 天
              </option>
            ))}
          </select>
        </label>
        <ArticleCount options={options} change={change} />
      </div>
      <fieldset className="ai-pick">
        <legend>
          限定站点 <span className="op-help">（不选则不限站点）</span>
        </legend>
        <div className="ai-press-sites">
          {Object.entries(sites).map(([domain, name]) => (
            <label key={domain}>
              <input
                type="checkbox"
                checked={selected.includes(domain)}
                onChange={(e) =>
                  change({
                    ...options,
                    sites: e.target.checked
                      ? [...selected, domain]
                      : selected.filter((site) => site !== domain),
                  })
                }
              />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <ArticleLength options={options} change={change} />
      <PictureFields options={options} change={change} />
    </>
  );
}

export function PictureFields({ options, change }: PressFieldProps) {
  return (
    <>
      <div className="op-grant">
        <label className="ai-image-source">
          配图方式
          <select
            value={options.images}
            onChange={(e) =>
              change({
                ...options,
                images: e.target.value as PressOptions["images"],
              })
            }
          >
            {Object.entries(images).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {options.images !== "none" && (
          <label>
            每篇图片数
            <select
              value={options.imageCount}
              onChange={(e) =>
                change({
                  ...options,
                  imageCount: Number(
                    e.target.value,
                  ) as PressOptions["imageCount"],
                })
              }
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n} 张
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {generatesImages(options) && (
        <ArtFields options={options} change={change} />
      )}
      {options.images !== "none" && (
        <p className="op-help">
          首图用作封面。配图不足时保留正文，在核验记录中提醒补图。
        </p>
      )}
    </>
  );
}

export type PressContext = {
  status: AiStatus;
  tools?: ToolConfig;
  configure: () => void;
  authorize: () => void;
};

export function pressBudget(
  options: PressOptions,
  status: AiStatus,
  tools?: ToolConfig,
) {
  const calls = options.count + 1;
  const generated = generatesImages(options)
    ? options.count * options.imageCount
    : 0;
  const missing = [];
  if (!tools?.search) missing.push("Tavily 检索密钥");
  if (generated && !tools?.images) missing.push("生图服务商密钥");
  const grant = !status.writer?.active;
  const lowText = !!status.model && status.dailyLimit - status.used < calls;
  const lowImages =
    !!generated &&
    !!tools?.images &&
    tools.imageLimit - tools.imageUsed < generated;
  const noSearch = !!window.__AIDAPASS_DEMO__ || !tools?.search || grant;
  const unavailable = noSearch || !!missing.length;
  return {
    calls,
    generated,
    missing,
    grant,
    lowText,
    lowImages,
    // One planning call and one article are the minimum for a manual run.
    cannotStart: noSearch || status.dailyLimit - status.used < 2,
    unavailable,
    blocked: unavailable || lowText || lowImages,
  };
}

export function PressUsage({
  options,
  status,
  tools,
  configure,
  authorize,
  detail = false,
  running = false,
}: PressContext & {
  options: PressOptions;
  detail?: boolean;
  running?: boolean;
}) {
  const { calls, generated, missing, grant, lowText, lowImages } = pressBudget(
    options,
    status,
    tools,
  );
  if (window.__AIDAPASS_DEMO__)
    return <p className="op-held">演示环境无法联网成稿。</p>;
  return (
    <div className="ai-press-usage">
      {detail && (
        <>
          <p>
            <strong>联网成稿</strong>　{options.query}
          </p>
          <p>
            近 {options.days} 天 · {options.sites.join("、") || "不限站点"} ·{" "}
            {options.count} 篇 · {lengths[options.length]} ·{" "}
            {images[options.images]}
            {options.images !== "none" && " 每篇 " + options.imageCount + " 张"}
            {!!generated && " · " + artStyles[options.art?.style ?? "flat"]}
          </p>
        </>
      )}
      <p>
        每次最多调用文本模型 {calls} 次
        {generated ? "，AI 生图 " + generated + " 张" : ""}
        {!!generated &&
          tools?.images &&
          "（" + imageProviders[tools.imageProvider].model + "）"}
        。检索与生成可能产生费用。
      </p>
      {options.images === "auto" && (
        <p>
          仅在图库正常返回且没有合适图片时使用 AI 补图。图库故障时保留正文。
        </p>
      )}
      {!running && (
        <>
          {!!missing.length && (
            <p className="op-held">缺少 {missing.join("、")}。</p>
          )}
          {lowImages && (
            <p className="op-held">
              今日生图额度不足 {generated} 张，请调整上限或配图方式。
            </p>
          )}
          {lowText && (
            <p className="op-held">今日全站剩余模型调用不足 {calls} 次。</p>
          )}
          {grant && <p className="op-held">尚无有效采编授权。</p>}
          <div className="op-buttons">
            {(!!missing.length || lowImages) && (
              <button
                className="op-link op-column"
                type="button"
                onClick={configure}
              >
                配置采编工具
              </button>
            )}
            {grant && (
              <button
                className="op-link op-column"
                type="button"
                onClick={authorize}
              >
                开通采编授权
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
