import type { GearProduct } from "./catalog";

export type GearItem = Pick<
  GearProduct,
  "id" | "name" | "image" | "subtitle" | "description" | "specs"
> & {
  category: string;
  sample: boolean;
  featured?: boolean;
};

export const z1Item: GearItem = {
  id: "cybersight-z1",
  name: "CYBERSIGHT Z1",
  category: "智能穿戴",
  subtitle: "音频运动墨镜",
  description:
    "这款智能眼镜适合跑步和骑行，支持开放式听音、AI 通话降噪和运动应用的配速提醒。",
  image: "/assets/products/cybersight-z1/lifestyle.jpg",
  specs: [
    ["产品类型", "开放式音频运动墨镜"],
    ["续航", "品牌标示在 70% 音量下最长播放 6 小时，实际时长因使用情况而异"],
    ["防护等级", "品牌标示 IP54 防尘防泼溅，不适用于游泳或浸泡"],
    ["连接", "蓝牙 6.1，支持两台兼容设备同时连接"],
    ["控制", "实体按键与触控"],
    ["镜片", "高对比度或光变镜片可选，具体配置待公布"],
    ["近视适配", "一体式处方运动镜片或可拆卸近视内框，需单独确认"],
    ["语音功能", "兼容应用的语音教练播报"],
    ["交付信息", "本站售价、配置、库存、运费、发货时效与售后条款待公布"],
  ].map(([label, value]) => ({ label, value })),
  sample: false,
};

// Older catalogs predate the explicit sample flag. Do not present seed prices or promotional claims as offers.
const examples = new Set([
  "gear-petti",
  "gear-aidacube-studio",
  "gear-ap75-keyboard",
  "gear-sona-clip",
]);
const reserved = new Set([
  z1Item.id,
  "cybersignZ1",
  "bag",
  "mechanical-keyboard",
  "maker-computer",
]);

export function gearInventory(rows: GearProduct[]): GearItem[] {
  const products: GearItem[] = [z1Item];
  const demos: GearItem[] = [];
  for (const row of rows) {
    if (reserved.has(row.id)) continue;
    const sample = row.sample ?? examples.has(row.id);
    const entry: GearItem = {
      id: row.id,
      name: row.name,
      category: row.category?.trim() || "其他",
      subtitle: row.subtitle || "",
      description: row.description || "",
      image: row.image,
      specs: row.specs ?? [],
      sample,
      featured: row.featured,
    };
    (sample ? demos : products).push(entry);
  }
  return products.concat(demos);
}
