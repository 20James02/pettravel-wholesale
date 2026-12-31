"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Globe2, Sparkles } from "lucide-react";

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

const HUB_VN = { lat: 10.82, lng: 106.63 }; // TP.HCM Warehouse Hub
const GLOBE_RADIUS = 1.95;

function latLngToVec3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return new THREE.Vector3(x, y, z);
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
  const targetRotRef = useRef<{ x: number; y: number } | null>(null);

  // When user clicks a country pill, smoothly rotate globe toward that country
  useEffect(() => {
    if (!activeCountry) {
      targetRotRef.current = null;
      return;
    }
    const found = data.find((d) => d.countryCode === activeCountry);
    if (!found) return;
    const targetY = -((found.lng + 90) * (Math.PI / 180));
    const targetX = Math.max(-0.85, Math.min(0.85, found.lat * (Math.PI / 180) * 0.7));
    targetRotRef.current = { x: targetX, y: targetY };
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
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.25, 5.4);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0x5eead4, 1.15);
    dirLight.position.set(4, 3, 5);
    scene.add(dirLight);
    const rimLight = new THREE.PointLight(0x38bdf8, 1.2, 15);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    const globeGroup = new THREE.Group();
    // Initial rotation facing Vietnam / Southeast Asia
    globeGroup.rotation.y = -((HUB_VN.lng + 90) * (Math.PI / 180));
    globeGroup.rotation.x = 0.22;
    scene.add(globeGroup);

    // 1. Dark Obsidian Core Sphere
    const coreGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 48, 48);
    const coreMat = new THREE.MeshPhongMaterial({
      color: 0x0b1526,
      emissive: 0x06202a,
      emissiveIntensity: 0.45,
      shininess: 22,
    });
    globeGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Subtle Lat/Lng Wireframe Shell
    const wireGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 0.012, 28, 20);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      wireframe: true,
      transparent: true,
      opacity: 0.11,
    });
    globeGroup.add(new THREE.Mesh(wireGeo, wireMat));

    // 3. Fibonacci Dot-Matrix Atmosphere Layer (zero external textures needed)
    const dotCount = 1400;
    const dotPositions = new Float32Array(dotCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < dotCount; i++) {
      const y = 1 - (i / (dotCount - 1)) * 2;
      const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const r = GLOBE_RADIUS + 0.02;
      dotPositions[i * 3] = Math.cos(theta) * rAtY * r;
      dotPositions[i * 3 + 1] = y * r;
      dotPositions[i * 3 + 2] = Math.sin(theta) * rAtY * r;
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute("position", new THREE.BufferAttribute(dotPositions, 3));
    const dotMat = new THREE.PointsMaterial({
      color: 0x2dd4bf,
      size: 0.024,
      transparent: true,
      opacity: 0.45,
    });
    globeGroup.add(new THREE.Points(dotGeo, dotMat));

    // 4. Outer Atmospheric Halo Ring
    const haloGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 0.11, 36, 36);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x0d9488,
      transparent: true,
      opacity: 0.07,
      side: THREE.BackSide,
    });
    globeGroup.add(new THREE.Mesh(haloGeo, haloMat));

    // 5. Vietnam Warehouse Hub Marker + Pulsing Ring
    const hubPos = latLngToVec3(HUB_VN.lat, HUB_VN.lng, GLOBE_RADIUS + 0.03);
    const hubCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
    );
    hubCore.position.copy(hubPos);
    globeGroup.add(hubCore);

    const pulseRingGeo = new THREE.RingGeometry(0.07, 0.105, 32);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const pulseRing = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    pulseRing.position.copy(hubPos);
    pulseRing.lookAt(hubPos.clone().multiplyScalar(2));
    globeGroup.add(pulseRing);

    // 6. Country 3D Beacon Pillars + Animated Converging Arcs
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
      const pillarH = 0.12 + Math.log1p(ratio * 4) * 0.42;
      const colorHex =
        pt.orders > 0
          ? 0xf59e0b
          : pt.countryCode === "VN"
            ? 0x2dd4bf
            : 0x38bdf8;

      const surfacePos = latLngToVec3(pt.lat, pt.lng, GLOBE_RADIUS);
      const normal = surfacePos.clone().normalize();

      const pillarGeo = new THREE.CylinderGeometry(0.016, 0.032, pillarH, 10);
      const pillarMat = new THREE.MeshPhongMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.65,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position
        .copy(surfacePos)
        .add(normal.clone().multiplyScalar(pillarH / 2));
      pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      globeGroup.add(pillar);

      // Glowing tip sphere
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.034, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      tip.position
        .copy(surfacePos)
        .add(normal.clone().multiplyScalar(pillarH + 0.015));
      globeGroup.add(tip);

      // Animated arc toward Vietnam Hub if different location
      if (pt.countryCode !== "VN") {
        const start = latLngToVec3(pt.lat, pt.lng, GLOBE_RADIUS + 0.025);
        const end = hubPos.clone();
        const dist = start.distanceTo(end);
        const mid = start
          .clone()
          .add(end)
          .multiplyScalar(0.5)
          .normalize()
          .multiplyScalar(GLOBE_RADIUS + Math.min(1.1, 0.25 + dist * 0.35));

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const curvePts = curve.getPoints(36);
        const lineGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
        const lineMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.45,
        });
        globeGroup.add(new THREE.Line(lineGeo, lineMat));

        const pulseMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.032, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        globeGroup.add(pulseMesh);
        arcPulses.push({
          mesh: pulseMesh,
          curve,
          t: Math.random(),
          speed: 0.0055 + Math.random() * 0.004,
        });
      }
    }

    // 7. Inertial Physics Drag-to-Rotate
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      targetRotRef.current = null;
      renderer.domElement.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      velY = dx * 0.0055;
      velX = dy * 0.0045;
      globeGroup.rotation.y += velY;
      globeGroup.rotation.x = Math.max(
        -1.05,
        Math.min(1.05, globeGroup.rotation.x + velX)
      );
    };
    const onPointerUp = () => {
      isDragging = false;
      renderer.domElement.style.cursor = "grab";
    };

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 520;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Animation loop
    let animId = 0;
    let pulsePhase = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (!isDragging) {
        if (targetRotRef.current) {
          globeGroup.rotation.x +=
            (targetRotRef.current.x - globeGroup.rotation.x) * 0.08;
          globeGroup.rotation.y +=
            (targetRotRef.current.y - globeGroup.rotation.y) * 0.08;
        } else {
          // Inertial physics damping + gentle idle spin
          globeGroup.rotation.y += velY + (prefersReduced ? 0 : 0.0018);
          globeGroup.rotation.x = Math.max(
            -1.05,
            Math.min(1.05, globeGroup.rotation.x + velX)
          );
          velX *= 0.93;
          velY *= 0.93;
        }
      }

      if (!prefersReduced) {
        pulsePhase = (pulsePhase + 0.025) % 1;
        const s = 1 + pulsePhase * 1.9;
        pulseRing.scale.set(s, s, 1);
        pulseRingMat.opacity = (1 - pulsePhase) * 0.85;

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
      renderer.dispose();
    };
  }, [data]);

  const topCountries = data.slice(0, 6);

  return (
    <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white shadow-lg lg:min-h-[480px]">
      {/* Top Floating Header */}
      <div className="pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-2 p-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-300">
            <Globe2 className="h-3 w-3" />
            Bản đồ truy cập 3D WebGL
          </div>
          <h3 className="mt-1 text-sm font-extrabold text-white">
            Phân bố quốc gia &amp; lưu lượng về Kho LyePet
          </h3>
          <p className="text-[11px] text-slate-400">
            Kéo xoay quả cầu 3D tự do · Bấm quốc gia để phóng góc nhìn &amp; lọc bảng tài khoản
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-2.5 py-1.5 text-[11px] backdrop-blur-xs">
          <span className="h-2 w-2 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf]" />
          <span className="text-slate-300">Kho trung tâm:</span>
          <strong className="text-teal-300">Việt Nam</strong>
        </div>
      </div>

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
        <div ref={mountRef} className="relative flex-1 min-h-[260px] w-full" />
      )}

      {/* Bottom Interactive Country Pills Overlay */}
      <div className="relative z-10 border-t border-slate-800/80 bg-slate-950/75 px-4 py-3 backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectCountry(null)}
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
                onClick={() =>
                  onSelectCountry(active ? null : c.countryCode)
                }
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
