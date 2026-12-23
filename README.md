<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/logo/final/pantau-lockup-reversed.svg" />
    <img src="design/logo/final/pantau-lockup.svg" alt="Pantau" width="320" />
  </picture>
</p>

# Pantau

A live map of Indonesia built only from free public data. Flights, ships, satellites, earthquakes, volcano alert levels, fire hotspots, karhutla (forest and land fire) hotspots by village, citizen flood reports, rain radar, local weather and public road cameras, all on one map.

**Live:** https://marvelcollin.com/pantau/

![Pantau overview with flights, earthquakes and volcano alert levels](docs/screenshots/overview.png)

## What you can see

| Layer | Source | Detail panel |
|---|---|---|
| Flights | adsb.lol, adsb.fi | Airline, planned route with progress and arrival estimate, altitude, speed, trail, aircraft photo, follow or ride along in 3D |
| Ships | Open Waters AIS | Vessel type, speed, course, destination, trail. Heard around Surabaya, Batam and Singapore only |
| Satellites | CelesTrak | Height, speed, orbit time, height range, inclination, past and future ground track |
| Earthquakes | BMKG, USGS | Magnitude, depth, felt reports, tsunami note, other quakes nearby |
| Volcanoes | MAGMA ESDM | Alert level, the mountain in 3D, latest observation report, seismic counts, photo, advice |
| Fire hotspots | NASA FIRMS | Fire power, confidence, hotspots within 10 km, nearest city, the plant when the heat comes from a smelter |
| Karhutla | SiPongi+ Kemenhut | Village, district, regency and province, confidence, satellite, hotspot count for the regency |
| Smoke drift | SiPongi+, Open-Meteo, CAMS | Where smoke from each large fire area heads over 24 hours, distance to the nearest town, PM2.5 haze you can play through time |
| Fire crews | SiPongi+ Kemenhut | Manggala Agni field posts, firefighting reports with area put out, ground check findings, field notes |
| Citizen reports | PetaBencana | Report text, photo, flood depth |
| Air quality | SiPongi+ AQMS | Hourly ISPU per station with category, health advice and nearest other stations |
| Rain radar and weather | RainViewer, Open-Meteo | Radar loop, current weather, air quality and the next 12 hours for any point you tap, plus the nearest hotspot and passing smoke in the Fire view |
| Cameras | Jogja City, Bina Marga, LTA Singapore | 152 live city cameras in Yogyakarta, national road streams and Singapore snapshots, nearby cameras |

Every view has its own link, so the layers you turned on, the map position and the selected item can be shared.

## How it works

* The map fills the screen. Everything else is one panel: a sheet with three heights on a phone, a floating side panel on a laptop.
* **In Indonesia now** ranks the news: tsunami warnings, eruptions, strong or felt earthquakes, bad air, large fires, floods and aircraft emergencies. The rules are in `web/src/now/stories.ts`.
* Urgent warnings (a possible tsunami, a strong or damaging quake, a volcano at level 4, an aircraft emergency) show on top of every page and in the tab title until you have seen them.
* Choosing something never hides it. One camera (`web/src/map/camera.ts`) knows which part of the map is free and keeps the item inside it.
* Search takes places, flights, airports, volcanoes, cameras, landmarks, routes such as "jakarta ke bali" and everyday Indonesian words such as gempa or banjir, with typos.
* Radar and smoke share one time player.
* Volcanoes rise in real 3D relief with a slow circling camera. Planes can be followed, or ridden along with as 3D models at their true height.
* An airport opens a live arrivals and departures list, next landing first.
* Every place, item and camera angle lives in the address, so Back works and links can be shared.

| Flight with route | Volcano report |
|---|---|
| ![Flight detail showing the route from Jakarta to Bali and an aircraft photo](docs/screenshots/flight.png) | ![Semeru in 3D with the official advice from MAGMA](docs/screenshots/volcano.png) |

