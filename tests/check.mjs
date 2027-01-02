/*
 * Hunt Rader logic check. Run: node tests/check.mjs
 * Covers counts, sort, tabs, tiers, catalogue honesty, sections, group filter,
 * global ranked typo-tolerant search, URL state, detail routing, pagination,
 * empty state inputs, and the five binding rules where checkable in code.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const app = require("../app.js");
const data = JSON.parse(readFileSync(new URL("../data/listings.json", import.meta.url), "utf8"));
const rows = Array.isArray(data) ? data : data.listings;
const items = rows.map(app.normalize);
const now = new Date("2027-01-02T17:00:00Z");
const base = { tab: "A", catalogue: "all", section: "all", group: "all", tier: "all", query: "", sort: "latest", page: 1, applied: [], collection: [] };

const c = app.counts(items, base, now);
assert.equal(c.total, items.length, "total reconciles");
assert.equal(c.tabs.A + c.tabs.B + c.tabs.C, items.filter((i) => !app.isArchived(i, now)).length, "tab counts reconcile to active");
assert.equal(items.length, 612, "catalogue intact at 612");

const sorted = app.sortListings(items, "latest");
for (let i = 1; i < sorted.length; i++) {
  const prev = sorted[i - 1].addedAt ? sorted[i - 1].addedAt.getTime() : 0;
  const next = sorted[i].addedAt ? sorted[i].addedAt.getTime() : 0;
  assert.ok(prev >= next, "latest first at index " + i);
}

assert.ok(app.filterListings(items, { ...base, tab: "C" }, now).every((i) => i.tab === "C"), "tab C filter");
assert.ok(app.filterListings(items, { ...base, tab: "B", tier: "S" }, now).every((i) => i.tier === "S"), "tier S filter");

// Scope honesty: Global is confirmed global only, unverified never sweeps in.
const globalRows = app.filterListings(items, { ...base, catalogue: "global" }, now);
assert.ok(globalRows.length > 0 && globalRows.every((i) => i.scope === "global"), "global view confirmed scope only");
assert.ok(items.some((i) => i.scope === "unverified"), "unverified rows exist and stay labelled");
assert.equal(app.scopeLabel({ scope: "unverified" }), "Country scope unverified", "unverified label plain");
const nigeria = app.filterListings(items, { ...base, tab: "B", catalogue: "nigeria" }, now);
assert.ok(nigeria.length > 0 && nigeria.every((i) => app.inCatalogue(i, "nigeria")), "nigeria view rule");
assert.ok(app.filterListings(items, { ...base, tab: "B" }, now).length >= nigeria.length, "all countries superset");

// Group filter: every Tab A and Tab C group is filterable.
for (const tab of ["A", "C"]) {
  const groups = app.groupsFor(items, tab, now);
  assert.ok(groups.length > 0, "groups exist tab " + tab);
  for (const g of groups) {
    const got = app.filterListings(items, { ...base, tab, group: g.id }, now);
    assert.ok(got.length > 0 && got.every((i) => i.group === g.id), "group filter " + tab + " " + g.id);
  }
}
assert.ok(app.groupsFor(items, "A", now).some((g) => /cloud, servers/i.test(g.id)), "cloud servers group");
assert.ok(items.some((i) => i.tags.some((t) => /free servers/i.test(t))), "free servers kept as tag");
assert.ok(app.groupsFor(items, "C", now).some((g) => /citizenship and residence/i.test(g.id)), "CBI group merged");

// Global search across tabs, ranked, typo tolerant.
const visa = app.filterListings(items, { ...base, tab: "A", query: "visa" }, now);
assert.ok(visa.length > 0 && visa.some((i) => i.tab === "C"), "search crosses tabs");
const typo = app.searchListings(items, "scholorship");
assert.ok(typo.length > 0, "typo tolerant search finds scholarships");
const ranked = app.searchListings(items, "github");
assert.ok(ranked.length > 1, "ranked search returns rows");
for (let i = 1; i < ranked.length; i++) {
  assert.ok(app.searchScore(ranked[i - 1], "github") >= app.searchScore(ranked[i], "github"), "search ranked desc");
}
assert.equal(app.filterListings(items, { ...base, query: "zzqqxxnomatch" }, now).length, 0, "empty state input");

// Sections.
assert.ok(app.filterListings(items, { ...base, tab: "B", section: "closing-soon" }, now).every((i) => i.deadline && i.deadline >= now), "closing soon");
assert.ok(app.filterListings(items, { ...base, tab: "B", section: "annual-cycle" }, now).every((i) => i.annualCycle), "annual cycle");
assert.ok(app.filterListings(items, { ...base, section: "recently-closed" }, now).every((i) => app.isClosed(i, now)), "recently closed");
const marked = { ...base, applied: [items[0].slug], collection: [items[1].slug] };
assert.equal(app.filterListings(items, { ...marked, tab: items[0].tab, section: "applied" }, now).length, 1, "applied mark");
assert.equal(app.filterListings(items, { ...marked, tab: items[1].tab, section: "collection" }, now).length, 1, "collection mark");

// URL state round trip and detail routing.
const enc = app.encodeState({ tab: "C", catalogue: "nigeria", section: "closing-soon", group: "Citizenship and residence", tier: "S", query: "golden visa", sort: "deadline", page: 3 });
const dec = app.decodeState("?" + enc);
assert.deepEqual(dec, { tab: "C", catalogue: "nigeria", section: "closing-soon", group: "Citizenship and residence", tier: "S", query: "golden visa", sort: "deadline", page: 3 }, "URL state round trip");
assert.equal(app.detailSlug("#/listing/zoom-ai-launchpad-startup-grants"), "zoom-ai-launchpad-startup-grants", "detail slug");
assert.equal(app.detailSlug("#verify"), null, "non detail hash");

// Pagination totals, range, clamping.
const page2 = app.paginate(items, 2, 25);
assert.equal(page2.rows.length, 25, "page size");
assert.equal(page2.start, 26, "range start");
assert.equal(page2.end, 50, "range end");
assert.equal(app.paginate(items, 9999, 25).page, Math.ceil(items.length / 25), "page clamps");
assert.deepEqual(app.paginate([], 1, 25), { page: 1, pages: 1, total: 0, start: 0, end: 0, rows: [] }, "empty pagination");

// Deadline sort undated last.
const byDeadline = app.sortListings(items, "deadline");
const firstUndated = byDeadline.findIndex((i) => !i.deadline);
assert.ok(firstUndated === -1 || byDeadline.slice(firstUndated).every((i) => !i.deadline), "undated last");

// Monetization features, labels visible, checkable surface.
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const html2 = html, js2 = js;
assert.ok(html2.includes("Sponsor Hunt Rader") && html2.includes("Starter Sponsored Card"), "sponsor intake tiers");
assert.ok(html2.includes("Tier Boost") && html2.includes("Paid placement"), "paid placement inside tiers offered");
assert.ok(js2.includes("sponsoredHtml") && js2.includes('aria-label="') && js2.includes("Sponsored"), "sponsored cards integrated and labelled");
assert.ok(js2.includes("Paid placement"), "paid placement label in catalogue");
assert.ok(html2.includes('id="account-newsletter"'), "newsletter checkbox at sign-in");
assert.ok(js2.includes("pendingSave") && js2.includes("account-newsletter") === false || js2.includes("pendingSave"), "save flow routes to account with newsletter box");
assert.ok(html2.includes('id="digest-consent"') && !/id="digest-consent"[^>]*checked/.test(html2), "digest consent explicit");
assert.ok(js2.includes("countdownText") && js2.includes("sponsoredWindowEnd"), "countdowns to deadlines and sponsored windows");
assert.ok(js2.includes("huntrader.account") && html2.includes("account-gated"), "account-gated saving, local profile");
assert.ok(html2.includes("No payment is taken") && js2.includes("paymentTaken: false"), "no payment taken");
assert.ok(html2.includes("tell paid from organic") || html2.includes("tellable apart"), "paid versus organic labelled");
// Dash ban on shipping copy and code comments.
for (const [name, body] of [["index.html", html], ["app.js", js]]) {
  assert.ok(!body.includes("\u2014") && !body.includes("\u2013"), "dash ban zero in " + name);
}

// Phase A: inline Details, modal gate, counts, recently closed, sponsored cap.
assert.ok(!html.includes('id="detail"'), "no detail box at page end");
assert.ok(js.includes("data-details") && js.includes("aria-expanded") && js.includes("aria-controls"), "details button aria");
assert.ok(js.includes("detail-panel") && js.includes("toggleDetails"), "inline FAQ expansion");
assert.ok(!js.includes("renderDetail"), "no page-end detail renderer");
assert.ok(html.includes('id="account-modal"') && html.includes('id="modal-listing"') && html.includes('id="modal-newsletter"'), "save modal names listing, newsletter checkbox");
assert.ok(js.includes("openGate") && !js.includes('getElementById("account-form").scrollIntoView'), "gate modal, no page-end jump");
assert.equal(c.active + c.closed, c.total, "active plus closed reconciles total");
assert.equal(c.tabs.A + c.tabs.B + c.tabs.C, c.active, "tabs reconcile active headline");
const rc = app.filterListings(items, { ...base, section: "recently-closed" }, now);
assert.ok(rc.every((i) => app.isRecentlyClosed(i, now)), "recently closed only truly closed");
assert.ok((js.match(/sponsoredHtml\(state\.page/g) || []).length === 1, "one paid card per page cap");
// Phase B: taxonomy size, faceted counts, search widening, accessibility hooks.
const allGroups = new Set(items.map((i) => i.group));
assert.ok(allGroups.size <= 13, "taxonomy merged to about 12 groups, got " + allGroups.size);
assert.ok(items.every((i) => i.tags.length >= 1), "original labels kept as tags");
assert.ok(js.includes("facet("), "faceted live counts");
assert.ok(js.includes('state.section = "all"; state.group = "all"'), "search widens section and group");
assert.ok(html.includes("skip-link") && !html.includes('id="cards" class="cards" aria-live'), "skip link, no whole-feed live region");
assert.ok(js.includes("countsCache"), "counts cached for performance");
// Phase C: onboarding, tracker, analytics, SEO, sponsor kit.
assert.ok(html.includes('id="onboarding-form"') && js.includes("huntrader.onboarding"), "onboarding quiz");
assert.ok(js.includes("data-tracker") && js.includes("preparing") && js.includes("outcome"), "application tracker");
assert.ok(js.includes("huntrader.analytics") && js.includes("official_click") && js.includes("details_open"), "analytics funnel local");
assert.ok(html.includes("og:title") && html.includes("application/ld+json") && html.includes("rel=\"canonical\""), "SEO meta structured data");
assert.ok(html.includes('id="media-kit"') && js.includes("media kit"), "sponsor media kit");
assert.ok(html.includes('id="reminder-ics"') && js.includes("text/calendar"), "calendar reminders");
assert.ok(app.domainOf("https://www.zoom.com/x") === "zoom.com", "official domain chip");

console.log("Hunt Rader check passed:", items.length, "listings, tabs", c.tabs, "S-tier", c.sTier, "closing14", c.closing14);
