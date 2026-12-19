import { useState } from "react";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Link, PageHeader, SampleNotice, useSite } from "../../App";
import { NotFound } from "./News";
import RequestForm from "./RequestForm";
const money = (n: number) =>
  new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" }).format(
    n,
  );
export default function Gear() {
  const { catalog, me, path, busy, save, notice } = useSite();
  const [filter, setFilter] = useState("全部"),
    [clear, setClear] = useState(false);
  const [featuredId, setFeaturedId] = useState(catalog.gear[0]?.id);
  const id = path.split("/")[2],
    product = catalog.gear.find((p) => p.id === id),
    count = me.bag.reduce((n, i) => n + i.quantity, 0);
  async function add(productId: string) {
    if (
      await save((s) => {
        const existing = s.bag.find((i) => i.productId === productId);
        return {
          ...s,
          bag: existing
            ? s.bag.map((i) =>
                i.productId === productId
                  ? { ...i, quantity: i.quantity + 1 }
                  : i,
              )
            : [...s.bag, { productId, quantity: 1 }],
        };
      })
    )
      notice("已加入配置清单，可继续比较装备");
  }
  async function remove(productId: string) {
    const previous = me.bag.find((i) => i.productId === productId);
    if (
      await save((s) => ({
        ...s,
        bag: s.bag.filter((i) => i.productId !== productId),
      }))
    )
      notice("已移出配置清单", () => {
        if (previous)
          void save((s) => ({
            ...s,
            bag: s.bag.some((i) => i.productId === productId)
              ? s.bag
              : [...s.bag, previous],
          }));
      });
  }
  const bagLink = (
    <Link to="/gear/bag" className="button secondary">
      <ShoppingBag size={17} />
      配置清单 ({count})
    </Link>
  );
  if (id === "bag") {
    const rows = me.bag.map((i) => ({
        ...i,
        product: catalog.gear.find((p) => p.id === i.productId),
      })),
      total =
        rows.reduce(
          (sum, i) =>
            sum +
            (i.product ? Math.round(i.product.price * 100) * i.quantity : 0),
          0,
        ) / 100;
    return (
      <>
        <PageHeader
          title="你的配置清单"
          description="给灵感配一套工具。价格仅供参考，提交咨询不会扣款。"
        />
        <div className="container section">
          <Link to="/gear">继续探索装备</Link>
          <SampleNotice />
          {rows.length ? (
            <div className="bag-layout">
              <div>
                {rows.map((i) => (
                  <article className="bag-item" key={i.productId}>
                    {i.product && (
                      <img
                        src={i.product.image}
                        alt={i.product.name}
                        width="120"
                        height="90"
                      />
                    )}
                    <div>
                      <h2>
                        {i.product ? (
                          <Link
                            to={`/gear/${i.productId}`}
                            className="title-link"
                          >
                            {i.product.name}
                          </Link>
                        ) : (
                          "此装备暂不可用"
                        )}
                      </h2>
                      <p>
                        {i.product
                          ? `${money(i.product.price)} / 件`
                          : "提交前请移除不可用条目"}
                      </p>
                      <div className="quantity">
                        <button
                          className="icon-button"
                          disabled={busy || i.quantity <= 1}
                          aria-label={`减少 ${i.product?.name || "装备"} 数量`}
                          onClick={() =>
                            save((s) => ({
                              ...s,
                              bag: s.bag.map((b) =>
                                b.productId === i.productId
                                  ? { ...b, quantity: b.quantity - 1 }
                                  : b,
                              ),
                            }))
                          }
                        >
                          <Minus size={16} />
                        </button>
                        <span aria-label="数量">{i.quantity}</span>
                        <button
                          className="icon-button"
                          disabled={busy || i.quantity >= 99}
                          aria-label={`增加 ${i.product?.name || "装备"} 数量`}
                          onClick={() =>
                            save((s) => ({
                              ...s,
                              bag: s.bag.map((b) =>
                                b.productId === i.productId
                                  ? { ...b, quantity: b.quantity + 1 }
                                  : b,
                              ),
                            }))
                          }
                        >
                          <Plus size={16} />
                        </button>
                        <button
                          className="icon-button"
                          disabled={busy}
                          aria-label={`移除 ${i.product?.name || "装备"}`}
                          onClick={() => remove(i.productId)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                    <strong>
                      {i.product
                        ? money(
                            (Math.round(i.product.price * 100) * i.quantity) /
                              100,
                          )
                        : "—"}
                    </strong>
                  </article>
                ))}
                <div className="actions">
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (!clear) {
                        setClear(true);
                        return;
                      }
                      if (await save((s) => ({ ...s, bag: [] }))) {
                        setClear(false);
                        notice("配置清单已清空");
                      }
                    }}
                  >
                    {clear ? "确认清空全部装备" : "清空配置清单"}
                  </button>
                  {clear && (
                    <button
                      className="text-link"
                      onClick={() => setClear(false)}
                    >
                      保留清单
                    </button>
                  )}
                </div>
              </div>
              <aside className="detail-aside">
                <h2>参考合计</h2>
                <p className="price">{money(total)}</p>
                <p className="small muted">
                  不包含运费、税费或未确认的附加费用；最终以实际报价为准。
                </p>
                <RequestForm kind="inquiry" />
              </aside>
            </div>
          ) : (
            <div className="empty">
              <ShoppingBag size={36} />
              <h2>还没有加入装备</h2>
              <p>先看看哪些工具适合你的项目。</p>
              <Link to="/gear" className="button">
                探索装备
                <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </div>
      </>
    );
  }
  if (id)
    return product ? (
      <>
        <PageHeader title={product.name} description={product.subtitle}>
          {bagLink}
        </PageHeader>
        <div className="container section">
          <SampleNotice />
          <Link to="/gear">返回装备</Link>
          <div className="product-detail">
            <div className="product-image">
              <img
                src={product.image}
                alt={`${product.name} 的概念展示图`}
                width="960"
                height="720"
              />
              <p className="small muted">
                概念展示图 · 实物、规格与供货情况待确认
              </p>
            </div>
            <div>
              <span className="status-badge">{product.category}</span>
              <h2>为你的创造，添一件工具</h2>
              <p>{product.description}</p>
              <p className="price">
                {money(product.price)}
                <small>参考价</small>
              </p>
              <button
                className="button"
                disabled={busy}
                onClick={() => add(product.id)}
              >
                {busy ? "正在保存…" : "加入配置清单"}
                <Plus size={17} />
              </button>
              <h3>为什么值得探索</h3>
              <p>{product.whyCurated}</p>
              <p className="small muted">
                装备与权益当前为示例，不承诺现货或赠送算力。
              </p>
            </div>
          </div>
          <section className="spec-section">
            <h2>规格参考</h2>
            <dl className="spec-grid">
              {product.specs.map((s) => (
                <div key={s.label}>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </>
    ) : (
      <NotFound />
    );
  const rows = catalog.gear.filter(
      (p) => filter === "全部" || p.category === filter,
    ),
    hero = catalog.gear.find((p) => p.id === featuredId) || catalog.gear[0];
  return (
    <>
      <PageHeader
        title="装备"
        description="有用，也有自己的风格。为下一份作品找到趁手的工具。"
      >
        {bagLink}
      </PageHeader>
      <div className="container section">
        <SampleNotice />
        <div
          className="equipment-selector"
          role="group"
          aria-label="切换主推装备"
        >
          {catalog.gear.map((p, i) => (
            <button
              key={p.id}
              aria-pressed={featuredId === p.id}
              onClick={() => setFeaturedId(p.id)}
            >
              <img src={p.image} alt="" width="64" height="48" />
              <span>
                <small>装备 0{i + 1}</small>
                {p.name}
              </span>
            </button>
          ))}
        </div>
        {hero && (
          <article className="gear-feature">
            <Link to={`/gear/${hero.id}`} className="feature-photo">
              <img
                src={hero.image}
                alt={`${hero.name} 概念展示图`}
                width="960"
                height="720"
              />
            </Link>
            <div>
              <span className="status-badge">本期装备 · 概念展示</span>
              <h2>{hero.name}</h2>
              <p>{hero.description}</p>
              <dl className="equipment-readout">
                {hero.specs.slice(0, 2).map((s) => (
                  <div key={s.label}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="price">
                {money(hero.price)}
                <small>参考价</small>
              </p>
              <Link to={`/gear/${hero.id}`} className="button">
                看看这件装备
                <ArrowRight size={16} />
              </Link>
            </div>
          </article>
        )}
        <div className="filter-row" role="group" aria-label="装备分类">
          {["全部", ...new Set(catalog.gear.map((p) => p.category))].map(
            (c) => (
              <button
                className="filter"
                aria-pressed={filter === c}
                key={c}
                onClick={() => setFilter(c)}
              >
                {c}
              </button>
            ),
          )}
        </div>
        <div className="product-grid">
          {rows.map((p) => (
            <article key={p.id}>
              <Link to={`/gear/${p.id}`} className="product-photo">
                <img
                  loading="lazy"
                  src={p.image}
                  alt={`${p.name} 概念展示图`}
                  width="640"
                  height="480"
                />
              </Link>
              <div className="product-copy">
                <span className="small muted">{p.category} · 概念展示</span>
                <h2>
                  <Link to={`/gear/${p.id}`} className="title-link">
                    {p.name}
                  </Link>
                </h2>
                <p>{p.subtitle}</p>
                <div className="product-bottom">
                  <strong>
                    {money(p.price)} <small>参考价</small>
                  </strong>
                  <button
                    className="icon-button"
                    disabled={busy}
                    onClick={() => add(p.id)}
                    aria-label={`加入 ${p.name} 到配置清单`}
                  >
                    <Plus size={20} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {!rows.length && <p className="empty">暂时没有这个分类的装备。</p>}
      </div>
    </>
  );
}
