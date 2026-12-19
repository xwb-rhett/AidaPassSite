import { z1Item, type GearItem } from "@aidapass/shared/gearInventory";

export {
  gearInventory,
  z1Item,
  type GearItem,
} from "@aidapass/shared/gearInventory";
export const gearPageSize = 12;

// Directory order breaks ties when several products are featured.
export function featuredGear(items: GearItem[]) {
  return (
    items.find((item) => item.featured && !item.sample && item.image) ??
    items.find((item) => item.id === z1Item.id)
  );
}

export function selectGear(
  items: GearItem[],
  view: { q: string; tag: string; samples: boolean; savedOnly: boolean },
  saved: ReadonlySet<string>,
) {
  const terms = view.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const tags = new Set<string>();
  const results = items.filter((item) => {
    if (item.sample && !view.samples) return false;
    tags.add(item.category);
    if (
      (view.savedOnly && !saved.has(item.id)) ||
      (view.tag && item.category !== view.tag)
    )
      return false;
    if (!terms.length) return true;
    const text = [
      item.name,
      item.category,
      item.subtitle,
      item.description,
      ...item.specs.map(({ label, value }) => label + " " + value),
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  if (view.tag) tags.add(view.tag);
  return { tags: [...tags], results };
}
