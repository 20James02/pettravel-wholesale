"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Globe2,
  LocateFixed,
  Sparkles,
  Tag,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface CountryTrafficPoint {
  countryCode: string;
  flag: string;
  nameVi: string;
  lat: number;
  lng: number;
  visits: number;
  uniqueUsers: number;
  orders: number;
}

interface TrafficGlobe3DProps {
  data: CountryTrafficPoint[];
  totalVisits: number;
  activeCountry: string | null;
  onSelectCountry: (code: string | null) => void;
}

const HUB_VN: [number, number] = [106.63, 10.82]; // [lng, lat] TP.HCM Hub
const DEFAULT_CENTER: [number, number] = [106.63, 15.5];
const DEFAULT_ZOOM = 2.25;

/**
 * Generates smooth interpolated arc points between two [lng, lat] coordinates.
 */
function buildArcCoords(
  start: [number, number],
  end: [number, number],
  steps = 40
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  // Choose shortest longitude path across antimeridian if needed
  let dLng = end[0] - start[0];
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let lng = start[0] + dLng * t;
    if (lng > 180) lng -= 360;
    if (lng < -180) lng += 360;
    const lat =
      start[1] +
      (end[1] - start[1]) * t +
      Math.sin(Math.PI * t) * Math.min(18, Math.abs(dLng) * 0.14);
    pts.push([lng, Math.max(-85, Math.min(85, lat))]);
  }
  return pts;
}

