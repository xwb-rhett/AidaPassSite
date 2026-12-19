import type { Draft } from "../../../shared/api/ai";
import { reviewSources } from "../../../shared/api/operations";

function Source({ url, title }: { url?: string; title: string }) {
  const [href] = reviewSources(url ? [url] : []);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {title || new URL(href).hostname} ↗
    </a>
  ) : (
    <>{title}</>
  );
}

export function PressReport({ report }: Pick<Draft, "report">) {
  if (!report) return null;
  return (
    <div className="wc-field">
      <b>采编核验记录</b>
      <div className="ai-report">
        <p className="wc-setting-note">
          以下为生成时的记录，编辑后不会自动更新。保存草稿后请人工复核事实、来源及图片许可。
        </p>
        {!!report.checks.length && (
          <div className="ai-report-checks">
            <strong>质检提醒</strong>
            {report.checks.map((item, i) => (
              <p key={i}>{item}</p>
            ))}
          </div>
        )}
        {!!report.sources.length && (
          <div>
            <strong>参考资料</strong>
            {report.sources.map((item, i) => (
              <p key={i}>
                <Source url={item.url} title={item.title} />
                {item.publishedAt && (
                  <span> · {item.publishedAt.slice(0, 10)}</span>
                )}
                {item.quote && (
                  <>
                    <br />
                    <q>{item.quote}</q>
                  </>
                )}
              </p>
            ))}
          </div>
        )}
        {!!report.images.length && (
          <div>
            <strong>配图与署名</strong>
            {report.images.map((item, i) => (
              <p key={i}>
                <Source url={item.source} title={item.credit} />
                {[item.creator, item.license]
                  .filter(Boolean)
                  .map((value, j) => (
                    <span key={j}> · {value}</span>
                  ))}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
