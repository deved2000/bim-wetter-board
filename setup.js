// Setup screen: pick stations (search or "near me") and which lines to show.
// Loaded by app.js only when needed. The choice is saved per device (localStorage, via app.js).
(() => {
  "use strict";

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // "Mariahilfer Straße" / "Mariahilfer Str." → "mariahilfer str", "Schönbrunn" → "schonbrunn"
  function norm(s) {
    return String(s).toLowerCase()
      .replace(/ß/g, "ss")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/strasse\b/g, "str")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function distanceM(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r);
    const y = (lat2 - lat1) * r;
    return Math.sqrt(x * x + y * y) * 6371000;
  }

  function fmtDistance(m) {
    return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km";
  }

  // Small line icons (stroke uses the text colour)
  const ICON = {
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  const isNight = (line, type) => /night/i.test(type || "") || /^N\d/.test(line);

  let stationData = null;   // Promise of {types, stations:[{diva,name,lat,lon,lines,key}]}
  function loadStations() {
    if (!stationData) stationData = fetch("stations.json")
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => ({
        types: d.types || {},
        dirs: d.dirs || {},     // line → [terminus H, terminus R] (timetable, fallback only)
        stations: d.stations.map(([diva, name, lat, lon, lines]) =>
          ({ diva: String(diva), name, lat, lon, lines, key: norm(name) }))
      }))
      .catch((e) => { stationData = null; throw e; });
    return stationData;
  }

  function open(opts) {
    const C = opts.config;
    const MAX = Number(C.MAX_STATIONS) || 4;
    const FIT_ROWS = 9;    // rows that fit at full size on the Galaxy S10 in landscape
    const MAX_ROWS = 12;   // rows that still fit there once they shrink (MIN_ROW_FONT_PX 12)

    // Working copy: [{diva, name, hide:[], hint:[], live:null|{lines:{name:type}, dirs:Set}, error}]
    // First visit without default stations: nothing to keep, so no "keep" button, no auto-close
    const hasDefaults = opts.current.stations.length > 0;
    const chosen = opts.current.stations.map((st) => ({ ...st, hide: [...st.hide], hint: [], live: null }));
    let data = null;
    let near = null;      // [{station, dist}] after a "near me" lookup
    let closed = false;

    const root = document.createElement("div");
    root.id = "setup";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Stationen wählen");
    root.innerHTML = `
      <div class="setup-box">
        <header class="setup-head">
          <div class="setup-titles">
            <h1>Stationen</h1>
            <p class="setup-sub">${opts.firstRun ? "Willkommen! " : ""}Wähle bis zu ${MAX} Stationen in deiner Nähe.</p>
          </div>
          <div class="setup-actions">
            <span class="setup-auto" id="setup-auto"></span>
            ${!opts.firstRun ? `<button type="button" class="pill ghost" data-act="cancel">Abbrechen</button>`
              : hasDefaults ? `<button type="button" class="pill ghost" data-act="cancel">Standard behalten</button>` : ""}
            <button type="button" class="pill primary" data-act="save">Speichern</button>
          </div>
        </header>
        <div class="setup-cols">
          <section class="card setup-card">
            <div class="setup-tools">
              <label class="search">${ICON.search}
                <input id="setup-q" type="search" placeholder="Station suchen" aria-label="Station suchen"
                       autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
              </label>
              <button type="button" class="pill ghost icon" data-act="near">${ICON.pin}<span>In der Nähe</span></button>
            </div>
            <div class="setup-scroll">
              <p class="setup-msg" id="setup-msg">Lade Stationsliste…</p>
              <ul class="setup-list" id="setup-results"></ul>
            </div>
          </section>
          <section class="card setup-card">
            <header class="card-head">
              <h2>Auf der Tafel</h2>
              <span class="status" id="setup-count"></span>
            </header>
            <div class="setup-scroll">
              <ul class="setup-list" id="setup-chosen"></ul>
              <p class="setup-hint" id="setup-rows"></p>
            </div>
            <label class="setup-name">
              <span>Titel</span>
              <input id="setup-title" type="text" autocomplete="off" maxlength="60">
            </label>
          </section>
        </div>
      </div>`;
    document.body.appendChild(root);

    const q = root.querySelector("#setup-q");
    const results = root.querySelector("#setup-results");
    const msg = root.querySelector("#setup-msg");
    const list = root.querySelector("#setup-chosen");
    const title = root.querySelector("#setup-title");
    title.value = opts.current.title || "";

    // ---------- first run: close by itself if nobody touches it ----------
    let autoLeft = opts.firstRun && hasDefaults ? Number(C.SETUP_AUTO_CLOSE_SECONDS) || 0 : 0;
    const autoEl = root.querySelector("#setup-auto");
    let autoTimer = null;
    const stopAuto = () => { clearInterval(autoTimer); autoTimer = null; autoEl.textContent = ""; };
    if (autoLeft > 0) {
      const tick = () => {
        if (autoLeft <= 0) { close(false); return; }
        autoEl.textContent = `Schließt in ${autoLeft} s`;
        autoLeft--;
      };
      tick();
      autoTimer = setInterval(tick, 1000);
      root.addEventListener("pointerdown", stopAuto, { once: true });
      root.addEventListener("keydown", stopAuto, { once: true });
    }

    // ---------- rendering ----------
    function badge(line, type, extra) {
      return `<span class="badge${opts.badgeClass(type, line)}${extra || ""}">${esc(line)}</span>`;
    }
    const typeOf = (line, st) => st?.live?.lines?.[line] || data?.types?.[line] || "";

    function renderResults() {
      if (!data) return;
      const text = norm(q.value);
      let items;
      if (text) {
        near = null;
        const words = text.split(" ");
        items = data.stations
          .filter((s) => words.every((w) => s.key.includes(w)))
          .map((s) => ({
            s,
            rank: s.key.startsWith(text) ? 0 : (" " + s.key).includes(" " + words[0]) ? 1 : 2
          }))
          .sort((a, b) => a.rank - b.rank || b.s.lines.length - a.s.lines.length || a.s.name.localeCompare(b.s.name, "de"))
          .slice(0, 30)
          .map((x) => ({ s: x.s }));
        msg.textContent = items.length ? "" : "Keine Station gefunden.";
      } else if (near) {
        items = near.map((n) => ({ s: n.station, dist: n.dist }));
        msg.textContent = "In der Nähe";
      } else {
        items = [];
        msg.textContent = "Tippe einen Namen ein oder suche in der Nähe.";
      }
      const full = chosen.length >= MAX;
      results.innerHTML = items.map(({ s, dist }) => {
        const on = chosen.some((c) => c.diva === s.diva);
        const lines = s.lines.slice(0, 6).map((l) => badge(l, data.types[l], " sm")).join("") +
          (s.lines.length > 6 ? `<span class="more">+${s.lines.length - 6}</span>` : "");
        return `<li><button type="button" data-act="toggle" data-diva="${esc(s.diva)}"
                    class="row${on ? " on" : ""}"${!on && full ? " disabled" : ""} aria-pressed="${on}">
          <span class="tick">${on ? ICON.check : ICON.plus}</span>
          <span class="row-main">
            <span class="row-name">${esc(s.name)}</span>
            ${dist != null ? `<span class="row-sub">${fmtDistance(dist)}</span>` : ""}
          </span>
          <span class="row-lines">${lines}</span>
        </button></li>`;
      }).join("");
      if (full && items.length) msg.textContent = `Maximal ${MAX} Stationen – zuerst eine entfernen.`;
    }

    function renderChosen() {
      if (!chosen.length) {
        list.innerHTML = `<li class="setup-empty">Noch keine Station – links suchen und antippen.</li>`;
      } else {
        list.innerHTML = chosen.map((st, i) => {
          const names = [...new Set([...Object.keys(st.live?.lines || {}), ...st.hint,
                                      ...st.hide.map((h) => h.split(":")[0])])]
            .sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
          const lines = names.map((l) => {
            const offLine = st.hide.includes(l);
            const dirs = directionsOf(st, l);
            const running = !st.live || l in st.live.lines;
            const pills = dirs.map(({ dir, to, live }) => {
              const off = offLine || st.hide.includes(l + ":" + dir);
              return `<button type="button" class="dirsw${off ? " off" : ""}${live ? "" : " maybe"}" data-act="dir"
                  data-i="${i}" data-line="${esc(l)}" data-dir="${dir}" aria-pressed="${!off}"${offLine ? " disabled" : ""}>
                  <span class="arrow">→</span>${esc(to)}</button>`;
            }).join("");
            return `<div class="line-row">
              <button type="button" class="chip${offLine ? " off" : ""}${running ? "" : " maybe"}" data-act="line"
                  data-i="${i}" data-line="${esc(l)}" aria-pressed="${!offLine}"
                  aria-label="Linie ${esc(l)} ${offLine ? "einblenden" : "ausblenden"}">${badge(l, typeOf(l, st), " sm")}</button>
              <div class="dirs">${pills}</div>
            </div>`;
          }).join("");
          const state = st.error ? "Live-Daten nicht erreichbar – Linien laut Fahrplan"
            : !st.live ? "Linien werden geladen…" : "";
          return `<li class="station">
            <div class="station-top">
              <span class="row-name">${esc(st.name)}</span>
              <button type="button" class="round" data-act="remove" data-i="${i}" aria-label="${esc(st.name)} entfernen">${ICON.x}</button>
            </div>
            <div class="lines">${lines}</div>
            ${state ? `<p class="setup-note">${state}</p>` : ""}
          </li>`;
        }).join("");
      }
      title.placeholder = chosen.map((st) => st.name).join(" · ") || "Abfahrten";
      root.querySelector("#setup-count").textContent = `${chosen.length} von ${MAX}`;
      root.querySelector('[data-act="save"]').disabled = !chosen.length;
      renderRowHint();
    }

    // A line's directions at a station: live destinations if the line is running
    // now (only the directions that really depart here), otherwise the timetable
    // termini from stations.json.
    function directionsOf(st, l) {
      const live = st.live?.dirs?.[l];
      if (live) return ["H", "R"].filter((d) => live[d]).map((d) => ({ dir: d, to: live[d], live: true }));
      const t = data?.dirs?.[l];
      if (!t) return [];
      return [["H", t[0]], ["R", t[1]]].filter(([, to]) => to).map(([dir, to]) => ({ dir, to, live: false }));
    }

    function renderRowHint() {
      const el = root.querySelector("#setup-rows");
      if (!chosen.length || chosen.some((st) => !st.live && !st.error)) { el.textContent = ""; return; }
      const keys = new Set();   // same line + direction at two stations = one row
      for (const st of chosen)
        for (const r of st.live?.rows || [])
          if (!st.hide.includes(r.line) && !st.hide.includes(r.line + ":" + r.dir)) keys.add(r.line + "|" + r.to);
      const rows = keys.size;
      el.className = "setup-hint" + (rows > MAX_ROWS ? " warn" : "");
      el.textContent = rows > MAX_ROWS
        ? `Gerade ${rows} Zeilen – am Handy passen höchstens ${MAX_ROWS}, der Rest wird abgeschnitten. Linie oder Richtung antippen blendet sie aus.`
        : rows > FIT_ROWS
          ? `Gerade ${rows} Zeilen – am Handy werden sie etwas kleiner, damit alle passen.`
          : `Gerade ${rows} Zeilen. Linie oder Richtung antippen blendet sie aus, blasse fahren gerade nicht.`;
    }

    // ---------- live lines for one station (one request via the proxy) ----------
    async function loadLive(st) {
      try {
        const json = await opts.fetchJSON(opts.monitorUrl([st.diva]), true);
        const lines = {}, dirs = {}, rows = [];
        for (const mon of json?.data?.monitors || [])
          for (const l of mon.lines || []) {
            const name = String(l.name), dir = l.direction === "R" ? "R" : "H";
            const to = opts.tidy(l.towards);
            lines[name] = l.type || "";
            (dirs[name] = dirs[name] || {})[dir] = dirs[name]?.[dir] || to;
            rows.push({ line: name, dir, to });
          }
        st.live = { lines, dirs, rows };
        st.error = false;
      } catch (e) {
        console.warn("Setup: Live-Linien", st.name, e.message);
        st.error = true;
      }
      if (st.isNew) {   // new station: hide night lines by default
        for (const l of Object.keys(st.live?.lines || {}))
          if (isNight(l, st.live.lines[l]) && !st.hide.includes(l)) st.hide.push(l);
      }
      if (!closed) renderChosen();
    }

    function addStation(s) {
      if (chosen.length >= MAX || chosen.some((c) => c.diva === s.diva)) return;
      const st = { diva: s.diva, name: s.name, hide: [], hint: [...s.lines], live: null, isNew: true };
      st.hide = st.hint.filter((l) => isNight(l, data.types[l]));
      chosen.push(st);
      renderChosen();
      renderResults();
      loadLive(st);
    }

    // ---------- "near me" ----------
    function findNear() {
      if (!data) return;
      if (!navigator.geolocation || !window.isSecureContext) {
        msg.textContent = "Standort ist in diesem Browser nicht verfügbar – bitte suchen.";
        return;
      }
      msg.textContent = "Standort wird ermittelt…";
      navigator.geolocation.getCurrentPosition((pos) => {
        if (closed) return;
        const { latitude: la, longitude: lo } = pos.coords;
        near = data.stations
          .map((s) => ({ station: s, dist: distanceM(la, lo, s.lat, s.lon) }))
          .sort((a, b) => a.dist - b.dist)
          .slice(0, 8);
        q.value = "";
        renderResults();
        if (near[0] && near[0].dist > 20000)
          msg.textContent = "Keine Wiener-Linien-Station in der Nähe. Nächste Stationen:";
      }, (err) => {
        if (closed) return;
        msg.textContent = err.code === 1
          ? "Standort nicht erlaubt – im Browser freigeben oder Station suchen."
          : "Standort nicht gefunden – bitte Station suchen.";
      }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    }

    // ---------- events ----------
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (!b || b.disabled) return;
      const act = b.dataset.act;
      if (act === "toggle") {
        const i = chosen.findIndex((c) => c.diva === b.dataset.diva);
        if (i >= 0) { chosen.splice(i, 1); renderChosen(); renderResults(); }
        else addStation(data.stations.find((s) => s.diva === b.dataset.diva));
      } else if (act === "remove") {
        chosen.splice(Number(b.dataset.i), 1);
        renderChosen();
        renderResults();
      } else if (act === "line") {          // whole line on/off (showing it again clears its directions too)
        const st = chosen[Number(b.dataset.i)], l = b.dataset.line;
        st.hide = st.hide.includes(l) ? st.hide.filter((x) => x !== l && !x.startsWith(l + ":")) : [...st.hide, l];
        renderChosen();
      } else if (act === "dir") {           // one direction on/off
        const st = chosen[Number(b.dataset.i)], key = b.dataset.line + ":" + b.dataset.dir;
        st.hide = st.hide.includes(key) ? st.hide.filter((x) => x !== key) : [...st.hide, key];
        renderChosen();
      } else if (act === "near") {
        findNear();
      } else if (act === "save") {
        opts.onSave({
          title: title.value.trim(),
          stations: chosen.map((st) => ({ diva: st.diva, name: st.name, hide: st.hide }))
        });
        close(true);
      } else if (act === "cancel") {
        close(false);
      }
    });
    q.addEventListener("input", renderResults);
    root.addEventListener("keydown", (e) => { if (e.key === "Escape" && (!opts.firstRun || hasDefaults)) close(false); });

    function close(saved) {
      if (closed) return;
      closed = true;
      stopAuto();
      root.remove();
      opts.onClose(saved);
    }

    // ---------- start ----------
    renderChosen();
    loadStations().then((d) => {
      if (closed) return;
      data = d;
      for (const st of chosen) {
        const s = d.stations.find((x) => x.diva === st.diva);
        if (s) st.hint = [...s.lines];
      }
      renderChosen();
      renderResults();
    }).catch((e) => {
      msg.textContent = "Stationsliste nicht geladen (" + e.message + ").";
    });
    for (const st of chosen) loadLive(st);
    if (!opts.firstRun || !hasDefaults) setTimeout(() => q.focus(), 50);
  }

  window.BoardSetup = { open };
})();
