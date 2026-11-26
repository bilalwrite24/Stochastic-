import { useEffect, useRef } from 'react';

/**
 * Lightweight, GPU-composited cursor-following radial spotlight.
 * Uses pointer-events: none and respects prefers-reduced-motion so it never
 * interferes with clicking, scrolling, text selection, or charts.
 */
export function CursorSpotlight() {
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.3;
    let currentX = targetX;
    let currentY = targetY;
    let rafId = 0;

    if (glowRef.current) {
      glowRef.current.style.transform = `translate3d(${currentX - 320}px, ${currentY - 320}px, 0)`;
    }

    const tick = () => {
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.16;
      currentY += dy * 0.16;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${currentX - 320}px, ${currentY - 320}px, 0)`;
      }
      if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener('mousemove', onMove, { passive: true });

    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        ref={glowRef}
        className="h-[640px] w-[640px] rounded-full opacity-45 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(59,130,246,0.14) 0%, rgba(139,92,246,0.07) 36%, rgba(6,10,19,0) 70%)',
        }}
      />
    </div>
  );
}
