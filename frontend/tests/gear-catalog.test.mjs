import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { featuredGear, gearInventory, selectGear, z1Item } = await tsImport(
  "../src/pages/gear/gearInventory.ts",
  import.meta.url,
);
const { GEAR_PRODUCTS } = await tsImport(
  "@aidapass/shared/catalog",
  import.meta.url,
);
const view = { q: "", tag: "", samples: true, savedOnly: false };
const select = (rows, options = {}, saved = []) =>
  selectGear(gearInventory(rows), { ...view, ...options }, new Set(saved));

test("A featured product can replace Z1 without promoting samples", () => {
  const example = { ...GEAR_PRODUCTS[0], featured: true };
  const camera = { ...example, id: "camera", name: "Camera" };
  assert.equal(featuredGear(gearInventory([example])).id, z1Item.id);
  assert.equal(featuredGear(gearInventory([example, camera])).id, camera.id);
  assert.equal(
    featuredGear(gearInventory([{ ...camera, image: "" }])).id,
    z1Item.id,
  );
});

test("Legacy gear is marked as examples, with Z1 shown exactly once even with an empty catalog", () => {
  assert.deepEqual(select([]).results, [z1Item]);
  const rows = [...GEAR_PRODUCTS, z1Item, { ...z1Item, id: "cybersignZ1" }];
  assert.deepEqual(select(rows, { samples: false }).results, [z1Item]);
  const entries = select(rows).results;
  assert.equal(entries.length, 1 + GEAR_PRODUCTS.length);
  assert.ok(
    entries.slice(1).every((item) => item.sample && !("price" in item)),
  );
});

test("Equipment search combines names, features, categories and saved ids", () => {
  const sample = GEAR_PRODUCTS[0];
  const rows = [
    ...GEAR_PRODUCTS,
    {
      ...sample,
      id: "board",
      category: "创客开发",
      name: "Mini Board",
      specs: [{ label: "接口", value: "USB-C" }],
    },
  ];
  const matches = select(
    rows,
    { samples: false, q: "bOaRd USB-c", tag: "创客开发", savedOnly: true },
    ["board"],
  );
  assert.deepEqual(
    matches.results.map((item) => item.id),
    ["board"],
  );
  assert.deepEqual(matches.tags, [z1Item.category, "创客开发"]);
  assert.equal(select(rows, { q: "Z1 近视" }).results[0].id, z1Item.id);
  assert.equal(select(rows, { savedOnly: true }).results.length, 0);
  const hidden = select(rows, { tag: sample.category, samples: false });
  assert.equal(hidden.results.length, 0);
  assert.ok(hidden.tags.includes(sample.category));
});

test("Additional catalog items keep their order, independent of optional demo entries", () => {
  const products = Array.from({ length: 67 }, (_, i) => ({
    id: "unit-" + i,
    name: "设备" + i,
    category: "其他",
    sample: i % 2 === 1,
  }));
  const { results } = select(products);
  assert.deepEqual(
    results.slice(1).map((item) => item.id),
    [
      ...products.filter((item) => !item.sample),
      ...products.filter((item) => item.sample),
    ].map((item) => item.id),
  );
  assert.equal(select(products, { samples: false }).results.length, 35);
});
