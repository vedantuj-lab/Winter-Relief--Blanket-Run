import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  ArrowLeft,
  Building2,
  Compass,
  Filter,
  List,
  LocateFixed,
  Map as MapIcon,
  Maximize2,
  Minus,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import { StatusTag, WinterReliefMark } from '../components/ui/BrandVisuals';
import type { OperationalLocation } from '../types/domain';

if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

const KIND_COLOR_MAP: Record<string, { hex: string; short: string; label: string }> = {
  SHELTER: { hex: '#187B62', short: 'S', label: 'Verified Shelter' },
  COLLECTION_CENTRE: { hex: '#C49A38', short: 'C', label: 'Collection Centre' },
  NGO: { hex: '#7856A6', short: 'N', label: 'Partner NGO' },
  PICKUP_POINT: { hex: '#DE786A', short: 'P', label: 'Pickup Point' },
  DELIVERY_POINT: { hex: '#DE786A', short: 'D', label: 'Delivery Point' },
};

function buildCartographicFallbackStyle(useOsmTiles: boolean): maplibregl.StyleSpecification {
  const sources: maplibregl.StyleSpecification['sources'] = {
    corridors: {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Western Express Relief Corridor' },
            geometry: {
              type: 'LineString',
              coordinates: [
                [72.8195, 18.971],
                [72.842, 19.048],
                [72.8634, 19.1152],
                [72.8522, 19.229],
              ],
            },
          },
          {
            type: 'Feature',
            properties: { name: 'Central-BKC Connector' },
            geometry: {
              type: 'LineString',
              coordinates: [
                [72.8195, 18.971],
                [72.8384, 19.0279],
                [72.8682, 19.0653],
                [72.8697, 19.1136],
              ],
            },
          },
        ],
      },
    },
  };

  const layers: maplibregl.LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#DCE6EC' },
    },
    {
      id: 'corridor-lines',
      type: 'line',
      source: 'corridors',
      paint: {
        'line-color': '#536D91',
        'line-width': 3,
        'line-opacity': 0.55,
      },
    },
  ];

  if (useOsmTiles) {
    sources.osm = {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    };
    layers.push({
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
      paint: { 'raster-opacity': 0.92 },
    });
  }

  return {
    version: 8,
    sources,
    layers,
  };
}

interface LocationCluster {
  id: string;
  lat: number;
  lng: number;
  items: OperationalLocation[];
}

function clusterLocationsByZoom(
  locs: OperationalLocation[],
  zoom: number
): LocationCluster[] {
  // Cluster only when zoomed out below regional street level
  if (zoom >= 11.4) {
    return locs.map((item) => ({
      id: item.locationId,
      lat: item.lat,
      lng: item.lng,
      items: [item],
    }));
  }

  const thresholdDeg = zoom < 9.5 ? 0.14 : 0.055;
  const clusters: LocationCluster[] = [];

  for (const loc of locs) {
    const existing = clusters.find(
      (c) =>
        Math.abs(c.lat - loc.lat) <= thresholdDeg &&
        Math.abs(c.lng - loc.lng) <= thresholdDeg
    );
    if (existing) {
      const count = existing.items.length;
      existing.lat = (existing.lat * count + loc.lat) / (count + 1);
      existing.lng = (existing.lng * count + loc.lng) / (count + 1);
      existing.items.push(loc);
    } else {
      clusters.push({
        id: `cluster-${loc.locationId}`,
        lat: loc.lat,
        lng: loc.lng,
        items: [loc],
      });
    }
  }

  return clusters;
}

