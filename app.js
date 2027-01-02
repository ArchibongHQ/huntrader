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
  /* Taxonomy merged to about 12 groups. Original label kept as a tag. */
  function canonicalGroup(raw) {
    var g = groupOf(raw).toLowerCase(), tab = raw.tab;
    if (/citizenship|residence by investment/.test(g)) return "Citizenship and residence";
    if (/immigration|relocation|visa/.test(g)) return "Immigration routes";
    if (/github|open.source/.test(g)) return "Open source and GitHub";
    if (/scholarship|erasmus|masters|phd/.test(g)) return "Scholarships";
    if (/fellowship|leadership/.test(g)) return "Fellowships and leadership";
    if (/internship|exchange|conference/.test(g)) return "Internships, exchanges and events";
    if (/competition|hackathon|prize|challenge/.test(g)) return "Competitions and hackathons";
    if (/accelerator|incubator|equity|seed|angel|revenue|investment|startup programme/.test(g)) return "Accelerators and investment";
    if (tab === "A" && /residency/.test(g)) return "Accelerators and investment";
    if (/residency/.test(g)) return "Internships, exchanges and events";
    if (/grant|funding/.test(g)) return "Grants and funding";
    if (/ai api|ai membership|ai credits|api/.test(g)) return "AI and APIs";
    if (/free server|server|cloud|hosting|infrastructure|compute/.test(g) && !/credit/.test(g)) return "Cloud, servers and GPU";
    if (/gpu/.test(g)) return "Cloud, servers and GPU";
    if (/credit|perk|discount|software|licence|license|vendor|reward|non-credit|non-monetary/.test(g)) return "Credits, perks and discounts";
    return tab === "C" ? "Immigration routes" : tab === "B" ? "Fellowships and leadership" : "Credits, perks and discounts";
  }
  function domainOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return "official page"; } }
  function normalize(raw, index) {
    raw = raw || {};
    return {
      slug: text(raw.slug || raw.id, "listing-" + index),
      provider: text(raw.provider, "Unknown provider"),
      title: text(raw.title, "Untitled listing"),
      tab: ["A", "B", "C"].indexOf(raw.tab) >= 0 ? raw.tab : "B",
      category: text(raw.category, "Opportunity"),
      group: canonicalGroup(raw),
      tags: [groupOf(raw)],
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
  function isRecentlyClosed(item, now) {
    if (item.status === "closed") return true;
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
      case "applied": return state.applied.indexOf(item.slug) >= 0 || (state.tracker && ["applied","outcome"].indexOf(state.tracker[item.slug]) >= 0);
      case "collection": return state.collection.indexOf(item.slug) >= 0 || Boolean(state.tracker && state.tracker[item.slug]);
      case "recently-closed": return isRecentlyClosed(item, now);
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
    r.active = items.filter(function (i) { return !isClosed(i, now); }).length;
    r.closed = items.length - r.active;
    TABS.forEach(function (t) { r.tabs[t.id] = items.filter(function (i) { return i.tab === t.id && !isClosed(i, now); }).length; });
    /* Faceted counts: each facet counts within the other active filters. */
    function facet(exclude) {
      var st = Object.assign({}, state);
      if (exclude === "catalogue") st.catalogue = "all";
      if (exclude === "section") st.section = "all";
      if (exclude === "tier") st.tier = "all";
      if (exclude === "group") st.group = "all";
      return filterListings(items, st, now);
    }
    var byCat = facet("catalogue"), bySec = facet("section"), byTier = facet("tier"), byGroup = facet("group");
    CATALOGUES.forEach(function (c) { r.catalogues[c.id] = byCat.filter(function (i) { return inCatalogue(i, c.id); }).length; });
    SECTIONS.forEach(function (x) { r.sections[x.id] = bySec.filter(function (i) { return inSection(i, x.id, state, now); }).length; });
    TIERS.forEach(function (t) { r.tiers[t] = byTier.filter(function (i) { return i.tier === t; }).length; });
    groupsFor(items, state.tab, now).forEach(function (g) { r.groups[g.id] = byGroup.filter(function (i) { return i.group === g.id; }).length; });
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
    detailSlug: detailSlug, scopeLabel: scopeLabel, canonicalGroup: canonicalGroup, domainOf: domainOf, isRecentlyClosed: isRecentlyClosed };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  var initial = decodeState(location.search);
  var state = Object.assign({}, initial, {
    applied: loadJSON("huntrader.applied", []),
    collection: loadJSON("huntrader.collection", []),
    tracker: loadJSON("huntrader.tracker", {})
  });
  var items = [], latestAdded = null, openSlug = null, pendingGate = null, lastTrigger = null, countsCache = {};
  function loadJSON(key, fb) { try { var v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fb : v; } catch (e) { return fb; } }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  function track(event, props) {
    var list = loadJSON("huntrader.analytics", []);
    list.push(Object.assign({ event: event, at: new Date().toISOString() }, props || {}));
    saveJSON("huntrader.analytics", list.slice(-500));
  }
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
      return '<button type="button" data-' + attr + '="' + esc(e.id) + '" aria-pressed="' + (e.id === current) + '"' + (e.count === 0 && e.id !== current && e.id !== "all" ? " disabled" : "") + '><span>' + esc(e.label) + (e.isNew ? ' <span class="new-pill">New</span>' : "") + '</span><span class="count">' + e.count + "</span></button>";
    }).join("");
  }
  function detailPanelHtml(item) {
    var ordered = sortListings(items.filter(function (i) { return i.tab === item.tab; }), "latest");
    var idx = ordered.indexOf(item), prev = ordered[idx - 1], next = ordered[idx + 1];
    var related = items.filter(function (i) { return i.slug !== item.slug && i.tab === item.tab && (i.group === item.group || i.tier === item.tier) && !isClosed(i, new Date()); }).slice(0, 4);
    var saved = state.collection.indexOf(item.slug) >= 0, applied = state.applied.indexOf(item.slug) >= 0;
    var facts = [
      ["Value", item.valueLabel || item.benefit], ["Deadline", deadlineLabel(item)],
      ["Eligibility", item.eligibility], ["Region and scope", scopeLabel(item) + (item.eligibleCountries.length ? ": " + item.eligibleCountries.join(", ") : "")],
      ["Effort", item.effort], ["Fee", item.fee], ["Funding type", item.fundingType],
      ["Location", item.location], ["Remote", item.remote], ["Travel support", item.travel],
      ["Tier reason", item.tierReason], ["Tags", item.tags.join(", ")],
      ["Added", item.addedAt ? fmtDate(item.addedAt) : ""], ["Last verified", item.lastCheck ? fmtDate(item.lastCheck) : ""],
      ["Source", item.source]
    ].filter(function (f) { return f[1] && !/^unverified\.?$/i.test(String(f[1]).trim()); });
    var trackStatus = state.tracker[item.slug] || (applied ? "applied" : saved ? "saved" : "");
    return '<div class="detail-panel" id="detail-' + esc(item.slug) + '" role="region" aria-label="Details for ' + esc(item.title) + '">' +
      '<p class="crumb">' + esc(TABS.filter(function(t){return t.id===item.tab;})[0].label) + " / " + esc(item.group) + " / Tier " + item.tier + "</p>" +
      "<p>" + esc(item.summary) + "</p>" +
      '<p class="catch"><strong>The catch:</strong> ' + esc(item.catchText) + "</p>" +
      "<table><tbody>" + facts.map(function (f) { return "<tr><th>" + esc(f[0]) + "</th><td>" + esc(f[1]) + "</td></tr>"; }).join("") + "</tbody></table>" +
      '<div class="detail-actions"><a class="primary" href="' + esc(item.officialUrl) + '" target="_blank" rel="noopener" data-official="' + esc(item.slug) + '">Apply on ' + esc(domainOf(item.officialUrl)) + "</a>" +
      '<button type="button" data-save="' + esc(item.slug) + '">' + (saved ? "Saved" : "Save to My Collection") + "</button>" +
      '<button type="button" data-applied="' + esc(item.slug) + '">' + (applied ? "Applied" : "Mark applied") + "</button>" +
      '<button type="button" data-copy="' + esc(item.slug) + '">Copy link</button>' +
      '<label class="tracker-box">Tracker <select data-tracker="' + esc(item.slug) + '" aria-label="Application tracker status">' +
      '<option value="">Not tracked</option>' + ["saved","preparing","applied","outcome"].map(function (x) { return '<option value="' + x + '"' + (trackStatus === x ? " selected" : "") + ">" + x.charAt(0).toUpperCase() + x.slice(1) + "</option>"; }).join("") + "</select></label></div>" +
      '<p class="copy-status" role="status"></p>' +
      (related.length ? "<h4>Related listings</h4><ul>" + related.map(function (r) { return '<li><button type="button" class="link-btn" data-open="' + esc(r.slug) + '">' + esc(r.title) + "</button> (Tier " + r.tier + ")</li>"; }).join("") + "</ul>" : "") +
      '<div class="detail-actions">' +
      (prev ? '<button type="button" data-open="' + esc(prev.slug) + '">Previous, newer</button>' : "") +
      (next ? '<button type="button" data-open="' + esc(next.slug) + '">Next, older</button>' : "") +
      '<a href="#verify">How verification works</a></div></div>';
  }
  function rowHtml(item) {
    var saved = state.collection.indexOf(item.slug) >= 0;
    var applied = state.applied.indexOf(item.slug) >= 0;
    var open = openSlug === item.slug;
    var days = item.deadline ? Math.ceil((item.deadline - new Date()) / DAY) : null;
    return '<article class="row' + (open ? " open" : "") + '" id="card-' + esc(item.slug) + '" data-slug="' + esc(item.slug) + '">' +
      '<div class="avatar" aria-hidden="true">' + esc(item.provider.charAt(0).toUpperCase()) + "</div>" +
      "<div>" +
      '<div class="row-meta"><span class="tier tier-' + item.tier + '">Tier ' + item.tier + "</span><span>" + esc(item.provider) + "</span><span>" + esc(item.group) + "</span>" +
      (isNew(item) ? '<span class="new-pill">New</span>' : "") +
      (item.addedAt ? "<span>Added " + fmtDate(item.addedAt) + "</span>" : "") +
      (item.lastCheck ? "<span>Checked " + fmtDate(item.lastCheck) + "</span>" : "") + "</div>" +
      '<h3><button type="button" class="title-btn" data-details="' + esc(item.slug) + '" aria-expanded="' + open + '" aria-controls="detail-' + esc(item.slug) + '">' + esc(item.title) + "</button></h3>" +
      '<p class="summary clamp">' + esc(item.summary) + "</p>" +
      (item.valueLabel || item.benefit ? '<p class="value-line"><span class="value-chip">' + esc(item.valueLabel || item.benefit) + "</span></p>" : "") +
      (item.doNotClaim ? '<p class="do-not-claim">Do not claim yet. Read the catch first.</p>' : "") +
      '<p class="catch clamp"><strong>The catch:</strong> ' + esc(item.catchText) + "</p>" +
      '<div class="facts-line"><span class="' + (days !== null && days >= 0 && days <= 7 ? "urgent" : "") + '"><strong>Deadline:</strong> ' + esc(deadlineLabel(item)) + "</span>" +
      "<span><strong>Scope:</strong> " + esc(scopeLabel(item)) + "</span>" +
      (item.effort ? "<span><strong>Effort:</strong> " + esc(item.effort) + "</span>" : "") +
      (item.fee ? "<span><strong>Fee:</strong> " + esc(item.fee) + "</span>" : "") +
      '<a href="' + esc(item.officialUrl) + '" target="_blank" rel="noopener" data-official="' + esc(item.slug) + '">Official: ' + esc(domainOf(item.officialUrl)) + "</a>" +
      "</div>" +
      (open ? detailPanelHtml(item) : '<div class="detail-panel" id="detail-' + esc(item.slug) + '" hidden></div>') +
      "</div>" +
      '<div class="action-col">' +
      '<button type="button" class="primary" data-details="' + esc(item.slug) + '" aria-expanded="' + open + '" aria-controls="detail-' + esc(item.slug) + '">' + (open ? "Hide details" : "Details") + ' <span aria-hidden="true">' + (open ? "▴" : "▾") + "</span></button>" +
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
    parts.splice(Math.min(3, parts.length), 0, sponsoredHtml(state.page % 2 ? "sponsored" : "paid"));
    return parts.join("");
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
    var cacheKey = JSON.stringify([state.tab,state.catalogue,state.section,state.group,state.tier,state.query,state.applied,state.collection,state.tracker,items.length,now.toDateString()]);
    var c = countsCache[cacheKey] || (countsCache[cacheKey] = counts(items, state, now));
    document.getElementById("live-count").textContent = c.active + " active listings";
    document.getElementById("stat-total").textContent = c.active;
    document.getElementById("stat-s").textContent = c.sTier;
    document.getElementById("stat-closing").textContent = c.closing14;
    var lastCheck = items.reduce(function (m, i) { return i.lastCheck && (!m || i.lastCheck > m) ? i.lastCheck : m; }, null);
    document.getElementById("stat-updated").textContent = fmtDate(lastCheck);
    var closing = items.filter(function (i) { return !isClosed(i, now) && i.deadline && i.deadline >= now && i.deadline - now <= 14 * DAY; })
      .sort(function (a, b) { return a.deadline - b.deadline; }).slice(0, 3);
    var cm = document.getElementById("closing-module");
    cm.hidden = !closing.length;
    cm.innerHTML = "<h2>Closing in the next 14 days: " + c.closing14 + "</h2><ul>" + closing.map(function (i) {
      return '<li><button type="button" class="link-btn" data-open="' + esc(i.slug) + '">' + esc(i.title) + "</button>: " + esc(deadlineLabel(i)) + ' <span class="urgent">' + countdownText(i.deadline, now) + "</span></li>";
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
      cards.innerHTML = ["all","today","s-tier","closing-soon"].indexOf(state.section) >= 0 ? withSponsored(null, page.rows) : page.rows.map(rowHtml).join("");
    }
    var empty = document.getElementById("empty-state");
    if (!ordered.length) {
      var nearest = items.filter(function (i) { return i.tab === state.tab && !isClosed(i, now); }).slice(0, 3);
      empty.hidden = false;
      empty.innerHTML = "<h3>Nothing matches this combination</h3><p>Filters in use: " + esc(chips.map(function(x){return x.label;}).join(", ") || "none") + ". Clear them, or try one of these instead.</p>" +
        '<button type="button" id="empty-clear">Clear all filters</button>' +
        (nearest.length ? "<ul>" + nearest.map(function (i) { return '<li><button type="button" class="link-btn" data-open="' + esc(i.slug) + '">' + esc(i.title) + "</button></li>"; }).join("") + "</ul>" : "");
      document.getElementById("empty-clear").addEventListener("click", clearAll);
    } else empty.hidden = true;
    var nums = [];
    for (var p = 1; p <= page.pages; p++) { if (p === 1 || p === page.pages || Math.abs(p - page.page) <= 2) nums.push(p); }
    document.getElementById("pagination").innerHTML =
      '<button type="button" data-page="' + (page.page - 1) + '"' + (page.page <= 1 ? " disabled" : "") + ">Previous</button>" +
      nums.map(function (n) { return '<button type="button" data-page="' + n + '"' + (n === page.page ? ' aria-current="page"' : "") + ">" + n + "</button>"; }).join("") +
      '<button type="button" data-page="' + (page.page + 1) + '"' + (page.page >= page.pages ? " disabled" : "") + ">Next</button>" +
      "<span>Page " + page.page + " of " + page.pages + "</span>";
    renderReminders(); renderFunnel();
  }
  function renderFunnel() {
    var el = document.getElementById("funnel-line"); if (!el) return;
    var list = loadJSON("huntrader.analytics", []), by = {};
    list.forEach(function (x) { by[x.event] = (by[x.event] || 0) + 1; });
    el.textContent = list.length ? "Local funnel on this browser: " + Object.keys(by).map(function (k) { return k + " " + by[k]; }).join(", ") + "." : "Local funnel on this browser: no events yet. Events stay local until an analytics provider is chosen.";
  }
  function scrollToFeed() {
    var el = document.getElementById("feed-title");
    el.scrollIntoView({ block: "start" });
  }
  function setHashSlug(slug) {
    history.replaceState(null, "", location.pathname + location.search + (slug ? "#/listing/" + encodeURIComponent(slug) : ""));
  }
  function toggleDetails(slug) {
    var opening = openSlug !== slug;
    openSlug = opening ? slug : null;
    setHashSlug(openSlug);
    if (opening) track("details_open", { slug: slug });
    render();
  }
  function openListing(slug) {
    var item = items.filter(function (i) { return i.slug === slug; })[0];
    if (!item) return;
    openSlug = slug; setHashSlug(slug); track("details_open", { slug: slug, via: "link" });
    var visible = document.getElementById("card-" + slug);
    if (!visible) {
      state.tab = item.tab; state.catalogue = "all"; state.section = isClosed(item, new Date()) ? "recently-closed" : "all";
      state.group = "all"; state.tier = "all"; state.query = ""; document.getElementById("search").value = "";
      var ordered = sortListings(filterListings(items, state, new Date()), state.sort);
      var idx = ordered.indexOf(item);
      state.page = idx >= 0 ? Math.floor(idx / PAGE_SIZE) + 1 : 1;
      render();
    } else render();
    var card = document.getElementById("card-" + slug);
    if (card) card.scrollIntoView({ block: "start" });
  }
  function openGate(slug, kind, trigger) {
    var item = items.filter(function (i) { return i.slug === slug; })[0];
    pendingGate = { slug: slug, kind: kind }; lastTrigger = trigger;
    saveJSON("huntrader.pendingSave", pendingGate);
    document.getElementById("modal-listing").textContent = (kind === "save" ? "Save: " : "Mark applied: ") + (item ? item.title : slug);
    track("save_gate", { slug: slug, kind: kind });
    var dlg = document.getElementById("account-modal");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    document.getElementById("modal-name").focus();
  }
  function closeGate() {
    var dlg = document.getElementById("account-modal");
    if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
    if (lastTrigger) lastTrigger.focus();
  }
  function completeGate(acct) {
    var pending = pendingGate || loadJSON("huntrader.pendingSave", null);
    if (pending) {
      if (pending.kind === "save" && state.collection.indexOf(pending.slug) < 0) state.collection.push(pending.slug);
      if (pending.kind === "applied" && state.applied.indexOf(pending.slug) < 0) state.applied.push(pending.slug);
      state.tracker[pending.slug] = pending.kind === "applied" ? "applied" : (state.tracker[pending.slug] || "saved");
      saveJSON("huntrader.collection", state.collection); saveJSON("huntrader.applied", state.applied); saveJSON("huntrader.tracker", state.tracker);
      localStorage.removeItem("huntrader.pendingSave"); pendingGate = null;
      track(pending.kind === "save" ? "save" : "applied", { slug: pending.slug });
    }
    renderAccount(); render();
    var btn = pending && document.querySelector('[data-' + (pending.kind === "save" ? "save" : "applied") + '="' + pending.slug + '"]');
    if (btn) btn.focus();
  }
  function toggleMark(list, slug) {
    var i = list.indexOf(slug);
    if (i >= 0) list.splice(i, 1); else list.push(slug);
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("button, a");
    if (!t) return;
    if (t.dataset.details) toggleDetails(t.dataset.details);
    else if (t.dataset.open) openListing(t.dataset.open);
    else if (t.dataset.copy) {
      var url = location.origin + location.pathname + location.search + "#/listing/" + encodeURIComponent(t.dataset.copy);
      var status = t.closest(".detail-panel").querySelector(".copy-status");
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { status.textContent = "Link copied."; });
      else status.textContent = url;
    }
    else if (t.dataset.tab) { state.tab = t.dataset.tab; state.group = "all"; state.section = "all"; state.page = 1; track("filter", { tab: state.tab }); render(); scrollToFeed(); }
    else if (t.dataset.catalogue) { state.catalogue = t.dataset.catalogue; state.page = 1; render(); scrollToFeed(); }
    else if (t.dataset.group) { state.group = t.dataset.group; state.page = 1; render(); scrollToFeed(); }
    else if (t.dataset.section) { state.section = t.dataset.section; state.page = 1; render(); scrollToFeed(); }
    else if (t.dataset.tier) { state.tier = t.dataset.tier; state.page = 1; render(); scrollToFeed(); }
    else if (t.dataset.clear) { clearFilter(t.dataset.clear); scrollToFeed(); }
    else if (t.dataset.page && !t.disabled) { state.page = parseInt(t.dataset.page, 10); render(); scrollToFeed(); document.getElementById("feed-title").focus(); }
    else if (t.dataset.save || t.dataset.applied) {
      var slug = t.dataset.save || t.dataset.applied, kind = t.dataset.save ? "save" : "applied";
      if (!loadJSON("huntrader.account", null)) { openGate(slug, kind, t); return; }
      if (kind === "save") { toggleMark(state.collection, slug); saveJSON("huntrader.collection", state.collection); if (state.collection.indexOf(slug) >= 0) state.tracker[slug] = state.tracker[slug] || "saved"; }
      else { toggleMark(state.applied, slug); saveJSON("huntrader.applied", state.applied); if (state.applied.indexOf(slug) >= 0) state.tracker[slug] = "applied"; }
      saveJSON("huntrader.tracker", state.tracker); track(kind, { slug: slug });
      render();
    }
    else if (t.dataset.official) {
      var clicks = loadJSON("huntrader.officialClicks", {});
      clicks[t.dataset.official] = (clicks[t.dataset.official] || 0) + 1;
      saveJSON("huntrader.officialClicks", clicks); track("official_click", { slug: t.dataset.official });
    }
  });
  document.addEventListener("change", function (e) {
    if (e.target.dataset && e.target.dataset.tracker) {
      var slug = e.target.dataset.tracker, val = e.target.value;
      if (!loadJSON("huntrader.account", null) && val) { openGate(slug, val === "applied" || val === "outcome" ? "applied" : "save", e.target); return; }
      if (val) state.tracker[slug] = val; else delete state.tracker[slug];
      if (val && state.collection.indexOf(slug) < 0) state.collection.push(slug);
      if ((val === "applied" || val === "outcome") && state.applied.indexOf(slug) < 0) state.applied.push(slug);
      saveJSON("huntrader.tracker", state.tracker); saveJSON("huntrader.collection", state.collection); saveJSON("huntrader.applied", state.applied);
      track("tracker", { slug: slug, status: val }); render();
    }
  });
  document.getElementById("modal-cancel").addEventListener("click", closeGate);
  document.getElementById("account-modal").addEventListener("click", function (e) { if (e.target === this) closeGate(); });
  document.getElementById("modal-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var acct = { name: document.getElementById("modal-name").value.trim(), email: document.getElementById("modal-email").value.trim(), newsletter: document.getElementById("modal-newsletter").checked, createdAt: new Date().toISOString(), provider: "local profile, auth provider not chosen" };
    saveJSON("huntrader.account", acct);
    if (acct.newsletter) saveJSON("huntrader.digest", { email: acct.email, consent: true, savedAt: acct.createdAt, providerConnected: false, source: "save modal" });
    track("account_created", { newsletter: acct.newsletter });
    var dlg = document.getElementById("account-modal"); if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
    completeGate(acct);
  });
  var searchTimer = null;
  document.getElementById("search").value = state.query;
  document.getElementById("search").addEventListener("input", function (e) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.query = e.target.value.trim(); state.page = 1;
      if (state.query) { state.section = "all"; state.group = "all"; track("search", { q: state.query }); }
      render(); if (state.query) scrollToFeed();
    }, 160);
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
  window.addEventListener("hashchange", function () {
    var slug = detailSlug(location.hash);
    if (slug && slug !== openSlug) openListing(slug);
    else if (!slug && openSlug) { openSlug = null; render(); }
  });

  function renderAccount() {
    var acct = loadJSON("huntrader.account", null);
    if (acct) document.getElementById("account-status").textContent = "Signed in locally as " + acct.name + " (" + acct.email + "). Saving is unlocked. Newsletter: " + (acct.newsletter ? "yes" : "no") + ".";
  }
  document.getElementById("account-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var acct = { name: document.getElementById("account-name").value.trim(), email: document.getElementById("account-email").value.trim(), newsletter: document.getElementById("account-newsletter").checked, createdAt: new Date().toISOString(), provider: "local profile, auth provider not chosen" };
    saveJSON("huntrader.account", acct);
    if (acct.newsletter) saveJSON("huntrader.digest", { email: acct.email, consent: true, savedAt: acct.createdAt, providerConnected: false, source: "sign-in" });
    completeGate(acct);
  });
  document.getElementById("sponsor-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var list = loadJSON("huntrader.sponsorEnquiries", []);
    list.push({ company: document.getElementById("sponsor-company").value.trim(), email: document.getElementById("sponsor-email").value.trim(), package: document.getElementById("sponsor-package").value, url: document.getElementById("sponsor-url").value.trim(), newsletter: document.getElementById("sponsor-newsletter").checked, savedAt: new Date().toISOString(), paymentTaken: false });
    saveJSON("huntrader.sponsorEnquiries", list); track("sponsor_enquiry", {});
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
    saveJSON("huntrader.digest", { email: email, consent: true, savedAt: new Date().toISOString(), providerConnected: false }); track("digest_signup", {});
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
  var onboard = loadJSON("huntrader.onboarding", null);
  if (onboard) document.getElementById("onboarding-status").textContent = "Your hunt: " + onboard.persona + ", " + onboard.country + ", goal tab " + onboard.goal + ", deadline window " + onboard.window + ". Change it any time.";
  document.getElementById("onboarding-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var profile = { persona: document.getElementById("onboard-persona").value, country: document.getElementById("onboard-country").value, goal: document.getElementById("onboard-goal").value, window: document.getElementById("onboard-window").value, savedAt: new Date().toISOString() };
    saveJSON("huntrader.onboarding", profile); track("onboarding", profile);
    state.tab = profile.goal; state.catalogue = profile.country === "Nigeria" ? "nigeria" : profile.country === "Global" ? "global" : "all";
    state.section = profile.window === "14" || profile.window === "45" ? "closing-soon" : "all";
    state.group = "all"; state.page = 1; state.query = ""; document.getElementById("search").value = "";
    document.getElementById("onboarding-status").textContent = "Your hunt is set. Listings below match it. Saved on this browser only.";
    render(); scrollToFeed();
  });
  document.getElementById("reminder-ics").addEventListener("click", function () {
    var saved = renderReminders();
    var ics = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Hunt Rader//Reminders//EN"];
    saved.forEach(function (i) {
      var dt = i.deadline.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
      ics.push("BEGIN:VEVENT","UID:" + i.slug + "@huntrader","DTSTAMP:" + dt,"DTSTART:" + dt,"SUMMARY:Hunt Rader deadline: " + i.title.replace(/[,;]/g, " "),"DESCRIPTION:" + i.officialUrl,"END:VEVENT");
    });
    ics.push("END:VCALENDAR");
    var blob = new Blob([ics.join("\r\n")], { type: "text/calendar" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "huntrader-reminders.ics"; a.click(); URL.revokeObjectURL(a.href);
    document.getElementById("reminder-status").textContent = "Exported " + saved.length + " calendar reminders.";
  });
  document.getElementById("media-kit").addEventListener("click", function () {
    var c = counts(items, state, new Date());
    var text = "Hunt Rader media kit\nActive listings: " + c.active + " of " + c.total + " tracked\nS-tier: " + c.sTier + "\nClosing in 14 days: " + c.closing14 + "\nPackages: Starter Sponsored Card, Tier Boost paid placement inside a tier, Featured Window with countdown.\nEvery paid slot is labelled Sponsored or Paid placement. Frequency cap: one paid card per page.\nPrices and payment provider: to be chosen by the owner. No payment is taken on site yet. Checkout-ready intake: sponsor enquiry form.\n";
    var blob = new Blob([text], { type: "text/plain" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "huntrader-media-kit.txt"; a.click(); URL.revokeObjectURL(a.href);
    track("media_kit", {});
  });
  document.getElementById("cards").innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  fetch("data/listings.json").then(function (r) {
    if (!r.ok) throw new Error("listings " + r.status);
    return r.json();
  }).then(function (data) {
    var rows = Array.isArray(data) ? data : data.listings;
    items = rows.map(normalize);
    latestAdded = items.reduce(function (m, i) { return i.addedAt && (!m || i.addedAt > m) ? i.addedAt : m; }, null);
    var slug = detailSlug(location.hash);
    if (slug) openListing(slug); else render();
  }).catch(function (err) {
    document.getElementById("cards").innerHTML = "";
    var empty = document.getElementById("empty-state");
    empty.hidden = false;
    empty.innerHTML = "<h3>Listings could not load</h3><p>" + esc(err.message) + ". Refresh to try again.</p>";
    document.getElementById("live-count").textContent = "Listings unavailable";
  });
})();
