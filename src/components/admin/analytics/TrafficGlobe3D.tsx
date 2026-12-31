"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  Globe2,
  LocateFixed,
  Sparkles,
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

const HUB_VN = { lat: 14.05, lng: 108.27 }; // Central Vietnam
const GLOBE_RADIUS = 1.95;
const MIN_ZOOM_Z = 2.55; // Close-up satellite view
const MAX_ZOOM_Z = 6.8; // Wide orbital view
const DEFAULT_ZOOM_Z = 4.65;

/**
 * Matches Three.js SphereGeometry equirectangular UV mapping exactly.
 */
function latLngToVec3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const theta = (90 - lat) * (Math.PI / 180);
  const phi = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(theta) * Math.cos(phi);
  const y = radius * Math.cos(theta);
  const z = radius * Math.sin(theta) * Math.sin(phi);
  return new THREE.Vector3(x, y, z);
}

/**
 * Computes exact globeGroup (rotX, rotY) so a given (lat, lng) faces the +Z camera dead-center.
 */
function rotationForLatLng(lat: number, lng: number): { x: number; y: number } {
  const v = latLngToVec3(lat, lng, 1);
  const y = Math.atan2(-v.x, v.z);
  const x = Math.max(-1.05, Math.min(1.05, lat * (Math.PI / 180) * 0.92));
  return { x, y };
}