export function TrafficGlobe3D({
  data,
  totalVisits,
  activeCountry,
  onSelectCountry,
}: TrafficGlobe3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_ZOOM);
  const [hovered, setHovered] = useState<CountryTrafficPoint | null>(null);

  // Initialize MapLibre GL 3D Satellite Globe
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: el,
        style: {
          version: 8,
          projection: { type: "globe" },
          sources: {
            "esri-satellite": {
              type: "raster",
              tiles: [
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
              ],
              tileSize: 256,
              maxzoom: 18,
            },
            "esri-labels": {
              type: "raster",
              tiles: [
                "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
              ],
              tileSize: 256,
              maxzoom: 18,
            },
          },
          layers: [
            {
              id: "satellite-layer",
              type: "raster",
              source: "esri-satellite",
            },
            {
              id: "labels-layer",
              type: "raster",
              source: "esri-labels",
              paint: {
                "raster-opacity": 0.92,
              },
            },
          ],
        },
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        minZoom: 1.2,
        maxZoom: 17,
        attributionControl: false,
      });
    } catch {
      setWebglError(true);
      return;
    }

    mapRef.current = map;

    map.on("style.load", () => {
      try {
        map.setProjection({ type: "globe" });
      } catch {
        // fallback if older WebGL context
      }

      if (!map.getSource("traffic-arcs")) {
        map.addSource("traffic-arcs", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "traffic-arcs-glow",
          type: "line",
          source: "traffic-arcs",
          paint: {
            "line-color": "#38bdf8",
            "line-width": 4.5,
            "line-opacity": 0.35,
            "line-blur": 3,
          },
        });
        map.addLayer({
          id: "traffic-arcs-core",
          type: "line",
          source: "traffic-arcs",
          paint: {
            "line-color": "#5eead4",
            "line-width": 1.8,
            "line-opacity": 0.9,
            "line-dasharray": [2, 1.5],
          },
        });
      }

      setMapReady(true);
    });

    map.on("zoom", () => {
      setZoomLevel(Math.round(map.getZoom() * 10) / 10);
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Toggle Esri Place/Border Labels layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("labels-layer")) {
      map.setLayoutProperty(
        "labels-layer",
        "visibility",
        showLabels ? "visible" : "none"
      );
    }
  }, [showLabels, mapReady]);

  // Sync Traffic Markers & Converging Arcs when data updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    // Clear old markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const points =
      data.length > 0
        ? data
        : [
            {
              countryCode: "VN",
              flag: "🇻🇳",
              nameVi: "Việt Nam",
              lat: HUB_VN[1],
              lng: HUB_VN[0],
              visits: 0,
              uniqueUsers: 0,
              orders: 0,
            },
          ];

    // Update GeoJSON arcs converging to Vietnam Hub
    const arcFeatures = points
      .filter((p) => p.countryCode !== "VN")
      .map((p) => ({
        type: "Feature" as const,
        properties: { countryCode: p.countryCode, visits: p.visits },
        geometry: {
          type: "LineString" as const,
          coordinates: buildArcCoords([p.lng, p.lat], HUB_VN),
        },
      }));

    const arcSource = map.getSource("traffic-arcs") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (arcSource) {
      arcSource.setData({
        type: "FeatureCollection",
        features: arcFeatures,
      });
    }

    // Add crisp HTML markers that stay razor-sharp at every zoom level
    for (const pt of points) {
      const isVn = pt.countryCode === "VN";
      const isSelected = activeCountry === pt.countryCode;

      const wrapper = document.createElement("button");
      wrapper.type = "button";
      wrapper.style.cursor = "pointer";
      wrapper.className = "group relative flex items-center gap-1 outline-none";

      const ringColor = isSelected
        ? "bg-amber-400"
        : isVn
          ? "bg-teal-400"
          : "bg-sky-400";
      const pillBg = isSelected
        ? "border-amber-300 bg-amber-500 text-slate-950"
        : isVn
          ? "border-teal-300/80 bg-slate-950/90 text-white"
          : "border-sky-400/70 bg-slate-950/85 text-sky-100";

      wrapper.innerHTML = `
        <span class="relative flex h-3 w-3 shrink-0">
          <span class="absolute inline-flex h-full w-full animate-ping rounded-full ${ringColor} opacity-75"></span>
          <span class="relative inline-flex h-3 w-3 rounded-full ${ringColor} ring-2 ring-white/80"></span>
        </span>
        <span class="rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-md backdrop-blur-xs whitespace-nowrap ${pillBg}">
          ${pt.flag} ${pt.nameVi} · ${pt.visits.toLocaleString("vi-VN")}
        </span>
      `;

      wrapper.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectCountry(isSelected ? null : pt.countryCode);
      });

      const marker = new maplibregl.Marker({
        element: wrapper,
        anchor: "left",
      })
        .setLngLat([pt.lng, pt.lat])
        .addTo(map);

      markersRef.current.push(marker);
    }
  }, [data, mapReady, activeCountry, onSelectCountry]);

  // Smooth flyTo when activeCountry changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!activeCountry) return;
    const found = data.find((d) => d.countryCode === activeCountry);
    if (!found) return;
    map.flyTo({
      center: [found.lng, found.lat],
      zoom: found.countryCode === "VN" ? 5.6 : 4.4,
      duration: 1300,
      essential: true,
    });
  }, [activeCountry, data, mapReady]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn({ duration: 350 });
  };
  const handleZoomOut = () => {
    mapRef.current?.zoomOut({ duration: 350 });
  };
  const handleResetGlobe = () => {
    onSelectCountry(null);
    mapRef.current?.flyTo({
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: 0,
      bearing: 0,
      duration: 1100,
      essential: true,
    });
  };

  const topCountries = data.slice(0, 6);

  return (
    <div className="relative flex min-h-[450px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#030914] text-white shadow-lg lg:min-h-[480px]">
      {/* Top Floating Header */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 bg-slate-950/85 px-4 py-3 backdrop-blur-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-300">
            <Globe2 className="h-3 w-3" />
            Bản đồ Vệ tinh 3D siêu nét (Đa tầng)
          </div>
          <h3 className="mt-1 text-sm font-extrabold text-white">
            Phân bố quốc gia &amp; lưu lượng về Kho LyePet
          </h3>
          <p className="text-[11px] text-slate-400">
            Kéo xoay 3D · Phóng to tới tận tỉnh/thành phố siêu nét · Bấm quốc gia để bay tới
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/85 px-2.5 py-1.5 text-[11px]">
          <span className="h-2 w-2 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf]" />
          <span className="text-slate-300">Kho trung tâm:</span>
          <strong className="text-teal-300">Việt Nam</strong>
        </div>
      </div>

      {/* MapLibre 3D Satellite Globe Canvas */}
      <div className="relative flex-1 min-h-[300px] w-full bg-[#020712]">
        {webglError ? (
          <div className="flex h-full flex-col justify-center gap-2 p-5 text-xs">
            <div className="text-slate-400">
              Trình duyệt tắt WebGL — hiển thị bảng phân bố quốc gia:
            </div>
            {topCountries.map((c) => {
              const pct =
                totalVisits > 0 ? Math.round((c.visits / totalVisits) * 100) : 0;
              return (
                <div key={c.countryCode} className="space-y-1">
                  <div className="flex justify-between">
                    <span>
                      {c.flag} {c.nameVi}
                    </span>
                    <strong className="tabular-nums text-teal-300">
                      {c.visits.toLocaleString("vi-VN")} lượt ({pct}%)
                    </strong>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-400"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            <div ref={containerRef} className="h-full min-h-[300px] w-full" />

            {/* Floating Zoom & Layer Controls */}
            <div className="absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5">
              <button
                type="button"
                onClick={handleZoomIn}
                title="Phóng to vệ tinh"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/85 text-white shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <div className="rounded-lg bg-slate-950/85 py-0.5 text-center font-mono text-[9px] font-bold text-teal-300">
                Z{zoomLevel}
              </div>
              <button
                type="button"
                onClick={handleZoomOut}
                title="Thu nhỏ"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/85 text-white shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                title={showLabels ? "Ẩn tên địa danh" : "Hiện tên địa danh"}
                className={`mt-1 flex h-8 w-8 items-center justify-center rounded-xl border shadow-md backdrop-blur-xs transition-colors ${
                  showLabels
                    ? "border-teal-400/70 bg-teal-700/90 text-white"
                    : "border-slate-700/80 bg-slate-950/85 text-slate-300 hover:text-white"
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetGlobe}
                title="Về góc nhìn toàn cầu 3D"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/85 text-teal-300 shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700 hover:text-white"
              >
                <LocateFixed className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Bottom Interactive Country Pills Overlay */}
      <div className="relative z-10 border-t border-slate-800/80 bg-slate-950/90 px-4 py-3 backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetGlobe}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
              !activeCountry
                ? "bg-teal-600 text-white"
                : "border border-slate-700 bg-slate-900/80 text-slate-300 hover:border-teal-500"
            }`}
          >
            Toàn cầu ({data.length} quốc gia)
          </button>
          {topCountries.map((c) => {
            const pct =
              totalVisits > 0
                ? Math.round((c.visits / totalVisits) * 1000) / 10
                : 0;
            const active = activeCountry === c.countryCode;
            return (
              <button
                key={c.countryCode}
                type="button"
                onMouseEnter={() => setHovered(c)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectCountry(active ? null : c.countryCode)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? "bg-amber-500 text-slate-950"
                    : "border border-slate-700/80 bg-slate-900/80 text-slate-200 hover:border-teal-500"
                }`}
              >
                <span>{c.flag}</span>
                <span>{c.nameVi}</span>
                <span className="font-mono text-[10px] opacity-80">
                  {c.visits.toLocaleString("vi-VN")} ({pct}%)
                </span>
              </button>
            );
          })}
          {hovered && (
            <span className="ml-auto hidden items-center gap-1 text-[11px] text-teal-300 sm:inline-flex">
              <Sparkles className="h-3 w-3" />
              {hovered.uniqueUsers} người · {hovered.orders} đơn
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
