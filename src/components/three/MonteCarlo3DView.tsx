import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SimulationResult } from '../../math/gbmEngine';
import { formatCurrencyPrice } from '../../data/marketCatalog';
import { detectWebGLCapability } from './webglUtils';
import { RotateCcw } from 'lucide-react';

interface MonteCarlo3DViewProps {
  ticker: string;
  currency: string;
  simulation: SimulationResult;
  onSwitchTo2D?: () => void;
}

export function MonteCarlo3DView({
  ticker,
  currency,
  simulation,
  onSwitchTo2D,
}: MonteCarlo3DViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const capability = useMemo(() => detectWebGLCapability(), []);
  const [webglFailed, setWebglFailed] = useState(false);

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(4.8, 2.7, 5.2);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  useEffect(() => {
    if (!capability.supported) {
      setWebglFailed(true);
      return;
    }
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(340, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !capability.isSoftwareGl,
        alpha: true,
        powerPreference: capability.isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(capability.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(4.8, 2.7, 5.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.8;
    controls.maxDistance = 12;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight('#93c5fd', 0.7));
    const dirLight = new THREE.DirectionalLight('#ffffff', 1.2);
    dirLight.position.set(4, 6, 4);
    scene.add(dirLight);

    // Base grid floor (Time X vs Path Index Z)
    const grid = new THREE.GridHelper(6.4, 16, '#1E3A8A', '#172554');
    grid.position.y = -1.6;
    scene.add(grid);

    const { samplePaths, percentileSeries, config, histogram } = simulation;
    const maxPaths = Math.min(capability.isSoftwareGl ? 45 : 85, samplePaths.length);
    const horizon = Math.max(1, config.horizonDays);
    const stride = Math.max(1, Math.floor(horizon / 48));

    // Find Y range
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of percentileSeries) {
      if (s.p5 < minY) minY = s.p5;
      if (s.p95 > maxY) maxY = s.p95;
    }
    for (let p = 0; p < maxPaths; p++) {
      const path = samplePaths[p];
      for (let d = 0; d <= horizon; d += stride) {
        if (path[d] < minY) minY = path[d];
        if (path[d] > maxY) maxY = path[d];
      }
    }
    const ySpan = Math.max(1e-6, maxY - minY);

    const mapX = (day: number) => -2.8 + (day / horizon) * 5.2;
    const mapY = (price: number) => -1.35 + ((price - minY) / ySpan) * 2.85;
    const mapZ = (pathIdx: number, total: number) =>
      total <= 1 ? 0 : -2.1 + (pathIdx / (total - 1)) * 4.2;

    // 1. Sample 3D trajectories spread cleanly across depth axis Z
    for (let p = 0; p < maxPaths; p++) {
      const path = samplePaths[p];
      const zVal = mapZ(p, maxPaths);
      const pts: THREE.Vector3[] = [];
      for (let d = 0; d <= horizon; d += stride) {
        pts.push(new THREE.Vector3(mapX(d), mapY(path[d]), zVal));
      }
      if ((horizon % stride) !== 0) {
        pts.push(new THREE.Vector3(mapX(horizon), mapY(path[horizon]), zVal));
      }
      const endPrice = path[horizon];
      const color = endPrice >= config.s0 ? '#10B981' : '#EF4444';
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.38,
      });
      scene.add(new THREE.Line(geo, mat));
    }

    // 2. Highlighted Median (P50), P95, and P5 spine ribbons at z = 0..2.35
    const addSpineLine = (accessor: (d: number) => number, z: number, color: string) => {
      const pts: THREE.Vector3[] = [];
      for (let d = 0; d <= horizon; d += stride) {
        pts.push(new THREE.Vector3(mapX(d), mapY(accessor(d)), z));
      }
      pts.push(new THREE.Vector3(mapX(horizon), mapY(accessor(horizon)), z));
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.022, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({ color });
      scene.add(new THREE.Mesh(tubeGeo, tubeMat));
    };

    addSpineLine((d) => percentileSeries[d].p50, 0, '#F8FAFC');
    addSpineLine((d) => percentileSeries[d].p95, 2.25, '#34D399');
    addSpineLine((d) => percentileSeries[d].p5, -2.25, '#F87171');

    // 3. Terminal histogram bar ridge along X = +2.65
    const maxCount = Math.max(1, ...histogram.map((b) => b.count));
    histogram.forEach((bin) => {
      if (bin.count <= 0) return;
      const barLen = Math.max(0.08, (bin.count / maxCount) * 1.4);
      const yPos = mapY(bin.midpoint);
      const boxGeo = new THREE.BoxGeometry(barLen, 0.085, 0.55);
      const boxMat = new THREE.MeshStandardMaterial({
        color: bin.midpoint >= config.s0 ? '#3B82F6' : '#EF4444',
        transparent: true,
        opacity: 0.72,
        roughness: 0.4,
      });
      const mesh = new THREE.Mesh(boxGeo, boxMat);
      mesh.position.set(2.55 + barLen * 0.5, yPos, 0);
      scene.add(mesh);
    });

    let rafId = 0;
    let lastDraw = 0;
    let disposed = false;
    const minIntervalMs = capability.isSoftwareGl ? 65 : 16;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (now - lastDraw < minIntervalMs) return;
      lastDraw = now;
      controls.update();
      renderer.render(scene, camera);
    };

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(340, container.clientHeight);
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
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
    };
  }, [simulation, capability]);

  if (webglFailed) {
    return (
      <div className="flex h-[410px] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium text-slate-200">
          3D WebGL viewport is unavailable on this browser device.
        </p>
        <p className="text-xs text-slate-400">
          {ticker} P50 = {formatCurrencyPrice(simulation.empirical.median, currency)} · P5–P95 ={' '}
          {formatCurrencyPrice(simulation.empirical.p5, currency)} to{' '}
          {formatCurrencyPrice(simulation.empirical.p95, currency)}
        </p>
        {onSwitchTo2D && (
          <button
            type="button"
            onClick={onSwitchTo2D}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Return to 2D Trajectory Chart
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            3D Monte Carlo Trajectory Space
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {ticker} ({currency}) · Time (X) × Price (Y) × Path Depth (Z) + Terminal Density Wall
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetCamera}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-400/40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Camera</span>
          </button>
          {onSwitchTo2D && (
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="rounded-lg border border-blue-500/40 bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-500/25"
            >
              2D Fan View
            </button>
          )}
        </div>
      </div>

      <div
        ref={mountRef}
        aria-label={`3D Monte Carlo trajectory space for ${ticker}`}
        className="h-[390px] w-full cursor-grab bg-[#060B17] active:cursor-grabbing sm:h-[420px]"
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-2.5 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-4 bg-white" />
            Median P50 Spine ({formatCurrencyPrice(simulation.empirical.median, currency)})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-4 bg-emerald-400" />
            P95 ({formatCurrencyPrice(simulation.empirical.p95, currency)})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-4 bg-red-400" />
            P5 ({formatCurrencyPrice(simulation.empirical.p5, currency)})
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Drag to orbit · Scroll to zoom
        </span>
      </div>
    </div>
  );
}