export function TrafficGlobe3D({
  data,
  totalVisits,
  activeCountry,
  onSelectCountry,
}: TrafficGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);
  const [hovered, setHovered] = useState<CountryTrafficPoint | null>(null);
  const [zoomPct, setZoomPct] = useState(100);

  const targetRotRef = useRef<{ x: number; y: number } | null>(null);
  const targetZoomRef = useRef<number>(DEFAULT_ZOOM_Z);

  const applyZoom = (nextZ: number) => {
    const clamped = Math.max(MIN_ZOOM_Z, Math.min(MAX_ZOOM_Z, nextZ));
    targetZoomRef.current = clamped;
    const pct = Math.round(
      ((MAX_ZOOM_Z - clamped) / (MAX_ZOOM_Z - MIN_ZOOM_Z)) * 180 + 50
    );
    setZoomPct(pct);
  };

  const handleZoomIn = () => applyZoom(targetZoomRef.current - 0.65);
  const handleZoomOut = () => applyZoom(targetZoomRef.current + 0.65);
  const handleResetView = () => {
    onSelectCountry(null);
    targetRotRef.current = rotationForLatLng(HUB_VN.lat, HUB_VN.lng);
    applyZoom(DEFAULT_ZOOM_Z);
  };

  // Smoothly rotate & zoom closer when user selects a country pill
  useEffect(() => {
    if (!activeCountry) {
      targetRotRef.current = null;
      return;
    }
    const found = data.find((d) => d.countryCode === activeCountry);
    if (!found) return;
    targetRotRef.current = rotationForLatLng(found.lat, found.lng);
    applyZoom(3.35);
  }, [activeCountry, data]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    camera.position.set(0, 0, DEFAULT_ZOOM_Z);

    // Realistic sunlight + subtle hemisphere fill
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.95));
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.55);
    sunLight.position.set(5, 3, 6);
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-5, -2, -4);
    scene.add(rimLight);

    // Deep Space Starfield Background
    const starCount = 850;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 24 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        color: 0xe2e8f0,
        size: 0.11,
        transparent: true,
        opacity: 0.72,
      })
    );
    scene.add(starField);

    const globeGroup = new THREE.Group();
    const initialRot = rotationForLatLng(HUB_VN.lat, HUB_VN.lng);
    globeGroup.rotation.x = initialRot.x;
    globeGroup.rotation.y = initialRot.y;
    scene.add(globeGroup);

    // High-Resolution Satellite Earth Textures (Local CDN — zero CORS)
    const loader = new THREE.TextureLoader();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const dayTex = loader.load("/textures/earth-day.jpg");
    dayTex.colorSpace = THREE.SRGBColorSpace;
    dayTex.anisotropy = maxAniso;

    const bumpTex = loader.load("/textures/earth-bump.png");
    bumpTex.anisotropy = maxAniso;

    const waterTex = loader.load("/textures/earth-water.png");
    waterTex.anisotropy = maxAniso;

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 72, 72);
    const earthMat = new THREE.MeshPhongMaterial({
      map: dayTex,
      bumpMap: bumpTex,
      bumpScale: 0.045,
      specularMap: waterTex,
      specular: new THREE.Color(0x38bdf8),
      shininess: 18,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    globeGroup.add(earthMesh);

    // Atmospheric Fresnel Glow Shell (Realistic Blue Earth Halo)
    const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.075, 64, 64);
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.22, 0.74, 0.97, 1.0) * intensity * 1.15;
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    globeGroup.add(new THREE.Mesh(atmoGeo, atmoMat));

    // Vietnam Warehouse Hub Marker + Pulsing Ring
    const hubPos = latLngToVec3(HUB_VN.lat, HUB_VN.lng, GLOBE_RADIUS + 0.018);
    const hubCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
    );
    hubCore.position.copy(hubPos);
    globeGroup.add(hubCore);

    const pulseRingGeo = new THREE.RingGeometry(0.055, 0.088, 32);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const pulseRing = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    pulseRing.position.copy(hubPos);
    pulseRing.lookAt(hubPos.clone().multiplyScalar(2));
    globeGroup.add(pulseRing);

    // 3D Traffic Beacon Pillars + Glowing Converging Arcs
    const maxVisits = Math.max(1, ...data.map((d) => d.visits));
    const arcPulses: Array<{
      mesh: THREE.Mesh;
      curve: THREE.QuadraticBezierCurve3;
      t: number;
      speed: number;
    }> = [];

    const pointsToRender =
      data.length > 0
        ? data
        : [
            {
              countryCode: "VN",
              flag: "🇻🇳",
              nameVi: "Việt Nam",
              lat: HUB_VN.lat,
              lng: HUB_VN.lng,
              visits: 1,
              uniqueUsers: 1,
              orders: 0,
            },
          ];

    for (const pt of pointsToRender) {
      const ratio = pt.visits / maxVisits;
      const pillarH = 0.09 + Math.log1p(ratio * 4) * 0.34;
      const colorHex =
        pt.orders > 0
          ? 0xf59e0b
          : pt.countryCode === "VN"
            ? 0x2dd4bf
            : 0x38bdf8;

      const surfacePos = latLngToVec3(pt.lat, pt.lng, GLOBE_RADIUS);
      const normal = surfacePos.clone().normalize();

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.026, pillarH, 12),
        new THREE.MeshPhongMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.75,
        })
      );
      pillar.position
        .copy(surfacePos)
        .add(normal.clone().multiplyScalar(pillarH / 2));
      pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      globeGroup.add(pillar);

      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.026, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      tip.position
        .copy(surfacePos)
        .add(normal.clone().multiplyScalar(pillarH + 0.012));
      globeGroup.add(tip);

      if (pt.countryCode !== "VN") {
        const start = latLngToVec3(pt.lat, pt.lng, GLOBE_RADIUS + 0.018);
        const end = hubPos.clone();
        const dist = start.distanceTo(end);
        const mid = start
          .clone()
          .add(end)
          .multiplyScalar(0.5)
          .normalize()
          .multiplyScalar(GLOBE_RADIUS + Math.min(1.05, 0.25 + dist * 0.34));

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const lineGeo = new THREE.BufferGeometry().setFromPoints(
          curve.getPoints(44)
        );
        const lineMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.7,
        });
        globeGroup.add(new THREE.Line(lineGeo, lineMat));

        const pulseMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.028, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        globeGroup.add(pulseMesh);
        arcPulses.push({
          mesh: pulseMesh,
          curve,
          t: Math.random(),
          speed: 0.0055 + Math.random() * 0.0035,
        });
      }
    }

    // Inertial Physics Drag + Mouse Wheel Zoom + Mobile 2-Finger Pinch Zoom
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;
    let pinchStartDist = 0;
    let pinchStartZoom = DEFAULT_ZOOM_Z;

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.style.touchAction = "none";

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") return; // handled by touch events for pinch support
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      targetRotRef.current = null;
      dom.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || e.pointerType === "touch") return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      const zoomScale = camera.position.z / DEFAULT_ZOOM_Z;
      velY = dx * 0.0045 * zoomScale;
      velX = dy * 0.004 * zoomScale;
      globeGroup.rotation.y += velY;
      globeGroup.rotation.x = Math.max(
        -1.2,
        Math.min(1.2, globeGroup.rotation.x + velX)
      );
    };
    const onPointerUp = () => {
      isDragging = false;
      dom.style.cursor = "grab";
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoom(targetZoomRef.current + e.deltaY * 0.0028);
    };

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        isDragging = true;
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
        targetRotRef.current = null;
      } else if (e.touches.length === 2) {
        isDragging = false;
        pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
        pinchStartZoom = targetZoomRef.current;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && isDragging) {
        const dx = e.touches[0].clientX - prevX;
        const dy = e.touches[0].clientY - prevY;
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
        const zoomScale = camera.position.z / DEFAULT_ZOOM_Z;
        velY = dx * 0.0055 * zoomScale;
        velX = dy * 0.0045 * zoomScale;
        globeGroup.rotation.y += velY;
        globeGroup.rotation.x = Math.max(
          -1.2,
          Math.min(1.2, globeGroup.rotation.x + velX)
        );
      } else if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const curDist = getTouchDist(e.touches[0], e.touches[1]);
        const scale = pinchStartDist / Math.max(20, curDist);
        applyZoom(pinchStartZoom * scale);
      }
    };
    const onTouchEnd = () => {
      isDragging = false;
      pinchStartDist = 0;
    };

    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("touchstart", onTouchStart, { passive: true });
    dom.addEventListener("touchmove", onTouchMove, { passive: false });
    dom.addEventListener("touchend", onTouchEnd);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 520;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let animId = 0;
    let pulsePhase = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);

      // Smooth spring-like zoom interpolation
      camera.position.z += (targetZoomRef.current - camera.position.z) * 0.1;

      if (!isDragging) {
        if (targetRotRef.current) {
          globeGroup.rotation.x +=
            (targetRotRef.current.x - globeGroup.rotation.x) * 0.085;
          // Shortest angular path for Y rotation
          let dy = targetRotRef.current.y - globeGroup.rotation.y;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          globeGroup.rotation.y += dy * 0.085;
        } else {
          globeGroup.rotation.y += velY + (prefersReduced ? 0 : 0.0012);
          globeGroup.rotation.x = Math.max(
            -1.2,
            Math.min(1.2, globeGroup.rotation.x + velX)
          );
          velX *= 0.93;
          velY *= 0.93;
        }
      }

      if (!prefersReduced) {
        starField.rotation.y += 0.00018;
        pulsePhase = (pulsePhase + 0.025) % 1;
        const s = 1 + pulsePhase * 1.9;
        pulseRing.scale.set(s, s, 1);
        pulseRingMat.opacity = (1 - pulsePhase) * 0.9;

        for (const p of arcPulses) {
          p.t = (p.t + p.speed) % 1;
          p.mesh.position.copy(p.curve.getPoint(p.t));
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("touchend", onTouchEnd);
      dayTex.dispose();
      bumpTex.dispose();
      waterTex.dispose();
      renderer.dispose();
    };
  }, [data]);

  const topCountries = data.slice(0, 6);

  return (
    <div className="relative flex min-h-[440px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-950 via-[#040d1a] to-slate-950 text-white shadow-lg lg:min-h-[480px]">
      {/* Top Floating Header */}
      <div className="pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-2 p-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-300">
            <Globe2 className="h-3 w-3" />
            Trái Đất Vệ Tinh 3D HD
          </div>
          <h3 className="mt-1 text-sm font-extrabold text-white">
            Phân bố quốc gia &amp; lưu lượng về Kho LyePet
          </h3>
          <p className="text-[11px] text-slate-400">
            Kéo xoay 360° · Cuộn chuột / chụm 2 ngón tay để phóng to thu nhỏ
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-2.5 py-1.5 text-[11px] backdrop-blur-xs">
          <span className="h-2 w-2 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf]" />
          <span className="text-slate-300">Kho trung tâm:</span>
          <strong className="text-teal-300">Việt Nam</strong>
        </div>
      </div>

      {/* Floating Zoom Controls (+ / - / Reset) */}
      {!webglFallback && (
        <div className="absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Phóng to vệ tinh"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/85 text-slate-100 shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <div className="rounded-lg bg-slate-900/85 py-0.5 text-center font-mono text-[9px] font-bold text-teal-300">
            {zoomPct}%
          </div>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Thu nhỏ"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/85 text-slate-100 shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Quay về góc nhìn Việt Nam"
            className="mt-1 flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/85 text-teal-300 shadow-md backdrop-blur-xs transition-colors hover:border-teal-400 hover:bg-teal-700 hover:text-white"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3D WebGL Canvas OR Clean 2D Fallback */}
      {webglFallback ? (
        <div className="flex flex-1 flex-col justify-center gap-2 p-5 text-xs">
          <div className="text-slate-400">
            Trình duyệt tắt tăng tốc WebGL 3D — hiển thị bảng phân bố quốc gia:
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
        <div ref={mountRef} className="relative min-h-[290px] w-full flex-1" />
      )}

      {/* Bottom Interactive Country Pills Overlay */}
      <div className="relative z-10 border-t border-slate-800/80 bg-slate-950/80 px-4 py-3 backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetView}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
              !activeCountry
                ? "bg-teal-600 text-white"
                : "border border-slate-700 bg-slate-900/80 text-slate-300 hover:border-teal-500"
            }`}
          >
            Tất cả ({data.length} quốc gia)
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
