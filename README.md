# Abfahrtstafel Wien

A departure board for your front door: the next trams, buses and U-Bahn trains at the stations near your home,
plus the current Vienna weather, a forecast for today (6–12, 12–18, 18–24) and a clock. It runs in the browser of an old phone or tablet on the wall.

Unofficial project, not affiliated with Wiener Linien. Data: Wiener Linien (CC BY 4.0), OpenWeather.

**Open the board:** https://deved2000.github.io/bim-wetter-board/

## TL;DR

1. **Phone:** an old Android phone with an OLED screen, on the charger 24/7 with a charging limit (~80 %)
   and "Stay awake" turned on in the developer options.
2. **Weather key:** create a free account at [OpenWeather](https://home.openweathermap.org/users/sign_up) and copy
   your API key (it works after up to 2 hours).
3. **Open the board** on the phone, **pick your stations** (search or "In der Nähe"), choose the lines and
   directions you want, tap **Speichern**, then paste the weather key into the weather card.
4. **Add it to the home screen**, turn the phone sideways and **tap once** for full screen.

Departures update every 30 s, the weather every 10 min. From 22:00 to 06:00 the screen is black; a tap wakes it
for 60 s. To change stations later, **hold the title for 1 second**.

---

# Setup for everyone

You don't need any technical knowledge for this part. Plan about 15 minutes, plus up to 2 hours of waiting
for the weather key to become active.

## 1. Get a free weather key (OpenWeather)

The weather card needs a free "API key" from OpenWeather, a kind of password that lets the board fetch the weather.

1. Create a free account at https://home.openweathermap.org/users/sign_up.
2. Confirm your email address. Click the link in the email from OpenWeather (if it doesn't arrive, check your
   spam folder).
3. Log in and open https://home.openweathermap.org/api_keys (tab **"API keys"**). A key was already created for
   you: a long combination of letters and numbers. Copy it.
4. **Wait.** A new key only works after **up to 2 hours**. Before that the board says the key is invalid. Just
   enter it again later.

The free plan is plenty: the board asks for the weather and the forecast every 10 minutes, about 200 times a day, and the free plan
allows 1,000,000 requests a month.

When you open the board, the weather card shows an input field: paste the key there and tap **Speichern**.
The key is stored only on this device. To enter a new key, open the board's address with `?resetkey` at the end.

## 2. Choose your stations

The first time you open the board, the **Stationen** screen appears:

1. **Find your station:** type its name in the search field (e.g. "Karlsplatz"; umlauts and "Str."/"Straße"
   don't matter), or tap **In der Nähe** to list the stations closest to you (your phone will ask for your
   location).
2. **Tap a station** to add it. You can choose up to **4 stations**.
3. **Choose lines and directions:** each station shows its lines, one row per line:
   - tap the **line badge** (e.g. **5**) to hide or show the whole line,
   - tap a **direction** (e.g. "→ Praterstern") to hide only that direction. For example: tram 5 only towards
     Westbahnhof.

   Night lines (N…) start hidden. Pale lines aren't running right now; their directions come from the timetable.
4. Optional: enter a **title** for the board. By default it shows the station names.
5. Tap **Speichern**.

**Change the stations later:** press and hold the board's title (top left) for **1 second**, or open the board's
address with `?setup` at the end.

Your stations are stored only on this phone, nowhere else.

**How many lines fit?** On a phone in landscape, 9 rows fit at normal size. With more, the rows get smaller so
that everything fits, up to 12 rows. More than that are cut off at the bottom, so hide what you don't need.
The setup screen tells you when that happens.

## 3. Choose the right phone

Any phone or tablet with a current browser works. An old phone that has been lying in a drawer is ideal.
For a board that runs **24/7 on the charger**, check these three things:

| What | Why | How to check |
|---|---|---|
| **OLED/AMOLED screen** | Black pixels are completely off. At night the board is black, so the screen uses almost no power and doesn't glow in the dark hallway. | Search for the model name + "AMOLED" or "OLED". Most mid-range and flagship phones since ~2016 have one. |
| **Charging limit (e.g. 80 %)** | A battery that sits at 100 % all the time wears out and can swell. A charging limit keeps it at about 80 %. | Look in the battery settings. Examples: Samsung "Protect battery", Google Pixel "Charging optimization", Sony "Battery Care", LineageOS "Charging control". The names differ by brand; search for your model + "charging limit 80". |
| **"Stay awake" while charging** | Keeps the screen on while it's plugged in. | Every Android phone has it, see below. |

**Turn on "Stay awake" (Android):**
1. Settings → **About phone** → tap **Build number** 7 times until it says you're now a developer.
2. Settings → System → **Developer options** (on some phones directly in Settings) → turn on **Stay awake**
   ("Screen will never sleep while charging").

**Install the board like an app:**
1. Open the board in **Firefox** or **Chrome** → menu (⋮) → **Add to Home screen** / **Install**.
2. Start it from the new home-screen icon and turn the phone sideways (landscape).
3. **Tap the screen once:** the board switches to full screen and hides the browser bars.
   After a restart of the phone or the app, tap once again.

On an iPhone/iPad: Safari → Share → **Add to Home Screen**. Set Settings → Display & Brightness → Auto-Lock to
"Never".

The board also protects the screen from **burn-in**: every 2 minutes everything moves by a few pixels, which you
won't notice.

## 4. Day, night and updates

| When | What happens |
|---|---|
| **06:00–22:00** | The board is on. |
| **22:00–06:00** | **Night mode:** the screen is completely black. The board loads no data at night. |
| **Tap at night** | The board wakes up for **60 seconds** with fresh data. Every further tap restarts the 60 seconds. |

How often the board updates:

| What | How often |
|---|---|
| Departures | every **30 seconds** (in between, the minutes count down on their own) |
| Weather + forecast | every **10 minutes** |
| Whole page | reloads itself every **6 hours** (not while in full screen, so it doesn't drop out of it) |

The small text at the top right of the departures shows **"Live · time of the last update"**. If it says
**"Daten veraltet"** or shows a red **"Keine Verbindung"**, the board couldn't load new departures: check the
Wi-Fi. The minutes on screen are then only estimates.

---

# Technical setup and configuration

Plain HTML/CSS/JS, no build step, no dependencies – runs on GitHub Pages. Everything below is for people who
run their own copy or change the code.

## Files
| File | What |
|---|---|
| `config.js` | **All settings: default stations, URLs, refresh rates, night mode, …** |
| `index.html` | Layout; loads `style.css`, `config.js` and `app.js` fresh on every load (cache busting) |
| `style.css` | Look (auto dark mode, portrait/landscape, setup screen) |
| `app.js` | Fetching + rendering logic |
| `setup.js` | Setup screen (loaded only when it opens) |
| `stations.json` | Station list for the setup screen, built by `tools/build_stations.py` |
| `sw.js` | Minimal service worker, only so the page can be installed. It caches nothing. |
| `worker/` | Cloudflare Worker that forwards requests to Wiener Linien (CORS proxy) |

## Your own copy
1. Fork or copy this repo. GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`** → Save.
   After about a minute it's live at `https://<you>.github.io/<repo>/`.
2. **Proxy for Wiener Linien (free):** Wiener Linien doesn't allow requests from other websites, so the page goes
   through a small Cloudflare Worker. Deploy `worker/worker.js` (dash.cloudflare.com → Workers & Pages → Create →
   Hello World → Edit code → paste → Deploy, or `cd worker && wrangler deploy` with Node ≥ 20),
   then put its `https://….workers.dev` address into `CORS_PROXIES` in `config.js`.
   The worker only forwards requests to `www.wienerlinien.at/ogd_realtime/…`, so it can't be misused as an open proxy.
3. **Never put the OpenWeather key in the code.** Everything in this repo is public. The page asks for the key on
   each device and stores it there.

## Configuration (`config.js`)

| Setting | Default | What it does |
|---|---|---|
| `STATIONS` | `[]` (none) | Optional default stations until a device saves its own choice. `diva` = station number, `hide` = lines (`"N25"`) or single directions (`"1:R"`, WL direction H/R) to hide. Keep it empty if you don't want your stations in this public file |
| `BOARD_TITLE` | `""` | Board title; empty = station names |
| `MAX_STATIONS` | `4` | Most stations per board |
| `SETUP_AUTO_CLOSE_SECONDS` | `120` | Only with default `STATIONS`: the first-run setup closes itself after this time and keeps the defaults (`0` = stays open). Without defaults it stays open until a station is chosen |
| `MIN_ROW_FONT_PX` | `12` | Rows shrink to fit down to this text size; beyond it, rows are cut off (`0` = never shrink) |
| `DEPARTURES_PER_ROW` | `3` | Departures shown per line and direction |
| `TRANSIT_REFRESH_SECONDS` | `30` | Departure updates (Wiener Linien asks for at least 15 s) |
| `WEATHER_REFRESH_SECONDS` | `600` | Weather updates |
| `OPENWEATHER_URL` | Vienna, metric, German | Weather request; `{KEY}` is replaced with the key |
| `FORECAST_PERIODS` | `[[6,12],[12,18],[18,24]]` | Today's forecast periods in hours: average temperature + most notable weather; past periods are greyed out (`[]` = no forecast row) |
| `OPENWEATHER_FORECAST_URL` | Vienna, metric, German | Forecast request (5-day / 3-hour, free plan) |
| `CORS_PROXIES` | owner's worker | Proxy address(es); `{URL}` = encoded Wiener Linien URL |
| `NIGHT_START` / `NIGHT_END` | `22:00` / `06:00` | Night mode window, Vienna time (`NIGHT_START: ""` = off) |
| `NIGHT_TAP_WAKE_SECONDS` | `60` | How long a tap wakes the board at night |
| `EDGE_TOP_PX` / `EDGE_BOTTOM_PX` | `32` / `0` | Extra margin for curved screen edges |
| `BURNIN_SHIFT_PX` / `BURNIN_SHIFT_MINUTES` | `8` / `2` | Burn-in protection (`0` px = off) |
| `FULL_RELOAD_HOURS` | `6` | Periodic page reload (`0` = off) |

URL options: `?setup` opens the setup screen, `?resetkey` deletes the stored OpenWeather key.
Each device stores its choice in `localStorage` (`board_setup`, `owm_api_key`).

## Station list
`stations.json` comes from the Wiener Linien open data CSV files. Rebuild it when stations or lines change
(rarely) and commit the result:
```bash
python3 tools/build_stations.py
```
The line lists and direction names in it are only hints: the route data also contains detours. The setup screen
uses live data first and falls back to these.

## Test locally
Run `python3 -m http.server 8000` in this folder, then open http://localhost:8000.
"In der Nähe" (location) only works on `https` or `localhost`.

## Technical notes
- **One request per refresh**, however many stations: `monitor?diva=…&diva=…`. If two chosen stations have the
  same line and direction, it's shown once, from the station listed first.
- **Proxy limits:** a free Cloudflare account allows 100,000 Worker requests per day. One board uses about
  1,900 per day (none during night mode), so a shared worker is fine for a few dozen boards.
  Above the limit, requests fail until the counter resets at 00:00 UTC; the free plan never bills.
- **CORS:** public proxies such as corsproxy.io only work for development on localhost – don't use them.
- **Full screen:** some browsers (e.g. Firefox for Android) still show their bars for installed web apps, so a tap
  requests full screen. Browsers only allow that after a tap, which is why a reload ends it.
