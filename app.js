/*
 * Hunt Rader app. Static catalogue: data/listings.json, personal marks local only.
 * Monetization: sponsored cards labelled Sponsored, paid placement inside
 * tiers labelled Paid placement, newsletter consent checkbox at sign-in and
 * save flows, countdowns to real deadlines and sponsored windows, saving
 * gated by a local account profile until an auth provider is chosen.
 */
(function () {
  "use strict";
  var TABS = [
    { id: "A", label: "Builder Perks and Startup Offers", short: "Builder Perks" },
    { id: "B", label: "Fellowships, Scholarships and Grants", short: "Fellowships and Grants" },
    { id: "C", label: "Immigration and Relocation", short: "Immigration" }
  ];
  var CATALOGUES = [
    { id: "all", label: "All countries" },
    { id: "global", label: "Global, confirmed scope" },
    { id: "nigeria", label: "Nigeria" }
  ];
  var SECTIONS = [
    { id: "all", label: "All listings" },
    { id: "today", label: "Today" },
    { id: "s-tier", label: "S-Tier Highlights" },
    { id: "closing-soon", label: "Closing Soon" },
    { id: "annual-cycle", label: "Annual Cycle" },
    { id: "rolling", label: "Rolling and Permanently Free" },
    { id: "applied", label: "Applied" },
    { id: "collection", label: "My Collection" },
    { id: "recently-closed", label: "Recently Closed" },
    { id: "archived", label: "Archived and Ineligible" }
  ];
  var TIERS = ["S", "A", "B", "C"];
  var PAGE_SIZE = 25;
  var DAY = 24 * 60 * 60 * 1000;

  function parseDate(v) {
    if (v === null || v === undefined || v === "") return null;
    var d = typeof v === "number" ? new Date(v) : new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  function text(v, fb) { return typeof v === "string" && v.trim() ? v.trim() : (fb || ""); }
  function groupOf(raw) {
    var g = text(raw.group, "");
    if (!g) g = text(raw.category, "Opportunity").replace(/^Tab [ABC]:\s*/i, "");
    return g;
  }
  function normalize(raw, index) {
    raw = raw || {};
    return {
      slug: text(raw.slug || raw.id, "listing-" + index),
      provider: text(raw.provider, "Unknown provider"),
      title: text(raw.title, "Untitled listing"),
      tab: ["A", "B", "C"].indexOf(raw.tab) >= 0 ? raw.tab : "B",
      category: text(raw.category, "Opportunity"),
      group: groupOf(raw),
      tier: TIERS.indexOf(raw.tier) >= 0 ? raw.tier : "C",
      tierReason: text(raw.tierReason, ""),
      summary: text(raw.summary || raw.benefit, "Summary unverified. Check the official page."),
      benefit: text(raw.benefit || raw.valueLabel, ""),
      valueLabel: text(raw.valueLabel, ""),
      catchText: text(raw.catch || raw.catchText, "Catch unverified. Check the official page before you act."),
      officialUrl: text(raw.officialUrl || raw.url, "#"),
      deadline: parseDate(raw.deadline || raw.deadlineMs || raw.closesAt),
      deadlineLabel: text(raw.deadlineLabel, ""),
      addedAt: parseDate(raw.addedAt || raw.createdAt),
      lastCheck: parseDate(raw.lastCheck || raw.updatedAt),
      annualCycle: Boolean(raw.annualCycle),
      permanent: Boolean(raw.permanent),
      status: text(raw.status, "active").toLowerCase(),
      scope: text(raw.scope, "unverified").toLowerCase(),
      eligibleCountries: Array.isArray(raw.eligibleCountries) ? raw.eligibleCountries.map(String) : [],
      eligibility: text(raw.eligibility || raw.eligibilityRules, "Eligibility unverified. Check the official page."),
      doNotClaim: Boolean(raw.doNotClaim),
      fee: text(raw.fee, ""), effort: text(raw.effort, ""),
      fundingType: text(raw.fundingType, ""), location: text(raw.location, ""),
      remote: text(raw.remote, ""), travel: text(raw.travel, ""),
      source: text(raw.source, "")
    };
  }
  function isClosed(item, now) {
    if (["archived", "ineligible", "closed", "paused"].indexOf(item.status) >= 0) return true;
    return Boolean(item.deadline && item.deadline < now && !item.annualCycle);
  }
  function isArchived(item, now) { return isClosed(item, now); }
  function inCatalogue(item, catalogue) {
    if (catalogue === "all") return true;
    var countries = item.eligibleCountries.map(function (c) { return c.toLowerCase(); });
    if (catalogue === "nigeria") return item.scope === "nigeria" || countries.indexOf("nigeria") >= 0;
    /* Global means confirmed global scope only. Unverified stays out, labelled in All. */
    return item.scope === "global";
  }
  function scopeLabel(item) {
    if (item.scope === "global") return "Global, confirmed scope";
    if (item.scope === "nigeria") return "Nigeria";
    if (item.scope === "country-specific") return "Country-specific, check eligibility";
    return "Country scope unverified";
  }
  function inSection(item, section, state, now) {
    switch (section) {
      case "all": return !isClosed(item, now);
      case "today": return !isClosed(item, now) && Boolean(item.addedAt) && item.addedAt.toDateString() === now.toDateString();
      case "s-tier": return !isClosed(item, now) && item.tier === "S";
      case "closing-soon": return !isClosed(item, now) && Boolean(item.deadline) && item.deadline >= now && item.deadline - now <= 45 * DAY;
      case "annual-cycle": return item.annualCycle;
      case "rolling": return !isClosed(item, now) && (item.permanent || !item.deadline);
      case "applied": return state.applied.indexOf(item.slug) >= 0;
      case "collection": return state.collection.indexOf(item.slug) >= 0;
      case "recently-closed": return isClosed(item, now);
      case "archived": return isClosed(item, now);
      default: return true;
    }
  }
  function editDistance(a, b) {
    var m = a.length, n = b.length, dp = [], i, j;
    for (i = 0; i <= m; i++) dp.push([i]);
    for (j = 1; j <= n; j++) dp[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    }
    return dp[m][n];
  }
  function wordScore(word, hayWords) {
    var best = 0;
    hayWords.forEach(function (h) {
      if (h === word) best = Math.max(best, 10);
      else if (h.indexOf(word) === 0 || word.indexOf(h) === 0) best = Math.max(best, 6);
      else if (h.indexOf(word) >= 0) best = Math.max(best, 4);
      else if (word.length >= 5 && Math.abs(h.length - word.length) <= 1 && editDistance(word, h) <= 1) best = Math.max(best, 3);
    });
    return best;
  }
  function searchScore(item, query) {
    var words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!words.length) return 0;
    var title = (item.title + " " + item.provider).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    var rest = [item.category, item.group, item.summary, item.benefit, item.valueLabel, item.catchText, item.eligibility, item.location, item.fundingType, item.fee, item.scope].join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    var total = 0;
    for (var i = 0; i < words.length; i++) {
      var s = wordScore(words[i], title) * 2 + wordScore(words[i], rest);
      if (!s) return 0;
      total += s;
    }
    return total;
  }
  function searchListings(items, query) {
    return items.map(function (i) { return { item: i, score: searchScore(i, query) }; })
      .filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .map(function (x) { return x.item; });
  }
  function filterListings(items, state, now) {
    now = now || new Date();
    var pool = state.query ? searchListings(items, state.query) : items;
    return pool.filter(function (item) {
      /* Search is global across tabs. Other filters still apply. */
      return (state.query || item.tab === state.tab) &&
        inCatalogue(item, state.catalogue) &&
        inSection(item, state.section, state, now) &&
        (!state.group || state.group === "all" || item.group === state.group) &&
        (state.tier === "all" || item.tier === state.tier);
    });
  }
  function sortListings(items, sort) {
    var rank = { S: 0, A: 1, B: 2, C: 3 };
    return items.slice().sort(function (a, b) {
      if (sort === "deadline") {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return a.deadline - b.deadline;
      }
      if (sort === "tier") return rank[a.tier] - rank[b.tier] || ((b.addedAt||0) - (a.addedAt||0));
      if (sort === "title") return a.title.localeCompare(b.title);
      return ((b.addedAt ? b.addedAt.getTime() : 0) - (a.addedAt ? a.addedAt.getTime() : 0));
    });
  }
  function paginate(items, page, size) {
    size = size || PAGE_SIZE;
    var pages = Math.max(1, Math.ceil(items.length / size));
    page = Math.min(Math.max(1, page || 1), pages);
    var start = (page - 1) * size;
    return { page: page, pages: pages, total: items.length, start: items.length ? start + 1 : 0, end: Math.min(items.length, start + size), rows: items.slice(start, start + size) };
  }
  function groupsFor(items, tab, now) {
    var map = {};
    items.forEach(function (i) {
      if (i.tab === tab && !isClosed(i, now)) map[i.group] = (map[i.group] || 0) + 1;
    });
    return Object.keys(map).sort().map(function (g) { return { id: g, label: g, count: map[g] }; });
  }
  function counts(items, state, now) {
    now = now || new Date();
    var r = { total: items.length, tabs: {}, catalogues: {}, sections: {}, tiers: {}, groups: {} };
    TABS.forEach(function (t) { r.tabs[t.id] = items.filter(function (i) { return i.tab === t.id && !isClosed(i, now); }).length; });
    CATALOGUES.forEach(function (c) { r.catalogues[c.id] = items.filter(function (i) { return i.tab === state.tab && inCatalogue(i, c.id) && !isClosed(i, now); }).length; });
    SECTIONS.forEach(function (s) { r.sections[s.id] = items.filter(function (i) { return i.tab === state.tab && inCatalogue(i, state.catalogue) && inSection(i, s.id, state, now); }).length; });
    TIERS.forEach(function (t) { r.tiers[t] = items.filter(function (i) { return i.tab === state.tab && inCatalogue(i, state.catalogue) && inSection(i, state.section, state, now) && i.tier === t; }).length; });
    groupsFor(items, state.tab, now).forEach(function (g) { r.groups[g.id] = g.count; });
    r.sTier = items.filter(function (i) { return i.tier === "S" && !isClosed(i, now); }).length;
    r.closingSoon = items.filter(function (i) { return inSection(i, "closing-soon", state, now); }).length;
    r.closing14 = items.filter(function (i) { return !isClosed(i, now) && i.deadline && i.deadline >= now && i.deadline - now <= 14 * DAY; }).length;
    return r;
  }
  function deadlineLabel(item, now) {
    now = now || new Date();
    if (!item.deadline) return item.deadlineLabel || (item.permanent ? "Permanently free or rolling" : "No deadline stated, unverified");
    var days = Math.ceil((item.deadline - now) / DAY);
    var date = item.deadline.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    if (days < 0) return "Closed " + date;
    if (days === 0) return "Closes today, " + date;
    if (days === 1) return "Closes tomorrow, " + date;
    return "Closes in " + days + " days, " + date;
  }
  function encodeState(state) {
    var p = new URLSearchParams();
    if (state.tab !== "A") p.set("tab", state.tab);
    if (state.catalogue !== "all") p.set("view", state.catalogue);
    if (state.section !== "all") p.set("section", state.section);
    if (state.group && state.group !== "all") p.set("group", state.group);
    if (state.tier !== "all") p.set("tier", state.tier);
    if (state.query) p.set("q", state.query);
    if (state.sort !== "latest") p.set("sort", state.sort);
    if (state.page > 1) p.set("page", String(state.page));
    return p.toString();
  }
  function decodeState(search) {
    var p = new URLSearchParams(search || "");
    return {
      tab: ["A","B","C"].indexOf(p.get("tab")) >= 0 ? p.get("tab") : "A",
      catalogue: ["all","global","nigeria"].indexOf(p.get("view")) >= 0 ? p.get("view") : "all",
      section: SECTIONS.some(function (s) { return s.id === p.get("section"); }) ? p.get("section") : "all",
      group: p.get("group") || "all",
      tier: TIERS.indexOf(p.get("tier")) >= 0 ? p.get("tier") : "all",
      query: p.get("q") || "",
      sort: ["latest","deadline","tier","title"].indexOf(p.get("sort")) >= 0 ? p.get("sort") : "latest",
      page: Math.max(1, parseInt(p.get("page") || "1", 10) || 1)
    };
  }
  function detailSlug(hash) {
    var m = /^#\/listing\/(.+)$/.exec(hash || "");
    return m ? decodeURIComponent(m[1]) : null;
  }
  var api = { TABS: TABS, CATALOGUES: CATALOGUES, SECTIONS: SECTIONS, TIERS: TIERS, PAGE_SIZE: PAGE_SIZE,
    normalize: normalize, filterListings: filterListings, sortListings: sortListings, counts: counts,
    inCatalogue: inCatalogue, inSection: inSection, isArchived: isArchived, isClosed: isClosed,
    deadlineLabel: deadlineLabel, searchListings: searchListings, searchScore: searchScore,
    paginate: paginate, groupsFor: groupsFor, encodeState: encodeState, decodeState: decodeState,
    detailSlug: detailSlug, scopeLabel: scopeLabel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var initial = decodeState(location.search);
  var state = Object.assign({}, initial, {
    applied: loadJSON("huntrader.applied", []),
    collection: loadJSON("huntrader.collection", [])
  });
  var items = [], latestAdded = null;
  function loadJSON(key, fb) { try { var v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fb : v; } catch (e) { return fb; } }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmtDate(d) { return d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "unverified"; }
  function isNew(item) { return Boolean(item.addedAt && latestAdded && latestAdded - item.addedAt <= 14 * DAY); }
  function syncUrl() {
    var q = encodeState(state);
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  }
  function activeFilters() {
    var list = [];
    if (state.query) list.push({ key: "query", label: "Search: " + state.query });
    if (state.catalogue !== "all") list.push({ key: "catalogue", label: state.catalogue === "global" ? "Global, confirmed" : "Nigeria" });
    if (state.group !== "all") list.push({ key: "group", label: "Group: " + state.group });
    if (state.section !== "all") list.push({ key: "section", label: SECTIONS.filter(function(s){return s.id===state.section;})[0].label });
    if (state.tier !== "all") list.push({ key: "tier", label: "Tier " + state.tier });
    if (state.sort !== "latest") list.push({ key: "sort", label: "Sort: " + state.sort });
    return list;
  }
  function clearFilter(key) {
    if (key === "query") { state.query = ""; document.getElementById("search").value = ""; }
    if (key === "catalogue") state.catalogue = "all";
    if (key === "group") state.group = "all";
    if (key === "section") state.section = "all";
    if (key === "tier") state.tier = "all";
    if (key === "sort") { state.sort = "latest"; document.getElementById("sort").value = "latest"; }
    state.page = 1; render();
  }
  function clearAll() {
    state.query = ""; state.catalogue = "all"; state.group = "all"; state.section = "all"; state.tier = "all"; state.sort = "latest"; state.page = 1;
    document.getElementById("search").value = ""; document.getElementById("sort").value = "latest";
    render();
  }
  function sideButtons(el, entries, current, attr) {
    el.innerHTML = entries.map(function (e) {
      return '<button type="button" data-' + attr + '="' + esc(e.id) + '" aria-pressed="' + (e.id === current) + '"><span>' + esc(e.label) + (e.isNew ? ' <span class="new-pill">New</span>' : "") + '</span><span class="count">' + e.count + "</span></button>";
    }).join("");
  }
  function rowHtml(item) {
    var saved = state.collection.indexOf(item.slug) >= 0;
    var applied = state.applied.indexOf(item.slug) >= 0;
    var days = item.deadline ? Math.ceil((item.deadline - new Date()) / DAY) : null;
    return '<article class="row">' +
      '<div class="avatar" aria-hidden="true">' + esc(item.provider.charAt(0).toUpperCase()) + "</div>" +
      "<div>" +
      '<div class="row-meta"><span class="tier tier-' + item.tier + '">Tier ' + item.tier + "</span><span>" + esc(item.provider) + "</span><span>" + esc(item.group) + "</span>" +
      (isNew(item) ? '<span class="new-pill">New</span>' : "") +
      "<span>Added " + fmtDate(item.addedAt) + "</span><span>Checked " + fmtDate(item.lastCheck) + "</span></div>" +
      '<h3><a href="#/listing/' + encodeURIComponent(item.slug) + '">' + esc(item.title) + "</a></h3>" +
      '<p class="summary">' + esc(item.summary) + "</p>" +
      (item.valueLabel || item.benefit ? '<p class="value-line">' + esc(item.valueLabel || item.benefit) + "</p>" : "") +
      (item.doNotClaim ? '<p class="do-not-claim">Do not claim yet. Read the catch first.</p>' : "") +
      '<p class="catch"><strong>The catch:</strong> ' + esc(item.catchText) + "</p>" +
      '<div class="facts-line"><span class="' + (days !== null && days >= 0 && days <= 7 ? "urgent" : "") + '"><strong>Deadline:</strong> ' + esc(deadlineLabel(item)) + "</span>" +
      "<span><strong>Scope:</strong> " + esc(scopeLabel(item)) + "</span>" +
      (item.effort ? "<span><strong>Effort:</strong> " + esc(item.effort) + "</span>" : "") +
      (item.fee ? "<span><strong>Fee:</strong> " + esc(item.fee) + "</span>" : "") +
      "</div></div>" +
      '<div class="action-col">' +
      '<a class="primary" href="#/listing/' + encodeURIComponent(item.slug) + '">Details</a>' +
      '<button type="button" data-save="' + esc(item.slug) + '" aria-pressed="' + saved + '">' + (saved ? "Saved" : "Save") + "</button>" +
      '<button type="button" data-applied="' + esc(item.slug) + '" aria-pressed="' + applied + '">' + (applied ? "Applied" : "Mark applied") + "</button>" +
      "</div></article>";
  }

  function sponsoredWindowEnd(now) {
    var d = new Date(now); d.setHours(23,59,59,999);
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
    return d;
  }
  function countdownText(target, now) {
    var ms = target - now;
    if (ms <= 0) return "Window closed";
    var days = Math.floor(ms / DAY), hours = Math.floor(ms % DAY / 3600000), mins = Math.floor(ms % 3600000 / 60000);
    return days + "d " + hours + "h " + mins + "m left";
  }
  function sponsoredHtml(kind) {
    var end = sponsoredWindowEnd(new Date());
    var paid = kind === "paid";
    return '<article class="row sponsored" aria-label="' + (paid ? "Paid placement" : "Sponsored") + '">' +
      '<div class="avatar" aria-hidden="true">S</div><div>' +
      '<div class="row-meta"><span class="paid-label">' + (paid ? "Paid placement" : "Sponsored") + '</span><span>Hunt Rader sponsor slot</span><span>Offer window ends ' + fmtDate(end) + '</span><span class="urgent">' + countdownText(end, new Date()) + '</span></div>' +
      '<h3><a href="#sponsor">' + (paid ? "Boost your listing inside its tier" : "Put your offer in front of Hunt Rader readers") + '</a></h3>' +
      '<p class="summary">' + (paid ? "Paid placement sits inside the tier list and is labelled Paid placement, so readers can tell paid from organic at a glance." : "Sponsored cards sit inside the catalogue design and are labelled Sponsored, so readers can tell paid from organic at a glance.") + '</p>' +
      '<p class="value-line">Price on enquiry. No payment is taken on this site yet.</p>' +
      '</div><div class="action-col"><a class="primary" href="#sponsor">Sponsor enquiry</a></div></article>';
  }
  function withSponsored(rowsHtml, rows) {
    if (!rows.length) return rowsHtml;
    var parts = rows.map(rowHtml);
    parts.splice(Math.min(3, parts.length), 0, sponsoredHtml("sponsored"));
    if (parts.length > 10) parts.splice(9, 0, sponsoredHtml("paid"));
    return parts.join("");
  }
  function renderDetail(slug) {
    var box = document.getElementById("detail");
    var item = items.filter(function (i) { return i.slug === slug; })[0];
    if (!item) { box.hidden = true; return; }
    var ordered = sortListings(items.filter(function (i) { return i.tab === item.tab; }), "latest");
    var idx = ordered.indexOf(item);
    var prev = ordered[idx - 1], next = ordered[idx + 1];
    var related = items.filter(function (i) { return i.slug !== item.slug && i.tab === item.tab && (i.group === item.group || i.tier === item.tier) && !isClosed(i, new Date()); }).slice(0, 4);
    var facts = [
      ["Value", item.valueLabel || item.benefit || "Unverified"],
      ["Deadline", deadlineLabel(item)],
      ["Eligibility", item.eligibility],
      ["Region and scope", scopeLabel(item) + (item.eligibleCountries.length ? ": " + item.eligibleCountries.join(", ") : "")],
      ["Effort", item.effort || "Unverified"],
      ["Fee", item.fee || "Not stated, check official page"],
      ["Funding type", item.fundingType || "Unverified"],
      ["Location", item.location || "Unverified"],
      ["Remote", item.remote || "Unverified"],
      ["Travel support", item.travel || "Unverified"],
      ["Tier reason", item.tierReason || "Tier " + item.tier + " by fit, value after catch, chance, effort, deadline pressure"],
      ["Added", fmtDate(item.addedAt)],
      ["Last verified", fmtDate(item.lastCheck)],
      ["Source", item.source || "Official page linked below"]
    ];
    box.innerHTML = '<p><a href="#" id="detail-back">Back to listings</a></p>' +
      '<div class="row-meta"><span class="tier tier-' + item.tier + '">Tier ' + item.tier + "</span><span>" + esc(TABS.filter(function(t){return t.id===item.tab;})[0].label) + "</span><span>" + esc(item.group) + "</span></div>" +
      "<h2>" + esc(item.title) + "</h2><p><strong>" + esc(item.provider) + "</strong></p>" +
      "<p>" + esc(item.summary) + "</p>" +
      (item.doNotClaim ? '<p class="do-not-claim">Do not claim yet. Read the catch first.</p>' : "") +
      '<p class="catch"><strong>The catch:</strong> ' + esc(item.catchText) + "</p>" +
      "<table><tbody>" + facts.map(function (f) { return "<tr><th>" + esc(f[0]) + "</th><td>" + esc(f[1]) + "</td></tr>"; }).join("") + "</tbody></table>" +
      '<div class="detail-actions"><a class="primary" href="' + esc(item.officialUrl) + '" target="_blank" rel="noopener" data-official="' + esc(item.slug) + '">Apply on official page</a>' +
      '<button type="button" data-save="' + esc(item.slug) + '">Save to My Collection</button>' +
      '<button type="button" data-applied="' + esc(item.slug) + '">Mark applied</button>' +
      '<button type="button" id="copy-link">Copy link</button></div>' +
      '<p id="copy-status" role="status"></p>' +
      (related.length ? "<h3>Related listings</h3><ul>" + related.map(function (r) { return '<li><a href="#/listing/' + encodeURIComponent(r.slug) + '">' + esc(r.title) + "</a> (Tier " + r.tier + ")</li>"; }).join("") + "</ul>" : "") +
      '<div class="detail-actions">' +
      (prev ? '<a href="#/listing/' + encodeURIComponent(prev.slug) + '">Previous, newer</a>' : "") +
      (next ? '<a href="#/listing/' + encodeURIComponent(next.slug) + '">Next, older</a>' : "") + "</div>";
    box.hidden = false;
    box.scrollIntoView({ block: "start" });
    document.getElementById("detail-back").addEventListener("click", function (e) { e.preventDefault(); location.hash = ""; box.hidden = true; });
    document.getElementById("copy-link").addEventListener("click", function () {
      var url = location.href;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { document.getElementById("copy-status").textContent = "Link copied."; });
      else document.getElementById("copy-status").textContent = url;
    });
  }
  function renderReminders() {
    var saved = items.filter(function (i) { return state.collection.indexOf(i.slug) >= 0 && i.deadline; })
      .sort(function (a, b) { return a.deadline - b.deadline; });
    document.getElementById("reminder-list").innerHTML = saved.length
      ? "<ul>" + saved.map(function (i) { return "<li>" + esc(i.title) + ": " + esc(deadlineLabel(i)) + "</li>"; }).join("") + "</ul>"
      : "<p>No saved deadlines yet. Save a listing with a deadline and it appears here.</p>";
    return saved;
  }
  function render() {
    syncUrl();
    var now = new Date();
    var c = counts(items, state, now);
    document.getElementById("live-count").textContent = items.length + " listings";
    document.getElementById("stat-total").textContent = items.length;
    document.getElementById("stat-s").textContent = c.sTier;
    document.getElementById("stat-closing").textContent = c.closing14;
    var lastCheck = items.reduce(function (m, i) { return i.lastCheck && (!m || i.lastCheck > m) ? i.lastCheck : m; }, null);
    document.getElementById("stat-updated").textContent = fmtDate(lastCheck);
    var closing = items.filter(function (i) { return !isClosed(i, now) && i.deadline && i.deadline >= now && i.deadline - now <= 14 * DAY; })
      .sort(function (a, b) { return a.deadline - b.deadline; }).slice(0, 5);
    var cm = document.getElementById("closing-module");
    cm.hidden = !closing.length;
    cm.innerHTML = "<h2>Closing in the next 14 days: " + c.closing14 + "</h2><ul>" + closing.map(function (i) {
      return '<li><a href="#/listing/' + encodeURIComponent(i.slug) + '">' + esc(i.title) + "</a>: " + esc(deadlineLabel(i)) + ' <span class="urgent">' + countdownText(i.deadline, now) + "</span></li>";
    }).join("") + "</ul>";
    document.getElementById("tab-bar").innerHTML = TABS.map(function (t) {
      return '<button type="button" data-tab="' + t.id + '" aria-pressed="' + (state.tab === t.id && !state.query) + '">' + esc(t.short) + " (" + c.tabs[t.id] + ")</button>";
    }).join("");
    sideButtons(document.getElementById("tab-list"), TABS.map(function (t) { return { id: t.id, label: t.label, count: c.tabs[t.id] }; }), state.tab, "tab");
    sideButtons(document.getElementById("catalogue-list"), CATALOGUES.map(function (x) { return { id: x.id, label: x.label, count: c.catalogues[x.id] }; }), state.catalogue, "catalogue");
    var groupEntries = [{ id: "all", label: "All groups", count: c.tabs[state.tab] }].concat(groupsFor(items, state.tab, now).map(function (g) {
      return { id: g.id, label: g.label, count: g.count, isNew: items.some(function (i) { return i.tab === state.tab && i.group === g.id && isNew(i); }) };
    }));
    sideButtons(document.getElementById("group-list"), groupEntries, state.group, "group");
    sideButtons(document.getElementById("section-list"), SECTIONS.map(function (s) {
      return { id: s.id, label: s.label, count: c.sections[s.id], isNew: s.id === "today" && c.sections[s.id] > 0 };
    }), state.section, "section");
    document.getElementById("tier-pills").innerHTML = [{ id: "all", label: "All tiers" }].concat(TIERS.map(function (t) { return { id: t, label: "Tier " + t + " (" + c.tiers[t] + ")" }; }))
      .map(function (t) { return '<button type="button" data-tier="' + t.id + '" aria-pressed="' + (state.tier === t.id) + '">' + esc(t.label) + "</button>"; }).join("");
    var chips = activeFilters();
    document.getElementById("active-chips").innerHTML = chips.map(function (ch) {
      return '<button type="button" data-clear="' + ch.key + '">' + esc(ch.label) + " x</button>";
    }).join("");
    var fc = document.getElementById("filter-count");
    fc.hidden = !chips.length; fc.textContent = chips.length;
    var filtered = filterListings(items, state, now);
    var ordered = state.query && state.sort === "latest" ? filtered : sortListings(filtered, state.sort);
    var page = paginate(ordered, state.page, PAGE_SIZE);
    state.page = page.page;
    document.getElementById("feed-title").textContent = state.query ? "Search results across all tabs" : TABS.filter(function(t){return t.id===state.tab;})[0].label;
    document.getElementById("result-line").textContent = ordered.length
      ? "Showing " + page.start + " to " + page.end + " of " + page.total + " listings. Page " + page.page + " of " + page.pages + "."
      : "No listings match.";
    var cards = document.getElementById("cards");
    if (state.query && ordered.length) {
      cards.innerHTML = TABS.map(function (t) {
        var rows = page.rows.filter(function (i) { return i.tab === t.id; });
        return rows.length ? '<h3 class="group-head">' + esc(t.label) + " (" + ordered.filter(function(i){return i.tab===t.id;}).length + ")</h3>" + rows.map(rowHtml).join("") : "";
      }).join("");
    } else {
      cards.innerHTML = withSponsored(null, page.rows);
    }
    var empty = document.getElementById("empty-state");
    if (!ordered.length) {
      var nearest = items.filter(function (i) { return i.tab === state.tab && !isClosed(i, now); }).slice(0, 3);
      empty.hidden = false;
      empty.innerHTML = "<h3>Nothing matches this combination</h3><p>Filters in use: " + esc(chips.map(function(x){return x.label;}).join(", ") || "none") + ". Clear them, or try one of these instead.</p>" +
        '<button type="button" id="empty-clear">Clear all filters</button>' +
        (nearest.length ? "<ul>" + nearest.map(function (i) { return '<li><a href="#/listing/' + encodeURIComponent(i.slug) + '">' + esc(i.title) + "</a></li>"; }).join("") + "</ul>" : "");
      document.getElementById("empty-clear").addEventListener("click", clearAll);
    } else empty.hidden = true;
    var nums = [];
    for (var p = 1; p <= page.pages; p++) { if (p === 1 || p === page.pages || Math.abs(p - page.page) <= 2) nums.push(p); }
    document.getElementById("pagination").innerHTML =
      '<button type="button" data-page="' + (page.page - 1) + '"' + (page.page <= 1 ? " disabled" : "") + ">Previous</button>" +
      nums.map(function (n) { return '<button type="button" data-page="' + n + '"' + (n === page.page ? ' aria-current="page"' : "") + ">" + n + "</button>"; }).join("") +
      '<button type="button" data-page="' + (page.page + 1) + '"' + (page.page >= page.pages ? " disabled" : "") + ">Next</button>" +
      "<span>Page " + page.page + " of " + page.pages + "</span>";
    renderReminders();
    var slug = detailSlug(location.hash);
    if (slug) renderDetail(slug); else document.getElementById("detail").hidden = true;
  }
  function toggleMark(list, slug) {
    var i = list.indexOf(slug);
    if (i >= 0) list.splice(i, 1); else list.push(slug);
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("button, a");
    if (!t) return;
    if (t.dataset.tab) { state.tab = t.dataset.tab; state.group = "all"; state.page = 1; render(); }
    else if (t.dataset.catalogue) { state.catalogue = t.dataset.catalogue; state.page = 1; render(); }
    else if (t.dataset.group) { state.group = t.dataset.group; state.page = 1; render(); }
    else if (t.dataset.section) { state.section = t.dataset.section; state.page = 1; render(); }
    else if (t.dataset.tier) { state.tier = t.dataset.tier; state.page = 1; render(); }
    else if (t.dataset.clear) clearFilter(t.dataset.clear);
    else if (t.dataset.page && !t.disabled) { state.page = parseInt(t.dataset.page, 10); render(); window.scrollTo(0, 0); }
    else if (t.dataset.save || t.dataset.applied) {
      if (!loadJSON("huntrader.account", null)) {
        saveJSON("huntrader.pendingSave", { slug: t.dataset.save || t.dataset.applied, kind: t.dataset.save ? "save" : "applied" });
        document.getElementById("account-status").textContent = "One step first: create your local account profile, tick the newsletter box if you want the digest, then your save completes. No password, nothing sent anywhere.";
        document.getElementById("account-form").scrollIntoView({ block: "center" });
        document.getElementById("account-name").focus();
        return;
      }
      if (t.dataset.save) { toggleMark(state.collection, t.dataset.save); saveJSON("huntrader.collection", state.collection); }
      else { toggleMark(state.applied, t.dataset.applied); saveJSON("huntrader.applied", state.applied); }
      render();
    }
    else if (t.dataset.official) {
      var clicks = loadJSON("huntrader.officialClicks", {});
      clicks[t.dataset.official] = (clicks[t.dataset.official] || 0) + 1;
      saveJSON("huntrader.officialClicks", clicks);
    }
  });
  var searchTimer = null;
  document.getElementById("search").value = state.query;
  document.getElementById("search").addEventListener("input", function (e) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { state.query = e.target.value.trim(); state.page = 1; render(); }, 160);
  });
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("search").focus(); }
  });
  document.getElementById("sort").value = state.sort;
  document.getElementById("sort").addEventListener("change", function (e) { state.sort = e.target.value; state.page = 1; render(); });
  document.getElementById("filter-toggle").addEventListener("click", function () {
    var sb = document.getElementById("sidebar");
    var open = sb.classList.toggle("open");
    this.setAttribute("aria-expanded", String(open));
  });
  document.getElementById("motion-toggle").addEventListener("click", function () {
    var paused = document.body.classList.toggle("motion-paused");
    this.setAttribute("aria-pressed", String(paused));
    this.textContent = paused ? "Play motion" : "Pause motion";
  });
  function applyTheme(choice) {
    var dark = choice === "dark" || (choice === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.getElementById("theme-select").value = choice;
    saveJSON("huntrader.theme", choice);
  }
  document.getElementById("theme-select").addEventListener("change", function (e) { applyTheme(e.target.value); });
  applyTheme(loadJSON("huntrader.theme", "auto"));
  window.addEventListener("hashchange", render);

  function renderAccount() {
    var acct = loadJSON("huntrader.account", null);
    if (acct) document.getElementById("account-status").textContent = "Signed in locally as " + acct.name + " (" + acct.email + "). Saving is unlocked. Newsletter: " + (acct.newsletter ? "yes" : "no") + ".";
  }
  document.getElementById("account-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var acct = { name: document.getElementById("account-name").value.trim(), email: document.getElementById("account-email").value.trim(), newsletter: document.getElementById("account-newsletter").checked, createdAt: new Date().toISOString(), provider: "local profile, auth provider not chosen" };
    saveJSON("huntrader.account", acct);
    if (acct.newsletter) saveJSON("huntrader.digest", { email: acct.email, consent: true, savedAt: acct.createdAt, providerConnected: false, source: "sign-in" });
    var pending = loadJSON("huntrader.pendingSave", null);
    if (pending) {
      if (pending.kind === "save" && state.collection.indexOf(pending.slug) < 0) state.collection.push(pending.slug);
      if (pending.kind === "applied" && state.applied.indexOf(pending.slug) < 0) state.applied.push(pending.slug);
      saveJSON("huntrader.collection", state.collection); saveJSON("huntrader.applied", state.applied);
      localStorage.removeItem("huntrader.pendingSave");
    }
    renderAccount(); render();
  });
  document.getElementById("sponsor-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var list = loadJSON("huntrader.sponsorEnquiries", []);
    list.push({ company: document.getElementById("sponsor-company").value.trim(), email: document.getElementById("sponsor-email").value.trim(), package: document.getElementById("sponsor-package").value, url: document.getElementById("sponsor-url").value.trim(), newsletter: document.getElementById("sponsor-newsletter").checked, savedAt: new Date().toISOString(), paymentTaken: false });
    saveJSON("huntrader.sponsorEnquiries", list);
    document.getElementById("sponsor-status").textContent = "Enquiry saved in this browser only. No payment was taken. Pricing and payment provider are still to be chosen.";
    e.target.reset();
  });
  renderAccount();
  document.getElementById("digest-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = document.getElementById("digest-email").value.trim();
    var consent = document.getElementById("digest-consent").checked;
    var status = document.getElementById("digest-status");
    if (!consent) { status.textContent = "Tick the consent box first. Nothing was saved, and consent is never assumed."; return; }
    saveJSON("huntrader.digest", { email: email, consent: true, savedAt: new Date().toISOString(), providerConnected: false });
    status.textContent = "Saved in this browser only. No email will be sent until a provider is connected.";
  });
  document.getElementById("suggest-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var list = loadJSON("huntrader.suggestions", []);
    list.push({ url: document.getElementById("suggest-url").value.trim(), note: document.getElementById("suggest-note").value.trim(), savedAt: new Date().toISOString(), status: "awaiting verification review" });
    saveJSON("huntrader.suggestions", list);
    document.getElementById("suggest-status").textContent = "Saved locally for verification review. Nothing is published from a suggestion alone.";
    e.target.reset();
  });
  document.getElementById("reminder-export").addEventListener("click", function () {
    var saved = renderReminders().map(function (i) { return { slug: i.slug, title: i.title, deadline: i.deadline.toISOString(), officialUrl: i.officialUrl }; });
    var blob = new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "huntrader-reminders.json"; a.click();
    URL.revokeObjectURL(a.href);
    document.getElementById("reminder-status").textContent = "Exported " + saved.length + " reminders.";
  });
  document.getElementById("cards").innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  fetch("data/listings.json").then(function (r) {
    if (!r.ok) throw new Error("listings " + r.status);
    return r.json();
  }).then(function (data) {
    var rows = Array.isArray(data) ? data : data.listings;
    items = rows.map(normalize);
    latestAdded = items.reduce(function (m, i) { return i.addedAt && (!m || i.addedAt > m) ? i.addedAt : m; }, null);
    render();
  }).catch(function (err) {
    document.getElementById("cards").innerHTML = "";
    var empty = document.getElementById("empty-state");
    empty.hidden = false;
    empty.innerHTML = "<h3>Listings could not load</h3><p>" + esc(err.message) + ". Refresh to try again.</p>";
    document.getElementById("live-count").textContent = "Listings unavailable";
  });
})();
