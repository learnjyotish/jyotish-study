/* Jyotish Study website
 * - Notes come from notes/classes.json + one Markdown file per class.
 * - Game terms come automatically from each class's "## Glossary" table,
 *   plus the extra decks in data/decks.json.
 * Nothing here needs to change when you add a new class.
 */
(function () {
  "use strict";

  const app = document.getElementById("app");
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("jyotish." + key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) { localStorage.setItem("jyotish." + key, JSON.stringify(value)); },
    remove(key) { localStorage.removeItem("jyotish." + key); },
  };

  const S = { classes: [], terms: [], decks: [] };

  /* ---------- small helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const plain = (s) => String(s || "").replace(/\\([\\`*_{}\[\]()#+\-.!|])/g, "$1").replace(/\*\*|__|\*|_(?=\S)|(?<=\S)_/g, "").replace(/`/g, "").trim();
  const slugify = (s) => fold(plain(s)).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2600);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove(); return ok;
    }
  }

  /* ---------- loading the notes ---------- */
  function splitRow(line) {
    const cells = []; let cur = ""; const s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; }
      else if (s[i] === "|") { cells.push(cur.trim()); cur = ""; }
      else cur += s[i];
    }
    cells.push(cur.trim()); return cells;
  }

  function parseClass(file, md, index) {
    const h1 = (md.match(/^#\s+(.+)$/m) || [, file])[1].trim();
    const num = (h1.match(/Class\s+(\d+)/i) || [, String(index + 1)])[1];
    const date = (h1.match(/^(.+?)\s+-\s+Class/i) || [, ""])[1];
    const overviewMatch = md.match(/##\s+Overview\s+([\s\S]*?)(\n\n|$)/);
    const overview = overviewMatch ? plain(overviewMatch[1]) : "";
    const sections = [];
    md.split("\n").forEach((line) => { const m = line.match(/^##\s+(.+)$/); if (m) sections.push({ title: plain(m[1]), id: slugify(m[1]) }); });
    // Glossary terms
    const terms = [];
    const g = md.match(/##\s+Glossary[^\n]*\n([\s\S]*?)(?=\n##\s|$)/);
    if (g) {
      const rows = g[1].split("\n").filter((l) => l.trim().startsWith("|"));
      rows.forEach((row, i) => {
        if (i === 0 || /^\|?\s*:?-{2,}/.test(row.trim())) return; // header / separator
        const [t, m] = splitRow(row);
        if (t && m && !/^-+$/.test(t)) terms.push({ term: plain(t), meaning: plain(m), cls: num });
      });
    }
    return { file, slug: file.replace(/\.md$/, ""), md, title: h1, num, date, overview, sections, terms };
  }

  async function loadAll() {
    const manifest = await fetch("notes/classes.json", { cache: "no-cache" }).then((r) => r.json());
    const files = manifest.classes || [];
    const texts = await Promise.all(files.map((f) => fetch("notes/" + f, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : ""))));
    S.classes = files.map((f, i) => parseClass(f, texts[i], i)).filter((c) => c.md);
    // Merge terms across classes (same term → keep each class's meaning)
    const byKey = new Map();
    S.classes.forEach((c) => c.terms.forEach((t) => {
      const key = fold(t.term);
      if (!byKey.has(key)) byKey.set(key, { term: t.term, meanings: [], classes: [] });
      const e = byKey.get(key);
      if (!e.meanings.includes(t.meaning)) e.meanings.push(t.meaning);
      if (!e.classes.includes(t.cls)) e.classes.push(t.cls);
    }));
    S.terms = [...byKey.values()].map((e) => ({ ...e, key: fold(e.term), meaning: e.meanings[e.meanings.length - 1] }))
      .sort((a, b) => fold(a.term).localeCompare(fold(b.term)));
    try {
      const d = await fetch("data/decks.json", { cache: "no-cache" }).then((r) => r.json());
      S.decks = d.decks || [];
    } catch (e) { S.decks = []; }
    try { S.rashi = await fetch("data/rashi.json", { cache: "no-cache" }).then((r) => r.json()); }
    catch (e) { S.rashi = null; }
    try { S.nak = await fetch("data/nakshatra.json", { cache: "no-cache" }).then((r) => r.json()); }
    catch (e) { S.nak = null; }
  }

  /* ---------- router ---------- */
  function route() {
    const hash = location.hash.replace(/^#\/?/, "");
    const [pathPart, queryPart] = hash.split("?");
    const parts = pathPart.split("/").filter(Boolean);
    const query = new URLSearchParams(queryPart || "");
    document.querySelectorAll(".mainnav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === parts[0]));
    stopTimers();
    if (!parts.length) return viewHome();
    if (parts[0] === "notes") return parts[1] ? viewClass(parts[1], query.get("s")) : viewNotes(query.get("q") || "");
    if (parts[0] === "games") {
      if (parts[1] === "memory") return viewMemory();
      if (parts[1] === "match") return viewMatch();
      if (parts[1] === "nakshatra") return viewNakshatra(query.get("mode") || "study");
      if (parts[1] === "signs") return viewSigns(query.get("mode") || "quiz");
      if (parts[1] === "categorize") return viewCategorize(query.get("edit"));
      return viewGames();
    }
    if (parts[0] === "settings") return viewSettings();
    viewHome();
  }
  let timers = [];
  function stopTimers() { timers.forEach(clearInterval); timers = []; }
  function render(html) { app.innerHTML = html; window.scrollTo(0, 0); }

  /* ---------- Home ---------- */
  function viewHome() {
    const latest = S.classes[S.classes.length - 1];
    render(`
      <section class="hero">
        <h1>Jyotish Study</h1>
        <p>My class notes, one page per class, and games to practise the terms. ${S.classes.length} classes and ${S.terms.length} glossary terms so far.</p>
      </section>
      <div class="grid">
        ${latest ? `<a class="card" href="#/notes/${latest.slug}"><div class="kicker">Latest class</div><h2>${esc(latest.title)}</h2><p>${esc(short(latest.overview, 160))}</p></a>` : ""}
        <a class="card" href="#/notes"><div class="kicker">Notes</div><h2>All class notes</h2><p>Read any class, search across all of them, and tick off the self-check questions.</p></a>
        <a class="card" href="#/games"><div class="kicker">Games</div><h2>Practise</h2><p>Memory, matching, and building your own categories with explanations.</p></a>
      </div>`);
  }

  /* ---------- Notes list + search ---------- */
  function viewNotes(q) {
    render(`
      <div class="page-head"><h1>Class notes</h1><p>Pick a class, or search every class at once.</p></div>
      <div class="searchbox"><input type="search" id="q" placeholder="Search the notes, e.g. gaṇḍānt, prāṇ, Rāhu…" value="${esc(q)}" aria-label="Search notes"></div>
      <ul class="search-results" id="results"></ul>
      <div class="grid" id="classgrid">
        ${S.classes.map((c) => `
          <a class="card" href="#/notes/${c.slug}">
            <div class="kicker">Class ${esc(c.num)}${c.date ? " · " + esc(c.date) : ""}</div>
            <h2>${esc(c.title.replace(/^.*?-\s*/, ""))}</h2>
            <p>${esc(short(c.overview, 200))}</p>
          </a>`).join("")}
      </div>`);
    const input = document.getElementById("q");
    const run = () => {
      const val = input.value.trim();
      history.replaceState(null, "", "#/notes" + (val ? "?q=" + encodeURIComponent(val) : ""));
      showSearch(val);
    };
    input.addEventListener("input", run);
    if (q) showSearch(q);
    input.focus();
  }

  function showSearch(q) {
    const out = document.getElementById("results");
    const grid = document.getElementById("classgrid");
    if (q.length < 2) { out.innerHTML = ""; grid.hidden = false; return; }
    const needle = fold(q);
    const hits = [];
    S.classes.forEach((c) => {
      let section = { title: "Overview", id: "overview" };
      c.md.split(/\n\s*\n/).forEach((block) => {
        const h = block.match(/^##\s+(.+)$/m);
        if (h) section = { title: plain(h[1]), id: slugify(h[1]) };
        const text = plain(block.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/^#+\s*/gm, "").replace(/\|/g, " "));
        const pos = fold(text).indexOf(needle);
        if (pos >= 0 && !/^#\s/.test(block)) {
          const start = Math.max(0, pos - 70);
          const snippet = (start ? "…" : "") + text.slice(start, pos + needle.length + 110) + "…";
          hits.push({ c, section, snippet });
        }
      });
    });
    grid.hidden = true;
    if (!hits.length) { out.innerHTML = `<li class="empty">No matches for “${esc(q)}”.</li>`; return; }
    const re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
    out.innerHTML = `<li class="hint">${hits.length} match${hits.length === 1 ? "" : "es"}</li>` + hits.slice(0, 80).map((h) => `
      <li><a href="#/notes/${h.c.slug}?s=${h.section.id}">
        <div class="where">Class ${esc(h.c.num)} · ${esc(h.section.title)}</div>
        <div>${esc(h.snippet).replace(re, "<mark>$1</mark>")}</div>
      </a></li>`).join("");
  }

  /* ---------- One class ---------- */
  function viewClass(slug, sectionId) {
    const idx = S.classes.findIndex((c) => c.slug === slug);
    const c = S.classes[idx];
    if (!c) { render(`<p>That class wasn't found. <a href="#/notes">Back to all notes</a></p>`); return; }
    const prev = S.classes[idx - 1], next = S.classes[idx + 1];
    let html = marked.parse(c.md, { gfm: true });
    render(`
      <div class="notes-layout">
        <aside>
          <button class="btn secondary small toc-toggle" id="toctoggle">Sections ▾</button>
          <nav class="toc" id="toc" aria-label="Sections">
            <h2>Class ${esc(c.num)}</h2>
            <ol>${c.sections.map((s) => `<li><a href="#/notes/${c.slug}?s=${s.id}" data-sec="${s.id}">${esc(s.title)}</a></li>`).join("")}</ol>
          </nav>
        </aside>
        <div>
          <article class="notes" id="notes">${html}</article>
          <div class="notes-nav">
            ${prev ? `<a class="btn secondary" href="#/notes/${prev.slug}">← Class ${esc(prev.num)}</a>` : "<span></span>"}
            ${next ? `<a class="btn secondary" href="#/notes/${next.slug}">Class ${esc(next.num)} →</a>` : "<span></span>"}
          </div>
        </div>
      </div>`);
    const art = document.getElementById("notes");
    // Image paths are written relative to the notes/ folder
    art.querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src");
      if (src && !/^(https?:|data:|\/)/.test(src)) img.src = "notes/" + src;
      img.loading = "lazy";
    });
    // Picture followed by an italic line → picture with caption
    art.querySelectorAll("p").forEach((p) => {
      const img = p.querySelector("img");
      if (!img || p.textContent.trim() !== "" || p.children.length !== 1) return;
      const fig = document.createElement("figure");
      fig.appendChild(img);
      const nxt = p.nextElementSibling;
      if (nxt && nxt.tagName === "P" && nxt.children.length === 1 && nxt.firstElementChild.tagName === "EM" && nxt.textContent.trim() === nxt.firstElementChild.textContent.trim()) {
        const cap = document.createElement("figcaption"); cap.innerHTML = nxt.firstElementChild.innerHTML; fig.appendChild(cap); nxt.remove();
      }
      p.replaceWith(fig);
    });
    // Section ids
    art.querySelectorAll("h2").forEach((h) => { h.id = slugify(h.textContent); });
    // Self-check boxes you can tick (saved on this device)
    const checks = store.get("checks." + c.slug, {});
    art.querySelectorAll('li input[type="checkbox"]').forEach((box, i) => {
      box.disabled = false; box.checked = !!checks[i];
      box.addEventListener("change", () => { checks[i] = box.checked; store.set("checks." + c.slug, checks); });
    });
    // Lightbox
    art.querySelectorAll("img").forEach((img) => img.addEventListener("click", () => {
      const cap = img.closest("figure")?.querySelector("figcaption")?.textContent || img.alt;
      openLightbox(img.src, img.alt, cap);
    }));
    // TOC
    document.getElementById("toctoggle").addEventListener("click", () => document.getElementById("toc").classList.toggle("open"));
    const tocLinks = [...document.querySelectorAll(".toc a")];
    tocLinks.forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      history.replaceState(null, "", a.getAttribute("href"));
      document.getElementById(a.dataset.sec)?.scrollIntoView();
      document.getElementById("toc").classList.remove("open");
    }));
    const heads = [...art.querySelectorAll("h2")];
    const onScroll = () => {
      let cur = heads[0];
      heads.forEach((h) => { if (h.getBoundingClientRect().top < 120) cur = h; });
      tocLinks.forEach((a) => a.classList.toggle("current", cur && a.dataset.sec === cur.id));
    };
    window.onscroll = onScroll; onScroll();
    if (sectionId) setTimeout(() => document.getElementById(sectionId)?.scrollIntoView(), 30);
  }

  function openLightbox(src, alt, caption) {
    const lb = document.getElementById("lightbox");
    lb.querySelector("img").src = src; lb.querySelector("img").alt = alt || "";
    lb.querySelector(".lightbox-caption").textContent = caption || "";
    lb.hidden = false;
  }
  document.getElementById("lightbox").addEventListener("click", (e) => {
    if (e.target.tagName !== "IMG") document.getElementById("lightbox").hidden = true;
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById("lightbox").hidden = true; });

  /* ---------- Games hub ---------- */
  function viewGames() {
    window.onscroll = null;
    const saved = store.get("categories", []);
    render(`
      <div class="page-head"><h1>Games</h1><p>Terms come from the glossary at the end of each class, so every new class adds new cards by itself.</p></div>
      <div class="grid">
        <a class="card game-card" href="#/games/signs"><div class="icon">♈</div><h2>Signs &amp; lords</h2><p>Learn the 12 rāśi and their lords in English and Hindi, with a study table and a quiz that repeats what you miss.</p></a>
        <a class="card game-card" href="#/games/nakshatra"><div class="icon">✨</div><h2>The 27 nakṣatra</h2><p>Learn them in order with their degrees, signs, charan and the gaṇḍānt, on a wheel and a table, then quiz yourself.</p></a>
        <a class="card game-card" href="#/games/memory"><div class="icon">🃏</div><h2>Memory</h2><p>Flip cards two at a time and find each term and its meaning.</p></a>
        <a class="card game-card" href="#/games/match"><div class="icon">🔗</div><h2>Match the terms</h2><p>Pick a term, then pick its meaning. Six at a time.</p></a>
        <a class="card game-card" href="#/games/categorize"><div class="icon">🧩</div><h2>Make a category</h2><p>Choose a few terms, name what connects them, explain why, and get it checked.${saved.length ? ` You have ${saved.length} saved.` : ""}</p></a>
      </div>`);
  }

  /* Card pairs for Memory and Matching */
  function pairSource(sourceId) {
    if (sourceId.startsWith("deck:")) {
      const d = S.decks.find((x) => "deck:" + x.id === sourceId);
      return d ? d.pairs.map(([a, b]) => ({ a, b })) : [];
    }
    const terms = sourceId === "all" ? S.terms : S.terms.filter((t) => t.classes.includes(sourceId.replace("class:", "")));
    return terms.map((t) => ({ a: t.term, b: t.meaning }));
  }
  function pickPairs(pairs, n) {
    const seenA = new Set(), seenB = new Set(), out = [];
    for (const p of shuffle(pairs)) {
      if (seenA.has(fold(p.a)) || seenB.has(fold(p.b))) continue;
      seenA.add(fold(p.a)); seenB.add(fold(p.b)); out.push(p);
      if (out.length === n) break;
    }
    return out;
  }
  function sourceOptions(selected) {
    const opt = (v, label) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(label)}</option>`;
    return `<optgroup label="Glossary terms">${opt("all", "All classes")}${S.classes.map((c) => opt("class:" + c.num, "Class " + c.num + " glossary")).join("")}</optgroup>
      ${S.decks.length ? `<optgroup label="Lists">${S.decks.map((d) => opt("deck:" + d.id, d.name)).join("")}</optgroup>` : ""}`;
  }

  /* ---------- Memory ---------- */
  function viewMemory() {
    window.onscroll = null;
    const src = store.get("memory.source", "all");
    const size = store.get("memory.size", 6);
    render(`
      <div class="page-head"><h1>Memory</h1><p>Flip two cards. If one is a term and the other is its meaning, they stay open.</p></div>
      <div class="controls">
        <div><label for="src">Cards from</label><select id="src">${sourceOptions(src)}</select></div>
        <div style="max-width:160px"><label for="size">Pairs</label><select id="size">${[4, 6, 8, 10].map((n) => `<option ${n === size ? "selected" : ""}>${n}</option>`).join("")}</select></div>
        <button class="btn" id="new">New game</button>
      </div>
      <div class="scorebar"><span>Moves: <b id="moves">0</b></span><span>Found: <b id="found">0</b></span><span>Time: <b id="time">0:00</b></span></div>
      <div id="done"></div>
      <div class="memory-grid" id="board"></div>`);
    const start = () => {
      const source = document.getElementById("src").value;
      const n = +document.getElementById("size").value;
      store.set("memory.source", source); store.set("memory.size", n);
      const pairs = pickPairs(pairSource(source), n);
      if (pairs.length < 2) { document.getElementById("board").innerHTML = `<p class="empty">Not enough cards in this set yet.</p>`; return; }
      const cards = shuffle(pairs.flatMap((p, i) => [{ id: i, text: p.a, kind: "term" }, { id: i, text: p.b, kind: "meaning" }]));
      const board = document.getElementById("board");
      board.innerHTML = cards.map((c, i) => `
        <button class="mcard" data-i="${i}" aria-label="Hidden card">
          <div class="mcard-inner"><div class="mcard-face mcard-back">✦</div>
          <div class="mcard-face mcard-front ${c.kind}">${esc(short(c.text, 110))}</div></div>
        </button>`).join("");
      let open = [], moves = 0, found = 0, lock = false, t0 = null;
      stopTimers();
      document.getElementById("moves").textContent = 0; document.getElementById("found").textContent = 0;
      document.getElementById("time").textContent = "0:00"; document.getElementById("done").innerHTML = "";
      timers.push(setInterval(() => {
        if (!t0) return; const s = Math.floor((Date.now() - t0) / 1000);
        document.getElementById("time").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      }, 500));
      board.querySelectorAll(".mcard").forEach((el) => el.addEventListener("click", () => {
        if (lock || el.classList.contains("flipped") || el.classList.contains("matched")) return;
        if (!t0) t0 = Date.now();
        el.classList.add("flipped"); el.setAttribute("aria-label", cards[+el.dataset.i].text);
        open.push(el);
        if (open.length < 2) return;
        moves++; document.getElementById("moves").textContent = moves;
        const [x, y] = open.map((e) => cards[+e.dataset.i]);
        if (x.id === y.id && x.kind !== y.kind) {
          open.forEach((e) => { e.classList.remove("flipped"); e.classList.add("matched"); });
          open = []; found++; document.getElementById("found").textContent = found;
          if (found === pairs.length) {
            stopTimers();
            document.getElementById("done").innerHTML = `<div class="result-banner"><b>All ${found} pairs found in ${moves} moves.</b> <button class="btn small" id="again">Play again</button></div>`;
            document.getElementById("again").onclick = start;
          }
        } else {
          lock = true; open.forEach((e) => e.classList.add("wrong"));
          setTimeout(() => { open.forEach((e) => { e.classList.remove("flipped", "wrong"); e.setAttribute("aria-label", "Hidden card"); }); open = []; lock = false; }, 1100);
        }
      }));
    };
    document.getElementById("new").onclick = start;
    document.getElementById("src").onchange = start;
    document.getElementById("size").onchange = start;
    start();
  }

  /* ---------- Signs & lords ---------- */
  function viewSigns(mode) {
    window.onscroll = null;
    const R = S.rashi;
    if (!R) { render(`<p>The sign list (data/rashi.json) couldn't load.</p>`); return; }
    const opts = store.get("signs.opts", { lang: "mixed", roman: true });
    const L = (key) => R.lords[key];
    const hi = (o) => `<span class="deva">${esc(o.hindi)}</span>${opts.roman ? `<span class="roman">${esc(o.roman)}</span>` : ""}`;
    const en = (o) => `<span class="eng">${esc(o.english)}</span>`;
    const tabs = `<div class="tabs">
        <a href="#/games/signs?mode=study" class="${mode === "study" ? "on" : ""}">Study table</a>
        <a href="#/games/signs?mode=quiz" class="${mode === "quiz" ? "on" : ""}">Quiz</a>
      </div>`;

    if (mode === "study") {
      render(`
        <div class="page-head"><h1>Signs &amp; lords</h1><p>The 12 rāśi in order from 0° in the east, each with its lord. Read across, then cover a column and test yourself.</p></div>
        ${tabs}
        <div class="row" style="margin-bottom:12px">
          <button class="btn secondary small" data-hide="en">Hide English</button>
          <button class="btn secondary small" data-hide="hi">Hide Hindi</button>
          <button class="btn secondary small" data-hide="lord">Hide lords</button>
          <button class="btn ghost small" data-hide="">Show all</button>
        </div>
        <div class="card" style="padding:0;overflow-x:auto">
          <table class="signs-table" id="signtable">
            <thead><tr><th>#</th><th></th><th class="c-en">English</th><th class="c-hi">Hindi</th><th class="c-lord">Lord (English)</th><th class="c-lord">Lord (Hindi)</th></tr></thead>
            <tbody>${R.signs.map((s) => `<tr>
              <td>${s.n}</td><td class="sym">${esc(s.symbol)}</td>
              <td class="c-en"><span class="cell">${esc(s.english)}</span></td>
              <td class="c-hi"><span class="cell">${hi(s)}</span></td>
              <td class="c-lord"><span class="cell">${esc(L(s.lord).english)}</span></td>
              <td class="c-lord"><span class="cell">${hi(L(s.lord))}</span></td></tr>`).join("")}</tbody>
          </table>
        </div>
        <p class="hint">Click a hidden cell to peek at it.</p>
        <h2 class="section-title">Patterns that help</h2>
        <div class="grid">
          <div class="card"><h3>Sun and Moon rule one sign each</h3><p>Moon (चंद्र) rules Cancer (कर्क), sign 4. Sun (सूर्य) rules Leo (सिंह), sign 5. They sit side by side.</p></div>
          <div class="card"><h3>The other five rule two each</h3><p>Going outward from Cancer and Leo, the order is mirrored: Mercury, Venus, Mars, Jupiter, Saturn on both sides.</p></div>
          <div class="card"><h3>The mirror</h3><p>Gemini–Virgo (Mercury), Taurus–Libra (Venus), Aries–Scorpio (Mars), Pisces–Sagittarius (Jupiter), Aquarius–Capricorn (Saturn).</p></div>
          <div class="card"><h3>No Rāhu or Ketu</h3><p>Rāhu and Ketu rule nakṣatra but no rāśi (Class 5).</p></div>
        </div>`);
      const table = document.getElementById("signtable");
      document.querySelectorAll("[data-hide]").forEach((b) => b.addEventListener("click", () => {
        table.classList.remove("hide-en", "hide-hi", "hide-lord");
        if (b.dataset.hide) table.classList.add("hide-" + b.dataset.hide);
        table.querySelectorAll(".peek").forEach((c) => c.classList.remove("peek"));
      }));
      table.addEventListener("click", (e) => { const td = e.target.closest("td"); if (td) td.classList.toggle("peek"); });
      return;
    }

    // ---- Quiz ----
    const stats = store.get("signs.stats", {}); // key -> {streak, seen}
    render(`
      <div class="page-head"><h1>Signs &amp; lords</h1><p>Answer quick questions. The ones you miss come back more often until you know them.</p></div>
      ${tabs}
      <div class="controls">
        <div><label for="lang">Questions in</label>
          <select id="lang">
            <option value="mixed" ${opts.lang === "mixed" ? "selected" : ""}>Both: English and Hindi mixed</option>
            <option value="en" ${opts.lang === "en" ? "selected" : ""}>English</option>
            <option value="hi" ${opts.lang === "hi" ? "selected" : ""}>Hindi</option>
          </select></div>
        <div style="max-width:260px"><label>&nbsp;</label><label class="row" style="gap:8px;font-weight:500;color:var(--ink)"><input type="checkbox" id="roman" ${opts.roman ? "checked" : ""}> Show Roman letters under Hindi</label></div>
      </div>
      <div class="scorebar"><span>Score: <b id="score">0</b>/<b id="asked">0</b></span><span>Streak: <b id="streak">0</b></span><span>Signs learned: <b id="mastered">0</b>/12</span>
        <span class="spacer"></span><button class="btn ghost small" id="resetstats">Reset progress</button></div>
      <div class="mastery" id="masterybar"></div>
      <section class="card quiz" id="quiz"></section>`);

    let score = 0, asked = 0, streak = 0, last = "";
    const saveOpts = () => store.set("signs.opts", opts);
    document.getElementById("lang").onchange = (e) => { opts.lang = e.target.value; saveOpts(); next(); };
    document.getElementById("roman").onchange = (e) => { opts.roman = e.target.checked; saveOpts(); viewSigns("quiz"); };
    document.getElementById("resetstats").onclick = () => { if (confirm("Start your sign progress from zero?")) { store.remove("signs.stats"); viewSigns("quiz"); } };

    const pickLang = () => (opts.lang === "mixed" ? (Math.random() < 0.5 ? "en" : "hi") : opts.lang);
    const name = (o, lang) => (lang === "hi" ? hi(o) : en(o));
    const signKey = (s) => "lord:" + s.n;
    const mastered = () => R.signs.filter((s) => (stats[signKey(s)]?.streak || 0) >= 3).length;
    function drawMastery() {
      document.getElementById("mastered").textContent = mastered();
      document.getElementById("masterybar").innerHTML = R.signs.map((s) => {
        const st = stats[signKey(s)]?.streak || 0;
        return `<span class="mdot lvl${Math.min(st, 3)}" title="${esc(s.english)} / ${esc(s.roman)}: ${st >= 3 ? "learned" : st + " right in a row"}">${esc(s.symbol)}</span>`;
      }).join("");
    }

    // Build every possible question, then pick one weighted towards weak ones
    function makeQuestions() {
      const q = [];
      R.signs.forEach((s) => {
        q.push({ type: "signToLord", key: signKey(s), s });
        q.push({ type: "signName", key: "name:" + s.n, s });
      });
      Object.keys(R.lords).forEach((k) => {
        q.push({ type: "lordToSigns", key: "rules:" + k, lord: k });
        q.push({ type: "lordName", key: "lname:" + k, lord: k });
      });
      return q;
    }
    const ALL = makeQuestions();
    function choose() {
      const weights = ALL.map((x) => {
        const st = stats[x.key] || { streak: 0, seen: 0 };
        let w = st.seen === 0 ? 3 : 1 / (1 + st.streak) * 3;
        if (x.type === "signToLord" || x.type === "lordToSigns") w *= 1.6; // focus on lords
        if (x.key === last) w = 0;
        return w;
      });
      let r = Math.random() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < ALL.length; i++) { r -= weights[i]; if (r <= 0) return ALL[i]; }
      return ALL[0];
    }
    function record(key, ok) {
      const st = stats[key] || { streak: 0, seen: 0 };
      st.seen++; st.streak = ok ? st.streak + 1 : 0; stats[key] = st;
      store.set("signs.stats", stats);
      asked++; if (ok) { score++; streak++; } else streak = 0;
      document.getElementById("score").textContent = score;
      document.getElementById("asked").textContent = asked;
      document.getElementById("streak").textContent = streak;
      drawMastery();
    }

    function next() {
      const q = choose(); last = q.key;
      const box = document.getElementById("quiz");
      const qLang = pickLang();
      const aLang = opts.lang === "mixed" ? (qLang === "en" ? "hi" : "en") : qLang;
      const signFull = (s) => `${esc(s.symbol)} ${en(s)} · ${hi(s)}`;
      const lordFull = (k) => `${en(L(k))} · ${hi(L(k))}`;

      if (q.type === "lordToSigns") {
        const correct = R.signs.filter((s) => s.lord === q.lord).map((s) => s.n);
        box.innerHTML = `
          <div class="kicker">Which signs does this planet rule?</div>
          <div class="qbig">${name(L(q.lord), qLang)}</div>
          <p class="hint">Select ${correct.length === 1 ? "one sign" : "every sign it rules (" + correct.length + ")"}, then press Check.</p>
          <div class="opts opts-12">${R.signs.map((s) => `<button class="opt" data-n="${s.n}">${esc(s.symbol)} ${name(s, aLang)}</button>`).join("")}</div>
          <div class="row" style="margin-top:14px"><button class="btn" id="check">Check</button></div>
          <div id="fb"></div>`;
        const picked = new Set();
        box.querySelectorAll(".opt").forEach((b) => b.onclick = () => {
          if (box.dataset.done) return;
          const n = +b.dataset.n; picked.has(n) ? picked.delete(n) : picked.add(n); b.classList.toggle("selected");
        });
        document.getElementById("check").onclick = () => {
          if (box.dataset.done || !picked.size) return;
          box.dataset.done = "1";
          const ok = picked.size === correct.length && correct.every((n) => picked.has(n));
          box.querySelectorAll(".opt").forEach((b) => {
            const n = +b.dataset.n;
            if (correct.includes(n)) b.classList.add("right"); else if (picked.has(n)) b.classList.add("wrongpick");
          });
          record(q.key, ok);
          showFb(ok, `${lordFull(q.lord)} rules ${R.signs.filter((s) => s.lord === q.lord).map(signFull).join(" and ")}.`);
        };
        delete box.dataset.done;
        return;
      }

      let prompt, kicker, options, answerId, explain;
      if (q.type === "signToLord") {
        kicker = "Who is the lord of this sign?";
        prompt = `<span class="qsym">${esc(q.s.symbol)}</span>${name(q.s, qLang)}`;
        options = Object.keys(R.lords).map((k) => ({ id: k, html: name(L(k), aLang) }));
        answerId = q.s.lord;
        explain = `${signFull(q.s)} is ruled by ${lordFull(q.s.lord)}.`;
      } else if (q.type === "signName") {
        const from = opts.lang === "mixed" ? qLang : (Math.random() < 0.5 ? "en" : "hi");
        const to = from === "en" ? "hi" : "en";
        kicker = from === "en" ? "What is this sign called in Hindi?" : "What is this sign called in English?";
        prompt = `<span class="qsym">${esc(q.s.symbol)}</span>${name(q.s, from)}`;
        const others = shuffle(R.signs.filter((s) => s.n !== q.s.n)).slice(0, 3);
        options = shuffle([q.s, ...others]).map((s) => ({ id: s.n, html: name(s, to) }));
        answerId = q.s.n;
        explain = `${signFull(q.s)} is sign number ${q.s.n}.`;
      } else {
        const from = opts.lang === "mixed" ? qLang : (Math.random() < 0.5 ? "en" : "hi");
        const to = from === "en" ? "hi" : "en";
        kicker = from === "en" ? "What is this planet called in Hindi?" : "What is this planet called in English?";
        prompt = name(L(q.lord), from);
        options = shuffle(Object.keys(R.lords)).map((k) => ({ id: k, html: name(L(k), to) }));
        answerId = q.lord;
        explain = `${lordFull(q.lord)}.`;
      }
      box.innerHTML = `
        <div class="kicker">${kicker}</div>
        <div class="qbig">${prompt}</div>
        <div class="opts">${options.map((o) => `<button class="opt" data-id="${esc(o.id)}">${o.html}</button>`).join("")}</div>
        <div id="fb"></div>`;
      let done = false;
      box.querySelectorAll(".opt").forEach((b) => b.onclick = () => {
        if (done) return; done = true;
        const ok = String(b.dataset.id) === String(answerId);
        box.querySelectorAll(".opt").forEach((x) => { if (String(x.dataset.id) === String(answerId)) x.classList.add("right"); });
        if (!ok) b.classList.add("wrongpick");
        record(q.key, ok);
        showFb(ok, explain);
      });
    }
    function showFb(ok, text) {
      const fb = document.getElementById("fb");
      fb.innerHTML = `<div class="feedback ${ok ? "good" : "bad"}" style="margin-top:14px"><b>${ok ? "Right!" : "Not quite."}</b> ${text}
        <div class="row" style="margin-top:10px"><button class="btn small" id="nextq">Next question →</button></div></div>`;
      const btn = document.getElementById("nextq"); btn.onclick = next; btn.focus();
    }
    drawMastery(); next();
  }

  /* ---------- 27 Nakṣatra ---------- */
  // All positions are kept in minutes of arc: 1 nakṣatra = 800′ (13°20′), 1 charan = 200′ (3°20′), 1 sign = 1800′ (30°).
  const NAK = 800, CHARAN = 200, SIGN = 1800;
  const fmtArc = (m) => `${Math.floor(m / 60)}°${String(m % 60).padStart(2, "0")}′`;
  function nakInfo(nk) {
    const R = S.rashi;
    const start = (nk.n - 1) * NAK, end = start + NAK;
    const parts = [];
    for (let k = 0; k < 4; k++) {
      const si = Math.floor((start + k * CHARAN) / SIGN);
      const last = parts[parts.length - 1];
      if (last && last.si === si) last.to = k + 1; else parts.push({ si, from: k + 1, to: k + 1 });
    }
    parts.forEach((p) => { p.sign = R.signs[p.si]; });
    const g = [1, 10, 19].includes(nk.n) ? "start" : [9, 18, 27].includes(nk.n) ? "end" : "";
    return { ...nk, start, end, parts, gandanta: g, block: Math.floor(start / (4 * SIGN)) };
  }
  const nakAll = () => S.nak.nakshatra.map(nakInfo);
  const partLabel = (p) => `${p.sign.roman} (${p.sign.english}) ${p.from === p.to ? "charan " + p.from : "charan " + p.from + "–" + p.to}`;
  const inSign = (m, endSide) => {
    let si = Math.floor(m / SIGN), within = m % SIGN;
    if (endSide && within === 0) { si = (si + 11) % 12; within = SIGN; }
    return `${fmtArc(within)} ${S.rashi.signs[si].roman}`;
  };

  function nakWheel(list) {
    const size = 560, c = size / 2;
    const pt = (deg, r) => { const a = (180 + deg) * Math.PI / 180; return [c + r * Math.cos(a), c - r * Math.sin(a)]; };
    const arc = (d1, d2, r1, r2) => {
      const [x1, y1] = pt(d1, r2), [x2, y2] = pt(d2, r2), [x3, y3] = pt(d2, r1), [x4, y4] = pt(d1, r1);
      const big = d2 - d1 > 180 ? 1 : 0;
      return `M${x1},${y1} A${r2},${r2} 0 ${big} 0 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${big} 1 ${x4},${y4} Z`;
    };
    const blockFill = ["#f8d2a8", "#f8e8a4", "#c9e8bf"];
    let svg = `<svg viewBox="0 0 ${size} ${size}" class="nakwheel" role="img" aria-label="Wheel of the 27 nakṣatra and 12 signs">`;
    list.forEach((nk) => {
      const d1 = nk.start / 60, d2 = nk.end / 60;
      svg += `<path class="seg" data-n="${nk.n}" d="${arc(d1, d2, 190, 268)}" fill="${blockFill[nk.block]}" stroke="#fff" stroke-width="1.5"><title>${esc(nk.n + ". " + nk.name)}</title></path>`;
      if (nk.gandanta) {
        const gd1 = nk.gandanta === "start" ? d1 : d2 - CHARAN / 60, gd2 = gd1 + CHARAN / 60;
        svg += `<path d="${arc(gd1, gd2, 252, 268)}" fill="#c0392b" opacity=".85" pointer-events="none"/>`;
      }
      const mid = (d1 + d2) / 2, [tx, ty] = pt(mid, 229);
      const rot = -(180 + mid);
      const flip = (mid > 90 && mid < 270) ? 0 : 180; // keep text readable
      svg += `<text x="${tx}" y="${ty}" transform="rotate(${rot + flip} ${tx} ${ty})" class="nlabel" text-anchor="middle" dominant-baseline="middle" pointer-events="none">${nk.n}. ${esc(short(nk.name, 13))}</text>`;
    });
    S.rashi.signs.forEach((s, i) => {
      const d1 = i * 30, d2 = d1 + 30;
      svg += `<path d="${arc(d1, d2, 128, 188)}" fill="${["#fbe3c9", "#fcf1c9", "#e1f2da"][Math.floor(i / 4)]}" stroke="#fff" stroke-width="2"/>`;
      const [tx, ty] = pt(d1 + 15, 166), [sx, sy] = pt(d1 + 15, 143);
      svg += `<text x="${tx}" y="${ty}" class="slabel" text-anchor="middle" dominant-baseline="middle">${esc(s.roman)}</text>`;
      svg += `<text x="${sx}" y="${sy}" class="ssym" text-anchor="middle" dominant-baseline="middle">${esc(s.symbol)}&#xFE0E;</text>`;
    });
    [0, 120, 240].forEach((d) => { const [x1, y1] = pt(d, 120), [x2, y2] = pt(d, 276); svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c0392b" stroke-width="3"/>`; });
    svg += `<circle cx="${c}" cy="${c}" r="120" fill="#fff" stroke="var(--line)"/>
      <text x="${c}" y="${c - 22}" text-anchor="middle" class="clabel">27 nakṣatra</text>
      <text x="${c}" y="${c}" text-anchor="middle" class="csub">from 0° in the east (left),</text>
      <text x="${c}" y="${c + 16}" text-anchor="middle" class="csub">running anticlockwise</text>
      <text x="${c}" y="${c + 40}" text-anchor="middle" class="csub" fill="#c0392b">red = gaṇḍānt</text>
      <text x="6" y="${c - 6}" class="csub">East</text></svg>`;
    return svg;
  }

  function nakDetail(nk) {
    const others = nk.gandanta ? S.nak.gandanta.find((g) => g.before === nk.name || g.after === nk.name) : null;
    return `<h3 style="margin:0 0 4px">${nk.n}. ${esc(nk.name)} <span class="deva" style="font-weight:500">${esc(nk.hindi)}</span></h3>
      <p style="margin:0 0 6px"><b>Degrees:</b> ${fmtArc(nk.start)} – ${fmtArc(nk.end)} (${inSign(nk.start)} to ${inSign(nk.end, true)})</p>
      <p style="margin:0 0 6px"><b>Sign${nk.parts.length > 1 ? "s" : ""}:</b> ${nk.parts.map(partLabel).map(esc).join(" · ")}</p>
      <p style="margin:0 0 6px"><b>Lord:</b> ${esc(nk.lord)}</p>
      ${others ? `<p style="margin:0" class="gtag">Gaṇḍānt: ${esc(others.before)} → ${esc(others.after)} at ${others.at}°, where ${esc(others.signs)}. Its ${nk.gandanta === "end" ? "last" : "first"} charan is in the gaṇḍānt zone, and it is a mūl nakṣatra.</p>` : ""}`;
  }

  function viewNakshatra(mode) {
    window.onscroll = null;
    if (!S.nak || !S.rashi) { render(`<p>The nakṣatra list (data/nakshatra.json) couldn't load.</p>`); return; }
    const list = nakAll();
    const tabs = `<div class="tabs">
        <a href="#/games/nakshatra?mode=study" class="${mode === "study" ? "on" : ""}">Study wheel &amp; table</a>
        <a href="#/games/nakshatra?mode=quiz" class="${mode === "quiz" ? "on" : ""}">Quiz</a>
      </div>`;

    if (mode === "study") {
      const rows = [];
      list.forEach((nk) => {
        if (nk.n === 1 || nk.n === 10 || nk.n === 19) {
          const g = S.nak.gandanta.find((x) => x.after === nk.name);
          rows.push(`<tr class="grow"><td colspan="6">Gaṇḍānt at ${g.at}°: ${esc(g.before)} → ${esc(g.after)} · ${esc(g.signs)}</td></tr>`);
        }
        rows.push(`<tr class="${nk.gandanta ? "isg" : ""}" data-n="${nk.n}">
          <td>${nk.n}</td>
          <td class="c-name"><span class="cell"><b>${esc(nk.name)}</b><span class="roman" style="font-style:normal"><span class="deva">${esc(nk.hindi)}</span></span></span></td>
          <td class="c-deg"><span class="cell">${fmtArc(nk.start)} – ${fmtArc(nk.end)}<span class="roman">${inSign(nk.start)} – ${inSign(nk.end, true)}</span></span></td>
          <td class="c-sign"><span class="cell">${nk.parts.map((p) => `${esc(p.sign.symbol)} ${esc(p.sign.roman)} <span class="hint">${p.from === p.to ? p.from : p.from + "–" + p.to}</span>`).join("<br>")}</span></td>
          <td class="c-lord"><span class="cell">${esc(nk.lord)}</span></td>
          <td>${nk.gandanta ? `<span class="gtag">${nk.gandanta === "end" ? "last charan" : "1st charan"}</span>` : ""}</td></tr>`);
      });
      render(`
        <div class="page-head"><h1>The 27 nakṣatra</h1><p>Each nakṣatra is 13°20′ with 4 charan of 3°20′. Every sign holds 9 charan. At 0°, 120° and 240° a nakṣatra and a sign end together: the gaṇḍānt. Click any part of the wheel.</p></div>
        ${tabs}
        <div class="nak-layout">
          <div class="card" style="padding:10px">${nakWheel(list)}</div>
          <div class="card" id="nakdetail"><p class="hint">Click a nakṣatra on the wheel or in the table to see its degrees, signs and lord.</p>
            <h3 style="margin-top:16px">Learn them in 3 rows of 9</h3>
            ${[0, 1, 2].map((r) => `<p style="margin:6px 0"><b>${r * 120}°–${r * 120 + 120}°:</b> ${list.slice(r * 9, r * 9 + 9).map((x) => esc(x.name)).join(", ")}</p>`).join("")}
          </div>
        </div>
        <div class="row" style="margin:18px 0 12px">
          <button class="btn secondary small" data-hide="name">Hide names</button>
          <button class="btn secondary small" data-hide="deg">Hide degrees</button>
          <button class="btn secondary small" data-hide="sign">Hide signs</button>
          <button class="btn secondary small" data-hide="lord">Hide lords</button>
          <button class="btn ghost small" data-hide="">Show all</button>
          <span class="hint">Click a hidden cell to peek.</span>
        </div>
        <div class="card" style="padding:0;overflow-x:auto">
          <table class="signs-table nak-table" id="naktable">
            <thead><tr><th>#</th><th>Nakṣatra</th><th>Degrees (and within the sign)</th><th>Sign and charan</th><th>Lord</th><th>Gaṇḍānt</th></tr></thead>
            <tbody>${rows.join("")}<tr class="grow"><td colspan="6">Gaṇḍānt at 360° = 0°: Revatī → Aśvinī · Mīn (Pisces) → Meṣ (Aries)</td></tr></tbody>
          </table>
        </div>`);
      const detail = document.getElementById("nakdetail");
      const show = (n) => {
        detail.innerHTML = nakDetail(list[n - 1]);
        document.querySelectorAll(".nakwheel .seg").forEach((s) => s.classList.toggle("on", +s.dataset.n === n));
      };
      document.querySelectorAll(".nakwheel .seg").forEach((s) => s.addEventListener("click", () => show(+s.dataset.n)));
      const table = document.getElementById("naktable");
      document.querySelectorAll("[data-hide]").forEach((b) => b.addEventListener("click", () => {
        table.classList.remove("hide-name", "hide-deg", "hide-sign", "hide-lord");
        if (b.dataset.hide) table.classList.add("hide-" + b.dataset.hide);
        table.querySelectorAll(".peek").forEach((c) => c.classList.remove("peek"));
      }));
      table.addEventListener("click", (e) => {
        const td = e.target.closest("td"); const tr = e.target.closest("tr[data-n]");
        if (td && table.className.includes("hide-")) td.classList.toggle("peek");
        else if (tr) { show(+tr.dataset.n); detail.scrollIntoView({ block: "nearest" }); }
      });
      return;
    }

    // ---- Quiz ----
    const stats = store.get("nak.stats", {});
    const qmode = store.get("nak.qmode", "mixed");
    render(`
      <div class="page-head"><h1>The 27 nakṣatra</h1><p>Practise the order, the signs, the degrees and the gaṇḍānt. What you miss comes back more often.</p></div>
      ${tabs}
      <div class="controls">
        <div><label for="qmode">Practise</label>
          <select id="qmode">
            ${[["mixed", "Everything, mixed"], ["sequence", "Recite in order (1 to 27)"], ["order", "Order and numbers"], ["sign", "Which sign and charan"], ["degree", "Degrees"], ["gandanta", "Gaṇḍānt"]]
              .map(([v, l]) => `<option value="${v}" ${v === qmode ? "selected" : ""}>${l}</option>`).join("")}
          </select></div>
        <button class="btn secondary" id="resetstats">Reset progress</button>
      </div>
      <div class="scorebar"><span>Score: <b id="score">0</b>/<b id="asked">0</b></span><span>Streak: <b id="streak">0</b></span><span>Nakṣatra learned: <b id="mastered">0</b>/27</span></div>
      <div class="mastery" id="masterybar"></div>
      <section class="card quiz" id="quiz"></section>`);
    let score = 0, asked = 0, streak = 0, lastKey = "", seqPos = 0, seqMiss = 0;
    document.getElementById("qmode").onchange = (e) => { store.set("nak.qmode", e.target.value); viewNakshatra("quiz"); };
    document.getElementById("resetstats").onclick = () => { if (confirm("Start your nakṣatra progress from zero?")) { store.remove("nak.stats"); viewNakshatra("quiz"); } };
    const nkScore = (n) => ["next:", "sign:", "deg:"].reduce((a, p) => a + Math.min(stats[p + n]?.streak || 0, 2), 0);
    function drawMastery() {
      const learned = list.filter((nk) => nkScore(nk.n) >= 5).length;
      document.getElementById("mastered").textContent = learned;
      document.getElementById("masterybar").innerHTML = list.map((nk) => {
        const s = nkScore(nk.n); const lvl = s >= 5 ? 3 : s >= 3 ? 2 : s >= 1 ? 1 : 0;
        return `<span class="mdot small lvl${lvl} ${nk.gandanta ? "g" : ""}" title="${esc(nk.n + ". " + nk.name)}">${nk.n}</span>`;
      }).join("");
    }
    function record(key, ok) {
      if (key) { const st = stats[key] || { streak: 0, seen: 0 }; st.seen++; st.streak = ok ? st.streak + 1 : 0; stats[key] = st; store.set("nak.stats", stats); }
      asked++; if (ok) { score++; streak++; } else streak = 0;
      document.getElementById("score").textContent = score; document.getElementById("asked").textContent = asked;
      document.getElementById("streak").textContent = streak; drawMastery();
    }
    const pickOthers = (n, count, near) => {
      const pool = list.filter((x) => x.n !== n);
      const nearOnes = shuffle(pool.filter((x) => Math.abs(x.n - n) <= 3 || Math.abs(x.n - n) >= 24));
      return shuffle([...nearOnes.slice(0, near), ...shuffle(pool)].filter((x, i, a) => a.indexOf(x) === i)).slice(0, count);
    };

    // Question makers: each returns {key, kicker, prompt, options:[{id, html}], answer, explain, multi}
    const makers = {
      order(nk) {
        if (Math.random() < 0.6) {
          const nx = list[nk.n % 27];
          return { key: "next:" + nk.n, kicker: "Which nakṣatra comes next?", prompt: `${nk.n}. ${esc(nk.name)} → ?`,
            options: shuffle([nx, ...pickOthers(nx.n, 3, 2).filter((x) => x.n !== nk.n).slice(0, 3)]).map((x) => ({ id: x.n, html: esc(x.name) })),
            answer: nx.n, explain: `After ${nk.n}. ${esc(nk.name)} comes ${nx.n}. ${esc(nx.name)}.` };
        }
        const nums = shuffle([nk.n, ...shuffle(list.filter((x) => x.n !== nk.n && Math.abs(x.n - nk.n) <= 5)).slice(0, 3).map((x) => x.n)]);
        return { key: "next:" + nk.n, kicker: "What number is this nakṣatra?", prompt: esc(nk.name),
          options: nums.map((n) => ({ id: n, html: String(n) })), answer: nk.n,
          explain: `${esc(nk.name)} is number ${nk.n}, in the ${["first", "second", "third"][nk.block]} row of nine.` };
      },
      sign(nk) {
        return { key: "sign:" + nk.n, multi: true, kicker: `Which sign${""} does this nakṣatra fall in? Pick every sign it touches.`, prompt: `${nk.n}. ${esc(nk.name)}`,
          options: S.rashi.signs.map((s) => ({ id: s.n - 1, html: `${esc(s.symbol)} ${esc(s.roman)} <span class="roman">${esc(s.english)}</span>` })),
          answer: nk.parts.map((p) => p.si),
          explain: `${esc(nk.name)}: ${nk.parts.map(partLabel).map(esc).join(" · ")}.` };
      },
      degree(nk) {
        if (Math.random() < 0.5) {
          return { key: "deg:" + nk.n, kicker: "Where does this nakṣatra sit?", prompt: `${nk.n}. ${esc(nk.name)}`,
            options: shuffle([nk, ...pickOthers(nk.n, 3, 3)]).map((x) => ({ id: x.n, html: `${fmtArc(x.start)} – ${fmtArc(x.end)}<span class="roman">${inSign(x.start)} – ${inSign(x.end, true)}</span>` })),
            answer: nk.n, explain: `${esc(nk.name)} runs from ${fmtArc(nk.start)} to ${fmtArc(nk.end)} (${inSign(nk.start)} to ${inSign(nk.end, true)}).` };
        }
        const pos = nk.start + 20 + Math.floor(Math.random() * 38) * 20; // a point inside it
        return { key: "deg:" + nk.n, kicker: "A planet is here. Which nakṣatra is it in?", prompt: `${inSign(pos)} <span class="roman">(${fmtArc(pos)} from 0° Meṣ)</span>`,
          options: shuffle([nk, ...pickOthers(nk.n, 3, 3)]).map((x) => ({ id: x.n, html: esc(x.name) })),
          answer: nk.n, explain: `${inSign(pos)} is ${fmtArc(pos)} from 0°. ${esc(nk.name)} covers ${fmtArc(nk.start)} – ${fmtArc(nk.end)}, so the planet is in its charan ${Math.floor((pos - nk.start) / CHARAN) + 1}.` };
      },
      gandanta() {
        const g = S.nak.gandanta[Math.floor(Math.random() * 3)];
        const r = Math.random();
        if (r < 0.4) {
          const pairs = shuffle([[g.before, g.after], ...shuffle([[list[8].name, list[9].name], [list[17].name, list[18].name], [list[26].name, list[0].name], [list[2].name, list[3].name], [list[11].name, list[12].name], [list[21].name, list[22].name]]
            .filter((p) => p[0] !== g.before)).slice(0, 3)]);
          return { key: "g:" + g.at, kicker: `Which pair meets at the gaṇḍānt at ${g.at}°?`, prompt: esc(g.signs),
            options: pairs.map((p) => ({ id: p.join("|"), html: `${esc(p[0])} → ${esc(p[1])}` })), answer: g.before + "|" + g.after,
            explain: `At ${g.at}°, ${esc(g.before)} and ${esc(g.signs.split(" → ")[0])} end together, and ${esc(g.after)} and ${esc(g.signs.split(" → ")[1])} begin. The change is from a water sign to a fire sign.` };
        }
        if (r < 0.7) {
          return { key: "g:" + g.at, kicker: "At how many degrees is this gaṇḍānt?", prompt: `${esc(g.before)} → ${esc(g.after)}`,
            options: shuffle([0, 120, 240, [90, 180, 270][Math.floor(Math.random() * 3)]]).map((d) => ({ id: d, html: d + "°" })),
            answer: g.at, explain: `${esc(g.before)} → ${esc(g.after)} is the gaṇḍānt at ${g.at}° (${esc(g.signs)}). The three gaṇḍānt points are 120° apart: 0°, 120°, 240°.` };
        }
        const nk = list[Math.floor(Math.random() * 27)];
        const yes = !!nk.gandanta;
        return { key: "gn:" + nk.n, kicker: "Is this a gaṇḍānt (mūl) nakṣatra?", prompt: `${nk.n}. ${esc(nk.name)}`,
          options: [{ id: "yes", html: "Yes, it touches a gaṇḍānt" }, { id: "no", html: "No" }], answer: yes ? "yes" : "no",
          explain: yes ? `${esc(nk.name)} is one of the six mūl nakṣatra (Aśvinī, Āśleṣā, Maghā, Jyeṣṭhā, Mūl, Revatī). Its ${nk.gandanta === "end" ? "last" : "first"} charan is in the gaṇḍānt zone.`
                       : `${esc(nk.name)} isn't at a junction. The six mūl nakṣatra are Aśvinī, Āśleṣā, Maghā, Jyeṣṭhā, Mūl and Revatī.` };
      },
    };
    function chooseQ() {
      const kinds = qmode === "mixed" ? ["order", "sign", "degree", "gandanta", "sign", "degree"] : [qmode];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      if (kind === "gandanta") return makers.gandanta();
      const prefix = { order: "next:", sign: "sign:", degree: "deg:" }[kind];
      const weights = list.map((nk) => { const st = stats[prefix + nk.n]; const w = !st ? 3 : 3 / (1 + st.streak); return prefix + nk.n === lastKey ? 0 : w; });
      let r = Math.random() * weights.reduce((a, b) => a + b, 0), i = 0;
      for (; i < 26; i++) { r -= weights[i]; if (r <= 0) break; }
      return makers[kind](list[i]);
    }
    function ask(q) {
      lastKey = q.key;
      const box = document.getElementById("quiz");
      box.innerHTML = `<div class="kicker">${q.kicker}</div><div class="qbig">${q.prompt}</div>
        ${q.multi ? `<p class="hint">Some nakṣatra sit in one sign, some are split across two.</p>` : ""}
        <div class="opts ${q.multi ? "opts-12" : ""}">${q.options.map((o) => `<button class="opt" data-id="${esc(o.id)}">${o.html}</button>`).join("")}</div>
        ${q.multi ? `<div class="row" style="margin-top:14px"><button class="btn" id="check">Check</button></div>` : ""}
        <div id="fb"></div>`;
      let done = false; const picked = new Set();
      const finish = (ok) => {
        done = true;
        const answers = [].concat(q.answer).map(String);
        box.querySelectorAll(".opt").forEach((b) => {
          if (answers.includes(b.dataset.id)) b.classList.add("right");
          else if (b.classList.contains("selected") || b.classList.contains("picked")) b.classList.add("wrongpick");
        });
        record(q.key, ok); feedback(ok, q.explain, q.onNext || next);
      };
      box.querySelectorAll(".opt").forEach((b) => b.onclick = () => {
        if (done) return;
        if (q.multi) { b.classList.toggle("selected"); picked.has(b.dataset.id) ? picked.delete(b.dataset.id) : picked.add(b.dataset.id); return; }
        b.classList.add("picked"); finish(String(b.dataset.id) === String(q.answer));
      });
      if (q.multi) document.getElementById("check").onclick = () => {
        if (done || !picked.size) return;
        const ans = q.answer.map(String);
        finish(picked.size === ans.length && ans.every((a) => picked.has(a)));
      };
    }
    function feedback(ok, text, onNext) {
      document.getElementById("fb").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}" style="margin-top:14px"><b>${ok ? "Right!" : "Not quite."}</b> ${text}
        <div class="row" style="margin-top:10px"><button class="btn small" id="nextq">Next →</button></div></div>`;
      const b = document.getElementById("nextq"); b.onclick = onNext; b.focus();
    }
    // Recite in order: walk 1 → 27
    function seqStep() {
      if (seqPos >= 27) {
        document.getElementById("quiz").innerHTML = `<div class="result-banner"><b>You've recited all 27${seqMiss ? ` with ${seqMiss} slip${seqMiss === 1 ? "" : "s"}` : " without a slip"}.</b>
          <div class="row" style="margin-top:10px"><button class="btn small" id="again">Go again</button></div></div>`;
        document.getElementById("again").onclick = () => { seqPos = 0; seqMiss = 0; seqStep(); };
        return;
      }
      const nk = list[seqPos];
      const sofar = list.slice(Math.max(0, seqPos - 4), seqPos).map((x) => `${x.n}. ${esc(x.name)}`).join(" → ");
      const isNewRow = seqPos % 9 === 0 && seqPos > 0;
      const q = { key: "next:" + (seqPos === 0 ? 27 : seqPos), kicker: `Nakṣatra ${nk.n} of 27${isNewRow ? ` · a gaṇḍānt is just behind you (${seqPos * 40 / 3}°)` : ""}`,
        prompt: `<span style="font-size:.6em;font-weight:500">${sofar || "Start at 0° in the east"} →</span> ?`,
        options: shuffle([nk, ...pickOthers(nk.n, 3, 2)]).map((x) => ({ id: x.n, html: esc(x.name) })), answer: nk.n,
        explain: `${nk.n}. ${esc(nk.name)}: ${fmtArc(nk.start)} – ${fmtArc(nk.end)}, ${nk.parts.map((p) => esc(p.sign.roman)).join(" / ")}.`,
        onNext: () => { seqPos++; seqStep(); } };
      ask(q);
      let counted = false; // count a slip once per step
      document.querySelectorAll("#quiz .opt").forEach((b) => b.addEventListener("click", () => { if (!counted) { counted = true; if (+b.dataset.id !== nk.n) seqMiss++; } }));
    }
    function next() { ask(chooseQ()); }
    drawMastery();
    if (qmode === "sequence") seqStep(); else next();
  }

  /* ---------- Matching ---------- */
  function viewMatch() {
    window.onscroll = null;
    const src = store.get("match.source", "all");
    render(`
      <div class="page-head"><h1>Match the terms</h1><p>Pick a term on the left, then its meaning on the right.</p></div>
      <div class="controls">
        <div><label for="src">Cards from</label><select id="src">${sourceOptions(src)}</select></div>
        <button class="btn" id="new">New round</button>
      </div>
      <div class="scorebar"><span>Matched: <b id="ok">0</b></span><span>Mistakes: <b id="bad">0</b></span><span>Rounds done: <b id="rounds">0</b></span></div>
      <div id="done"></div>
      <div class="match-board" id="board"></div>`);
    let rounds = 0;
    const start = () => {
      const source = document.getElementById("src").value; store.set("match.source", source);
      const pairs = pickPairs(pairSource(source), 6);
      const deck = S.decks.find((d) => "deck:" + d.id === source);
      const board = document.getElementById("board");
      document.getElementById("done").innerHTML = "";
      if (pairs.length < 2) { board.innerHTML = `<p class="empty">Not enough cards in this set yet.</p>`; return; }
      const left = shuffle(pairs.map((p, i) => ({ i, t: p.a }))), right = shuffle(pairs.map((p, i) => ({ i, t: p.b })));
      board.innerHTML = `
        <div class="match-col"><h3>${esc(deck ? deck.left : "Term")}</h3>${left.map((x) => `<button class="mitem term" data-side="l" data-i="${x.i}">${esc(x.t)}</button>`).join("")}</div>
        <div class="match-col"><h3>${esc(deck ? deck.right : "Meaning")}</h3>${right.map((x) => `<button class="mitem" data-side="r" data-i="${x.i}">${esc(x.t)}</button>`).join("")}</div>`;
      let sel = { l: null, r: null }, ok = 0, bad = 0;
      document.getElementById("ok").textContent = 0; document.getElementById("bad").textContent = 0;
      board.querySelectorAll(".mitem").forEach((el) => el.addEventListener("click", () => {
        if (el.classList.contains("done")) return;
        const side = el.dataset.side;
        if (sel[side]) sel[side].classList.remove("selected");
        sel[side] = el; el.classList.add("selected");
        if (!sel.l || !sel.r) return;
        const a = sel.l, b = sel.r; sel = { l: null, r: null };
        if (a.dataset.i === b.dataset.i) {
          [a, b].forEach((e) => { e.classList.remove("selected"); e.classList.add("done"); });
          ok++; document.getElementById("ok").textContent = ok;
          if (ok === pairs.length) {
            rounds++; document.getElementById("rounds").textContent = rounds;
            document.getElementById("done").innerHTML = `<div class="result-banner"><b>${bad === 0 ? "Perfect round!" : "Round done."}</b> ${ok} matched, ${bad} mistake${bad === 1 ? "" : "s"}. <button class="btn small" id="again">Next round</button></div>`;
            document.getElementById("again").onclick = start;
          }
        } else {
          bad++; document.getElementById("bad").textContent = bad;
          [a, b].forEach((e) => { e.classList.remove("selected"); e.classList.add("wrong"); });
          setTimeout(() => [a, b].forEach((e) => e.classList.remove("wrong")), 600);
        }
      }));
    };
    document.getElementById("new").onclick = start;
    document.getElementById("src").onchange = start;
    start();
  }

  /* ---------- Categorize ---------- */
  function viewCategorize(editId) {
    window.onscroll = null;
    const saved = store.get("categories", []);
    const editing = editId ? saved.find((c) => c.id === editId) : null;
    const draft = editing ? JSON.parse(JSON.stringify(editing)) : store.get("catdraft", { name: "", explanation: "", items: [] });
    render(`
      <div class="page-head"><h1>Make a category</h1>
        <p>Choose a few terms that belong together. Name the category, say what connects them, and explain why each term fits. Then check it.</p></div>
      <div class="cat-layout">
        <section class="card">
          <h2 style="font-size:1.1rem;margin:0 0 6px">1. Pick terms</h2>
          <div class="row">
            <input type="search" id="filter" placeholder="Search terms or meanings" aria-label="Search terms" style="flex:2;min-width:160px">
            <select id="clsfilter" style="flex:1;min-width:120px" aria-label="Filter by class"><option value="">All classes</option>${S.classes.map((c) => `<option value="${esc(c.num)}">Class ${esc(c.num)}</option>`).join("")}</select>
          </div>
          <div class="row" style="margin-top:8px"><button class="btn ghost small" id="random">🎲 Random challenge (4 terms)</button><button class="btn ghost small" id="clear">Clear</button></div>
          <div class="term-list" id="termlist"></div>
          <p class="hint">Need a term that isn't in a glossary? <button class="btn ghost small" id="addown">+ Add my own term</button></p>
        </section>
        <section class="card">
          <h2 style="font-size:1.1rem;margin:0 0 6px">2. Explain the connection</h2>
          <label class="field" for="cname">Category name</label>
          <input type="text" id="cname" placeholder="e.g. Things ruled by Mars" value="${esc(draft.name)}">
          <label class="field" for="cexp">What connects these terms?</label>
          <textarea id="cexp" placeholder="Explain the idea behind the category in your own words.">${esc(draft.explanation)}</textarea>
          <label class="field">Why each term fits</label>
          <div class="chosen" id="chosen"></div>
          <div class="row" style="margin-top:16px">
            <button class="btn" id="save">${editing ? "Save changes" : "Save category"}</button>
            ${editing ? `<a class="btn ghost" href="#/games/categorize">Cancel</a>` : ""}
          </div>
        </section>
      </div>
      <h2 class="section-title">My categories</h2>
      <div class="row" style="margin-bottom:12px">
        <button class="btn ghost small" id="export">Download backup</button>
        <label class="btn ghost small" style="cursor:pointer">Load backup<input type="file" id="import" accept=".json,application/json" hidden></label>
        <span class="hint">Categories are saved in this browser. Download a backup to move them to another device.</span>
      </div>
      <div id="savedlist"></div>`);

    const saveDraft = () => { if (!editing) store.set("catdraft", draft); };
    const chosenKeys = () => new Set(draft.items.map((it) => fold(it.term)));
    const termInfo = (term) => S.terms.find((t) => t.key === fold(term));

    function drawList() {
      const q = fold(document.getElementById("filter").value);
      const cls = document.getElementById("clsfilter").value;
      const keys = chosenKeys();
      const list = S.terms.filter((t) => (!cls || t.classes.includes(cls)) && (!q || fold(t.term).includes(q) || t.meanings.some((m) => fold(m).includes(q))));
      document.getElementById("termlist").innerHTML = list.length ? list.map((t) => `
        <label class="term-row"><input type="checkbox" data-key="${esc(t.key)}" ${keys.has(t.key) ? "checked" : ""}>
          <span style="flex:1"><span class="t">${esc(t.term)}</span><br><span class="m">${esc(t.meaning)}</span></span>
          <span class="c">Cl. ${esc(t.classes.join(", "))}</span></label>`).join("") : `<p class="empty" style="padding:12px">No terms match.</p>`;
      document.querySelectorAll("#termlist input").forEach((box) => box.addEventListener("change", () => {
        const t = S.terms.find((x) => x.key === box.dataset.key);
        if (box.checked) draft.items.push({ term: t.term, why: "" });
        else draft.items = draft.items.filter((it) => fold(it.term) !== t.key);
        saveDraft(); drawChosen();
      }));
    }
    function drawChosen() {
      const box = document.getElementById("chosen");
      if (!draft.items.length) { box.innerHTML = `<p class="empty">Tick at least two terms on the left.</p>`; return; }
      box.innerHTML = draft.items.map((it, i) => {
        const info = termInfo(it.term);
        return `<div class="chosen-item"><div class="head"><b>${esc(it.term)}</b><button class="remove-x" data-i="${i}" aria-label="Remove ${esc(it.term)}">×</button></div>
          ${info ? `<div class="def">${esc(info.meaning)}</div>` : `<div class="def">My own term</div>`}
          <textarea data-i="${i}" placeholder="Why does ${esc(it.term)} belong in this category?">${esc(it.why)}</textarea></div>`;
      }).join("");
      box.querySelectorAll("textarea").forEach((ta) => ta.addEventListener("input", () => { draft.items[+ta.dataset.i].why = ta.value; saveDraft(); }));
      box.querySelectorAll(".remove-x").forEach((b) => b.addEventListener("click", () => { draft.items.splice(+b.dataset.i, 1); saveDraft(); drawChosen(); drawList(); }));
    }
    document.getElementById("filter").addEventListener("input", drawList);
    document.getElementById("clsfilter").addEventListener("change", drawList);
    document.getElementById("cname").addEventListener("input", (e) => { draft.name = e.target.value; saveDraft(); });
    document.getElementById("cexp").addEventListener("input", (e) => { draft.explanation = e.target.value; saveDraft(); });
    document.getElementById("random").onclick = () => {
      const cls = document.getElementById("clsfilter").value;
      const pool = S.terms.filter((t) => !cls || t.classes.includes(cls));
      draft.items = shuffle(pool).slice(0, 4).map((t) => ({ term: t.term, why: "" }));
      saveDraft(); drawChosen(); drawList();
      toast("Can you find what connects these four? If one doesn't fit, remove it.");
    };
    document.getElementById("clear").onclick = () => { draft.items = []; draft.name = ""; draft.explanation = ""; document.getElementById("cname").value = ""; document.getElementById("cexp").value = ""; saveDraft(); drawChosen(); drawList(); };
    document.getElementById("addown").onclick = () => {
      const term = prompt("Type the term (for example a planet, sign or idea from class):");
      if (term && term.trim()) { draft.items.push({ term: term.trim(), why: "" }); saveDraft(); drawChosen(); }
    };
    document.getElementById("save").onclick = () => {
      if (!draft.name.trim()) return toast("Give the category a name first.");
      if (draft.items.length < 2) return toast("Pick at least two terms.");
      const all = store.get("categories", []);
      if (editing) {
        const i = all.findIndex((c) => c.id === editing.id);
        all[i] = { ...all[i], name: draft.name.trim(), explanation: draft.explanation.trim(), items: draft.items, updated: Date.now(), feedback: null };
      } else {
        all.unshift({ id: "c" + Date.now().toString(36), name: draft.name.trim(), explanation: draft.explanation.trim(), items: draft.items, created: Date.now(), feedback: null });
        store.remove("catdraft");
      }
      store.set("categories", all);
      toast("Saved.");
      location.hash = "#/games/categorize";
      if (!editing) viewCategorize();
    };
    document.getElementById("export").onclick = () => {
      const blob = new Blob([JSON.stringify(store.get("categories", []), null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "jyotish-categories.json"; a.click();
    };
    document.getElementById("import").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const incoming = JSON.parse(await f.text());
        if (!Array.isArray(incoming)) throw new Error("bad");
        const all = store.get("categories", []); const ids = new Set(all.map((c) => c.id));
        incoming.forEach((c) => { if (c && c.id && !ids.has(c.id)) all.push(c); });
        store.set("categories", all); toast("Backup loaded."); drawSaved();
      } catch (err) { toast("That file isn't a categories backup."); }
    };
    drawList(); drawChosen(); drawSaved();
  }

  function drawSaved() {
    const all = store.get("categories", []);
    const box = document.getElementById("savedlist");
    if (!all.length) { box.innerHTML = `<p class="empty">No saved categories yet.</p>`; return; }
    box.innerHTML = all.map((c) => `
      <article class="card saved-cat" data-id="${esc(c.id)}">
        <h3>${esc(c.name)}</h3>
        ${c.explanation ? `<p>${esc(c.explanation)}</p>` : ""}
        <div class="terms">${c.items.map((it) => `<span class="pill">${esc(it.term)}</span>`).join("")}</div>
        <details><summary>My reasons</summary><ul>${c.items.map((it) => `<li><b>${esc(it.term)}</b>: ${esc(it.why || "(no reason written)")}</li>`).join("")}</ul></details>
        <div class="row" style="margin-top:12px">
          <button class="btn small" data-act="check">✓ Check with Claude</button>
          <button class="btn secondary small" data-act="copy">Copy for Claude.ai</button>
          <button class="btn secondary small" data-act="self">Compare with my notes</button>
          <span class="spacer"></span>
          <a class="btn ghost small" href="#/games/categorize?edit=${esc(c.id)}">Edit</a>
          <button class="btn danger small" data-act="delete">Delete</button>
        </div>
        <div class="fb">${c.feedback ? feedbackHtml(c.feedback) : ""}</div>
      </article>`).join("");
    box.querySelectorAll(".saved-cat").forEach((card) => {
      const id = card.dataset.id;
      const cat = () => store.get("categories", []).find((x) => x.id === id);
      card.querySelector('[data-act="delete"]').onclick = () => {
        if (!confirm("Delete this category?")) return;
        store.set("categories", store.get("categories", []).filter((x) => x.id !== id)); drawSaved();
      };
      card.querySelector('[data-act="copy"]').onclick = async () => {
        const ok = await copyText(buildPrompt(cat(), true));
        toast(ok ? "Copied. Paste it into a chat on claude.ai." : "Couldn't copy. Try another browser.");
      };
      card.querySelector('[data-act="self"]').onclick = () => { card.querySelector(".fb").innerHTML = selfCheckHtml(cat()); };
      card.querySelector('[data-act="check"]').onclick = async (ev) => {
        const key = store.get("apiKey", "") || sessionStorage.getItem("jyotish.apiKey") || "";
        const fb = card.querySelector(".fb");
        if (!key) {
          fb.innerHTML = `<div class="feedback"><b>To check here, add a Claude API key in <a href="#/settings">Settings</a>.</b><br>No key? Use <b>Copy for Claude.ai</b> instead and paste it into a chat on claude.ai. It works with your normal Claude account.</div>`;
          return;
        }
        const btn = ev.currentTarget; btn.disabled = true; btn.textContent = "Checking…";
        fb.innerHTML = `<div class="feedback">Claude is reading your category and the related notes. This can take up to a minute.</div>`;
        try {
          const result = await checkWithClaude(cat(), key);
          const all = store.get("categories", []); const i = all.findIndex((x) => x.id === id);
          all[i].feedback = { ...result, at: Date.now() }; store.set("categories", all);
          fb.innerHTML = feedbackHtml(all[i].feedback);
        } catch (err) {
          fb.innerHTML = `<div class="feedback bad"><b>The check didn't work.</b> ${esc(err.message || String(err))}</div>`;
        } finally { btn.disabled = false; btn.textContent = "✓ Check with Claude"; }
      };
    });
  }

  /* Gather what the notes say about the chosen terms */
  function notesContext(cat, maxChars) {
    const parts = [];
    cat.items.forEach((it) => {
      const info = S.terms.find((t) => t.key === fold(it.term));
      let block = `### ${it.term}\n`;
      if (info) block += `Glossary: ${info.meanings.join(" / ")} (Class ${info.classes.join(", ")})\n`;
      const needle = fold(it.term.split(/[\/(]/)[0].trim());
      let n = 0;
      if (needle.length >= 3) {
        for (const c of S.classes) {
          for (const para of c.md.split(/\n\s*\n/)) {
            if (n >= 4) break;
            if (/^\|/.test(para.trim()) || /^#/.test(para.trim()) || /!\[/.test(para)) continue;
            if (fold(para).includes(needle)) { block += `- (Class ${c.num}) ${short(plain(para).replace(/\s+/g, " "), 600)}\n`; n++; }
          }
        }
      }
      parts.push(block);
    });
    let text = parts.join("\n");
    if (text.length > maxChars) text = text.slice(0, maxChars) + "\n…";
    return text;
  }

  function categoryText(cat) {
    return `Category name: ${cat.name}\nWhat connects them (my explanation): ${cat.explanation || "(not written)"}\n\nTerms and why each fits:\n` +
      cat.items.map((it) => `- ${it.term}: ${it.why || "(no reason written)"}`).join("\n");
  }

  function buildPrompt(cat, forChat) {
    return `I'm a beginner studying Jyotish (Vedic astrology) from my teacher's classes. I grouped some terms into a category and explained why they belong together. Please check whether my category makes sense and whether each term really fits, judging mainly by my class notes below (my teacher's framework). If standard Jyotish says something different, mention it briefly. Be encouraging but honest, and keep it short.\n\n` +
      `MY CATEGORY\n${categoryText(cat)}\n\nWHAT MY CLASS NOTES SAY ABOUT THESE TERMS\n${notesContext(cat, forChat ? 20000 : 14000)}\n\n` +
      `Please tell me: (1) does the category make sense overall, (2) for each term, does it fit and is my reason right, (3) anything I've misunderstood, and (4) one or two other terms from my notes that would also fit.`;
  }

  /* Calls Claude directly from your browser with your own API key. */
  async function checkWithClaude(cat, apiKey) {
    const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk@1.23.0");
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const schema = {
      type: "object",
      additionalProperties: false,
      required: ["verdict", "summary", "category_feedback", "terms", "misunderstandings", "also_fits"],
      properties: {
        verdict: { type: "string", enum: ["makes_sense", "partly", "does_not_fit"] },
        summary: { type: "string" },
        category_feedback: { type: "string" },
        terms: {
          type: "array",
          items: {
            type: "object", additionalProperties: false, required: ["term", "fits", "feedback"],
            properties: { term: { type: "string" }, fits: { type: "string", enum: ["yes", "partly", "no"] }, feedback: { type: "string" } },
          },
        },
        misunderstandings: { type: "array", items: { type: "string" } },
        also_fits: { type: "array", items: { type: "string" } },
      },
    };
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      system: "You are a kind, precise Jyotish study partner for a beginner. Judge the student's category against their own class notes first. Write in plain English, short sentences, and use the same spellings as the notes (for example gochar and charan).",
      messages: [{ role: "user", content: buildPrompt(cat, false) }],
    });
    if (response.stop_reason === "refusal") throw new Error("Claude declined to answer this one. Try Copy for Claude.ai instead.");
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    try { return JSON.parse(text); }
    catch (e) { throw new Error("Claude's answer came back in an unexpected format. Please try again."); }
  }

  function feedbackHtml(f) {
    if (!f || !f.verdict) return "";
    const cls = { makes_sense: "good", partly: "partly", does_not_fit: "bad" }[f.verdict] || "";
    const title = { makes_sense: "✓ This category makes sense", partly: "◐ Partly there", does_not_fit: "✗ This doesn't hold together yet" }[f.verdict] || "Feedback";
    const fit = { yes: "Fits", partly: "Partly", no: "Doesn't fit" };
    return `<div class="feedback ${cls}">
      <h4>${title}</h4>
      <p>${esc(f.summary)}</p>
      ${f.category_feedback ? `<p><b>About your explanation:</b> ${esc(f.category_feedback)}</p>` : ""}
      ${(f.terms || []).length ? `<ul>${f.terms.map((t) => `<li><span class="fit-${esc(t.fits)}">${fit[t.fits] || ""}</span> <b>${esc(t.term)}</b>: ${esc(t.feedback)}</li>`).join("")}</ul>` : ""}
      ${(f.misunderstandings || []).length ? `<p style="margin-top:10px"><b>Worth another look:</b></p><ul>${f.misunderstandings.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}
      ${(f.also_fits || []).length ? `<p style="margin-top:10px"><b>Could also fit:</b> ${f.also_fits.map(esc).join(", ")}</p>` : ""}
      ${f.at ? `<p class="hint">Checked ${new Date(f.at).toLocaleString()}</p>` : ""}
    </div>`;
  }

  function selfCheckHtml(cat) {
    return `<div class="feedback selfcheck"><h4>Your reasons next to your notes</h4>
      <p class="hint">Read each pair. Does your reason agree with what the notes say?</p>
      <table><tr><th>Term</th><th>Your reason</th><th>What the glossary says</th></tr>
      ${cat.items.map((it) => { const info = S.terms.find((t) => t.key === fold(it.term));
        return `<tr><td><b>${esc(it.term)}</b></td><td>${esc(it.why || "(none)")}</td><td>${info ? esc(info.meanings.join(" / ")) + ` <span class="hint">(Class ${esc(info.classes.join(", "))})</span>` : "Not in a glossary. <a href='#/notes?q=" + encodeURIComponent(it.term) + "'>Search the notes</a>"}</td></tr>`; }).join("")}
      </table></div>`;
  }

  /* ---------- Settings ---------- */
  function viewSettings() {
    window.onscroll = null;
    const saved = store.get("apiKey", "");
    const session = sessionStorage.getItem("jyotish.apiKey") || "";
    render(`
      <div class="page-head"><h1>Settings</h1><p>Only needed for the “Check with Claude” button in the category game.</p></div>
      <section class="card" style="max-width:720px">
        <h2 style="font-size:1.15rem">Claude API key (optional)</h2>
        <p>The category game can check your work in two ways:</p>
        <ul>
          <li><b>Copy for Claude.ai</b> (free with your normal Claude account): copies your category and the matching notes, ready to paste into a chat on claude.ai.</li>
          <li><b>Check with Claude</b> (answers right here on the page): needs an API key from the Claude Console, which is billed separately from your Claude subscription. Each check costs a few US cents.</li>
        </ul>
        <label class="field" for="key">API key</label>
        <input type="password" id="key" placeholder="sk-ant-…" value="${esc(saved || session)}" autocomplete="off">
        <label class="row" style="margin-top:10px;gap:8px"><input type="checkbox" id="remember" ${saved ? "checked" : ""}> Remember on this device</label>
        <p class="hint">The key stays in this browser and is sent only to Anthropic when you press Check. It is never part of your website's files, so it's safe even though the site is public. Don't tick “remember” on a shared computer.</p>
        <div class="row" style="margin-top:14px"><button class="btn" id="savekey">Save key</button><button class="btn danger" id="forget">Remove key</button></div>
      </section>
      <section class="card" style="max-width:720px;margin-top:16px">
        <h2 style="font-size:1.15rem">Progress saved on this device</h2>
        <p>Your categories and ticked self-check questions are stored in this browser.</p>
        <button class="btn danger small" id="resetchecks">Untick all self-check questions</button>
      </section>`);
    document.getElementById("savekey").onclick = () => {
      const k = document.getElementById("key").value.trim();
      if (!k) return toast("Paste a key first.");
      if (document.getElementById("remember").checked) { store.set("apiKey", k); sessionStorage.removeItem("jyotish.apiKey"); }
      else { store.remove("apiKey"); sessionStorage.setItem("jyotish.apiKey", k); }
      toast("Key saved.");
    };
    document.getElementById("forget").onclick = () => { store.remove("apiKey"); sessionStorage.removeItem("jyotish.apiKey"); document.getElementById("key").value = ""; toast("Key removed."); };
    document.getElementById("resetchecks").onclick = () => { S.classes.forEach((c) => store.remove("checks." + c.slug)); toast("All unticked."); };
  }

  /* ---------- start ---------- */
  window.addEventListener("hashchange", () => { window.onscroll = null; route(); });
  loadAll().then(route).catch((err) => {
    app.innerHTML = `<div class="card"><h2>The notes couldn't load</h2><p>${esc(err.message)}</p>
      <p class="hint">If you opened index.html straight from your computer, browsers block this. Use the GitHub Pages link instead, or see README.md for how to preview locally.</p></div>`;
  });
})();
