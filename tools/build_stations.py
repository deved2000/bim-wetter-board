#!/usr/bin/env python3
"""Build stations.json (station list for the setup screen) from Wiener Linien open data.

Run from the repo root whenever stations or lines change (rarely):
    python3 tools/build_stations.py

Downloads four CSV files (Wiener Linien OGD, CC BY 4.0), no dependencies needed.
Output: stations.json = {"generated", "source", "types": {line: type},
                         "dirs": {line: [terminus H, terminus R]},
                         "stations": [[diva, name, lat, lon, [lines]], ...]}
Only stations that at least one line serves are kept.

The line lists are only a hint (shown in search results and as a starting point for the
line chips). The route file also contains detours and depot runs, so a line counts for a
station only if the station is on at least MIN_SHARE of the line's route variants, measured
against the line's most-served stop. The setup screen adds the lines from live data.

"dirs" names each line's two directions (route file Direction 1 = H, 2 = R in the realtime
API) by the terminus most of its route variants end at. Also only a fallback: the setup
screen prefers the destinations from live data.
"""
import csv, io, json, sys, urllib.request
from datetime import date

MIN_SHARE = 0.15
BASE = "https://www.wienerlinien.at/ogd_realtime/doku/ogd/wienerlinien-ogd-{}.csv"


def load(name):
    req = urllib.request.Request(BASE.format(name), headers={"User-Agent": "abfahrtstafel-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        text = r.read().decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def main():
    lines = {r["LineID"]: r for r in load("linien")}
    stops = load("haltepunkte")
    stop_to_diva = {r["StopID"]: r["DIVA"] for r in stops}
    stop_name = {r["StopID"]: r["StopText"].strip() for r in stops}
    route = load("fahrwegverlaeufe")

    patterns = {}  # (diva, LineID) -> set of PatternIDs that stop there
    for r in route:
        diva = stop_to_diva.get(r["StopID"])
        if diva and r["LineID"] in lines:
            patterns.setdefault((diva, r["LineID"]), set()).add(r["PatternID"])

    # Direction names: the most common last stop over all route variants of a direction
    last = {}  # (LineID, PatternID, Direction) -> (seq, StopID)
    for r in route:
        k = (r["LineID"], r["PatternID"], r["Direction"])
        seq = int(r["StopSeqCount"])
        if k not in last or seq > last[k][0]:
            last[k] = (seq, r["StopID"])
    ends = {}  # (LineID, Direction) -> {name: count}
    for (line, _, direction), (_, stop) in last.items():
        name = stop_name.get(stop)
        if name and line in lines:
            c = ends.setdefault((line, direction), {})
            c[name] = c.get(name, 0) + 1
    dirs = {}
    for line_id, l in lines.items():
        pair = [max(ends[(line_id, d)].items(), key=lambda x: x[1])[0] if (line_id, d) in ends else ""
                for d in ("1", "2")]
        if any(pair):
            dirs[l["LineText"]] = pair
    most = {}  # LineID -> pattern count of its most-served station
    for (diva, line), p in patterns.items():
        most[line] = max(most.get(line, 0), len(p))
    served = {}  # diva -> set of LineIDs
    for (diva, line), p in patterns.items():
        if len(p) >= MIN_SHARE * most[line]:
            served.setdefault(diva, set()).add(line)

    def sort_key(line_id):
        l = lines[line_id]
        try:
            return (int(l["SortingHelp"]), l["LineText"])
        except ValueError:
            return (10**9, l["LineText"])

    stations = []
    for r in load("haltestellen"):
        ids = served.get(r["DIVA"])
        if not ids or not r["Latitude"] or not r["Longitude"]:
            continue
        names = []
        for i in sorted(ids, key=sort_key):
            t = lines[i]["LineText"]
            if t not in names:
                names.append(t)
        stations.append([int(r["DIVA"]), r["PlatformText"].strip(),
                         round(float(r["Latitude"]), 5), round(float(r["Longitude"]), 5), names])
    stations.sort(key=lambda s: s[1].lower())

    out = {
        "generated": date.today().isoformat(),
        "source": "Wiener Linien Open Data (CC BY 4.0)",
        "types": {l["LineText"]: l["MeansOfTransport"] for l in lines.values()},
        "dirs": dirs,
        "stations": stations,
    }
    with open("stations.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"stations.json: {len(stations)} stations, {len(lines)} lines", file=sys.stderr)


if __name__ == "__main__":
    main()
