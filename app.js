(() => {
  "use strict";
  const C = window.BOARD_CONFIG;
  const TZ = "Europe/Vienna";
  const $ = (id) => document.getElementById(id);

  // Margins for curved screen edges (from config.js)
  document.documentElement.style.setProperty("--edge-top", (Number(C.EDGE_TOP_PX) || 0) + "px");
  document.documentElement.style.setProperty("--edge-bottom", (Number(C.EDGE_BOTTOM_PX) || 0) + "px");

  // ------------------------------------------------------------------
  //  Browser storage (always in try/catch: the board must work without it)
  // ------------------------------------------------------------------
  function storage(key, op, val) {
    try {
      if (op === "get") return localStorage.getItem(key) || "";
      if (op === "set") localStorage.setItem(key, val);
      if (op === "del") localStorage.removeItem(key);
    } catch (_) { return ""; }
  }

  // ------------------------------------------------------------------
  //  Stations: chosen on the setup screen (stored per device),
  //  otherwise the defaults from config.js
  // ------------------------------------------------------------------
  const SETUP_STORE = "board_setup";

  function cleanSetup(raw) {
    const stations = (Array.isArray(raw?.stations) ? raw.stations : [])
      .filter((st) => st && /^\d+$/.test(String(st.diva)))
      .slice(0, Number(C.MAX_STATIONS) || 4)
      .map((st) => ({
        diva: String(st.diva),
        name: String(st.name || st.diva),
        hide: (Array.isArray(st.hide) ? st.hide : []).map(String)
      }));
    return { title: String(raw?.title || "").trim(), stations };
  }

  function loadSetup() {
    let saved = null;
    try { saved = JSON.parse(storage(SETUP_STORE, "get") || "null"); } catch (_) {}
    const setup = saved && cleanSetup(saved);
    if (setup && setup.stations.length) return { ...setup, saved: true };
    return { ...cleanSetup({ title: C.BOARD_TITLE, stations: C.STATIONS }), saved: false };
  }

  let setup = loadSetup();

  function boardTitle(s) {
    return s.title || s.stations.map((st) => st.name).join(" · ") || "Abfahrten";
  }

  function monitorUrl(divas) {
    const q = divas.map((d) => "diva=" + encodeURIComponent(d)).join("&");
    return C.WIENERLINIEN_URL.replace("{STATIONS}", q);
  }

  function applySetup(next) {
    setup = { ...cleanSetup(next), saved: true };
    storage(SETUP_STORE, "set", JSON.stringify({ title: setup.title, stations: setup.stations }));
    showTitle();
    departures = [];
    lastTransitOk = 0;
    lastTransitError = "";
    $("departures").innerHTML = `<tr><td colspan="5" class="empty">Lade Abfahrten…</td></tr>`;
    setStatus("transit-status", "lädt…");
    loadTransit();
  }

  function showTitle() {
    const t = boardTitle(setup);
    $("board-title").textContent = t;
    document.title = t + " · Abfahrtstafel";
  }

  // ------------------------------------------------------------------
  //  Clock
  // ------------------------------------------------------------------
  function tickClock() {
    const now = new Date();
    $("clock").textContent = now.toLocaleTimeString("de-AT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
    $("date").textContent = now.toLocaleDateString("de-AT", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  }

  // ------------------------------------------------------------------
  //  Fetch helper with CORS-proxy fallback
  // ------------------------------------------------------------------
  let workingProxy = null; // remembers which route worked last time
  let lastRoute = "";      // shown in the status line

  async function fetchJSON(url, useProxies) {
    // With a proxy configured, use only the proxy: Wiener Linien blocks
    // direct browser requests anyway, and trying them first only costs time.
    const proxies = useProxies ? (C.CORS_PROXIES || []).filter((p) => p && !p.includes("YOUR-")) : [];
    const routes = proxies.length ? [...proxies] : [null];
    if (workingProxy !== null && routes.includes(workingProxy)) {
      routes.splice(routes.indexOf(workingProxy), 1);
      routes.unshift(workingProxy);
    }
    let lastErr;
    const errors = [];
    for (const proxy of routes) {
      const target = proxy ? proxy.replace("{URL}", encodeURIComponent(url)) : url;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);   // 15 s timeout
        let res;
        try { res = await fetch(target, { cache: "no-store", signal: ctrl.signal }); }
        finally { clearTimeout(timer); }
        if (!res.ok) {
          let detail = "";
          try { detail = (await res.json()).error || ""; } catch (_) {}
          throw new Error("HTTP " + res.status + (detail ? " (" + detail + ")" : ""));
        }
        const json = await res.json();
        if (useProxies) workingProxy = proxy;
        lastRoute = proxy ? new URL(target).hostname : "direkt";
        return json;
      } catch (e) {
        lastErr = e.name === "AbortError" ? new Error("Zeitüberschreitung") : e;
        const label = proxy ? (() => { try { return new URL(proxy.replace("{URL}", "")).hostname.split(".")[0]; } catch { return "proxy"; } })() : "direkt";
        errors.push(label + ": " + lastErr.message);
        console.warn("Route fehlgeschlagen:", proxy || "direkt", lastErr.message);
      }
    }
    throw new Error(errors.join(" · ") || (lastErr && lastErr.message) || "unbekannt");
  }

  // ------------------------------------------------------------------
  //  Wiener Linien
  // ------------------------------------------------------------------
  let departures = [];        // [{line, towards, type, realtime, times:[Date]}]
  let lastTransitOk = 0;
  let lastTransitError = "";

  function parseMonitor(json) {
    const rows = new Map();   // "line|towards" → row
    const owner = new Map();  // "line|towards" → station that owns the row

    // Same line + direction at two chosen stations (e.g. two stops of tram 5):
    // keep only the station that comes first in the setup, otherwise the same
    // tram would show up twice, a minute apart.
    const monitors = (json?.data?.monitors || [])
      .map((mon) => ({ mon, idx: setup.stations.findIndex((st) => st.diva === String(mon.locationStop?.properties?.name || "")) }))
      .filter((m) => m.idx >= 0)
      .sort((a, b) => a.idx - b.idx);

    for (const { mon, idx } of monitors) {
      const station = setup.stations[idx];
      for (const line of mon.lines || []) {
        const name = String(line.name);
        // hide: "5" = the whole line, "5:R" = only one direction (WL direction H or R)
        if (station.hide.includes(name) || station.hide.includes(name + ":" + line.direction)) continue;

        const key = name + "|" + line.towards;
        if (owner.has(key) && owner.get(key) !== idx) continue;
        owner.set(key, idx);
        const row = rows.get(key) || {
          line: name,
          towards: tidy(line.towards),
          type: line.type,
          realtime: line.realtimeSupported !== false,
          times: []
        };
        for (const d of line.departures?.departure || []) {
          const t = d.departureTime?.timeReal || d.departureTime?.timePlanned;
          if (t) row.times.push(new Date(t));
          else if (typeof d.departureTime?.countdown === "number")
            row.times.push(new Date(Date.now() + d.departureTime.countdown * 60000 + 30000));
        }
        rows.set(key, row);
      }
    }

    return [...rows.values()]
      .map((r) => ({ ...r, times: r.times.sort((a, b) => a - b) }))
      .sort((a, b) =>
        a.line.localeCompare(b.line, "de", { numeric: true }) ||
        a.towards.localeCompare(b.towards, "de"));
  }

  // Badge style by line type (WL type first, the line name only as a fallback):
  // U-Bahn in its line colour, S-Bahn white with blue, buses blue, trams red
  function badgeClass(type, name) {
    type = String(type || "");
    name = String(name);
    if (/metro/i.test(type) || (!type && /^U\d$/.test(name)))
      return /^U\d$/.test(name) ? " u u" + name.slice(1) : " u";
    if (/trainS/i.test(type) || (!type && /^S\d+$/.test(name))) return " sbahn";
    if (/bus/i.test(type) || (!type && /^(\d+[A-Z]|N\d+)$/.test(name))) return " bus";
    return "";
  }

  // WL sends directions in CAPS, e.g. "WESTBAHNHOF S U" → "Westbahnhof S U"
  function tidy(s) {
    if (!s) return "";
    s = s.trim();
    if (s !== s.toUpperCase()) return s;
    return s.toLowerCase().replace(/(^|[\s\-\/.(])([\p{L}])/gu, (m, p, c) => p + c.toUpperCase())
      .replace(/\b(S|U|S\+U)\b/gi, (m) => m.toUpperCase());
  }

  async function loadTransit() {
    if (nightActive) return;          // no polling while the screen is black
    if (!setup.stations.length) { renderTransit(); return; }   // nothing chosen yet
    try {
      const json = await fetchJSON(monitorUrl(setup.stations.map((st) => st.diva)), true);
      if (json?.message?.value && json.message.messageCode !== 1)
        throw new Error(json.message.value);
      departures = parseMonitor(json);
      lastTransitOk = Date.now();
      lastTransitError = "";
      renderTransit();
    } catch (e) {
      console.error("Wiener Linien:", e);
      lastTransitError = e.message || String(e);
      renderTransit();
    }
  }

  function renderTransit() {
    const tbody = $("departures");
    const now = Date.now();
    const n = C.DEPARTURES_PER_ROW || 3;

    if (!setup.stations.length) {
      tbody.innerHTML = `<tr><td colspan="${2 + n}" class="empty">Keine Station gewählt – Titel 1 s gedrückt halten</td></tr>`;
      setStatus("transit-status", "");
      return;
    }
    if (!departures.length) {
      tbody.innerHTML = `<tr><td colspan="${2 + n}" class="empty">Keine Abfahrten</td></tr>`;
    } else {
      tbody.innerHTML = departures.map((r) => {
        const mins = r.times
          .map((t) => (t - now) / 60000)
          .filter((m) => m > -0.5)               // small grace for "just leaving"
          .map((m) => Math.max(0, Math.floor(m)))
          .slice(0, n);
        const cells = [];
        for (let i = 0; i < n; i++) {
          const m = mins[i];
          const cls = ["m", i === 0 ? "first" : "later", m === 0 ? "now" : ""].join(" ");
          cells.push(`<td class="${cls}">${m === undefined ? "" : m === 0 ? "●" : m}</td>`);
        }
        return `<tr class="${r.realtime ? "" : "realtime-off"}">
          <td><span class="badge${badgeClass(r.type, r.line)}">${esc(r.line)}</span></td>
          <td class="dir">${esc(r.towards)}</td>
          ${cells.join("")}
        </tr>`;
      }).join("");
    }

    fitRows();

    // status line
    const age = Math.round((now - lastTransitOk) / 1000);
    if (!lastTransitOk) {
      if (lastTransitError) setStatus("transit-status", "Keine Verbindung – " + lastTransitError, "err");
      return;
    }
    if (age > C.TRANSIT_REFRESH_SECONDS * 4)
      setStatus("transit-status",
        `Daten veraltet (${Math.round(age / 60)} min)` + (lastTransitError ? " – " + lastTransitError : ""), "warn");
    else
    {
      setStatus("transit-status", "Live · " + new Date(lastTransitOk)
        .toLocaleTimeString("de-AT", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      $("transit-status").title = lastRoute ? "über " + lastRoute : "";   // route on hover/long-press only
    }
  }

  // More rows than fit: shrink the table (text, badges and padding all scale
  // with its font size) until every row fits, but not below MIN_ROW_FONT_PX.
  // Below that, the last rows are cut off.
  let fitKey = "";
  function fitRows(force) {
    const card = document.querySelector(".transit");
    const table = card && card.querySelector("table");
    if (!table) return;
    const key = $("departures").rows.length + "|" + innerWidth + "x" + innerHeight;
    if (!force && key === fitKey) return;   // same row count and screen: nothing to do
    fitKey = key;
    table.style.fontSize = "";               // natural size from style.css
    const avail = card.clientHeight - card.querySelector(".card-head").offsetHeight;
    let need = table.offsetHeight;
    if (need <= avail) return;
    const min = Number(C.MIN_ROW_FONT_PX) || 0;
    let size = parseFloat(getComputedStyle(table).fontSize);
    for (let i = 0; i < 4 && need > avail; i++) {   // row height ≈ proportional to font size
      size = Math.max(min, size * (avail / need) * 0.995);
      table.style.fontSize = size + "px";
      need = table.offsetHeight;
      if (size <= min) break;
    }
  }
  addEventListener("resize", () => fitRows(true));

  // ------------------------------------------------------------------
  //  OpenWeather
  // ------------------------------------------------------------------
  const KEY_STORE = "owm_api_key";

  function getApiKey() {
    if (new URLSearchParams(location.search).has("resetkey")) {
      storage(KEY_STORE, "del");
      dropUrlParam("resetkey");
    }
    return (C.OPENWEATHER_API_KEY || "").trim() || storage(KEY_STORE, "get");
  }

  function showKeyForm(message) {
    const box = $("key-form");
    box.hidden = false;
    $("key-msg").textContent = message || "OpenWeather API-Key eingeben (wird nur auf diesem Gerät gespeichert):";
    $("key-save").onclick = () => {
      const k = $("key-input").value.trim();
      if (!k) return;
      storage(KEY_STORE, "set", k);
      $("key-input").value = "";
      box.hidden = true;
      loadWeather();
    };
  }

  async function loadWeather() {
    if (nightActive) return;
    const key = getApiKey();
    if (!key) { showKeyForm(); return; }
    try {
      const url = C.OPENWEATHER_URL.replace("{KEY}", encodeURIComponent(key));
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 401) {
        storage(KEY_STORE, "del");
        showKeyForm("Key ungültig (oder noch nicht aktiv – neue Keys brauchen bis zu 2 h). Bitte erneut eingeben:");
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const w = await res.json();
      const desc = w.weather?.[0]?.description || "";
      $("w-desc").textContent = desc.charAt(0).toUpperCase() + desc.slice(1);
      $("w-temp").textContent = `${Math.round(w.main.temp)}\u00a0°C`;
      $("w-feels").textContent = `Gefühlt ${Math.round(w.main.feels_like)}\u00a0°C`;
      $("w-hum").textContent = `${w.main.humidity} %`;
      $("w-wind").textContent = `${(w.wind.speed * 3.6).toFixed(1)} km/h`; // m/s → km/h
      $("w-cloud").textContent = `${w.clouds?.all ?? 0} %`;
      const icon = w.weather?.[0]?.icon || "";
      $("w-icon").innerHTML = weatherIcon(icon);
      $("w-icon").setAttribute("aria-label", desc);
      currentWx = { temp: w.main.temp, icon };
      setStatus("weather-status", "");
    } catch (e) {
      console.error("OpenWeather:", e);
      setStatus("weather-status", "Wetter nicht verfügbar – " + e.message, "err");
      return;
    }
    await loadForecast(key);
  }

  // ------------------------------------------------------------------
  //  Forecast: today's periods (FORECAST_PERIODS), from the 3-hour forecast
  // ------------------------------------------------------------------
  const PERIODS = (Array.isArray(C.FORECAST_PERIODS) ? C.FORECAST_PERIODS : [])
    .filter((p) => Array.isArray(p) && p.length === 2 && p[0] < p[1]);
  const STEP_MS = 3 * 3600 * 1000;   // one forecast entry covers 3 hours
  let forecast = [];                 // [{t: ms, temp, icon}]
  let currentWx = null;              // latest current weather {temp, icon}

  async function loadForecast(key) {
    if (!PERIODS.length || !C.OPENWEATHER_FORECAST_URL) return;
    try {
      const res = await fetch(C.OPENWEATHER_FORECAST_URL.replace("{KEY}", encodeURIComponent(key)), { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      forecast = (json.list || []).map((e) => ({ t: e.dt * 1000, temp: e.main?.temp, icon: e.weather?.[0]?.icon || "" }))
        .filter((e) => typeof e.temp === "number");
    } catch (e) {
      console.error("OpenWeather forecast:", e);
      setStatus("weather-status", "Prognose nicht verfügbar – " + e.message, "warn");
    }
    renderForecast();
  }

  // Epoch ms of today's hour h in Vienna (h = 24 is midnight at the end of today)
  function viennaToday(h) {
    const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date()).split("-").map(Number);
    const guess = Date.UTC(ymd[0], ymd[1] - 1, ymd[2], h);
    const offset = (t) => {   // Vienna's UTC offset at instant t, in ms
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
    };
    return guess - offset(guess - offset(guess));
  }

  // Most notable weather wins: a rainy hour beats a sunny one
  const ICON_RANK = ["01", "02", "03", "04", "50", "10", "09", "13", "11"];
  const rank = (icon) => ICON_RANK.indexOf(String(icon).slice(0, 2));

  function renderForecast() {
    const box = $("forecast");
    if (!PERIODS.length || (!forecast.length && !currentWx)) { box.hidden = true; return; }
    const now = Date.now();
    box.innerHTML = PERIODS.map(([from, to]) => {
      const start = viennaToday(from), end = viennaToday(to);
      // An entry belongs to the period that contains its middle (works for CET and CEST)
      const items = forecast.filter((e) => e.t + STEP_MS / 2 >= start && e.t + STEP_MS / 2 < end && e.t + STEP_MS > now);
      if (now >= start && now < end && currentWx) items.unshift(currentWx);   // the period we're in: now + rest
      const label = `${from}–${to}`;
      if (now >= end || !items.length)
        return `<div class="fc past"><span class="fc-time">${label}</span><span class="fc-icon"></span><span class="fc-temp">–</span></div>`;
      const temp = Math.round(items.reduce((sum, e) => sum + e.temp, 0) / items.length);
      const icon = items.reduce((best, e) => (rank(e.icon) > rank(best.icon) ? e : best)).icon;
      return `<div class="fc"><span class="fc-time">${label}</span><span class="fc-icon">${weatherIcon(icon)}</span>` +
             `<span class="fc-temp">${temp}°</span></div>`;
    }).join("");
    box.hidden = false;
  }

  // ------------------------------------------------------------------
  //  Weather icons: small inline SVGs (64×64), chosen by OpenWeather's
  //  icon code ("01d" … "50n"). Colours come from style.css (.ic-*).
  // ------------------------------------------------------------------
  function sunSvg(cx, cy, r) {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
      const f = (n) => n.toFixed(1);
      rays += `<line x1="${f(cx + c * (r + 4))}" y1="${f(cy + s * (r + 4))}" x2="${f(cx + c * (r + 9))}" y2="${f(cy + s * (r + 9))}"/>`;
    }
    return `<g class="ic-sun"><circle cx="${cx}" cy="${cy}" r="${r}"/>${rays}</g>`;
  }
  // Crescent moon, drawn around (32, 32); scale + move for the small one
  const moonSvg = (tf = "") => `<path class="ic-moon" transform="${tf}" d="M31 14A18 18 0 1 0 49.4 36.6A15 15 0 0 1 31 14Z"/>`;
  // Cloud as one outline, so its edge (card colour) separates it from what's behind
  const cloudSvg = (tf = "", cls = "ic-cloud") =>
    `<path class="${cls}" transform="${tf}" d="M22 46A10 10 0 1 1 21.6 26A13 13 0 0 1 46.9 28.2A9 9 0 0 1 45 46Z"/>`;
  const flakeSvg = (cx, cy) => [0, 60, 120].map((deg) => {
    const a = (deg * Math.PI) / 180, dx = (Math.cos(a) * 4).toFixed(1), dy = (Math.sin(a) * 4).toFixed(1);
    return `<line x1="${cx - dx}" y1="${cy - dy}" x2="${cx + +dx}" y2="${cy + +dy}"/>`;
  }).join("");

  function weatherIcon(code) {
    const night = String(code).endsWith("n");
    const small = night ? moonSvg("translate(24 23) scale(.72) translate(-32 -32)") : sunSvg(23, 22, 8);
    const up = "translate(0 -6)";
    let body;
    switch (String(code).slice(0, 2)) {
      case "01": body = night ? moonSvg() : sunSvg(32, 32, 12); break;
      case "02": body = small + cloudSvg("translate(7 9) scale(.9)"); break;
      case "03": body = cloudSvg("translate(0 2)"); break;
      case "04": body = cloudSvg("translate(4 -8) scale(.8)", "ic-cloud dark") + cloudSvg("translate(-2 4)"); break;
      case "09":
      case "10": body = cloudSvg(up) + `<g class="ic-rain"><line x1="24" y1="46" x2="21" y2="55"/>` +
                        `<line x1="34" y1="46" x2="31" y2="55"/><line x1="44" y1="46" x2="41" y2="55"/></g>`; break;
      case "11": body = cloudSvg(up, "ic-cloud dark") + `<path class="ic-bolt" d="M35 38L26 51H32L28 61L41 46H34.5L38 38Z"/>`; break;
      case "13": body = cloudSvg(up) + `<g class="ic-snow">${flakeSvg(22, 51) + flakeSvg(33, 56) + flakeSvg(44, 51)}</g>`; break;
      case "50": body = `<g class="ic-fog"><line x1="12" y1="22" x2="46" y2="22"/><line x1="18" y1="31" x2="52" y2="31"/>` +
                        `<line x1="12" y1="40" x2="46" y2="40"/><line x1="20" y1="49" x2="52" y2="49"/></g>`; break;
      default: return "";
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
  }

  // ------------------------------------------------------------------
  //  Helpers
  // ------------------------------------------------------------------
  function setStatus(id, text, level) {
    const el = $(id);
    el.textContent = text;
    el.className = "status" + (id === "weather-status" ? " right" : "") + (level ? " " + level : "");
  }
  function dropUrlParam(name) {
    const p = new URLSearchParams(location.search);
    p.delete(name);
    const q = p.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // Keep the tablet screen on (Chrome/Android, Safari 16.4+; needs HTTPS)
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ("wakeLock" in navigator && document.visibilityState === "visible")
        wakeLock = await navigator.wakeLock.request("screen");
    } catch (_) { /* not supported – ignore */ }
  }

  // ------------------------------------------------------------------
  //  Night mode (black screen from NIGHT_START to NIGHT_END, Vienna time)
  // ------------------------------------------------------------------
  let nightActive = false;
  let wakeUntil = 0;
  let setupOpen = false;     // an open setup screen delays the periodic reload

  function toMinutes(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  function viennaMinutesNow() {
    const parts = new Intl.DateTimeFormat("de-AT", {
      timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date());
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return get("hour") * 60 + get("minute");
  }

  function inNightWindow() {
    const start = toMinutes(C.NIGHT_START), end = toMinutes(C.NIGHT_END);
    if (start === null || end === null || start === end) return false;
    const now = viennaMinutesNow();
    return start > end ? (now >= start || now < end)   // e.g. 22:00–06:00 (over midnight)
                       : (now >= start && now < end);  // e.g. 01:00–05:00
  }

  function updateNight() {
    const shouldBeDark = inNightWindow() && Date.now() >= wakeUntil;
    if (shouldBeDark === nightActive) return;
    nightActive = shouldBeDark;
    $("night").classList.toggle("on", nightActive);
    if (!nightActive) { loadTransit(); loadWeather(); }   // fresh data right when it lights up
  }

  function wakeForAWhile() {
    if (!inNightWindow()) return;
    wakeUntil = Date.now() + (Number(C.NIGHT_TAP_WAKE_SECONDS) || 60) * 1000;
    updateNight();
  }

  updateNight();                     // before the first data load
  setInterval(updateNight, 5000);

  showTitle();
  tickClock();
  setInterval(tickClock, 1000);

  loadTransit();
  setInterval(loadTransit, C.TRANSIT_REFRESH_SECONDS * 1000);
  setInterval(renderTransit, 5000);   // countdowns tick between fetches

  loadWeather();
  setInterval(loadWeather, C.WEATHER_REFRESH_SECONDS * 1000);
  setInterval(renderForecast, 60 * 1000);   // periods that just ended turn grey

  // Burn-in protection: glide the whole board to a new random offset
  // every few minutes, so no pixel shows the exact same thing forever.
  function shiftBoard() {
    const max = Number(C.BURNIN_SHIFT_PX) || 0;
    const el = document.getElementById("shift");
    if (!el || max <= 0) return;
    const rnd = () => Math.round((Math.random() * 2 - 1) * max);
    el.style.transform = `translate(${rnd()}px, ${rnd()}px)`;
  }
  if ((Number(C.BURNIN_SHIFT_PX) || 0) > 0) {
    shiftBoard();
    setInterval(shiftBoard, (C.BURNIN_SHIFT_MINUTES || 2) * 60 * 1000);
  }

  keepAwake();
  // Typing (setup search, API key) also keeps the screen lit at night
  document.addEventListener("keydown", wakeForAWhile);
  document.addEventListener("input", wakeForAWhile);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { keepAwake(); loadTransit(); loadWeather(); }
  });
  // Tap anywhere → real fullscreen (hides Firefox's address bar and the
  // Android system bars). Browsers only allow this after a tap, not on load.
  document.addEventListener("click", (e) => {
    keepAwake();
    wakeForAWhile();   // at night: show the board for NIGHT_TAP_WAKE_SECONDS (each tap restarts it)
    if (e.target.closest && e.target.closest("#key-form, #setup")) return; // don't interfere with typing
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    }
  });

  // ------------------------------------------------------------------
  //  Setup screen (setup.js, loaded only when needed)
  // ------------------------------------------------------------------
  let setupScript = null;
  function loadSetupScript() {
    if (!setupScript) setupScript = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "setup.js?v=" + Date.now();
      el.onload = () => resolve(window.BoardSetup);
      el.onerror = () => { setupScript = null; reject(new Error("setup.js nicht geladen")); };
      document.body.appendChild(el);
    });
    return setupScript;
  }

  async function openSetup(firstRun) {
    if (setupOpen) return;
    setupOpen = true;
    wakeForAWhile();   // at night: light up for a while; taps and typing keep it lit, then it goes dark
    try {
      const S = await loadSetupScript();
      S.open({
        config: C,
        current: { title: setup.title, stations: setup.stations },
        firstRun,
        canCancel: true,
        fetchJSON,
        monitorUrl,
        badgeClass,
        tidy,
        onSave: (next) => applySetup(next),
        // Closing a first-run setup without changes keeps the defaults (if config.js has any)
        onClose: (saved) => {
          setupOpen = false;
          if (firstRun && !saved && setup.stations.length) applySetup({ title: setup.title, stations: setup.stations });
        }
      });
    } catch (e) {
      console.error(e);
      setupOpen = false;
      setStatus("transit-status", "Einrichtung nicht verfügbar – " + e.message, "err");
    }
  }

  // Press and hold the title for 1 s → setup (a short tap still means fullscreen)
  (() => {
    const head = $("board-title");
    let timer = null;
    const cancel = () => { clearTimeout(timer); timer = null; };
    head.addEventListener("pointerdown", () => {
      cancel();
      timer = setTimeout(() => { timer = null; openSetup(false); }, 1000);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => head.addEventListener(ev, cancel));
    head.addEventListener("contextmenu", (e) => e.preventDefault());
  })();

  if (new URLSearchParams(location.search).has("setup")) {
    dropUrlParam("setup");
    openSetup(false);
  } else if (!setup.saved) {
    openSetup(true);
  }

  // Periodic full reload – but NOT while in fullscreen, because a reload
  // would drop fullscreen again (it can only be re-entered with a tap).
  // Data and code still refresh on their own without a reload.
  if (C.FULL_RELOAD_HOURS > 0) {
    const reloadMs = C.FULL_RELOAD_HOURS * 3600 * 1000;
    const tryReload = () => {
      if (document.fullscreenElement || setupOpen) setTimeout(tryReload, reloadMs);
      else location.reload();
    };
    setTimeout(tryReload, reloadMs);
  }
})();