export default function MapPage() {
  const { user } = useAuth();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const [locations, setLocations] = useState<OperationalLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'MAP' | 'LIST'>('MAP');
  const [useOsmTiles, setUseOsmTiles] = useState(true);
  const [currentZoom, setCurrentZoom] = useState(11.0);
  const hasExternalMapKey = Boolean(
    import.meta.env.VITE_MAP_STYLE_URL || import.meta.env.VITE_MAP_API_KEY
  );

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('ALL');
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [selected, setSelected] = useState<OperationalLocation | null>(null);

  useEffect(() => {
    setLoading(true);
    const endpoint = user ? '/maps/locations' : '/public/locations';
    apiRequest<{ locations: OperationalLocation[] }>(endpoint)
      .then((res) => setLocations(res.locations))
      .catch(() => setMapError('Could not load operational map coordinates.'))
      .finally(() => setLoading(false));
  }, [user]);

  const orgOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations) {
      map.set(loc.organisationId, loc.organisationName);
    }
    return Array.from(map.entries());
  }, [locations]);

  const filteredLocations = useMemo(() => {
    return locations.filter((l) => {
      if (kindFilter !== 'ALL' && l.kind !== kindFilter) return false;
      if (orgFilter !== 'ALL' && l.organisationId !== orgFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          l.name.toLowerCase().includes(q) ||
          l.city.toLowerCase().includes(q) ||
          l.region.toLowerCase().includes(q) ||
          l.organisationName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [locations, kindFilter, orgFilter, search]);

  // Initialize MapLibre GL JS (preserving Vite worker URL config)
  useEffect(() => {
    if (!mapContainerRef.current || viewMode !== 'MAP') return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const customStyleUrl = import.meta.env.VITE_MAP_STYLE_URL as string | undefined;
    const style = customStyleUrl || buildCartographicFallbackStyle(useOsmTiles);

    try {
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style,
        center: [72.852, 19.082],
        zoom: 11.0,
        attributionControl: false,
      });

      map.on('zoomend', () => {
        setCurrentZoom(map.getZoom());
      });

      map.on('error', () => {
        if (useOsmTiles && !customStyleUrl) {
          setUseOsmTiles(false);
        }
      });

      mapRef.current = map;

      const ro = new ResizeObserver(() => {
        map.resize();
      });
      ro.observe(mapContainerRef.current);

      return () => {
        ro.disconnect();
        map.remove();
        mapRef.current = null;
      };
    } catch {
      setMapError('WebGL map rendering unavailable in this browser.');
      return undefined;
    }
  }, [viewMode, useOsmTiles]);

  // Render clustered or individual markers cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewMode !== 'MAP') return;

    for (const m of markersRef.current) m.remove();
    markersRef.current = [];

    const clusters = clusterLocationsByZoom(filteredLocations, currentZoom);

    for (const cluster of clusters) {
      const el = document.createElement('button');
      el.type = 'button';

      if (cluster.items.length > 1) {
        el.setAttribute(
          'aria-label',
          `Cluster of ${cluster.items.length} relief hubs. Click to zoom in.`
        );
        el.style.width = '36px';
        el.style.height = '36px';
        el.style.borderRadius = '9999px';
        el.style.backgroundColor = '#263A59';
        el.style.border = '3px solid #E9D8AF';
        el.style.boxShadow = '0 4px 12px rgba(23, 61, 50, 0.35)';
        el.style.cursor = 'pointer';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.justifyContent = 'center';
        el.style.color = '#F1E9DA';
        el.style.fontSize = '12px';
        el.style.fontWeight = '800';
        el.textContent = String(cluster.items.length);

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const bounds = new maplibregl.LngLatBounds();
          for (const item of cluster.items) {
            bounds.extend([item.lng, item.lat]);
          }
          map.fitBounds(bounds, { padding: 80, maxZoom: 12.6, duration: 450 });
        });
      } else {
        const loc = cluster.items[0];
        const cfg = KIND_COLOR_MAP[loc.kind] || { hex: '#317C7B', short: 'H', label: loc.kind };
        const isSelected = selected?.locationId === loc.locationId;

        el.setAttribute('aria-label', `${loc.name} (${cfg.label})`);
        el.style.width = isSelected ? '34px' : '28px';
        el.style.height = isSelected ? '34px' : '28px';
        el.style.borderRadius = loc.kind === 'COLLECTION_CENTRE' ? '8px' : '9999px';
        el.style.backgroundColor = cfg.hex;
        el.style.border = isSelected ? '3px solid #E9D8AF' : '2.5px solid #F1E9DA';
        el.style.boxShadow = '0 3px 10px rgba(0,0,0,0.3)';
        el.style.cursor = 'pointer';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.justifyContent = 'center';
        el.style.color = loc.kind === 'COLLECTION_CENTRE' ? '#28312F' : '#F1E9DA';
        el.style.fontSize = '11px';
        el.style.fontWeight = '800';
        el.textContent = cfg.short;

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setSelected(loc);
          map.flyTo({
            center: [loc.lng, loc.lat],
            zoom: Math.max(map.getZoom(), 12.2),
            duration: 450,
          });
        });
      }

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([cluster.lng, cluster.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [filteredLocations, selected, viewMode, currentZoom]);

  const handleZoom = (delta: number) => {
    mapRef.current?.zoomTo(mapRef.current.getZoom() + delta, { duration: 250 });
  };

  const handleRecenter = () => {
    mapRef.current?.flyTo({ center: [72.852, 19.082], zoom: 11.0, duration: 400 });
  };

  const handleFitMarkers = () => {
    if (!mapRef.current || filteredLocations.length === 0) return;
    if (filteredLocations.length === 1) {
      mapRef.current.flyTo({
        center: [filteredLocations[0].lng, filteredLocations[0].lat],
        zoom: 12.5,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const loc of filteredLocations) {
      bounds.extend([loc.lng, loc.lat]);
    }
    mapRef.current.fitBounds(bounds, { padding: 70, maxZoom: 13 });
  };

  const handleCurrentLocation = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo({
          center: [pos.coords.longitude, pos.coords.latitude],
          zoom: 12,
        });
      },
      () => {
        setMapError('Location permission was declined or unavailable.');
      }
    );
  };

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#E7F0F4] text-[#28312F]">
      <header className="bg-gradient-to-r from-[#263A59] via-[#263A59] to-[#317C7B] text-[#F1E9DA] border-b border-[#536D91]/40 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-4">
          <Link
            to={user ? getDashboardPathForRole(user.role) : '/'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1E9DA]/12 border border-[#F1E9DA]/20 text-xs font-semibold text-[#E9D8AF] hover:bg-[#F1E9DA]/20 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{user ? 'Workspace' : 'Home'}</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <WinterReliefMark className="w-8 h-8 shrink-0" primary="#317C7B" accent="#E9D8AF" />
            <div>
              <h1 className="font-serif-display text-xl text-[#F1E9DA] leading-none whitespace-nowrap">
                Operations Map
              </h1>
              <span className="text-[10px] text-[#D7E5EF]">
                Verified Shelters, Collection Centres &amp; Partner Hubs
              </span>
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end">
          <div className="relative min-w-[180px] max-w-xs flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#536D91]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shelters, hubs, cities..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#536D91]/40 bg-[#F1E9DA] text-[#28312F] placeholder-[#3E4544]/60"
            />
          </div>

          <div className="inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#E9D8AF]" />
            <select
              aria-label="Filter by location type"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[#536D91]/40 bg-[#F1E9DA] text-[#28312F]"
            >
              <option value="ALL">All Hubs ({locations.length})</option>
              <option value="SHELTER">Shelters</option>
              <option value="COLLECTION_CENTRE">Collection Centres</option>
              <option value="NGO">Partner NGOs</option>
              <option value="PICKUP_POINT">Pickup Points</option>
            </select>
          </div>

          <select
            aria-label="Filter by organisation"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#536D91]/40 bg-[#F1E9DA] text-[#28312F] max-w-[180px]"
          >
            <option value="ALL">All Organisations</option>
            {orgOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <div className="flex items-center p-0.5 bg-[#1B2B44] rounded-lg border border-[#536D91]/45">
            <button
              type="button"
              onClick={() => setViewMode('MAP')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'MAP'
                  ? 'bg-[#E9D8AF] text-[#263A59]'
                  : 'text-[#D7E5EF] hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'LIST'
                  ? 'bg-[#E9D8AF] text-[#263A59]'
                  : 'text-[#D7E5EF] hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Map / List Viewport */}
      <div className="flex-1 relative flex overflow-hidden">
        {viewMode === 'MAP' ? (
          <>
            <div ref={mapContainerRef} className="flex-1 h-full w-full relative bg-[#DCE6EC]" />

            {!hasExternalMapKey && (
              <div className="absolute top-4 left-4 z-10 max-w-md bg-[#FAF7F2]/95 border border-[#C49A38]/60 text-[#28312F] rounded-lg px-3.5 py-2 text-xs shadow-md">
                <span className="font-bold text-[#60483A]">Map Tile Fallback Active:</span>{' '}
                External map provider key is not configured. Using built-in vector/street map view for Mumbai demo hubs.
              </div>
            )}

            {loading && (
              <div className="absolute top-16 left-4 bg-[#263A59] text-[#F1E9DA] border border-[#536D91] rounded-lg px-3.5 py-2 text-xs font-medium shadow-lg">
                Loading verified hubs...
              </div>
            )}

            {mapError && (
              <div className="absolute top-28 left-4 bg-[#722F45] text-[#F1E9DA] rounded-lg px-3.5 py-2 text-xs font-medium shadow-lg">
                {mapError}
              </div>
            )}

            {/* Floating Map Controls */}
            <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5">
              {[
                { fn: () => handleZoom(1), label: 'Zoom in', icon: Plus },
                { fn: () => handleZoom(-1), label: 'Zoom out', icon: Minus },
                { fn: handleRecenter, label: 'Recenter map', icon: Compass },
                { fn: handleFitMarkers, label: 'Fit all markers', icon: Maximize2 },
                { fn: handleCurrentLocation, label: 'Use current location', icon: LocateFixed },
              ].map((ctrl) => {
                const Icon = ctrl.icon;
                return (
                  <button
                    key={ctrl.label}
                    type="button"
                    onClick={ctrl.fn}
                    title={ctrl.label}
                    aria-label={ctrl.label}
                    className="w-9 h-9 bg-[#263A59] text-[#F1E9DA] border border-[#536D91]/70 rounded-lg shadow-md flex items-center justify-center hover:bg-[#317C7B] transition-colors"
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}
            </div>

            {/* Map Legend — Distinct Marker Colours */}
            <div className="hidden sm:block absolute bottom-4 left-4 z-10 bg-[#263A59]/95 backdrop-blur-md text-[#F1E9DA] border border-[#536D91]/60 rounded-xl px-4 py-3 text-xs shadow-xl space-y-2 max-w-md">
              <div className="flex items-center justify-between gap-4">
                <p className="font-bold text-[#E9D8AF]">Operational Legend</p>
                <span className="font-mono-data text-[10px] text-[#D7E5EF]">
                  Zoom {currentZoom.toFixed(1)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-[#187B62] inline-block border border-[#F1E9DA]" />{' '}
                  Shelters
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#C49A38] inline-block border border-[#F1E9DA]" />{' '}
                  Collection Centres
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-[#7856A6] inline-block border border-[#F1E9DA]" />{' '}
                  Partner NGOs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-[#DE786A] inline-block border border-[#F1E9DA]" />{' '}
                  Pickup Points
                </span>
              </div>
              <p className="text-[10px] text-[#D7E5EF]/80">
                Private donor home street addresses are never displayed on maps.
              </p>
            </div>

            {/* Location Detail Side Panel (Desktop) / Bottom Sheet (Mobile) */}
            {selected && (
              <aside className="fixed lg:static bottom-0 inset-x-0 lg:w-92 z-30 bg-[#FAF7F2] border-t lg:border-t-0 lg:border-l border-[#536D91]/25 p-5 overflow-y-auto max-h-[55vh] lg:max-h-full shadow-2xl lg:shadow-none">
                <div className="flex items-start justify-between gap-2 mb-3 pb-3 border-b border-[#28312F]/10">
                  <div>
                    <p className="font-mono-data text-[11px] font-bold text-[#317C7B]">
                      {KIND_COLOR_MAP[selected.kind]?.label || selected.kind}
                    </p>
                    <h2 className="text-base font-bold text-[#263A59] mt-0.5">{selected.name}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Close location details"
                    className="p-1.5 rounded-lg hover:bg-[#D7E5EF] text-[#263A59]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusTag status={selected.verificationStatus} />
                    {selected.isDemoData && (
                      <span className="px-2 py-0.5 rounded border border-[#C49A38]/55 bg-[#E9D8AF]/75 text-[#60483A] text-[11px] font-semibold">
                        Demo Location
                      </span>
                    )}
                  </div>
                  <p className="text-[#3E4544]">
                    <strong className="text-[#263A59]">Organisation:</strong> {selected.organisationName}
                  </p>
                  <p className="text-[#3E4544]">
                    <strong className="text-[#263A59]">Location:</strong> {selected.addressLabel} ({selected.city}, {selected.region})
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="p-3 rounded-lg bg-[#D6E9DA] border border-[#187B62]/30">
                      <span className="text-[#173D32] font-medium block">Ready Inventory</span>
                      <span className="font-mono-data text-xl font-bold text-[#173D32]">
                        {selected.availableUnits ?? 0}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-[#E9D8AF]/75 border border-[#C49A38]/45">
                      <span className="text-[#60483A] font-medium block">Unmet Need</span>
                      <span className="font-mono-data text-xl font-bold text-[#B95F35]">
                        {selected.openNeedUnits ?? 0}
                      </span>
                    </div>
                  </div>

                  <p className="font-mono-data text-[11px] text-[#536D91]">
                    Coords: {selected.lat.toFixed(4)}, {selected.lng.toFixed(4)}
                  </p>
                </div>
              </aside>
            )}
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 max-w-5xl mx-auto w-full space-y-3">
            {filteredLocations.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#FAF7F2] border border-[#536D91]/25 text-center text-sm text-[#3E4544]">
                No verified operational locations match the active filters.
              </div>
            ) : (
              filteredLocations.map((loc) => (
                <div
                  key={loc.locationId}
                  className="bg-[#FAF7F2] border border-[#536D91]/25 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      {loc.kind === 'COLLECTION_CENTRE' ? (
                        <Package className="w-4 h-4 text-[#C49A38]" />
                      ) : loc.kind === 'SHELTER' ? (
                        <ShieldCheck className="w-4 h-4 text-[#187B62]" />
                      ) : loc.kind === 'NGO' ? (
                        <Building2 className="w-4 h-4 text-[#7856A6]" />
                      ) : (
                        <Truck className="w-4 h-4 text-[#DE786A]" />
                      )}
                      <span className="font-bold text-sm text-[#263A59]">{loc.name}</span>
                      <StatusTag status={loc.verificationStatus} />
                      {loc.isDemoData && (
                        <span className="px-2 py-0.5 rounded border border-[#C49A38]/55 bg-[#E9D8AF]/75 text-[#60483A] text-[10px] font-semibold">
                          Demo Location
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#3E4544]">
                      {loc.organisationName} · {loc.addressLabel} · {loc.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono-data">
                    <span className="px-2.5 py-1 rounded bg-[#D6E9DA] text-[#173D32] font-semibold">
                      Ready: {loc.availableUnits ?? 0}
                    </span>
                    <span className="px-2.5 py-1 rounded bg-[#E9D8AF] text-[#60483A] font-semibold">
                      Need: {loc.openNeedUnits ?? 0}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(loc);
                        setViewMode('MAP');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#263A59] text-[#F1E9DA] hover:bg-[#317C7B] font-sans font-semibold transition-colors"
                    >
                      Focus on Map
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
