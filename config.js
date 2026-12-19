// =====================================================================
//  CONFIG – this is the only file you need to edit
// =====================================================================
window.BOARD_CONFIG = {

  // ---------- OpenWeather ----------
  // Leave this EMPTY. Don't commit your key.
  // When you open the page and no key is set, the weather card shows an input field.
  // Enter the key there once; it is saved only in that device's browser.
  // (To change it later, open the page with  ?resetkey  at the end of the URL.)
  OPENWEATHER_API_KEY: "",

  // Full request URL. {KEY} is replaced with the key above.
  // Vienna coordinates, metric units, German descriptions.
  OPENWEATHER_URL:
    "https://api.openweathermap.org/data/2.5/weather?lat=48.2082&lon=16.3738&units=metric&lang=de&appid={KEY}",

  WEATHER_REFRESH_SECONDS: 600,   // every 10 min (free tier is plenty)

  // Forecast row under the weather card: today's periods as [from, to] hours
  // (Vienna time, 24 = midnight). Each shows the average temperature and the
  // most notable weather (thunder > snow > rain > fog > clouds > sun).
  // Periods that are over are shown greyed out. [] = no forecast row.
  FORECAST_PERIODS: [[6, 12], [12, 18], [18, 24]],

  // 5-day / 3-hour forecast (free tier, same key). Fetched with the current weather.
  OPENWEATHER_FORECAST_URL:
    "https://api.openweathermap.org/data/2.5/forecast?lat=48.2082&lon=16.3738&units=metric&lang=de&appid={KEY}",

  // ---------- Wiener Linien ----------
  // Stations are chosen on each device (setup screen, saved in that browser).
  // Open the setup screen: add ?setup to the URL, or press and hold the
  // board title for one second.
  // Optional default stations for devices that haven't chosen yet. Leave it
  // empty to keep your own stations private (this file is public).
  //   diva: station number from stations.json / Wiener Linien open data
  //   name: shown on the board
  //   hide: lines ("N25") or single directions ("1:R", WL direction H/R) to hide
  // Example: { diva: "60200657", name: "Karlsplatz", hide: ["N49"] }
  STATIONS: [],

  // Board title. "" = station name(s).
  BOARD_TITLE: "",

  // Realtime monitor URL. {STATIONS} becomes diva=…&diva=… (one request for all stations).
  WIENERLINIEN_URL: "https://www.wienerlinien.at/ogd_realtime/monitor?{STATIONS}",

  // Most stations one board can show (more rows than fit on screen are cut off).
  MAX_STATIONS: 4,

  // On a device that has never been set up, the setup screen opens first.
  // Only with default STATIONS: without any touch it closes after this many
  // seconds and keeps the defaults. 0 = stay open. Without defaults the setup
  // stays open until a station is chosen.
  SETUP_AUTO_CLOSE_SECONDS: 120,

  // More rows than fit on the screen: the rows get smaller until all fit,
  // but the text never gets smaller than this (CSS px). Beyond that, the last
  // rows are cut off. Galaxy S10 landscape: 9 rows at full size, 12 rows at 12 px,
  // 15 rows at 10 px (hard to read from a distance). 0 = never shrink.
  MIN_ROW_FONT_PX: 12,

  // How many upcoming departures per line/direction
  DEPARTURES_PER_ROW: 3,

  TRANSIT_REFRESH_SECONDS: 30,    // Wiener Linien asks for ≥15 s

  // Wiener Linien blocks direct browser requests (CORS), so requests go
  // through your own Cloudflare Worker (see worker/worker.js + README).
  // Replace YOUR-WORKER-NAME.YOUR-SUBDOMAIN with your worker's address.
  // {URL} = the url-encoded Wiener Linien URL.
  CORS_PROXIES: [
    "https://wl-proxy.technik-cloudflare-503.workers.dev/?url={URL}"
  ],

  // Night mode: screen goes fully black in this window (Vienna time).
  // On AMOLED (Galaxy S10) black pixels are off → like a switched-off screen.
  // A tap shows the board for NIGHT_TAP_WAKE_SECONDS. No data is fetched at night.
  // Set NIGHT_START to "" to disable night mode.
  NIGHT_START: "22:00",
  NIGHT_END: "06:00",
  NIGHT_TAP_WAKE_SECONDS: 60,

  // Extra margin for curved screen edges (Galaxy S10 in landscape: the
  // curve is at the top and bottom). Android: 32 px ≈ 0.5 cm.
  EDGE_TOP_PX: 32,
  EDGE_BOTTOM_PX: 0,

  // Burn-in protection (OLED screens): move the whole board by a few
  // pixels every few minutes. Set BURNIN_SHIFT_PX to 0 to switch it off.
  BURNIN_SHIFT_PX: 8,
  BURNIN_SHIFT_MINUTES: 2,

  // Reload the entire page every N hours (keeps a 24/7 tablet fresh)
  FULL_RELOAD_HOURS: 6
};
