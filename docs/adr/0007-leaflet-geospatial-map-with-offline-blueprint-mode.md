# ADR-0007: SSR-Safe Leaflet Geospatial Map with Offline Blueprint Mode

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Operators and agronomists need a spatial view (`/map`) showing field zones, water supply piping between cistern and irrigation manifolds, live device telemetry/status, and quick actuator controls. Key constraints for the mapping layer:

1. No paid third-party map API keys (such as Mapbox or Google Maps) should be required to boot the stack.
2. Demonstrations may happen offline or behind strict corporate proxies where public tile servers are unreachable.
3. Next.js 15 App Router server-renders routes by default, while `leaflet` depends directly on browser globals (`window`, `document`).

## Decision

Implement `/map` using `leaflet` + `react-leaflet` v5 (`frontend/src/components/map/FarmMapCanvas.tsx`) with three specific safeguards:

1. **Client-only dynamic import:** Load `FarmMapCanvas` inside `FarmMapView.tsx` with `next/dynamic(..., { ssr: false })` so Leaflet never executes during SSR or static pre-rendering.
2. **Pure vector SVG overlays:** Render zones (`Polygon`), the cistern-to-manifold water line (`Polyline` color-coded by `flow_l_min`: idle gray, active cyan, leak alert rose), and devices (`CircleMarker` color-coded by status) instead of default Leaflet PNG marker icons, avoiding Next.js asset-path 404s.
3. **Pergamino farmland coordinates & 3-layer toggle:** Anchor the simulated farm to real agricultural parcels near Pergamino, Buenos Aires (`[-33.8900, -60.5705]`), and offer three user-selectable base layers:
   - **Satellite** (`Esri World_Imagery`)
   - **OpenStreetMap** (`tile.openstreetmap.org`)
   - **Offline Blueprint** (local CSS dark grid canvas `agripulse-blueprint-grid` making zero external network requests)
4. **Portal stacking for overlays:** Render `SimulatorDrawer` (`frontend/src/components/simulator/SimulatorDrawer.tsx`) via React `createPortal(..., document.body)` with `z-[999]`/`z-[1000]` so it renders above both the sticky `backdrop-blur` header and Leaflet's internal `z-400` pane stack.

## Alternatives Considered

1. **Mapbox GL JS / Google Maps Platform:** Rich imagery, but requires API keys, billing setup, and fails cleanly offline without custom vector tiles.
2. **Custom non-geospatial schematic SVG diagram only:** Works offline, but loses real agricultural context (`Satellite` / `OSM` views) and geographic coordinate alignment.

## Consequences

### Positive

- Zero external API keys or credentials required (`docker compose up` works out of the box).
- Full map usability even in air-gapped or offline environments via `Offline Blueprint` mode.
- Resilient to Next.js App Router SSR errors and CSS `z-index` / stacking-context collisions with the Simulator Drawer.

### Negative & Trade-offs

- External `Satellite` and `OpenStreetMap` tile layers remain dependent on public tile-server availability and fair-use policies when selected by the user.
- Because `CircleMarker` geometry is vector-based, rich multi-element icons are intentionally traded for crisp status color rings and popups.

## References

- [frontend/src/app/map/page.tsx](../../frontend/src/app/map/page.tsx)
- [frontend/src/components/map/FarmMapView.tsx](../../frontend/src/components/map/FarmMapView.tsx)
- [frontend/src/components/map/FarmMapCanvas.tsx](../../frontend/src/components/map/FarmMapCanvas.tsx)
- [frontend/src/components/simulator/SimulatorDrawer.tsx](../../frontend/src/components/simulator/SimulatorDrawer.tsx)
- [simulator/sim/physics.py](../../simulator/sim/physics.py)
