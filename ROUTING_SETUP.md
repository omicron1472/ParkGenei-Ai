# Routing Stack Setup Guide

This guide explains how to download an OSM map extract and run the routing stack
(OSRM + GraphHopper) locally using Docker.

---

## 1. Prerequisites

- Docker Desktop (or Docker Engine + Compose v2)
- At least **8 GB RAM** available (GraphHopper imports are memory-intensive)
- At least **5 GB free disk** for the India extract and derived files

---

## 2. Download the OSM Extract

Downloads are available from [Geofabrik](https://download.geofabrik.de).
India extract (~700 MB):

```bash
mkdir -p osrm-data graphhopper-data

# India (covers the entire country)
wget -O osrm-data/india-latest.osm.pbf \
  https://download.geofabrik.de/asia/india-latest.osm.pbf

# Copy the same file for GraphHopper
cp osrm-data/india-latest.osm.pbf graphhopper-data/india-latest.osm.pbf
```

**Other regions:**

| Region | URL suffix |
|---|---|
| Germany | `europe/germany-latest.osm.pbf` |
| UK | `europe/great-britain-latest.osm.pbf` |
| USA | `north-america/us-latest.osm.pbf` |
| Maharashtra | `asia/india/maharashtra-latest.osm.pbf` |

For a smaller test extract, use a specific state (e.g. Maharashtra ~70 MB).

---

## 3. Pre-process OSRM

OSRM requires a one-time extraction and graph build **before** running the server.
Use the `osrm-backend` Docker image for this:

```bash
# Step 1: Extract (uses car.lua profile by default)
docker run --rm -v "$(pwd)/osrm-data:/data" \
  ghcr.io/project-osrm/osrm-backend:v5.27.1 \
  osrm-extract -p /opt/car.lua /data/india-latest.osm.pbf

# Step 2: Partition (MLD algorithm — better for large datasets)
docker run --rm -v "$(pwd)/osrm-data:/data" \
  ghcr.io/project-osrm/osrm-backend:v5.27.1 \
  osrm-partition /data/india-latest.osrm

# Step 3: Customize
docker run --rm -v "$(pwd)/osrm-data:/data" \
  ghcr.io/project-osrm/osrm-backend:v5.27.1 \
  osrm-customize /data/india-latest.osrm
```

> ⚠️ These steps can take 10–30 minutes for the full India extract.
> For local development, use a smaller state extract (e.g. Maharashtra).

**Other profiles:**
- `/opt/bike.lua` — cycling
- `/opt/foot.lua` — walking

OSRM supports only one profile per server instance. Run separate containers for different profiles if needed.

---

## 4. Start the Services

```bash
# Default region (india-latest)
docker compose -f docker-compose.routing.yml up -d

# Custom region
OSRM_REGION=maharashtra-latest GH_REGION=maharashtra-latest \
  docker compose -f docker-compose.routing.yml up -d
```

Services will be available at:
- **OSRM**: `http://localhost:5001`
- **GraphHopper**: `http://localhost:8989`

> GraphHopper imports the PBF on first run — expect 5–15 minutes before the UI/API is ready.
> Watch progress: `docker logs -f smart_parking_graphhopper`

---

## 5. Update `.env`

```
GRAPHHOPPER_URL=http://localhost:8989
GRAPHHOPPER_API_KEY=
OSRM_URL=http://localhost:5001
ROUTING_TIMEOUT_MS=8000
ROUTE_CACHE_TTL_SEC=300
TRAFFIC_MODEL_ENABLED=true
```

---

## 6. Verify the Services

```bash
# OSRM health
curl http://localhost:5001/health

# OSRM route test (Delhi → Gurgaon, car)
curl "http://localhost:5001/route/v1/driving/77.209,28.6139;77.026,28.4595?overview=false"

# GraphHopper health
curl http://localhost:8989/health

# Backend /api/maps/health
curl http://localhost:5000/api/maps/health
```

---

## 7. Troubleshooting

| Problem | Likely Cause | Fix |
|---|---|---|
| `OSRM error: NoRoute` | OSRM graph covers wrong region | Check PBF extract matches your lot coordinates |
| GraphHopper OOM | Not enough RAM | Increase Docker memory limit or use a smaller extract |
| `CORS error` on /api/maps/* | Frontend origin not in allow list | Already configured in server.js; check `CORS_ORIGIN` |
| `ERR_NETWORK` from frontend | Backend not running | `npm run dev` in backend folder |
| `Invalid profile` error | Wrong vehicle type passed | Use `'car'`, `'bike'`, or `'foot'` (not `'driving'`) |
| Route differs from expected | Wrong coordinate order | Always `[lng, lat]` for GeoJSON, `[lat, lng]` for Leaflet |
| OSRM `/table` returns `null` cells | Waypoint unreachable in graph | Use a smaller OSRM `--max-table-size` or check extract bounds |

---

## 8. Privacy Note

The backend **does not persist** the user's live GPS coordinates.
The `/api/maps/route` and `/api/maps/eta` endpoints use coordinates only
within the request lifecycle — they are never stored in MongoDB.
Turn-by-turn navigation state lives entirely in the React component and is
discarded when the user leaves the NavigationView.

---

## 9. Production Recommendations

| Concern | Recommendation |
|---|---|
| Tile server | Use a self-hosted [tile server](https://switch2osm.org/) or a commercial provider (Stadia, Maptiler) instead of relying on the OSM tile CDN. Set `REACT_APP_TILE_URL` accordingly. |
| OSRM region | Use a state-level extract (not the full country) to reduce memory and startup time. |
| GraphHopper | For production, GraphHopper Cloud (paid) avoids the need to manage the self-hosted import pipeline. Set `GRAPHHOPPER_API_KEY`. |
| Cache | Replace the in-memory LRU with Redis for multi-worker deployments (`routingService.js` uses a get/set interface that's easy to swap). |
| Rate limiting | Tighten `routingLimiter` in `mapRoutes.js` based on expected traffic (current: 60 req/min per IP). |
