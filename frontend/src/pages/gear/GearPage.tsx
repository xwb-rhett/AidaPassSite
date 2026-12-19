import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, useSite } from "../../App";
import { equipment } from "../../data/brandContent";
import { Illustration, Missing, Outbound } from "../site/BrandCommon";
import Z1Product from "./Z1Product";
import { GearCatalog, GearImage } from "./GearCatalog";
import { GearBookmark, useGearBookmarks } from "./GearBookmark";
import { gearInventory, z1Item } from "./gearInventory";
function Loadout() {
  const { me, catalog, save, busy, notice } = useSite();
  // Historical records retain their original identities; new picks are not substituted.
  if (!me.bag.length) return null;
  return (
    <section className="ap-section">
      <h2>此前保存的配置清单</h2>
      <p className="ap-muted">
        历史清单仅供回看，不代表当前在售、报价或供货承诺。
      </p>
      {me.bag.map((item) => (
        <div className="ap-history-row" key={item.productId}>
          <span>
            {catalog.gear.find((g) => g.id === item.productId)?.name ||
              item.productId}{" "}
            × {item.quantity}
          </span>
          <button
            disabled={busy}
            onClick={async () => {
              const removed = item;
              if (
                await save((s) => ({
                  ...s,
                  bag: s.bag.filter((i) => i.productId !== item.productId),
                }))
              )
                notice("已移出历史清单", () => {
                  void save((s) => ({
                    ...s,
                    bag: s.bag.some((i) => i.productId === removed.productId)
                      ? s.bag
                      : [...s.bag, removed],
                  }));
                });
            }}
          >
            移除
          </button>
        </div>
      ))}
    </section>
  );
}
function BackToGear() {
  return (
    <Link to="/gear" className="gc-back">
      <ArrowLeft size={17} aria-hidden="true" /> <span>装备机库</span>
    </Link>
  );
}

export function Gear({ id }: { id?: string }) {
  const { catalog, me } = useSite();
  const bookmarks = useGearBookmarks();
  const products = gearInventory(catalog.gear);
  if (!id)
    return (
      <>
        <GearCatalog items={products} saved={bookmarks.saved} />
        <Loadout />
      </>
    );
  if (id === "bag")
    return (
      <section className="ap-section">
        <BackToGear />
        <h1>装备清单</h1>
        {me.bag.length ? <Loadout /> : <p>尚未保存配置。</p>}
      </section>
    );
  if (id === z1Item.id || id === "cybersignZ1")
    return (
      <div className="gc-product">
        <BackToGear />
        <Z1Product bookmarks={bookmarks} />
      </div>
    );
  const item = equipment.find((i) => i.id === id);
  if (item)
    return (
      <article className="ap-reading">
        <div className="ap-reading-main">
          <Link to="/gear" className="ap-action">
            ← 返回装备机库
          </Link>
          <div className="ap-kicker">{item.tag}</div>
          <h1 tabIndex={-1}>{item.name}</h1>
          <p className="ap-lede">{item.intro}</p>
          <Illustration src={item.image} />
          <h2>选购前确认</h2>
          <ol>
            {item.checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
          <div className="ap-note">
            <p>
              由品牌官网销售，本站不收款，不承诺库存与配送。下单前请核对价格、地区、税费和售后条款。
            </p>
            <Outbound href={item.url}>前往 {item.brand} 官网</Outbound>
          </div>
        </div>
        <aside className="ap-rail">
          <div className="ap-kicker">相关玩法</div>
          <Link to={item.related} className="ap-action">
            {item.id === "mechanical-keyboard"
              ? "看看键盘换装手记"
              : "从桌面信息屏开始"}{" "}
            <ArrowRight size={16} />
          </Link>
        </aside>
      </article>
    );
  const product = products.find(
    (p) => encodeURIComponent(p.id) === id || p.id === id,
  );
  if (!product) return <Missing />;
  return (
    <article className="gc-detail" key={product.id}>
      <BackToGear />
      <div className="gc-detail-body">
        <div className="gc-image">
          <GearImage item={product} priority />
        </div>
        <div>
          <div className="gc-meta">{product.category}</div>
          <h1 tabIndex={-1}>{product.name}</h1>
          {product.sample && (
            <p className="gc-notice">图片和参数仅供演示，尚未开放购买。</p>
          )}
          <p>{product.description || product.subtitle}</p>
          {product.specs.length > 0 && (
            <dl>
              {product.specs.map(({ label, value }, i) => (
                <div key={i}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <GearBookmark item={product} bookmarks={bookmarks} />
        </div>
      </div>
    </article>
  );
}
