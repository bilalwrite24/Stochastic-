import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectWebGLCapability } from './webglUtils';

interface FinancialGlobe3DProps {
  activeSymbol: string;
  activeExchange: string;
  prefer2D?: boolean;
  onSelectHubSymbol?: (symbol: string) => void;
}

const EXCHANGE_HUBS = [
  { name: 'PSX Karachi', symbol: 'HBL', lat: 24.86, lon: 67.01, color: '#10B981' },
  { name: 'NYSE / NASDAQ', symbol: 'AAPL', lat: 40.71, lon: -74.01, color: '#3B82F6' },
  { name: 'London LSE', symbol: 'MSFT', lat: 51.51, lon: -0.13, color: '#8B5CF6' },
  { name: 'Frankfurt XETRA', symbol: 'NVDA', lat: 50.11, lon: 8.68, color: '#38BDF8' },
  { name: 'Tokyo TSE', symbol: 'SPY', lat: 35.68, lon: 139.69, color: '#F59E0B' },
  { name: 'Singapore SGX', symbol: 'MEBL', lat: 1.35, lon: 103.82, color: '#A78BFA' },
];

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

export function FinancialGlobe3D({
  activeSymbol,
  activeExchange,
  prefer2D = false,
  onSelectHubSymbol,
}: FinancialGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const capability = useMemo(() => detectWebGLCapability(), []);
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>(
    prefer2D || !capability.supported ? '2d' : '3d'
  );
  const [hoveredHub, setHoveredHub] = useState<string | null>(null);

  useEffect(() => {
    if (prefer2D || !capability.supported) {
      setRenderMode('2d');
    }
  }, [prefer2D, capability.supported]);

  useEffect(() => {
    if (renderMode !== '3d') return;
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(260, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !capability.isSoftwareGl,
        alpha: true,
        powerPreference: capability.isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setRenderMode('2d');
      return;
    }

    renderer.setPixelRatio(capability.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.9, 4.15);

    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!capability.isSoftwareGl) {
      pmrem = new THREE.PMREMGenerator(renderer);
      envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 6.2;
    controls.autoRotate = !capability.prefersReducedMotion;
    controls.autoRotateSpeed = capability.isSoftwareGl ? 0.55 : 0.75;

    // 3-point lighting rig
    scene.add(new THREE.AmbientLight('#8fb3ff', 0.45));
    const keyLight = new THREE.DirectionalLight('#eff6ff', 1.6);
    keyLight.position.set(5, 4, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#8b5cf6', 0.9);
    fillLight.position.set(-5, -2, 3);
    scene.add(fillLight);

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const radius = 1.38;

    // Core dark glass sphere
    const coreGeo = new THREE.SphereGeometry(radius * 0.985, 40, 28);
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#0B1328',
      roughness: 0.35,
      metalness: 0.65,
      transparent: true,
      opacity: 0.92,
    });
    globeGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // Wireframe latitude/longitude shell
    const wireGeo = new THREE.SphereGeometry(radius * 1.004, 24, 16);
    const wireMat = new THREE.MeshBasicMaterial({
      color: '#3B82F6',
      wireframe: true,
      transparent: true,
      opacity: 0.2,
    });
    globeGroup.add(new THREE.Mesh(wireGeo, wireMat));

    // Fibonacci financial node cloud on surface
    const particleCount = capability.isSoftwareGl ? 240 : 620;
    const posArr = new Float32Array(particleCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < particleCount; i++) {
      const y = 1 - (i / (particleCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const rad = radius * 1.015;
      posArr[i * 3] = Math.cos(theta) * r * rad;
      posArr[i * 3 + 1] = y * rad;
      posArr[i * 3 + 2] = Math.sin(theta) * r * rad;
    }
    const ptsGeo = new THREE.BufferGeometry();
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const ptsMat = new THREE.PointsMaterial({
      color: '#60A5FA',
      size: 0.028,
      transparent: true,
      opacity: 0.65,
    });
    globeGroup.add(new THREE.Points(ptsGeo, ptsMat));

    // Orbital stochastic trajectory rings
    const ringConfigs = [
      { rad: 1.72, tiltX: 0.42, tiltZ: 0.25, color: '#3B82F6', opacity: 0.36 },
      { rad: 1.94, tiltX: -0.55, tiltZ: 0.48, color: '#8B5CF6', opacity: 0.28 },
    ];
    const orbitParticles: Array<{ mesh: THREE.Mesh; radius: number; speed: number; angle: number; tiltX: number; tiltZ: number }> = [];

    for (const rc of ringConfigs) {
      const rGeo = new THREE.TorusGeometry(rc.rad, 0.0045, 8, 96);
      const rMat = new THREE.MeshBasicMaterial({
        color: rc.color,
        transparent: true,
        opacity: rc.opacity,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.set(rc.tiltX, 0, rc.tiltZ);
      globeGroup.add(rMesh);

      const dotGeo = new THREE.SphereGeometry(0.036, 12, 12);
      const dotMat = new THREE.MeshBasicMaterial({ color: rc.color });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      globeGroup.add(dot);
      orbitParticles.push({
        mesh: dot,
        radius: rc.rad,
        speed: rc.tiltX > 0 ? 0.65 : -0.48,
        angle: 0,
        tiltX: rc.tiltX,
        tiltZ: rc.tiltZ,
      });
    }

    // Exchange hubs + great-circle connection arcs
    const hubVecs = EXCHANGE_HUBS.map((hub) => {
      const pos = latLonToVec3(hub.lat, hub.lon, radius * 1.025);
      const markerGeo = new THREE.SphereGeometry(0.044, 14, 14);
      const markerMat = new THREE.MeshBasicMaterial({ color: hub.color });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.position.copy(pos);
      globeGroup.add(marker);
      return { hub, pos };
    });

    // Connect Karachi (PSX) & New York & London & Tokyo & Singapore arcs
    const arcPairs: Array<[number, number, string]> = [
      [0, 1, '#10B981'],
      [0, 2, '#3B82F6'],
      [1, 2, '#60A5FA'],
      [2, 4, '#8B5CF6'],
      [0, 5, '#A78BFA'],
    ];

    for (const [iA, iB, col] of arcPairs) {
      const a = hubVecs[iA].pos;
      const b = hubVecs[iB].pos;
      const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.38);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const curvePts = curve.getPoints(36);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
      const arcMat = new THREE.LineBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.62,
      });
      globeGroup.add(new THREE.Line(arcGeo, arcMat));
    }

    let rafId = 0;
    let lastDraw = 0;
    let disposed = false;
    const minIntervalMs = capability.isSoftwareGl ? 65 : 16;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (now - lastDraw < minIntervalMs) return;
      const dt = Math.min(0.05, (now - (lastDraw || now)) / 1000);
      lastDraw = now;

      if (!capability.prefersReducedMotion) {
        for (const op of orbitParticles) {
          op.angle += op.speed * dt;
          const v = new THREE.Vector3(Math.cos(op.angle) * op.radius, Math.sin(op.angle) * op.radius, 0);
          v.applyEuler(new THREE.Euler(op.tiltX, 0, op.tiltZ));
          op.mesh.position.copy(v);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
    };
  }, [renderMode, capability]);

  return (
    <div className="relative h-full min-h-[300px] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#070C1A]">
      {renderMode === '3d' ? (
        <div
          ref={mountRef}
          aria-label="Interactive 3D global market stochastic network globe"
          className="h-[300px] w-full cursor-grab active:cursor-grabbing sm:h-[340px]"
        />
      ) : (
        /* Clean 2D Vector Globe Fallback */
        <div className="flex h-[300px] w-full items-center justify-center p-6 sm:h-[340px]">
          <svg viewBox="0 0 360 220" className="h-full w-full max-w-[380px]" role="img" aria-label="Global exchange network map">
            <circle cx="180" cy="110" r="82" fill="#0B1328" stroke="rgba(59,130,246,0.35)" strokeWidth="1.5" />
            <ellipse cx="180" cy="110" rx="82" ry="30" fill="none" stroke="rgba(59,130,246,0.22)" strokeDasharray="3 3" />
            <ellipse cx="180" cy="110" rx="34" ry="82" fill="none" stroke="rgba(139,92,246,0.22)" strokeDasharray="3 3" />
            <path d="M126 95 Q180 48 232 98" fill="none" stroke="#10B981" strokeWidth="1.5" opacity="0.7" />
            <path d="M126 95 Q180 142 246 116" fill="none" stroke="#3B82F6" strokeWidth="1.5" opacity="0.7" />
            <circle cx="126" cy="95" r="4.5" fill="#3B82F6" />
            <circle cx="232" cy="98" r="4.5" fill="#10B981" />
            <circle cx="176" cy="78" r="4" fill="#8B5CF6" />
            <circle cx="256" cy="112" r="4" fill="#F59E0B" />
          </svg>
        </div>
      )}

      {/* Top Overlay Badge + 2D/3D Switch (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
        <div className="rounded-lg border border-white/[0.1] bg-[#060A13]/90 px-2.5 py-1 text-[11px] font-mono text-slate-300">
          {activeExchange} · <span className="text-blue-300 font-semibold">{activeSymbol}</span>
        </div>
        {capability.supported && (
          <button
            type="button"
            onClick={() => setRenderMode((m) => (m === '3d' ? '2d' : '3d'))}
            className="pointer-events-auto rounded-lg border border-white/[0.12] bg-[#060A13]/90 px-2.5 py-1 font-mono text-[11px] text-slate-200 hover:border-blue-400/50 hover:text-white"
          >
            {renderMode === '3d' ? 'Switch 2D' : 'Launch 3D'}
          </button>
        )}
      </div>

      {/* Bottom Interactive Exchange Hubs */}
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-[#060A13]/90 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {EXCHANGE_HUBS.slice(0, 4).map((hub) => (
            <button
              key={hub.symbol}
              type="button"
              onMouseEnter={() => setHoveredHub(hub.name)}
              onMouseLeave={() => setHoveredHub(null)}
              onClick={() => onSelectHubSymbol?.(hub.symbol)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-slate-300 hover:bg-white/[0.06] hover:text-white"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: hub.color }} />
              <span>{hub.symbol}</span>
            </button>
          ))}
        </div>
        <span className="text-[10px] text-slate-400 truncate">
          {hoveredHub ?? (renderMode === '3d' ? 'Drag to orbit · Scroll to zoom' : '2D Network View')}
        </span>
      </div>
    </div>
  );
}
