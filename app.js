/*
 * Hunt Rader app.
 * Purpose: load data/listings.json, render the catalogue, and run tab, catalogue,
 * section, tier, search and sort filters in the browser.
 * Inputs: listings.json as an array, or an object with meta and listings.
 * Outputs: rendered cards and counts. Applied and My Collection persist in
 * localStorage under huntrader.applied and huntrader.collection.
 * Failure behaviour: a failed fetch shows an empty state with the reason, and
 * malformed rows are normalised with safe defaults instead of breaking render.
 */
(function () {
  "use strict";

  var TABS = [
    { id: "A", label: "Builder Perks and Startup Offers", short: "Builder Perks" },
    { id: "B", label: "Fellowships, Scholarships and Grants", short: "Fellowships and Grants" },
    { id: "C", label: "Immigration and Relocation", short: "Immigration" }
  ];
  var CATALOGUES = [
    { id: "global", label: "Global" },
    { id: "nigeria", label: "Nigeria" },
    { id: "all", label: "All countries" }
  ];
  var SECTIONS = [
    { id: "today", label: "Today" },
    { id: "s-tier", label: "S-Tier Highlights" },
    { id: "closing-soon", label: "Closing Soon" },
    { id: "annual-cycle", label: "Annual Cycle" },
    { id: "rolling", label: "Rolling and Permanently Free" },
    { id: "applied", label: "Applied" },
    { id: "collection", label: "My Collection" },
    { id: "archived", label: "Archived and Ineligible" },
    { id: "all", label: "All listings" }
  ];
  var TIERS = ["S", "A", "B", "C"];
  var PAGE_SIZE = 24;

  function parseDate(value) {
    if (value === null || value === undefined || value === "") return null;
    var date = typeof value === "number" ? new Date(value) : new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  function text(value, fallback) {
    return typeof value === "string" && value.trim() ? value.trim() : (fallback || "");
  }

  /* Normalise one raw row from any hub export shape into the card shape. */
  function normalize(raw, index) {
    raw = raw || {};
    var deadline = parseDate(raw.deadline || raw.deadlineMs || raw.closesAt);
    var added = parseDate(raw.addedAt || raw.createdAt || raw.lastCheck || raw.updatedAt);
    var countries = Array.isArray(raw.eligibleCountries) ? raw.eligibleCountries.map(String) : [];
    return {
      slug: text(raw.slug || raw.id, "listing-" + index),
      provider: text(raw.provider, "Unknown provider"),
      title: text(raw.title, "Untitled listing"),
      tab: ["A", "B", "C"].indexOf(raw.tab) >= 0 ? raw.tab : "B",
      category: text(raw.category, "Opportunity"),
      tier: TIERS.indexOf(raw.tier) >= 0 ? raw.tier : "C",
      summary: text(raw.summary || raw.benefit, "Summary unverified. Check the official page."),
      benefit: text(raw.benefit || raw.valueLabel, ""),
      catchText: text(raw.catch || raw.catchText, "Catch unverified. Check the official page before you act."),
      officialUrl: text(raw.officialUrl || raw.url, "#"),
      deadline: deadline,
      addedAt: added,
      annualCycle: Boolean(raw.annualCycle),
      permanent: Boolean(raw.permanent),
      status: text(raw.status, "active").toLowerCase(),
      scope: text(raw.scope, "").toLowerCase(),
      eligibleCountries: countries,
      eligibility: text(raw.eligibility || raw.eligibilityRules, "Eligibility unverified. Check the official page."),
      doNotClaim: Boolean(raw.doNotClaim)
    };
  }

  function isArchived(item, now) {
    if (item.status === "archived" || item.status === "ineligible") return true;
    return Boolean(item.deadline && item.deadline < now && !item.annualCycle);
  }

  function inCatalogue(item, catalogue) {
    if (catalogue === "all") return true;
    var countries = item.eligibleCountries.map(function (c) { return c.toLowerCase(); });
    if (catalogue === "nigeria") {
      return item.scope === "nigeria" || countries.indexOf("nigeria") >= 0;
    }
    /* Global view: stated global scope, or no country limit stored. Country
       specific rows stay in All countries and Nigeria views, never deleted. */
    return item.scope === "global" || countries.length === 0 ||
      countries.indexOf("global") >= 0 || countries.indexOf("all") >= 0;
  }

  function inSection(item, section, state, now) {
    var day = 24 * 60 * 60 * 1000;
    switch (section) {
      case "all": return !isArchived(item, now);
      case "today":
        return !isArchived(item, now) && Boolean(item.addedAt) &&
          item.addedAt.toDateString() === now.toDateString();
      case "s-tier": return !isArchived(item, now) && item.tier === "S";
      case "closing-soon":
        return !isArchived(item, now) && Boolean(item.deadline) &&
          item.deadline >= now && item.deadline - now <= 45 * day;
      case "annual-cycle": return item.annualCycle;
      case "rolling": return !isArchived(item, now) && (item.permanent || !item.deadline);
      case "applied": return state.applied.indexOf(item.slug) >= 0;
      case "collection": return state.collection.indexOf(item.slug) >= 0;
      case "archived": return isArchived(item, now);
      default: return true;
    }
  }

  function matchesSearch(item, query) {
    if (!query) return true;
    var haystack = [item.title, item.provider, item.category, item.summary,
      item.benefit, item.catchText, item.eligibility].join(" ").toLowerCase();
    return query.toLowerCase().split(/\s+/).every(function (word) {
      return haystack.indexOf(word) >= 0;
    });
  }

  /* Filter pipeline: tab, catalogue, section, tier, then search. */
  function filterListings(items, state, now) {
    now = now || new Date();
    return items.filter(function (item) {
      return item.tab === state.tab &&
        inCatalogue(item, state.catalogue) &&
        inSection(item, state.section, state, now) &&
        (state.tier === "all" || item.tier === state.tier) &&
        matchesSearch(item, state.query || "");
    });
  }

  function sortListings(items, sort) {
    var tierRank = { S: 0, A: 1, B: 2, C: 3 };
    return items.slice().sort(function (a, b) {
      if (sort === "deadline") {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return a.deadline - b.deadline;
      }
      if (sort === "tier") return tierRank[a.tier] - tierRank[b.tier];
      if (sort === "title") return a.title.localeCompare(b.title);
      /* Default: latest to oldest. Undated rows sink to the end. */
      var at = a.addedAt ? a.addedAt.getTime() : 0;
      var bt = b.addedAt ? b.addedAt.getTime() : 0;
      return bt - at;
    });
  }

  function counts(items, state, now) {
    now = now || new Date();
    var result = { total: items.length, tabs: {}, catalogues: {}, sections: {}, tiers: {} };
    TABS.forEach(function (tab) {
      result.tabs[tab.id] = items.filter(function (i) {
        return i.tab === tab.id && !isArchived(i, now);
      }).length;
    });
    CATALOGUES.forEach(function (cat) {
      result.catalogues[cat.id] = items.filter(function (i) {
        return i.tab === state.tab && inCatalogue(i, cat.id) && !isArchived(i, now);
      }).length;
    });
    SECTIONS.forEach(function (section) {
      result.sections[section.id] = items.filter(function (i) {
        return i.tab === state.tab && inCatalogue(i, state.catalogue) &&
          inSection(i, section.id, state, now);
      }).length;
    });
    TIERS.forEach(function (tier) {
      result.tiers[tier] = items.filter(function (i) {
        return i.tab === state.tab && inCatalogue(i, state.catalogue) &&
          inSection(i, state.section, state, now) && i.tier === tier;
      }).length;
    });
    result.sTier = items.filter(function (i) { return i.tier === "S" && !isArchived(i, now); }).length;
    result.closingSoon = items.filter(function (i) {
      return inSection(i, "closing-soon", state, now);
    }).length;
    return result;
  }

  function deadlineLabel(item, now) {
    now = now || new Date();
    if (!item.deadline) return item.permanent ? "Permanently free or rolling" : "No deadline stated";
    var days = Math.ceil((item.deadline - now) / (24 * 60 * 60 * 1000));
    var date = item.deadline.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    if (days < 0) return "Closed " + date;
    if (days === 0) return "Closes today, " + date;
    if (days === 1) return "Closes tomorrow, " + date;
    return "Closes in " + days + " days, " + date;
  }

  var api = {
    TABS: TABS, CATALOGUES: CATALOGUES, SECTIONS: SECTIONS, TIERS: TIERS,
    normalize: normalize, filterListings: filterListings, sortListings: sortListings,
    counts: counts, inCatalogue: inCatalogue, inSection: inSection,
    isArchived: isArchived, deadlineLabel: deadlineLabel
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  /* Browser layer below this line. */
  var state = {
    tab: "A", catalogue: "global", section: "all", tier: "all",
    query: "", sort: "latest", shown: PAGE_SIZE,
    applied: loadMarks("huntrader.applied"),
    collection: loadMarks("huntrader.collection")
  };
  var items = [];
  var meta = {};

  function loadMarks(key) {
    try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { return []; }
  }
  function saveMarks() {
    try {
      localStorage.setItem("huntrader.applied", JSON.stringify(state.applied));
      localStorage.setItem("huntrader.collection", JSON.stringify(state.collection));
    } catch (e) { /* Storage blocked: marks live for this session only. */ }
  }
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function el(id) { return document.getElementById(id); }

  function buttonRow(container, options, activeId, onPick, countMap) {
    container.innerHTML = "";
    options.forEach(function (option) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = option.id === activeId ? "active" : "";
      btn.setAttribute("aria-pressed", option.id === activeId ? "true" : "false");
      btn.innerHTML = "<span>" + esc(option.label) + "</span>" +
        (countMap ? "<span class=\"count\">" + (countMap[option.id] || 0) + "</span>" : "");
      btn.addEventListener("click", function () { onPick(option.id); });
      container.appendChild(btn);
    });
  }

  function render() {
    var now = new Date();
    var c = counts(items, state, now);
    var visible = sortListings(filterListings(items, state, now), state.sort);

    el("live-count").textContent = c.total + " listings tracked";
    el("stat-total").textContent = c.total;
    el("stat-s").textContent = c.sTier;
    el("stat-closing").textContent = c.closingSoon;
    el("stat-updated").textContent = meta.generatedAt
      ? new Date(meta.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
      : "Sample";
    el("sample-banner").hidden = !meta.sample;

    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === state.tab);
    });
    buttonRow(el("tab-list"), TABS, state.tab, function (id) {
      state.tab = id; state.shown = PAGE_SIZE; render();
    }, c.tabs);
    buttonRow(el("catalogue-list"), CATALOGUES, state.catalogue, function (id) {
      state.catalogue = id; state.shown = PAGE_SIZE; render();
    }, c.catalogues);
    buttonRow(el("section-list"), SECTIONS, state.section, function (id) {
      state.section = id; state.shown = PAGE_SIZE; render();
    }, c.sections);
    buttonRow(el("section-pills"), SECTIONS, state.section, function (id) {
      state.section = id; state.shown = PAGE_SIZE; render();
    }, c.sections);
    var tierOptions = [{ id: "all", label: "All tiers" }].concat(TIERS.map(function (t) {
      return { id: t, label: "Tier " + t };
    }));
    var tierCounts = { all: TIERS.reduce(function (sum, t) { return sum + (c.tiers[t] || 0); }, 0) };
    TIERS.forEach(function (t) { tierCounts[t] = c.tiers[t]; });
    buttonRow(el("tier-pills"), tierOptions, state.tier, function (id) {
      state.tier = id; state.shown = PAGE_SIZE; render();
    }, tierCounts);

    var tabLabel = TABS.filter(function (t) { return t.id === state.tab; })[0].label;
    el("result-line").textContent = visible.length + " listings in " + tabLabel +
      ", sorted " + el("sort").selectedOptions[0].textContent.toLowerCase() + ".";

    var page = visible.slice(0, state.shown);
    el("cards").innerHTML = page.map(function (item) { return cardHtml(item, now); }).join("");
    el("empty-state").hidden = visible.length > 0;
    el("load-more").hidden = visible.length <= state.shown;
    bindCardActions();
    observeCards();
  }

  function cardHtml(item, now) {
    var urgent = item.deadline && item.deadline >= now &&
      item.deadline - now <= 7 * 24 * 60 * 60 * 1000;
    var inCollection = state.collection.indexOf(item.slug) >= 0;
    var applied = state.applied.indexOf(item.slug) >= 0;
    return "<article class=\"card\" data-slug=\"" + esc(item.slug) + "\">" +
      "<div class=\"card-head\"><span class=\"avatar\" aria-hidden=\"true\">" + esc(item.provider.charAt(0).toUpperCase()) + "</span>" +
      "<div><div class=\"provider\">" + esc(item.provider) + "</div><div class=\"category\">" + esc(item.category) + "</div></div>" +
      "<span class=\"tier-badge tier-" + item.tier + "\" title=\"Tier " + item.tier + "\">Tier " + item.tier + "</span></div>" +
      "<h3>" + esc(item.title) + "</h3>" +
      "<p class=\"summary\">" + esc(item.summary) + "</p>" +
      (item.benefit && item.benefit !== item.summary ? "<p class=\"benefit\">" + esc(item.benefit) + "</p>" : "") +
      "<p class=\"catch\"><strong>The catch</strong>" + esc(item.catchText) + "</p>" +
      "<div class=\"meta\"><span class=\"" + (urgent ? "urgent" : "") + "\">" + esc(deadlineLabel(item, now)) + "</span>" +
      (item.annualCycle ? "<span>Annual cycle</span>" : "") +
      (item.doNotClaim ? "<span>Do not claim yet</span>" : "") +
      "<span>" + esc(item.eligibleCountries.length ? item.eligibleCountries.join(", ") : "Global or unverified scope") + "</span></div>" +
      "<p class=\"eligibility\"><strong>Who fits:</strong> " + esc(item.eligibility) + "</p>" +
      "<div class=\"card-actions\"><a href=\"" + esc(item.officialUrl) + "\" target=\"_blank\" rel=\"noopener\">Official page</a>" +
      "<button type=\"button\" data-action=\"collection\" aria-pressed=\"" + inCollection + "\">" + (inCollection ? "Saved" : "Save") + "</button>" +
      "<button type=\"button\" data-action=\"applied\" aria-pressed=\"" + applied + "\">" + (applied ? "Applied" : "Mark applied") + "</button></div>" +
      "</article>";
  }

  function toggleMark(list, slug) {
    var index = list.indexOf(slug);
    if (index >= 0) list.splice(index, 1); else list.push(slug);
  }

  function bindCardActions() {
    document.querySelectorAll(".card [data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var slug = btn.closest(".card").getAttribute("data-slug");
        if (btn.getAttribute("data-action") === "applied") toggleMark(state.applied, slug);
        else toggleMark(state.collection, slug);
        saveMarks();
        render();
      });
    });
  }

  /* Pause card animation while offscreen, per motion guardrails. */
  var observer = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      entry.target.classList.toggle("offscreen", !entry.isIntersecting);
    });
  }) : null;
  function observeCards() {
    if (!observer) return;
    document.querySelectorAll(".card").forEach(function (card) { observer.observe(card); });
  }

  document.querySelectorAll("[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.tab = btn.getAttribute("data-tab"); state.shown = PAGE_SIZE; render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  document.querySelectorAll("[data-catalogue]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.catalogue = btn.getAttribute("data-catalogue"); state.shown = PAGE_SIZE; render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  el("search").addEventListener("input", function (event) {
    state.query = event.target.value; state.shown = PAGE_SIZE; render();
  });
  document.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault(); el("search").focus();
    }
  });
  el("sort").addEventListener("change", function (event) {
    state.sort = event.target.value; render();
  });
  el("load-more").addEventListener("click", function () {
    state.shown += PAGE_SIZE; render();
  });
  el("theme-toggle").addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    el("theme-toggle").textContent = next === "dark" ? "Light" : "Dark";
    try { localStorage.setItem("huntrader.theme", next); } catch (e) { /* Session only. */ }
  });
  el("motion-toggle").addEventListener("click", function () {
    var paused = document.body.classList.toggle("motion-paused");
    el("motion-toggle").textContent = paused ? "Play motion" : "Pause motion";
    el("motion-toggle").setAttribute("aria-pressed", paused ? "true" : "false");
  });
  try {
    var savedTheme = localStorage.getItem("huntrader.theme");
    if (savedTheme) {
      document.documentElement.setAttribute("data-theme", savedTheme);
      el("theme-toggle").textContent = savedTheme === "dark" ? "Light" : "Dark";
    }
  } catch (e) { /* Default light theme stands. */ }

  fetch("data/listings.json")
    .then(function (response) {
      if (!response.ok) throw new Error("listings.json returned " + response.status);
      return response.json();
    })
    .then(function (data) {
      meta = Array.isArray(data) ? {} : (data.meta || {});
      var rows = Array.isArray(data) ? data : (data.listings || []);
      items = rows.map(normalize);
      render();
    })
    .catch(function (error) {
      el("live-count").textContent = "Listings failed to load";
      el("result-line").textContent = "Could not load data/listings.json: " + error.message +
        ". Serve this folder over HTTP, for example python3 -m http.server, then reload.";
      el("empty-state").hidden = false;
    });
})();
