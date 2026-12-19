import type { GearProduct } from "@aidapass/shared/catalog";
import { featuredGear, gearInventory, z1Item } from "../gear/gearInventory";
import type { Entry } from "../site/useLiveFeed";

export type PickLink = { title: string; href: string; summary?: string };
export type HomeSection = {
  path: string;
  title: string;
  code: string;
  color: string;
  picks: PickLink[];
  empty?: string;
};

// Lead with different topics from recent posts with a substantive summary.
function articlePicks(items: Entry[], count: number): PickLink[] {
  const tags = new Set<string>();
  const first: Entry[] = [];
  const rest: Entry[] = [];
  const brief: Entry[] = [];
  for (const item of items) {
    if (item.summary.trim().length < 10) {
      brief.push(item);
      continue;
    }
    (tags.has(item.tag) ? rest : first).push(item);
    tags.add(item.tag);
  }
  return first
    .concat(rest, brief)
    .slice(0, count)
    .map((item) => ({
      title: item.title,
      href: "/" + item.section + "/" + encodeURIComponent(item.id),
      summary: item.summary,
    }));
}

export function homeSections(
  news: Entry[] | undefined,
  posts: Entry[],
  gear: GearProduct[],
  newsUnavailable = false,
): HomeSection[] {
  const products = gearInventory(gear).filter((item) => !item.sample);
  const lead = featuredGear(products);
  const picks = lead
    ? [lead, ...products.filter((item) => item !== lead)]
    : products;
  return [
    {
      path: "/news",
      title: "前线",
      code: "FRONTLINE",
      color: "blue",
      picks: articlePicks(news ?? [], 3),
      empty: newsUnavailable
        ? "资讯暂时无法加载"
        : news
          ? "暂无已发布的资讯"
          : "正在读取资讯…",
    },
    {
      path: "/literacy",
      title: "基地",
      code: "BASE",
      color: "white",
      picks: [
        ...articlePicks(posts, 2),
        {
          title: "五维 AI 能力测试",
          href: "/ability",
          summary: "10 题看简版画像，登录后可选 46 题完整测试。",
        },
      ],
    },
    {
      path: "/gear",
      title: "装备",
      code: "GEAR",
      color: "red",
      picks: picks.slice(0, 3).map((product) => ({
        title:
          product.id === z1Item.id
            ? product.name + " " + product.subtitle
            : product.name,
        href: "/gear/" + encodeURIComponent(product.id),
        summary:
          product.subtitle && product.id !== z1Item.id
            ? product.subtitle
            : product.description,
      })),
    },
    {
      path: "/compute",
      title: "能量仓",
      code: "ENERGY",
      color: "yellow",
      picks: [
        { title: "接口文档与配置示例", href: "/compute/docs" },
        { title: "API Keys 管理", href: "/compute/keys" },
        { title: "用量明细", href: "/compute/usage" },
      ],
    },
  ];
}
