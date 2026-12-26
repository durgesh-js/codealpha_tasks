"use strict";

/* CareerPilot page logic: planets (topics), Q&A cards, search box.
   The star animation lives in galaxy.js (window.Galaxy). */
(() => {
  const STORAGE_KEY = "careerpilot-history-v3";
  const MAX_HISTORY = 40;
  const MAX_LEN = 500;
  const PLANET_HUES = [265, 190, 320, 215, 150, 40]; // colour per topic planet
  // Each topic gets a different planet DESIGN (see "six different planet designs" in style.css).
  const PLANET_KINDS = ["earth", "ringed", "moon", "moons", "banded", "star"];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const feed = document.getElementById("feed");
  const hero = document.getElementById("hero");
  const planetsEl = document.getElementById("planets");
  const starlist = document.getElementById("starlist");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("question");
  const sendBtn = document.getElementById("send-btn");
  const counter = document.getElementById("counter");
  const topicsNav = document.getElementById("topics");
  const menuBtn = document.getElementById("menu-btn");

  let history = loadHistory(); // [{question, data}]
  let topics = {};             // {category: [questions]}
  let busy = false;
  let typeTimer = null;
  let openPlanet = null;

  const galaxy = (fn, ...args) => { if (window.Galaxy && window.Galaxy[fn]) window.Galaxy[fn](...args); };

  /* ---------- helpers ---------- */
  // textContent only (never innerHTML): server text can never inject HTML/scripts.
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function loadHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(saved) ? saved.filter((e) => e && e.question && e.data).slice(-MAX_HISTORY) : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    history = history.slice(-MAX_HISTORY);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(history)); } catch { /* blocked/full: fine */ }
  }

  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  /* ---------- Q&A cards ---------- */
  function buildWhy(data) {
    if (!data.top_matches || !data.top_matches.length) return null;
    const pct = Math.round(data.confidence * 100);
    const details = el("details", "why");
    details.append(el("summary", "", "How I matched this"));
    const body = el("div", "why-body");

    const row = el("div", "why-row");
    row.append(el("span", "", "Confidence"), el("b", "", `${pct}%`));
    const meter = el("div", data.status === "answer" ? "meter" : "meter low");
    const bar = el("i");
    bar.style.width = `${Math.max(pct, 3)}%`;
    meter.append(bar);
    body.append(row, meter);

    data.top_matches.forEach((m) => {
      const r = el("div", "why-row");
      r.append(el("span", "", m.question), el("b", "", `${Math.round(m.score * 100)}%`));
      body.append(r);
    });
    details.append(body);
    return details;
  }

  function buildExtras(container, data) {
    if (data.status === "answer" || data.status === "unsure") {
      const copy = el("button", "mini", "Copy");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(data.answer);
          copy.textContent = "Copied ✓";
        } catch {
          copy.textContent = "Copy failed";
        }
        setTimeout(() => (copy.textContent = "Copy"), 1500);
      });
      const actions = el("div", "actions");
      actions.append(copy);
      container.append(actions);
    }
    const why = buildWhy(data);
    if (why) container.append(why);

    if (Array.isArray(data.suggestions) && data.suggestions.length) {
      const chips = el("div", "chips");
      data.suggestions.forEach((q) => chips.append(makeChip(q)));
      container.append(chips);
    }
  }

  function tagFor(data) {
    if (data.status === "error") return "Signal lost";
    if (data.status === "fallback") return "Off course";
    return data.category || "Answer";
  }

  function renderCard(question, data, animate) {
    const card = el("article", data.status === "error" ? "qa error" : "qa");
    card.append(el("div", "qa-tag", tagFor(data)), el("h3", "qa-q", question));
    if (data.status === "unsure" && data.matched_question) {
      card.append(el("div", "qa-hint", `I'm not fully sure. Did you mean: "${data.matched_question}"?`));
    }
    const text = el("p", "answer");
    const extras = el("div", "extras");
    card.append(text, extras);

    const finish = () => { text.textContent = data.answer; buildExtras(extras, data); };

    if (animate && !reduceMotion && data.status !== "error") {
      // Cosmetic typewriter: the answer is already complete, we just reveal it.
      const words = data.answer.split(" ");
      let i = 0;
      typeTimer = setInterval(() => {
        i += 2;
        text.textContent = words.slice(0, i).join(" ");
        if (i >= words.length) { clearInterval(typeTimer); typeTimer = null; finish(); }
      }, 28);
    } else {
      finish();
    }
    return card;
  }

  function makeChip(question) {
    const chip = el("button", "chip", question);
    chip.type = "button";
    chip.addEventListener("click", () => ask(question));
    return chip;
  }

  function renderAll() {
    feed.querySelectorAll(".qa").forEach((c) => c.remove());
    hero.hidden = history.length > 0;
    history.forEach((e) => feed.append(renderCard(e.question, e.data, false)));
    // Only the newest card keeps its suggestion chips (keeps the feed tidy).
    const all = feed.querySelectorAll(".chips");
    all.forEach((c, i) => { if (i < all.length - 1) c.remove(); });
    feed.scrollTop = feed.scrollHeight;
  }

  function scanningCard(question) {
    const card = el("article", "qa scanning");
    card.id = "scanning";
    const radar = el("div", "radar");
    radar.append(el("i"), el("i"), el("i"));
    const label = el("div");
    label.append(el("div", "qa-tag", "Scanning the galaxy…"), el("div", "qa-q", question));
    card.append(radar, label);
    card.setAttribute("role", "status");
    return card;
  }

  /* ---------- asking ---------- */
  function updateComposer() {
    const len = input.value.length;
    sendBtn.disabled = busy || input.value.trim() === "";
    counter.textContent = len > 400 ? `${len}/${MAX_LEN}` : "";
  }

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  }

  function showLatest(card) {
    card.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }

  async function ask(question) {
    question = question.trim().slice(0, MAX_LEN);
    if (!question || busy) return;
    closeMenu();

    busy = true;
    hero.hidden = true;
    feed.querySelectorAll(".chips").forEach((c) => c.remove()); // old suggestions go away
    const loader = scanningCard(question);
    feed.append(loader);
    showLatest(loader);
    input.value = "";
    autoGrow();
    updateComposer();
    galaxy("warp", 1100);

    let data;
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const body = await res.json();
      data = res.ok ? body : { status: "error", answer: body.error || "Something went wrong. Please try again." };
    } catch {
      data = { status: "error", answer: "Can't reach the server. Check your connection and try again." };
    }

    loader.remove();
    history.push({ question, data });
    saveHistory();
    const card = renderCard(question, data, true);
    feed.append(card);
    showLatest(card);
    galaxy("pulse");
    busy = false;
    updateComposer();
    input.focus({ preventScroll: true });
  }

  function resetGalaxy() {
    if (typeTimer) { clearInterval(typeTimer); typeTimer = null; }
    document.getElementById("scanning")?.remove();
    history = [];
    saveHistory();
    busy = false;
    closePlanet();
    renderAll();
    updateComposer();
    closeMenu();
    feed.scrollTop = 0;
  }

  /* ---------- planets (topics) ---------- */
  function closePlanet() {
    openPlanet = null;
    starlist.hidden = true;
    planetsEl.querySelectorAll(".planet").forEach((p) => p.classList.remove("active"));
  }

  function togglePlanet(category, button) {
    if (openPlanet === category) { closePlanet(); return; }
    closePlanet();
    openPlanet = category;
    button.classList.add("active");
    starlist.replaceChildren(el("h2", "", `${category} · pick a star`));
    topics[category].forEach((q) => {
      const b = el("button", "star-q", q);
      b.type = "button";
      b.addEventListener("click", () => ask(q));
      starlist.append(b);
    });
    starlist.hidden = false;
  }

  function buildPlanets() {
    planetsEl.replaceChildren();
    Object.keys(topics).forEach((category, i) => {
      const planet = el("button", "planet");
      planet.type = "button";
      planet.dataset.kind = PLANET_KINDS[i % PLANET_KINDS.length];
      planet.style.setProperty("--h", PLANET_HUES[i % PLANET_HUES.length]);
      planet.style.setProperty("--i", i);
      planet.append(el("span", "globe"), el("strong", "", category));
      planet.addEventListener("click", () => togglePlanet(category, planet));
      planetsEl.append(planet);
    });
  }

  function buildSidebar() {
    topicsNav.replaceChildren();
    Object.entries(topics).forEach(([category, questions]) => {
      const group = el("details");
      group.append(el("summary", "", category));
      questions.forEach((q) => {
        const b = el("button", "q", q);
        b.type = "button";
        b.addEventListener("click", () => ask(q));
        group.append(b);
      });
      topicsNav.append(group);
    });
  }

  async function loadTopics() {
    try {
      topics = (await getJSON("/api/topics")).topics;
      buildPlanets();
      buildSidebar();
    } catch {
      planetsEl.append(el("p", "", "Topics unavailable. You can still type a question below."));
    }
  }

  /* ---------- sidebar (mobile) ---------- */
  function openMenu() { document.body.classList.add("menu-open"); menuBtn.setAttribute("aria-expanded", "true"); }
  function closeMenu() { document.body.classList.remove("menu-open"); menuBtn.setAttribute("aria-expanded", "false"); }

  /* ---------- events ---------- */
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  input.addEventListener("input", () => { autoGrow(); updateComposer(); });
  input.addEventListener("keydown", (e) => {
    // Enter searches; Shift+Enter inserts a new line.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
  });
  document.getElementById("new-chat").addEventListener("click", resetGalaxy);
  menuBtn.addEventListener("click", () => (document.body.classList.contains("menu-open") ? closeMenu() : openMenu()));
  document.getElementById("scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  renderAll();
  updateComposer();
  loadTopics();
})();
