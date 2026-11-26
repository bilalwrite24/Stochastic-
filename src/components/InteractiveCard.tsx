import { useRef, type ReactNode, type MouseEvent } from 'react';

interface InteractiveCardProps {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article';
  hoverLift?: boolean;
}

/**
 * Single-elevation glassmorphic surface with mouse-tracked hairline border highlight.
 */
export function InteractiveCard({
  children,
  className = '',
  as: Tag = 'div',
  hoverLift = false,
}: InteractiveCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    const sheen = sheenRef.current;
    if (!el || !sheen) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    sheen.style.opacity = '1';
    sheen.style.background = `radial-gradient(280px circle at ${x}px ${y}px, rgba(59, 130, 246, 0.14), rgba(139, 92, 246, 0.05) 45%, transparent 72%)`;
  };

  const handleMouseLeave = () => {
    if (sheenRef.current) {
      sheenRef.current.style.opacity = '0';
    }
  };

  return (
    <Tag
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B1222]/92 transition-[transform,border-color] duration-200 ease-out hover:border-blue-400/30 ${
        hoverLift ? 'hover:-translate-y-0.5' : ''
      } ${className}`}
    >
      <div
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
      />
      <div className="relative z-10">{children}</div>
    </Tag>
  );
}
