"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { LocateFixed, Tag, ZoomIn, ZoomOut } from "lucide-react";
import { formatRelativeVi } from "@/lib/analytics-labels";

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

export interface IpLocationPoint {
  ipAddress: string;
  countryCode: string;
  flag: string;
  countryNameVi: string;
  city: string;
  lat: number;
  lng: number;
  visits: number;
  orders: number;
  isOnline: boolean;
  shopName: string;
  phone: string;
  role: string;
  lastActionVi: string;
  lastDevice: string;
  lastSeenAt: string;
}

interface TrafficGlobe3DProps {
  data: CountryTrafficPoint[];
  ipLocations: IpLocationPoint[];
  totalVisits: number;
  activeCountry: string | null;
  onSelectCountry: (code: string | null) => void;
}

const HUB_VN: [number, number] = [106.63, 10.82]; // TP.HCM Warehouse Hub
const DEFAULT_CENTER: [number, number] = [106.63, 15.5];
const DEFAULT_ZOOM = 2.4;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildArcCoords(
  start: [number, number],
  end: [number, number],
  steps = 40
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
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
  ipLocations,
  totalVisits,
  activeCountry,
  onSelectCountry,
}: TrafficGlobe3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const activePopupRef = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_ZOOM);

  // Initialize Full-Bleed MapLibre GL 3D Satellite Globe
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
        // ignore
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
            "line-width": 4,
            "line-opacity": 0.3,
            "line-blur": 3,
          },
        });
        map.addLayer({
          id: "traffic-arcs-core",
          type: "line",
          source: "traffic-arcs",
          paint: {
            "line-color": "#5eead4",
            "line-width": 1.6,
            "line-opacity": 0.85,
            "line-dasharray": [2, 1.5],
          },
        });
      }

      setMapReady(true);
    });

    map.on("zoom", () => {
      setZoomLevel(Math.round(map.getZoom() * 10) / 10);
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      activePopupRef.current?.remove();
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

  // Render Individual IP Markers at Exact Coordinates + Converging Arcs
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    activePopupRef.current?.remove();
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const visibleIps = activeCountry
      ? ipLocations.filter((p) => p.countryCode === activeCountry)
      : ipLocations;

    // Arcs from international IPs to Vietnam Hub
    const arcFeatures = visibleIps
      .filter((p) => p.countryCode !== "VN")
      .map((p) => ({
        type: "Feature" as const,
        properties: { ip: p.ipAddress },
        geometry: {
          type: "LineString" as const,
          coordinates: buildArcCoords([p.lng, p.lat], HUB_VN),
        },
      }));

    const arcSource = map.getSource("traffic-arcs") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (arcSource) {
      arcSource.setData({ type: "FeatureCollection", features: arcFeatures });
    }

    // Individual IP markers
    for (const pt of visibleIps) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cursor = "pointer";
      btn.className = "group relative flex items-center gap-1 outline-none";

      const isKnownAccount = pt.role !== "GUEST";
      const dotColor = pt.isOnline
        ? "bg-emerald-400"
        : isKnownAccount
          ? "bg-amber-400"
          : "bg-sky-400";

      btn.innerHTML = `
        <span class="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
          ${
            pt.isOnline
              ? `<span class="absolute inline-flex h-full w-full animate-ping rounded-full ${dotColor} opacity-80"></span>`
              : ""
          }
          <span class="relative inline-flex h-2.5 w-2.5 rounded-full ${dotColor} ring-2 ring-slate-950 shadow-[0_0_8px_rgba(255,255,255,0.85)]"></span>
        </span>
        <span class="rounded-md border border-white/25 bg-slate-950/85 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white shadow-md backdrop-blur-xs whitespace-nowrap transition-transform group-hover:scale-105">
          ${escapeHtml(pt.ipAddress)}${pt.city ? ` · ${escapeHtml(pt.city)}` : ""}
        </span>
      `;

      const popupHtml = `
        <div style="font-family: system-ui, sans-serif; min-width: 210px; font-size: 11px; color: #0f172a; line-height: 1.45;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
            <strong style="font-size:12px;">${escapeHtml(pt.shopName)}</strong>
            ${
              pt.isOnline
                ? `<span style="background:#dcfce7;color:#15803d;padding:1px 6px;border-radius:999px;font-size:9px;font-weight:700;">Online</span>`
                : ""
            }
          </div>
          ${
            pt.phone
              ? `<div style="font-family:monospace;color:#475569;margin-bottom:3px;">SĐT: ${escapeHtml(pt.phone)}</div>`
              : ""
          }
          <div style="font-family:monospace;font-weight:700;color:#0f766e;">IP: ${escapeHtml(pt.ipAddress)}</div>
          <div style="color:#334155;margin-top:2px;">${pt.flag} ${
            pt.city ? `${escapeHtml(pt.city)}, ` : ""
          }${escapeHtml(pt.countryNameVi)}</div>
          <div style="color:#475569;margin-top:4px;border-top:1px solid #e2e8f0;padding-top:4px;">
            <div><strong>${pt.visits}</strong> thao tác${
              pt.orders > 0 ? ` · <strong style="color:#059669;">${pt.orders} đơn</strong>` : ""
            }</div>
            <div style="margin-top:2px;">${escapeHtml(pt.lastActionVi)}</div>
            <div style="color:#94a3b8;font-size:10px;margin-top:2px;">${escapeHtml(
              pt.lastDevice
            )} · ${escapeHtml(formatRelativeVi(pt.lastSeenAt))}</div>
          </div>
        </div>
      `;

      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        activePopupRef.current?.remove();
        const popup = new maplibregl.Popup({
          offset: 12,
          closeButton: true,
          maxWidth: "260px",
        })
          .setLngLat([pt.lng, pt.lat])
          .setHTML(popupHtml)
          .addTo(map);
        activePopupRef.current = popup;
        map.flyTo({
          center: [pt.lng, pt.lat],
          zoom: Math.max(map.getZoom(), 9.5),
          duration: 1000,
          essential: true,
        });
      });

      const marker = new maplibregl.Marker({ element: btn, anchor: "left" })
        .setLngLat([pt.lng, pt.lat])
        .addTo(map);

      markersRef.current.push(marker);
    }
  }, [ipLocations, mapReady, activeCountry]);

  // Fly to selected country when user clicks a country pill
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !activeCountry) return;
    const countryIps = ipLocations.filter((p) => p.countryCode === activeCountry);
    if (countryIps.length === 1) {
      map.flyTo({
        center: [countryIps[0].lng, countryIps[0].lat],
        zoom: 8.5,
        duration: 1200,
        essential: true,
      });
      return;
    }
    const found = data.find((d) => d.countryCode === activeCountry);
    if (!found) return;
    map.flyTo({
      center: [found.lng, found.lat],
      zoom: found.countryCode === "VN" ? 5.6 : 4.2,
      duration: 1200,
      essential: true,
    });
  }, [activeCountry, data, ipLocations, mapReady]);

  const handleZoomIn = () => mapRef.current?.zoomIn({ duration: 350 });
  const handleZoomOut = () => mapRef.current?.zoomOut({ duration: 350 });
  const handleResetGlobe = () => {
    onSelectCountry(null);
    activePopupRef.current?.remove();
    mapRef.current?.flyTo({
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: 0,
      bearing: 0,
      duration: 1000,
      essential: true,
    });
  };

  const topCountries = data.slice(0, 6);

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-2xl bg-[#020712] shadow-md lg:h-[480px]">
      {webglError ? (
        <div className="flex h-full flex-col justify-center gap-2 p-5 text-xs text-white">
          <div className="text-slate-400">
            Trình duyệt tắt WebGL — hiển thị phân bố quốc gia:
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
          {/* Full Edge-to-Edge Satellite 3D Globe */}
          <div ref={containerRef} className="h-full w-full" />

          {/* Floating Glass Zoom & Layer Controls (Right Edge) */}
          <div className="absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5">
            <button
              type="button"
              onClick={handleZoomIn}
              title="Phóng to"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/65 text-white shadow-md backdrop-blur-md transition-colors hover:border-teal-400 hover:bg-teal-700"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <div className="rounded-lg bg-slate-950/65 py-0.5 text-center font-mono text-[9px] font-bold text-teal-300 backdrop-blur-md">
              Z{zoomLevel}
            </div>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Thu nhỏ"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/65 text-white shadow-md backdrop-blur-md transition-colors hover:border-teal-400 hover:bg-teal-700"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              title={showLabels ? "Ẩn địa danh" : "Hiện địa danh"}
              className={`mt-1 flex h-8 w-8 items-center justify-center rounded-xl border shadow-md backdrop-blur-md transition-colors ${
                showLabels
                  ? "border-teal-400/70 bg-teal-700/80 text-white"
                  : "border-white/15 bg-slate-950/65 text-slate-300 hover:text-white"
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetGlobe}
              title="Về góc nhìn toàn cầu 3D"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/65 text-teal-300 shadow-md backdrop-blur-md transition-colors hover:border-teal-400 hover:bg-teal-700 hover:text-white"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
          </div>

          {/* Floating Compact Glass Country & IP Pills (Bottom-Left Overlay) */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetGlobe}
              className={`pointer-events-auto rounded-lg px-2.5 py-1 text-[10px] font-bold shadow-md backdrop-blur-md transition-colors ${
                !activeCountry
                  ? "bg-teal-600/90 text-white"
                  : "border border-white/15 bg-slate-950/65 text-slate-200 hover:border-teal-400"
              }`}
            >
              {ipLocations.length} IP · {data.length} quốc gia
            </button>
            {topCountries.map((c) => {
              const active = activeCountry === c.countryCode;
              return (
                <button
                  key={c.countryCode}
                  type="button"
                  onClick={() => onSelectCountry(active ? null : c.countryCode)}
                  className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold shadow-md backdrop-blur-md transition-colors ${
                    active
                      ? "bg-amber-500 text-slate-950"
                      : "border border-white/15 bg-slate-950/65 text-slate-100 hover:border-teal-400"
                  }`}
                >
                  <span>{c.flag}</span>
                  <span>{c.nameVi}</span>
                  <span className="font-mono opacity-80">{c.visits}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
