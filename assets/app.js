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
