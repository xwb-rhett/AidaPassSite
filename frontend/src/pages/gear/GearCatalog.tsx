import { useLayoutEffect, useState } from "react";
import { ArrowRight, Bookmark, Box, Search } from "lucide-react";
import { Link } from "../../App";
import { EditionBar, type FeedView } from "../site/EditionBar";
import { showSamples, setSamples } from "../site/samplePreference";
import {
  featuredGear,
  gearPageSize,
  selectGear,
  z1Item,
  type GearItem,
} from "./gearInventory";
import "./catalog.css";

type CatalogView = FeedView & {
  samples: boolean;
  savedOnly: boolean;
  limit: number;
};
function initialView(): CatalogView {
  const last = history.state?.gearView;
  return {
    q: "",
    tag: "",
    savedOnly: false,
    list: false,
    limit: gearPageSize,
    ...last,
    samples: showSamples(last?.samples),
  };
}

export function GearImage({
  item,
  priority = false,
}: {
  item: GearItem;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !item.image)
    return (
      <span className="gc-missing" aria-hidden="true">
        <Box size={34} strokeWidth={1.4} />
      </span>
    );
  return (
    <img
      alt=""
      src={item.image}
      loading={priority ? "eager" : "lazy"}
      onError={() => setFailed(true)}
    />
  );
}

function Feature({ item }: { item: GearItem }) {
  return (
    <article className="gc-feature">
      <Link to={"/gear/" + encodeURIComponent(item.id)} className="gc-cover">
        <GearImage item={item} priority />
        <div>
          <span>
            {item.category}
            {item.id === z1Item.id && (
              <>
                <i aria-hidden="true" />
                尚未开售
              </>
            )}
          </span>
          <h2>{item.name}</h2>
          <div className="gc-subtitle">
            {item.subtitle && <p>{item.subtitle}</p>}
            <ArrowRight size={20} aria-hidden="true" />
          </div>
        </div>
      </Link>
    </article>
  );
}

function Card({ item, activeTag }: { item: GearItem; activeTag: string }) {
  const status = item.sample
    ? "演示"
    : item.id === z1Item.id
      ? "尚未开售"
      : null;
  const showCategory = activeTag !== item.category;
  return (
    <article className="gc-card">
      <Link to={"/gear/" + encodeURIComponent(item.id)} className="gc-link">
        <div className="gc-image">
          <GearImage item={item} />
        </div>
        <div className="gc-copy">
          {(showCategory || status) && (
            <div className="gc-meta">
              {showCategory && <span>{item.category}</span>}
              {status && <span className="gc-status">{status}</span>}
            </div>
          )}
          <h2>{item.name}</h2>
          {item.subtitle && <p>{item.subtitle}</p>}
        </div>
      </Link>
    </article>
  );
}

export function GearCatalog({
  items,
  saved,
}: {
  items: GearItem[];
  saved: ReadonlySet<string>;
}) {
  const [view, setView] = useState(initialView);
  const { q, tag, list, samples, savedOnly, limit } = view;
  const { tags, results } = selectGear(items, view, saved);
  const hasSamples = items.some((item) => item.sample);
  const filtered = !!(q.trim() || tag);
  const feature =
    !filtered && !savedOnly && !list ? featuredGear(results) : undefined;
  const rest = feature
    ? results.filter((item) => item.id !== feature.id)
    : results;
  const cards = rest.slice(0, limit);

  useLayoutEffect(() => {
    const top = history.state?.scrollTop;
    if (top && !location.hash) window.scrollTo({ top, behavior: "instant" });
  }, []);
  useLayoutEffect(() => {
    history.replaceState({ ...history.state, gearView: view }, "");
  }, [view]);

  function update(values: Partial<CatalogView>) {
    if (values.samples !== undefined) setSamples(values.samples);
    setView((last) => ({ ...last, limit: gearPageSize, ...values }));
  }
  return (
    <section className="edition gear-catalog">
      <EditionBar
        section="gear"
        tags={tags}
        view={view}
        displayOption={
          hasSamples && (
            <label>
              <input
                type="checkbox"
                checked={samples}
                onChange={(e) => update({ samples: e.target.checked })}
              />
              含演示装备
            </label>
          )
        }
        update={update}
        action={
          <button
            className="ap-primary gc-saved"
            type="button"
            aria-pressed={savedOnly}
            onClick={() => update({ savedOnly: !savedOnly })}
          >
            <Bookmark
              size={16}
              aria-hidden="true"
              fill={savedOnly ? "currentColor" : "none"}
            />
            我的收藏
          </button>
        }
      />
      {feature && <Feature item={feature} />}
      <p className="sr-only" role="status">
        {savedOnly ? "收藏中" : "目录中"}找到 {results.length} 款装备
      </p>
      {cards.length > 0 && (
        <div className={list ? "gc-list" : "gc-grid"}>
          {cards.map((item) => (
            <Card key={item.id} item={item} activeTag={tag} />
          ))}
        </div>
      )}
      {!results.length && (
        <div className="ed-empty">
          {savedOnly && !filtered ? (
            <Bookmark size={30} />
          ) : (
            <Search size={30} />
          )}
          <h2>
            {filtered
              ? "没有找到符合条件的装备"
              : savedOnly
                ? "暂无可显示的收藏"
                : "暂无装备"}
          </h2>
          {filtered && (
            <button
              type="button"
              className="ap-secondary"
              onClick={() => update({ q: "", tag: "" })}
            >
              清除筛选
            </button>
          )}
          {savedOnly && (
            <button
              type="button"
              className="ap-primary"
              onClick={() => update({ savedOnly: false, q: "", tag: "" })}
            >
              浏览全部装备
            </button>
          )}
        </div>
      )}
      {rest.length > limit && (
        <div className="ed-bottom">
          <button
            type="button"
            className="ap-secondary"
            onClick={() => update({ limit: limit + gearPageSize })}
          >
            加载更多装备
          </button>
        </div>
      )}
      {!samples && hasSamples && (
        <div className="ed-bottom">
          <button
            className="ed-examples"
            type="button"
            onClick={() => update({ samples: true })}
          >
            显示演示装备
          </button>
        </div>
      )}
    </section>
  );
}
