# FishWindow Release-Ready PWA

This version removes the AI coach and focuses on a more reliable, map-first fishing prototype.

## What changed

- AI coach removed.
- Added an interactive Leaflet map similar in feel to Apple/Google-style browsing.
- Map uses OpenStreetMap tiles.
- Water bodies from search/GPS/map loading appear as clickable markers.
- Clicking a water marker selects it and shows:
  - likely fish
  - fishing score
  - access warning
  - regulation links
  - suggested zones/tactics
  - lure/bait suggestions
  - live-weather-adjusted hourly activity
- Added `/api/map-waters` to load water markers around the visible map area.
- Improved OpenStreetMap reliability:
  - tries multiple Overpass servers
  - caches results locally in browser storage
  - keeps cached waters visible if live search fails
  - lower radius defaults and caps
  - clearer timeout/error messages
- Keeps favorites, catch log, export, and safety warnings.

## Deploy

Use Vercel because this app has serverless API routes.

- Framework preset: Vite
- Build command: `npm run build`
- Output directory: `dist`

## Local full-stack testing

```bash
npm install
npm install -g vercel
vercel dev
```

## Map usage

1. Tap **Use my location**.
2. Browse the map.
3. Pan/zoom to an area.
4. Tap **Load waters in map view**.
5. Click a water marker.
6. View fish, bait, tactic, score, access warning, and regulation links.

## Remaining limitations

- Map markers are waterbody centers, not perfect clickable polygons.
- Exact underwater spots are still heuristic until you add real bathymetry/depth/access/structure data.
- OpenStreetMap data does not prove public access or legal fishing rights.
- Public OpenStreetMap tile and Overpass services can throttle heavy usage. For public/commercial use, use a paid tile provider and cached waterbody database.


## Advanced map/data upgrades in this version

This version specifically addresses the previous biggest weaknesses:

- **Waterbody polygon overlays:** `/api/map-waters` now requests OpenStreetMap geometry and the map draws polygons when geometry is available.
- **Access points:** `/api/access-points` finds parking, boat ramps/slipways, trailheads, parks, and fishing-access tags around the visible map.
- **Boat ramps / parking / trails:** shown as orange access dots on the map and in the selected-water detail panel.
- **Stocking/species/regulation resources:** `/api/species-info` returns state/regional fisheries, stocking, and regulation links when available.
- **Depth/structure notes:** users can add personal map spots with depth/structure/bait notes at the map center.
- **Marker clutter handling:** the map clusters markers at lower zoom levels without adding a fragile clustering dependency.
- **Satellite layer:** map layer control now includes a satellite imagery base layer.
- **Local persistence:** cached waters, access points, favorites, catches, and personal map spots are saved in browser storage and included in export.

## Remaining realistic limitations

- Polygon availability depends on OpenStreetMap geometry.
- Public access still must be verified.
- Species/stocking data is state/regional link-based, not a guaranteed water-specific species database.
- Personal depth/structure markers are user-entered; the app does not yet include true bathymetry contour datasets.
- For a public app, use a paid tile provider and build your own cached water/access database.


## Release cleanup in this version

This version is a cleanup pass intended to make the prototype more market-ready:

- Removed heavier default map queries.
- Reduced and capped search radii for better reliability.
- Reduced polygon geometry complexity.
- Added optional auto-load map mode instead of always calling APIs while panning.
- Added local cache compaction to avoid unbounded browser storage growth.
- Added offline notice for cached/private-use mode.
- Added release-readiness/about panel explaining data sources, privacy, and limitations.
- Added better first-selection loading for fisheries resources.
- Added expanded generic fisheries resource fallback.
- Added visible production-style safety/legal warnings.
- Keeps no-AI architecture.

## Still required for a true market launch

- A paid tile provider or commercial map provider.
- A cached backend database for waterbodies/access points.
- Full 50-state fisheries/regulation database.
- Verified access and fishing legality data.
- Real water-specific species and stocking datasets.
- Real bathymetry/contour data or licensed depth layers.
- Terms of service and privacy policy pages.
- Analytics/error monitoring.
- Cloud user accounts if you want sync across devices.
