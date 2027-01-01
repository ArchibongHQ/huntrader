/*
 * Hunt Rader logic check.
 * Proves filter, sort, section, catalogue and count logic on the sample data
 * in data/listings.json. Run: node tests/check.mjs
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const app = require("../app.js");
const data = JSON.parse(readFileSync(new URL("../data/listings.json", import.meta.url), "utf8"));
const rows = Array.isArray(data) ? data : data.listings;
const items = rows.map(app.normalize);
const now = new Date("2027-01-01T16:30:00Z");
const base = { tab: "A", catalogue: "global", section: "all", tier: "all", query: "", applied: [], collection: [] };

// Counts reconcile to the data file.
const c = app.counts(items, base, now);
assert.equal(c.total, items.length, "total reconciles");
assert.equal(c.tabs.A + c.tabs.B + c.tabs.C, items.filter((i) => !app.isArchived(i, now)).length, "tab counts reconcile to active");

// Default sort is latest to oldest.
const sorted = app.sortListings(items, "latest");
for (let i = 1; i < sorted.length; i++) {
  const prev = sorted[i - 1].addedAt ? sorted[i - 1].addedAt.getTime() : 0;
  const next = sorted[i].addedAt ? sorted[i].addedAt.getTime() : 0;
  assert.ok(prev >= next, "latest first at index " + i);
}

// Tab filter keeps only that tab.
const tabC = app.filterListings(items, { ...base, tab: "C" }, now);
assert.ok(tabC.length > 0 && tabC.every((i) => i.tab === "C"), "tab C filter");

// Tier filter inside a tab.
const sOnly = app.filterListings(items, { ...base, tab: "B", tier: "S", catalogue: "all" }, now);
assert.ok(sOnly.every((i) => i.tier === "S"), "tier S filter");

// Nigeria catalogue keeps Nigeria rows, global view keeps global rows,
// country-specific rows stay reachable in All countries.
const nigeria = app.filterListings(items, { ...base, tab: "B", catalogue: "nigeria" }, now);
assert.ok(nigeria.length > 0, "nigeria view has rows");
assert.ok(nigeria.every((i) => app.inCatalogue(i, "nigeria")), "nigeria view rule");
const allB = app.filterListings(items, { ...base, tab: "B", catalogue: "all" }, now);
assert.ok(allB.length >= nigeria.length, "all countries is a superset");

// Sections: closing soon, annual cycle, rolling, archived, applied, collection.
const closing = app.filterListings(items, { ...base, tab: "B", catalogue: "all", section: "closing-soon" }, now);
assert.ok(closing.every((i) => i.deadline && i.deadline >= now), "closing soon deadlines");
const annual = app.filterListings(items, { ...base, tab: "B", catalogue: "all", section: "annual-cycle" }, now);
assert.ok(annual.length > 0 && annual.every((i) => i.annualCycle), "annual cycle");
const archived = app.filterListings(items, { ...base, section: "archived" }, now);
assert.ok(archived.every((i) => app.isArchived(i, now)), "archived section");
const marked = { ...base, applied: [items[0].slug], collection: [items[1].slug] };
assert.equal(app.filterListings(items, { ...marked, tab: items[0].tab, catalogue: "all", section: "applied" }, now).length, 1, "applied mark");
assert.equal(app.filterListings(items, { ...marked, tab: items[1].tab, catalogue: "all", section: "collection" }, now).length, 1, "collection mark");

// Search narrows and never widens.
const searched = app.filterListings(items, { ...base, tab: "C", query: "visa" }, now);
assert.ok(searched.length <= tabC.length, "search narrows");

// Deadline sort puts undated rows last.
const byDeadline = app.sortListings(items, "deadline");
const firstUndated = byDeadline.findIndex((i) => !i.deadline);
assert.ok(firstUndated === -1 || byDeadline.slice(firstUndated).every((i) => !i.deadline), "undated last");

console.log("Hunt Rader check passed:", items.length, "listings, tabs", c.tabs, "S-tier", c.sTier, "closing soon", c.closingSoon);
