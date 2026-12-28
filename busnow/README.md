# BusNow

## Run it on your computer
1. Install Node.js 20.6 or newer.
2. Copy `.env.example` to `.env` and fill it in. No map account or API key is needed.
3. `node --env-file=.env server.js`
4. Open http://localhost:3000 (riders), /driver.html (drivers), /operator.html (staff).

## Map services
- Map: MapLibre GL JS with OpenFreeMap's Liberty style, based on OpenStreetMap data. Riders can switch between flat 2D and tilted 3D views. Liberty renders 3D buildings where building data is available; detail varies by area and zoom.
- OpenFreeMap is free and needs no key, provided as-is with no guarantee. Keep the map credit visible.
- Road-following route lines: OSRM demo server. Light, non-commercial testing only; for launch, add a `path` to each route or host OSRM yourself.

## Go live
- Host it on a service that runs Node with **HTTPS**. Phones only share GPS over HTTPS.
- Run one server instance: live positions and logins are kept in memory.
- Set `SIMULATE=` (empty) and use your own PINs.
- Keep `data/state.json` on storage that survives restarts.

## Real routes and timetables
Edit `data/routes.json`: route name, stops in order with `[longitude, latitude]`, bus numbers, first and last departure, and minutes between buses (`every`).
The route is treated as a loop. Add each bus's PIN to `DRIVER_PINS`. If the route line follows the wrong roads, add a `path` list of coordinates to the route.

## Known limits
- A driver's phone stops sending if the screen locks or the browser is closed. A dedicated GPS tracker avoids this; it would need an adapter for its data format.
- One shared staff password, no individual staff accounts.
- Times are evenly spaced; uneven timetables need a list of departure times.
- Arrival times are estimates and ignore traffic.
- 3D buildings appear only where OpenStreetMap has building data, and when zoomed in. For local South African detail, use verified operator routes and add any trusted municipal or operator map data as an overlay.