| Satellites | Fires, reports and radar in dark mode |
|---|---|
| ![ISS with its past and future ground track](docs/screenshots/satellites.png) | ![Fire hotspots, flood reports and rain radar on the dark theme](docs/screenshots/hazards-dark.png) |

<p align="center"><img src="docs/screenshots/mobile.png" alt="Pantau on a phone riding along with a plane" width="300" /></p>

Notes on every data source, with limits and quirks, are in [research.md](research.md).

## Stack

```
web/      React 19, TypeScript, Vite, MapLibre GL, TanStack Query
server/   Hono API that proxies, trims and caches upstream sources
api/      Vercel function entry that loads the built server
design/   Logo sources
```

The painted relief for zoom 0 to 6 is baked from Terrain Tiles by `design/relief/bake.py` into `web/public/relief`, one set for day and one for night. OpenFreeMap vector tiles add roads and names from zoom 5, and Mapterhorn heights add shading and 3D ground from zoom 6.

## Run it locally

Needs Node 22.

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173/pantau/. The API runs on http://localhost:8787 and Vite forwards `/pantau/api` to it.

No layer needs a key. Ships come from [Open Waters AIS](https://openwaters.io/ais/), a volunteer network that today hears ships around Surabaya, Batam and Singapore. A free token in `OPEN_WATERS_TOKEN` raises its request limit, which helps when your server shares its address with others.

## Deploying

The project runs on the free Vercel Hobby plan.

* Work happens on the `dev` branch. Pushes to `dev` never deploy.
* Merging `dev` into `main` deploys production once.
* Pushes that only change Markdown files skip the build.
* `marvelcollin.com/pantau` is served by a rewrite in the main site's project that points to this project.

To deploy your own copy, import the repo in Vercel, keep the framework set to "Other" (`vercel.json` sets the rest). Then open `/pantau/` on your deployment.

## Caching and free tier use

There are four layers of cache.

1. Vercel CDN, through `s-maxage`, `stale-while-revalidate` and `stale-if-error` on every API response.
2. Function memory, which serves stale data while it refreshes, merges identical requests and keeps the last good copy when a source is down.
3. The browser HTTP cache and ETags.
4. IndexedDB for slow changing data, so returning visitors see the map at once.

| Endpoint | Fresh for | Browser polls every |
|---|---|---|
| `/api/flights/overview` | 30 s | 45 s, or 20 s while a region is missing |
| `/api/flights?lat&lon` | 12 s | 20 s, from zoom 6 |
| `/api/quakes` | 60 s | 60 s |
| `/api/ships` | 2 min | 2 min |
| `/api/reports`, `/api/cameras` | 4 to 5 min | 5 min |
| `/api/karhutla`, `/api/air` | 15 min | 15 min |
| `/api/volcanoes` | 30 min | 15 min |
| `/api/karhutla/smoke` | 90 min | 60 min |
| `/api/karhutla/crews`, `/api/fires` | 30 min | 30 min |
| `/api/volcanoes/report` | 30 min | when opened |
| `/api/satellites` | 6 h | 6 h |
| `/api/health` | never cached, it gives the exact time so planes and satellites are drawn where they are now | 10 min |

A layer only polls while it is switched on and the tab is visible. Radar and weather are fetched straight from their public APIs in the browser, so they cost nothing on Vercel. Video never passes through the server.

## Commands

```bash
npm run dev         start web and API
npm run build       build both
npm run typecheck   type check both
```

## Credits

Data from BMKG, MAGMA ESDM, NASA FIRMS, PetaBencana, adsb.lol, adsb.fi, adsbdb, Planespotters, Open Waters AIS, CelesTrak, RainViewer, Open-Meteo, BigDataCloud, Bina Marga, LTA Singapore, OpenFreeMap, OpenStreetMap contributors, Terrain Tiles by Mapzen and AWS, Mapterhorn and Natural Earth. The letters on the map are Noto Sans, under the SIL Open Font License. Data can be late or wrong. Ship data contains information from the Open Waters AIS volunteer database, available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). For emergencies follow BMKG, BNPB and local authorities.
