import { memo, useEffect, useRef } from 'react';
import { HARDWARE_HOTSPOTS } from './hardwareHotspots';

interface HardwareSchematicCardProps {
  variant: 'benchtop' | 'commercial';
  selectedId: number;
  hoveredId?: number | null;
  onSelect: (id: number) => void;
  onHover?: (id: number | null) => void;
}

interface CalloutGeometry {
  id: number;
  badgeX: number;
  badgeY: number;
  side: 'left' | 'right';
  targetX: number;
  targetY: number;
  label: string;
}

const BENCHTOP_CALLOUTS: readonly CalloutGeometry[] = [
  { id: 1, badgeX: 28, badgeY: 74, side: 'left', targetX: 222, targetY: 108, label: '20 L Tank' },
  { id: 2, badgeX: 28, badgeY: 206, side: 'left', targetX: 194, targetY: 226, label: '12 V PWM Pump' },
  { id: 5, badgeX: 28, badgeY: 292, side: 'left', targetX: 306, targetY: 222, label: 'SS Pressure' },
  { id: 3, badgeX: 612, badgeY: 66, side: 'right', targetX: 358, targetY: 132, label: 'ESP32 DevKit' },
  { id: 4, badgeX: 612, badgeY: 134, side: 'right', targetX: 406, targetY: 162, label: 'ADS1115 ADC' },
  { id: 6, badgeX: 612, badgeY: 286, side: 'right', targetX: 398, targetY: 256, label: 'Flow + Laterals' },
];

const COMMERCIAL_CALLOUTS: readonly CalloutGeometry[] = [
  { id: 1, badgeX: 28, badgeY: 62, side: 'left', targetX: 212, targetY: 88, label: '10 W Solar' },
  { id: 2, badgeX: 28, badgeY: 132, side: 'left', targetX: 286, targetY: 158, label: 'IP65 + LiFePO4' },
  { id: 5, badgeX: 28, badgeY: 274, side: 'left', targetX: 230, targetY: 210, label: 'Anti-Silt G1/4' },
  { id: 4, badgeX: 612, badgeY: 66, side: 'right', targetX: 444, targetY: 78, label: 'A7670C 4G' },
  { id: 3, badgeX: 612, badgeY: 146, side: 'right', targetX: 412, targetY: 152, label: 'ESP32 PCB' },
  { id: 6, badgeX: 612, badgeY: 286, side: 'right', targetX: 358, targetY: 278, label: 'DN40 + Unions' },
];

// Deterministic tiny bubbles inside the 20 L recirculating acrylic tank
const TANK_BUBBLES = [
  { cx: 230, offset: 0.08, r: 2.0 },
  { cx: 244, offset: 0.34, r: 1.5 },
  { cx: 258, offset: 0.62, r: 2.2 },
  { cx: 272, offset: 0.21, r: 1.6 },
  { cx: 282, offset: 0.78, r: 1.9 },
] as const;

// 4 parallel 16 mm black drip laterals branching off the benchtop PVC manifold
const BENCH_LATERALS = [
  { sx: 300, sy: 252, ex: 368, ey: 286 },
  { sx: 320, sy: 242, ex: 388, ey: 276 },
  { sx: 340, sy: 232, ex: 408, ey: 266 },
  { sx: 360, sy: 222, ex: 428, ey: 256 },
] as const;

function CalloutLayer({
  callouts,
  activeId,
  onSelect,
  onHover,
  activeRingRef,
}: {
  callouts: readonly CalloutGeometry[];
  activeId: number;
  onSelect: (id: number) => void;
  onHover?: (id: number | null) => void;
  activeRingRef: React.MutableRefObject<SVGCircleElement | null>;
}) {
  return (
    <g>
      {callouts.map((c) => {
        const isActive = c.id === activeId;
        const isLeft = c.side === 'left';
        const lineStartX = isLeft ? c.badgeX + 16 : c.badgeX - 16;
        const labelX = isLeft ? c.badgeX + 22 : c.badgeX - 22;
        const anchor = isLeft ? 'start' : 'end';
        const spot = HARDWARE_HOTSPOTS.find((h) => h.id === c.id);
        const kneeX = isLeft
          ? Math.max(lineStartX + 42, Math.min(c.targetX - 18, 168))
          : Math.min(lineStartX - 42, Math.max(c.targetX + 18, 468));

        return (
          <g
            key={c.id}
            role="button"
            tabIndex={0}
            aria-label={`Inspect hotspot ${c.id}: ${spot?.title ?? c.label}`}
            aria-pressed={isActive}
            onClick={() => onSelect(c.id)}
            onMouseEnter={() => onHover?.(c.id)}
            onMouseLeave={() => onHover?.(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(c.id);
              }
            }}
            className="cursor-pointer focus:outline-none"
          >
            {/* Leader line with subtle elbow */}
            <polyline
              points={`${lineStartX},${c.badgeY} ${kneeX},${c.badgeY} ${c.targetX},${c.targetY}`}
              fill="none"
              stroke={isActive ? '#22D3EE' : '#64748B'}
              strokeWidth={isActive ? 1.8 : 1.15}
              strokeOpacity={isActive ? 0.95 : 0.72}
              strokeLinejoin="round"
            />
            {/* Target dot right on the hardware component */}
            {isActive && (
              <circle
                cx={c.targetX}
                cy={c.targetY}
                r="7.5"
                fill="#22D3EE"
                fillOpacity="0.22"
                stroke="#22D3EE"
                strokeWidth="1.2"
              />
            )}
            <circle
              cx={c.targetX}
              cy={c.targetY}
              r={isActive ? 3.5 : 2.6}
              fill={isActive ? '#67E8F9' : '#CBD5E1'}
              stroke="#0B1117"
              strokeWidth="0.9"
            />

            {/* Short concise label pill positioned cleanly beside the badge */}
            <text
              x={labelX}
              y={c.badgeY - 14}
              textAnchor={anchor}
              fill={isActive ? '#E0F2FE' : '#CBD5E1'}
              fontSize="10.8"
              fontWeight={isActive ? '700' : '600'}
              fontFamily="'Inter', system-ui, sans-serif"
            >
              {c.label}
            </text>

            {/* Pulsing active ring around numbered circular badge (driven by rAF) */}
            {isActive && (
              <circle
                ref={activeRingRef}
                cx={c.badgeX}
                cy={c.badgeY}
                r="17"
                fill="none"
                stroke="#22D3EE"
                strokeWidth="1.9"
                strokeOpacity="0.85"
              />
            )}

            {/* Numbered circular interactive badge (1-6) */}
            <circle
              cx={c.badgeX}
              cy={c.badgeY}
              r="13.5"
              fill={isActive ? '#22D3EE' : '#0B1117'}
              fillOpacity={isActive ? 1 : 0.92}
              stroke={isActive ? '#FFFFFF' : '#38BDF8'}
              strokeWidth={isActive ? 1.8 : 1.3}
            />
            <text
              x={c.badgeX}
              y={c.badgeY + 4.3}
              textAnchor="middle"
              fill={isActive ? '#0B1117' : '#BAE6FD'}
              fontSize="12.5"
              fontWeight="700"
              fontFamily="'JetBrains Mono', ui-monospace, monospace"
            >
              {c.id}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function HardwareSchematicCardInner({
  variant,
  selectedId,
  hoveredId = null,
  onSelect,
  onHover,
}: HardwareSchematicCardProps) {
  const isBench = variant === 'benchtop';
  const activeId = hoveredId ?? selectedId;

  // Single rAF micro-animation loop per schematic (zero setState, zero CSS resets)
  const flowPhaseRef = useRef(0);
  const ambientPhaseRef = useRef(0);

  const flowRefs = useRef<Array<SVGPathElement | SVGLineElement | null>>([]);
  const ledRef = useRef<SVGCircleElement | null>(null);
  const ledHaloRef = useRef<SVGCircleElement | null>(null);
  const bubbleRefs = useRef<Array<SVGCircleElement | null>>([]);
  const ripplePathRef = useRef<SVGPathElement | null>(null);
  const dropRefs = useRef<Array<SVGCircleElement | null>>([]);
  const dropRingRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const signalArcRefs = useRef<Array<SVGPathElement | null>>([]);
  const activeRingRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;
    let lastTime = performance.now();

    const applyFrame = (staticMode: boolean) => {
      const flowOff = (-flowPhaseRef.current).toFixed(2);
      const flowOffAlt = (-(flowPhaseRef.current + 3) % 28).toFixed(2);
      for (let i = 0; i < flowRefs.current.length; i += 1) {
        const el = flowRefs.current[i];
        if (el) el.setAttribute('stroke-dashoffset', !isBench && i === 1 ? flowOffAlt : flowOff);
      }

      if (activeRingRef.current) {
        const rt = staticMode ? 0.25 : (ambientPhaseRef.current * 0.85) % 1;
        activeRingRef.current.setAttribute('r', (14.5 + rt * 9.5).toFixed(2));
        activeRingRef.current.setAttribute('stroke-opacity', ((1 - rt) * 0.82).toFixed(3));
      }

      const pulse = staticMode ? 0.85 : 0.55 + 0.45 * Math.sin(ambientPhaseRef.current * 2.8);
      if (ledRef.current) ledRef.current.setAttribute('opacity', pulse.toFixed(3));
      if (ledHaloRef.current) ledHaloRef.current.setAttribute('opacity', (pulse * 0.55).toFixed(3));

      if (isBench) {
        for (let i = 0; i < bubbleRefs.current.length; i += 1) {
          const b = bubbleRefs.current[i];
          const spec = TANK_BUBBLES[i];
          if (!b || !spec) continue;
          const t = staticMode ? spec.offset : (ambientPhaseRef.current * 0.24 + spec.offset) % 1;
          const cy = 182 - t * 62;
          const cx = spec.cx + Math.sin(t * Math.PI * 2 + i) * 2.2;
          b.setAttribute('cx', cx.toFixed(2));
          b.setAttribute('cy', cy.toFixed(2));
          b.setAttribute('opacity', (Math.sin(t * Math.PI) * 0.65).toFixed(3));
        }
        if (ripplePathRef.current) {
          const shift = staticMode ? 0 : Math.sin(ambientPhaseRef.current * 2.2) * 1.4;
          ripplePathRef.current.setAttribute(
            'd',
            `M210,126 Q230,${(121 + shift).toFixed(2)} 252,${(125 - shift * 0.5).toFixed(2)} Q274,${(129 + shift).toFixed(2)} 294,125`,
          );
        }
        for (let i = 0; i < dropRefs.current.length; i += 1) {
          const d = dropRefs.current[i];
          const r = dropRingRefs.current[i];
          const t = staticMode ? (0.3 + i * 0.21) % 1 : (ambientPhaseRef.current * 0.68 + i * 0.26) % 1;
          if (d) {
            const ft = Math.min(1, t / 0.72);
            const dy = ft * ft * 12;
            const op = t < 0.72 ? Math.min(1, ft * 4) : 0;
            d.setAttribute('transform', `translate(0, ${dy.toFixed(2)})`);
            d.setAttribute('opacity', op.toFixed(3));
          }
          if (r) {
            if (t >= 0.6) {
              const rt = (t - 0.6) / 0.4;
              r.setAttribute('rx', (2 + rt * 7.5).toFixed(2));
              r.setAttribute('ry', (1 + rt * 3.2).toFixed(2));
              r.setAttribute('opacity', ((1 - rt) * 0.75).toFixed(3));
            } else {
              r.setAttribute('opacity', '0');
            }
          }
        }
      } else {
        for (let i = 0; i < signalArcRefs.current.length; i += 1) {
          const arc = signalArcRefs.current[i];
          if (!arc) continue;
          const st = staticMode ? i * 0.35 : (ambientPhaseRef.current * 0.35 + i * 0.33) % 1;
          const sc = 0.8 + st * 1.25;
          const op = Math.sin(st * Math.PI) * 0.8 * (1 - st * 0.4);
          arc.setAttribute('transform', `translate(444, 62) scale(${sc.toFixed(3)})`);
          arc.setAttribute('opacity', op.toFixed(3));
        }
      }
    };

    if (prefersReduced) {
      applyFrame(true);
      return;
    }

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
      lastTime = now;
      flowPhaseRef.current = (flowPhaseRef.current + 44 * dt) % 28;
      ambientPhaseRef.current = (ambientPhaseRef.current + dt) % 1000;
      applyFrame(false);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isBench]);

  return (
    <div
      className={`panel-card flex flex-col rounded-xl p-3.5 ${
        isBench ? 'border-cyan-500/35' : 'border-amber-500/35'
      }`}
    >
      {/* Single-row aligned header (amber badge cleanly on one line) */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[13.5px] font-semibold tracking-tight text-white">
            {isBench
              ? 'Sem-2 Benchtop Testbed (₹3,723)'
              : 'Commercial Solar 4G Pod (₹3,730 @ 1k)'}
          </h2>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {isBench
              ? 'Closed-loop lab rig · 4 × 16 mm laterals'
              : '40–63 mm PVC sub-mainline · IP65 outdoor'}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wide ${
            isBench
              ? 'border-cyan-500/40 bg-cyan-500/12 text-cyan-200'
              : 'border-amber-500/40 bg-amber-500/12 text-amber-200'
          }`}
        >
          {isBench ? 'LAB PROTOTYPE · 1/2" RIG' : 'FIELD-READY · 40–63 mm PVC'}
        </span>
      </div>

      {/* Seamless Transparent Pure-SVG Isometric Schematic */}
      <div className="relative w-full">
        {isBench ? (
          <svg
            viewBox="0 0 640 340"
            preserveAspectRatio="xMidYMid meet"
            className="block h-auto w-full select-none"
            role="img"
            aria-label="Illustrated 2.5D isometric schematic of the Semester 2 benchtop recirculating drip-irrigation testbed"
          >
            <defs>
              <filter id="hwGlowB" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.0" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <radialGradient id="benchShadow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#000000" stopOpacity="0.6" />
                <stop offset="70%" stopColor="#000000" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="aluTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="48%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="aluEdgeL" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#64748B" />
                <stop offset="100%" stopColor="#334155" />
              </linearGradient>
              <linearGradient id="aluEdgeR" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="acrylicWall" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.08" />
              </linearGradient>
              <linearGradient id="tankWaterL" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0.72" />
              </linearGradient>
              <linearGradient id="tankWaterR" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#0E7490" stopOpacity="0.68" />
              </linearGradient>
              <linearGradient id="whitePvc" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="45%" stopColor="#CBD5E1" />
                <stop offset="100%" stopColor="#64748B" />
              </linearGradient>
              <linearGradient id="steelVert" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="32%" stopColor="#F1F5F9" />
                <stop offset="68%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#334155" />
              </linearGradient>
              <linearGradient id="panelAcrylic" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient id="pcbGreen" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#15803D" />
                <stop offset="100%" stopColor="#14532D" />
              </linearGradient>
              <linearGradient id="pcbBlue" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E3A8A" />
              </linearGradient>
              <radialGradient id="espLedGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Ambient drop shadow beneath baseplate */}
            <ellipse cx="320" cy="306" rx="205" ry="26" fill="url(#benchShadow)" />

            {/* Rubber leveling feet */}
            {[
              [142, 238],
              [314, 323],
              [496, 232],
            ].map(([fx, fy], idx) => (
              <ellipse key={idx} cx={fx} cy={fy} rx="9" ry="4" fill="#0A0F14" stroke="#334155" strokeWidth="0.9" />
            ))}

            {/* Dark-aluminum isometric lab baseplate */}
            <polygon points="128,220 314,313 314,327 128,234" fill="url(#aluEdgeL)" stroke="#0F172A" strokeWidth="1" />
            <polygon points="314,313 512,214 512,228 314,327" fill="url(#aluEdgeR)" stroke="#0F172A" strokeWidth="1" />
            <polygon points="128,220 326,121 512,214 314,313" fill="url(#aluTop)" stroke="#64748B" strokeWidth="1.2" />
            {/* Subtle aluminum slot lines */}
            <line x1="158" y1="226" x2="328" y2="141" stroke="#94A3B8" strokeWidth="0.6" strokeOpacity="0.18" />
            <line x1="298" y1="296" x2="482" y2="204" stroke="#94A3B8" strokeWidth="0.6" strokeOpacity="0.18" />

            {/* ====== HOTSPOT 1: 20 L Translucent Acrylic Recirculating Tank ====== */}
            <g>
              {/* Soft cast shadow */}
              <polygon points="200,174 252,200 306,173 254,147" fill="#0B1117" opacity="0.45" />
              {/* Back acrylic walls */}
              <polygon points="204,72 252,48 252,150 204,174" fill="#0C4A6E" fillOpacity="0.18" stroke="#7DD3FC" strokeOpacity="0.3" strokeWidth="0.9" />
              <polygon points="252,48 300,72 300,174 252,150" fill="#0C4A6E" fillOpacity="0.12" stroke="#7DD3FC" strokeOpacity="0.28" strokeWidth="0.9" />
              {/* Glowing cyan water (~65% filled) */}
              <polygon points="205,123 252,147 252,197 205,173" fill="url(#tankWaterL)" />
              <polygon points="252,147 299,123 299,173 252,197" fill="url(#tankWaterR)" />
              <polygon points="205,123 252,99 299,123 252,147" fill="#7DD3FC" fillOpacity="0.58" stroke="#E0F2FE" strokeWidth="1" strokeOpacity="0.7" />
              {/* Subtle animated water surface ripple */}
              <path
                ref={ripplePathRef}
                d="M210,126 Q230,121 252,125 Q274,129 294,125"
                fill="none"
                stroke="#ECFEFF"
                strokeWidth="1.2"
                strokeOpacity="0.72"
              />
              {/* Rising micro-bubbles */}
              {TANK_BUBBLES.map((b, i) => (
                <circle
                  key={`tb-${i}`}
                  ref={(el) => {
                    bubbleRefs.current[i] = el;
                  }}
                  cx={b.cx}
                  cy={160}
                  r={b.r}
                  fill="#ECFEFF"
                  opacity="0"
                />
              ))}
              {/* Front translucent acrylic walls */}
              <polygon points="204,72 252,96 252,198 204,174" fill="url(#acrylicWall)" stroke="#BAE6FD" strokeWidth="1.15" strokeOpacity="0.65" />
              <polygon points="252,96 300,72 300,174 252,198" fill="url(#acrylicWall)" stroke="#BAE6FD" strokeWidth="1.15" strokeOpacity="0.52" />
              {/* Tank top plate + blue screw cap */}
              <polygon points="204,72 252,48 300,72 252,96" fill="#E0F2FE" fillOpacity="0.22" stroke="#E0F2FE" strokeWidth="1.1" strokeOpacity="0.75" />
              <ellipse cx="252" cy="70" rx="14" ry="7" fill="#0284C7" stroke="#0F172A" strokeWidth="1" />
              <ellipse cx="252" cy="66" rx="14" ry="7" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="0.9" />
              {/* Specular edge glint & graduation ticks */}
              <line x1="210" y1="80" x2="210" y2="168" stroke="#FFFFFF" strokeWidth="2.2" strokeOpacity="0.24" strokeLinecap="round" />
              {[112, 134, 156, 178].map((ty, i) => (
                <g key={ty} opacity="0.65">
                  <line x1="242" y1={ty} x2="249" y2={ty + 3.5} stroke="#E0F2FE" strokeWidth="0.9" />
                  <text x="228" y={ty - 2} fill="#E0F2FE" fontSize="6.5" fontFamily="'JetBrains Mono', monospace">
                    {(4 - i) * 5}L
                  </text>
                </g>
              ))}
            </g>

            {/* Suction pipe: tank bottom -> pump intake */}
            <path d="M236,189 L220,214" fill="none" stroke="#0F172A" strokeWidth="9" strokeLinecap="round" />
            <path d="M236,189 L220,214" fill="none" stroke="#CBD5E1" strokeWidth="6.5" strokeLinecap="round" />
            <path
              ref={(el) => {
                flowRefs.current[0] = el;
              }}
              d="M236,189 L220,214"
              fill="none"
              stroke="#22D3EE"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeDasharray="6 22"
              filter="url(#hwGlowB)"
            />

            {/* ====== HOTSPOT 2: 12 V 60 W Diaphragm Pump + Green PWM PCB ====== */}
            <g>
              <ellipse cx="196" cy="236" rx="34" ry="12" fill="#0B1117" opacity="0.48" />
              {/* Black motor cylinder */}
              <path d="M168,214 L208,194 L224,202 L184,222 Z" fill="#334155" stroke="#0F172A" strokeWidth="1" />
              <path d="M168,214 L184,222 L184,240 L168,232 Z" fill="#1E293B" stroke="#0F172A" strokeWidth="1" />
              <path d="M184,222 L224,202 L224,220 L184,240 Z" fill="#0F172A" stroke="#334155" strokeWidth="0.9" />
              {/* Metallic pump head end-cap */}
              <ellipse cx="220" cy="214" rx="10" ry="12" fill="#1E293B" stroke="#64748B" strokeWidth="1.2" />
              <circle cx="220" cy="214" r="4.5" fill="#475569" stroke="#94A3B8" strokeWidth="0.9" />
              {/* Green PWM motor driver PCB */}
              <polygon points="168,244 196,230 222,243 194,257" fill="url(#pcbGreen)" stroke="#4ADE80" strokeWidth="0.8" />
              <rect x="192" y="236" width="8" height="8" rx="1.2" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="0.6" />
              <rect x="181" y="241" width="6" height="6" rx="1" fill="#111827" />
              {/* Neat red & black power leads */}
              <path d="M174,230 Q162,238 176,244" fill="none" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M179,233 Q168,242 183,248" fill="none" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
            </g>

            {/* ====== HOTSPOT 3 & 4: Upright Acrylic Panel + ESP32 DevKit + Blue ADS1115 ====== */}
            <g>
              {/* Aluminum mounting brackets */}
              <polygon points="326,174 338,180 338,190 326,184" fill="#94A3B8" stroke="#1E293B" strokeWidth="0.9" />
              <polygon points="424,223 436,229 436,239 424,233" fill="#94A3B8" stroke="#1E293B" strokeWidth="0.9" />
              {/* Dark upright acrylic board */}
              <polygon
                points="324,84 438,141 438,231 324,174"
                fill="url(#panelAcrylic)"
                stroke="#38BDF8"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              {/* ESP32 DevKit V1 (left board) */}
              <g>
                <polygon points="338,108 378,128 378,178 338,158" fill="#111827" stroke="#475569" strokeWidth="1" />
                {/* Brushed metallic RF shield */}
                <polygon points="344,116 371,129.5 371,152 344,138.5" fill="url(#steelVert)" stroke="#334155" strokeWidth="0.8" />
                {/* Gold pin headers */}
                {[120, 128, 136, 144, 152, 160].map((py, i) => (
                  <circle key={`p-${i}`} cx="341" cy={py - 4 + i * 0.4} r="1.2" fill="#FBBF24" />
                ))}
                {/* Silver micro-USB port */}
                <polygon points="354,162 365,167.5 365,173 354,167.5" fill="#CBD5E1" stroke="#334155" strokeWidth="0.7" />
                {/* Pulsing cyan ESP32 status LED */}
                <circle ref={ledHaloRef} cx="364" cy="158" r="7" fill="url(#espLedGlow)" opacity="0.6" />
                <circle ref={ledRef} cx="364" cy="158" r="2.3" fill="#22D3EE" />
              </g>

              {/* Blue 16-bit ADS1115 ADC Breakout Board (right board) */}
              <g>
                <polygon points="390,144 426,162 426,196 390,178" fill="url(#pcbBlue)" stroke="#93C5FD" strokeWidth="0.9" />
                {/* Black TSSOP-10 IC chip */}
                <polygon points="402,158 416,165 416,178 402,171" fill="#0F172A" stroke="#64748B" strokeWidth="0.7" />
                {[152, 158, 164, 170, 176].map((py, i) => (
                  <circle key={`ap-${i}`} cx="394" cy={py + i * 0.5} r="1.2" fill="#FBBF24" />
                ))}
              </g>

              {/* Neat ribbon wires connecting ESP32 <-> ADS1115 */}
              <path d="M376,144 Q383,146 391,152" fill="none" stroke="#EF4444" strokeWidth="1.4" />
              <path d="M376,149 Q383,152 391,158" fill="none" stroke="#22D3EE" strokeWidth="1.4" />
              <path d="M376,154 Q383,158 391,164" fill="none" stroke="#F59E0B" strokeWidth="1.4" />
              <path d="M376,159 Q383,164 391,170" fill="none" stroke="#94A3B8" strokeWidth="1.2" />
            </g>

            {/* ====== WHITE 1/2" PVC MANIFOLD & FLOW PATH ====== */}
            <g>
              {/* Main pressurized PVC line: pump -> tee -> flow sensor -> manifold */}
              <path d="M224,224 L290,257 L374,215" fill="none" stroke="#0F172A" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M224,224 L290,257 L374,215" fill="none" stroke="url(#whitePvc)" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
              <path
                ref={(el) => {
                  flowRefs.current[1] = el;
                }}
                d="M224,224 L290,257 L374,215"
                fill="none"
                stroke="#06B6D4"
                strokeWidth="3.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="8 20"
                filter="url(#hwGlowB)"
              />

              {/* Black YF-S201 turbine flow sensor inline */}
              <g transform="translate(332, 236) rotate(-26.5)">
                <rect x="-16" y="-8" width="32" height="16" rx="3" fill="#0F172A" stroke="#64748B" strokeWidth="1.1" />
                <rect x="-8" y="-11" width="16" height="5" rx="1.5" fill="#1E293B" stroke="#94A3B8" strokeWidth="0.8" />
                <line x1="-11" y1="-2" x2="11" y2="-2" stroke="#38BDF8" strokeWidth="1.2" opacity="0.6" />
              </g>
              {/* Tiny sensor cable up to ESP32 */}
              <path d="M332,226 Q340,204 352,172" fill="none" stroke="#F59E0B" strokeWidth="1.1" strokeOpacity="0.8" />

              {/* ====== HOTSPOT 5: Vertical Stainless G1/4 Pressure Transducer ====== */}
              <g>
                {/* PVC tee boss */}
                <rect x="299" y="242" width="14" height="12" rx="2" fill="url(#whitePvc)" stroke="#334155" strokeWidth="0.9" />
                {/* Brass hex bushing */}
                <rect x="298" y="234" width="16" height="9" rx="1.5" fill="#D97706" stroke="#451A03" strokeWidth="0.9" />
                {/* Brushed stainless-steel barrel */}
                <rect x="296" y="206" width="20" height="29" rx="2.5" fill="url(#steelVert)" stroke="#1E293B" strokeWidth="1" />
                {/* Black DIN connector cap */}
                <rect x="299" y="196" width="14" height="11" rx="2" fill="#0F172A" stroke="#64748B" strokeWidth="0.9" />
                {/* Braided cable curving cleanly to blue ADS1115 board */}
                <path
                  d="M312,199 Q344,174 394,174"
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="1.8"
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                />
              </g>

              {/* ====== HOTSPOT 6: 4 Parallel 16 mm Drip Laterals + Red Micro-Valves ====== */}
              {BENCH_LATERALS.map((lat, idx) => (
                <g key={`bl-${idx}`}>
                  <line x1={lat.sx} y1={lat.sy} x2={lat.ex} y2={lat.ey} stroke="#0B1117" strokeWidth="6.2" strokeLinecap="round" />
                  <line x1={lat.sx} y1={lat.sy} x2={lat.ex} y2={lat.ey} stroke="#1E293B" strokeWidth="4.6" strokeLinecap="round" />
                  <line
                    ref={(el) => {
                      flowRefs.current[2 + idx] = el;
                    }}
                    x1={lat.sx}
                    y1={lat.sy}
                    x2={lat.ex}
                    y2={lat.ey}
                    stroke="#22D3EE"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeDasharray="6 22"
                    filter="url(#hwGlowB)"
                  />
                  {/* Vivid red micro-valve handle */}
                  <g transform={`translate(${lat.sx + 16}, ${lat.sy + 8})`}>
                    <rect x="-4" y="-3" width="8" height="6" rx="1.2" fill="#334155" stroke="#0F172A" strokeWidth="0.7" />
                    <rect x="-6.5" y="-6.5" width="13" height="3.8" rx="1.5" fill="#EF4444" stroke="#7F1D1D" strokeWidth="0.7" />
                  </g>
                  {/* Tiny animated cyan drip droplets + ripple rings */}
                  <ellipse
                    ref={(el) => {
                      dropRingRefs.current[idx] = el;
                    }}
                    cx={lat.ex}
                    cy={lat.ey + 12}
                    rx="3"
                    ry="1.4"
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="1"
                    opacity="0"
                  />
                  <circle
                    ref={(el) => {
                      dropRefs.current[idx] = el;
                    }}
                    cx={lat.ex}
                    cy={lat.ey + 2}
                    r="2.2"
                    fill="#38BDF8"
                    opacity="0"
                  />
                </g>
              ))}
            </g>

            {/* Built-in crisp leader lines & interactive badges 1–6 */}
            <CalloutLayer
              callouts={BENCHTOP_CALLOUTS}
              activeId={activeId}
              onSelect={onSelect}
              onHover={onHover}
              activeRingRef={activeRingRef}
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 640 340"
            preserveAspectRatio="xMidYMid meet"
            className="block h-auto w-full select-none"
            role="img"
            aria-label="Illustrated 2.5D isometric schematic of the Commercial Solar 4G Edge-AI pod on a 63 mm PVC sub-mainline"
          >
            <defs>
              <filter id="hwGlowC" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.1" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <radialGradient id="commShadow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#000000" stopOpacity="0.6" />
                <stop offset="72%" stopColor="#000000" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="pvcDark" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#94A3B8" />
                <stop offset="30%" stopColor="#475569" />
                <stop offset="72%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="brassBody" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="32%" stopColor="#EAB308" />
                <stop offset="68%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#713F12" />
              </linearGradient>
              <linearGradient id="ss316" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="32%" stopColor="#F8FAFC" />
                <stop offset="68%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#334155" />
              </linearGradient>
              <linearGradient id="ip65Shell" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="55%" stopColor="#CBD5E1" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>
              <linearGradient id="ip65Interior" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="lifepoCell" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1D4ED8" />
                <stop offset="36%" stopColor="#60A5FA" />
                <stop offset="72%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E3A8A" />
              </linearGradient>
              <linearGradient id="solarFace" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="42%" stopColor="#172E54" />
                <stop offset="100%" stopColor="#0C1B33" />
              </linearGradient>
              <linearGradient id="solarGlare" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="commPcb" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#16A34A" />
                <stop offset="100%" stopColor="#14532D" />
              </linearGradient>
              <radialGradient id="commLedGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Ambient floating shadow underneath PVC sub-mainline */}
            <ellipse cx="306" cy="316" rx="192" ry="18" fill="url(#commShadow)" />

            {/* Slim aluminum mounting bracket connecting PVC mast up to Solar Panel & Enclosure */}
            <rect x="234" y="138" width="8" height="114" rx="2" fill="url(#ss316)" stroke="#1E293B" strokeWidth="1" />
            <rect x="238" y="156" width="96" height="6" rx="2" fill="#94A3B8" stroke="#334155" strokeWidth="0.9" />

            {/* ====== HOTSPOT 1: Tilted 10 W Monocrystalline Solar Panel ====== */}
            <g transform="translate(158, 52)">
              {/* Shadow underside */}
              <polygon points="8,44 68,4 128,38 68,78" fill="#0F172A" opacity="0.5" />
              {/* Anodized frame + navy silicon wafer surface */}
              <polygon points="4,40 64,0 124,34 64,74" fill="url(#solarFace)" stroke="#CBD5E1" strokeWidth="2.8" strokeLinejoin="round" />
              {/* Monocrystalline cell grid */}
              <line x1="19" y1="30" x2="79" y2="64" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              <line x1="34" y1="20" x2="94" y2="54" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              <line x1="49" y1="10" x2="109" y2="44" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              <line x1="19" y1="48.5" x2="79" y2="8.5" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              <line x1="34" y1="57" x2="94" y2="17" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              <line x1="49" y1="65.5" x2="109" y2="25.5" stroke="#60A5FA" strokeWidth="0.85" opacity="0.6" />
              {/* Glossy diagonal glass reflection */}
              <polygon points="20,30 56,6 92,26 56,50" fill="url(#solarGlare)" />
            </g>

            {/* ====== HOTSPOT 2, 3, 4: Open UV-Stabilized Light-Gray IP65 Enclosure ====== */}
            <g>
              {/* Hinged open gasketed door (swung left!) */}
              <polygon points="274,108 326,102 326,228 274,220" fill="url(#ip65Shell)" stroke="#475569" strokeWidth="1.5" strokeLinejoin="round" />
              <polygon points="282,115 319,110 319,219 282,212" fill="none" stroke="#1E293B" strokeWidth="2.2" strokeOpacity="0.6" />
              {/* Door latches */}
              <rect x="276" y="138" width="5" height="14" rx="1.5" fill="#475569" />
              <rect x="276" y="180" width="5" height="14" rx="1.5" fill="#475569" />
              {/* Hinges */}
              <rect x="323" y="122" width="6" height="14" rx="1" fill="#64748B" stroke="#1E293B" strokeWidth="0.7" />
              <rect x="323" y="192" width="6" height="14" rx="1" fill="#64748B" stroke="#1E293B" strokeWidth="0.7" />

              {/* Main light-gray IP65 enclosure box */}
              <rect x="326" y="100" width="112" height="130" rx="8" fill="url(#ip65Shell)" stroke="#475569" strokeWidth="1.8" />
              {/* Gasketed dark recessed interior */}
              <rect x="334" y="108" width="96" height="114" rx="4" fill="url(#ip65Interior)" stroke="#0F172A" strokeWidth="1.5" />

              {/* 2 Blue Cylindrical LiFePO4 32700 Battery Cells */}
              {[342, 362].map((bx, i) => (
                <g key={`cell-${i}`}>
                  <rect x={bx} y="124" width="16" height="82" rx="3" fill="url(#lifepoCell)" stroke="#1E3A8A" strokeWidth="0.9" />
                  <rect x={bx + 2} y="120" width="12" height="5" rx="1" fill="#E2E8F0" stroke="#475569" strokeWidth="0.7" />
                  <rect x={bx + 2} y="205" width="12" height="4" rx="1" fill="#94A3B8" stroke="#334155" strokeWidth="0.7" />
                  <text
                    x={bx + 8}
                    y="168"
                    textAnchor="middle"
                    fill="#E0F2FE"
                    fontSize="6"
                    fontWeight="700"
                    fontFamily="'JetBrains Mono', monospace"
                    transform={`rotate(-90, ${bx + 8}, 168)`}
                  >
                    32700
                  </text>
                </g>
              ))}
              {/* Top nickel busbar */}
              <rect x="346" y="117" width="28" height="3.5" rx="1" fill="#E2E8F0" stroke="#475569" strokeWidth="0.6" />

              {/* Compact Green Custom ESP32 PCB + Pulsing Emerald LED */}
              <g>
                <rect x="384" y="118" width="40" height="62" rx="2.5" fill="url(#commPcb)" stroke="#4ADE80" strokeWidth="0.9" />
                {/* WROOM-32E shield */}
                <rect x="391" y="124" width="26" height="22" rx="1.5" fill="url(#ss316)" stroke="#334155" strokeWidth="0.8" />
                {/* TVS diode + Watchdog IC */}
                <rect x="390" y="154" width="11" height="8" rx="1" fill="#0F172A" stroke="#64748B" strokeWidth="0.6" />
                <rect x="406" y="154" width="11" height="8" rx="1" fill="#0F172A" stroke="#64748B" strokeWidth="0.6" />
                {/* Pulsing emerald status LED */}
                <circle ref={ledHaloRef} cx="416" cy="171" r="7.5" fill="url(#commLedGlow)" opacity="0.65" />
                <circle ref={ledRef} cx="416" cy="171" r="2.5" fill="#34D399" />
              </g>

              {/* SIMCom A7670C 4G Modem Module */}
              <g>
                <rect x="384" y="186" width="40" height="28" rx="2" fill="#0F172A" stroke="#64748B" strokeWidth="0.9" />
                <rect x="389" y="191" width="24" height="18" rx="1" fill="url(#ss316)" stroke="#334155" strokeWidth="0.7" />
                <text x="401" y="202.5" textAnchor="middle" fill="#0F172A" fontSize="6" fontWeight="700" fontFamily="'JetBrains Mono', monospace">
                  4G
                </text>
              </g>
              {/* Coax pigtail to external vertical black SMA antenna */}
              <path d="M418,195 Q436,162 436,118" fill="none" stroke="#0F172A" strokeWidth="1.6" />
              <rect x="438" y="64" width="7" height="44" rx="2.5" fill="#111827" stroke="#475569" strokeWidth="0.9" />
              <rect x="435" y="106" width="13" height="7" rx="1.5" fill="#D97706" stroke="#451A03" strokeWidth="0.7" />
              <circle cx="441.5" cy="64" r="2.6" fill="#38BDF8" />
              {/* Concentric pulsing 4G arcs driven by rAF */}
              {[0, 1, 2].map((i) => (
                <path
                  key={`ca-${i}`}
                  ref={(el) => {
                    signalArcRefs.current[i] = el;
                  }}
                  d="M4,-7 A10,10 0 0 1 10,4"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  opacity="0"
                />
              ))}

              {/* Watertight PG9 cable glands exiting STRICTLY from bottom face */}
              {[356, 386, 410].map((gx) => (
                <g key={gx}>
                  <rect x={gx - 5} y="229" width="10" height="8" rx="1.5" fill="#475569" stroke="#1E293B" strokeWidth="0.8" />
                  <rect x={gx - 4} y="236" width="8" height="6" rx="1.5" fill="#1E293B" stroke="#0F172A" strokeWidth="0.7" />
                </g>
              ))}
              {/* Dark corrugated anti-rodent conduits sweeping smoothly to sensors */}
              <path
                d="M356,242 C356,266 250,248 232,208"
                fill="none"
                stroke="#0F172A"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <path
                d="M356,242 C356,266 250,248 232,208"
                fill="none"
                stroke="#475569"
                strokeWidth="3.2"
                strokeDasharray="2.5 2.5"
                strokeLinecap="round"
              />
              <path
                d="M386,242 C386,258 370,264 358,270"
                fill="none"
                stroke="#0F172A"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <path
                d="M386,242 C386,258 370,264 358,270"
                fill="none"
                stroke="#475569"
                strokeWidth="3.2"
                strokeDasharray="2.5 2.5"
                strokeLinecap="round"
              />
            </g>

            {/* ====== HOTSPOT 6: Thick Dark-Gray 40–63 mm PVC Sub-Mainline + Unions + Brass YF-DN40 ====== */}
            <g>
              <path d="M150,236 L444,300" fill="none" stroke="#0A0F14" strokeWidth="36" strokeLinecap="round" />
              <path d="M150,236 L444,300" fill="none" stroke="url(#pvcDark)" strokeWidth="30" strokeLinecap="round" />
              {/* Subtle translucent glowing flow channel inside pipe */}
              <path d="M150,236 L444,300" fill="none" stroke="#06B6D4" strokeWidth="9" strokeLinecap="round" strokeOpacity="0.34" />
              <path
                ref={(el) => {
                  flowRefs.current[0] = el;
                }}
                d="M150,236 L444,300"
                fill="none"
                stroke="#22D3EE"
                strokeWidth="5.2"
                strokeLinecap="round"
                strokeDasharray="9 19"
                filter="url(#hwGlowC)"
              />
              <path
                ref={(el) => {
                  flowRefs.current[1] = el;
                }}
                d="M150,236 L444,300"
                fill="none"
                stroke="#ECFEFF"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeDasharray="4 24"
              />

              {/* Chunky dark-gray PVC union coupling nuts */}
              {[192, 272, 412].map((ux) => {
                const t = (ux - 150) / (444 - 150);
                const uy = 236 + t * (300 - 236);
                return (
                  <g key={ux} transform={`translate(${ux}, ${uy.toFixed(1)}) rotate(12.3)`}>
                    <rect x="-8" y="-19" width="16" height="38" rx="3" fill="#475569" stroke="#0F172A" strokeWidth="1.2" />
                    <line x1="-8" y1="-8" x2="8" y2="-8" stroke="#94A3B8" strokeWidth="1.2" opacity="0.55" />
                    <line x1="-8" y1="8" x2="8" y2="8" stroke="#1E293B" strokeWidth="1.4" />
                  </g>
                );
              })}

              {/* Polished Brass YF-DN40 Turbine Flow Sensor */}
              <g transform="translate(342, 277.8) rotate(12.3)">
                {/* Brass threaded hex union collars */}
                <rect x="-32" y="-19" width="10" height="38" rx="2" fill="url(#brassBody)" stroke="#451A03" strokeWidth="1.1" />
                <rect x="22" y="-19" width="10" height="38" rx="2" fill="url(#brassBody)" stroke="#451A03" strokeWidth="1.1" />
                {/* Main polished brass barrel */}
                <rect x="-22" y="-15.5" width="44" height="31" rx="4" fill="url(#brassBody)" stroke="#713F12" strokeWidth="1.2" />
                {/* Hall-effect sensor top boss */}
                <rect x="-9" y="-23" width="18" height="9" rx="2" fill="#0F172A" stroke="#64748B" strokeWidth="1" />
                {/* Flow direction chevron */}
                <path d="M-7,0 L7,0 M3,-4 L7,0 L3,4" fill="none" stroke="#FEF9C3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
              </g>
            </g>

            {/* ====== HOTSPOT 5: Vertical 12-o'clock Anti-Silt SS316L Pressure Transducer ====== */}
            <g>
              {/* PVC saddle tee crown */}
              <rect x="215" y="236" width="30" height="14" rx="3" fill="#475569" stroke="#0F172A" strokeWidth="1.1" />
              {/* Brass G1/4 hex nut */}
              <rect x="219" y="226" width="22" height="11" rx="1.5" fill="url(#brassBody)" stroke="#451A03" strokeWidth="1" />
              {/* Brushed SS316L stainless transducer cylinder */}
              <rect x="218" y="190" width="24" height="37" rx="3" fill="url(#ss316)" stroke="#1E293B" strokeWidth="1.2" />
              {/* Weatherproof DIN cap */}
              <rect x="221" y="178" width="18" height="13" rx="2" fill="#0F172A" stroke="#64748B" strokeWidth="1" />
            </g>

            {/* Built-in crisp leader lines & interactive badges 1–6 */}
            <CalloutLayer
              callouts={COMMERCIAL_CALLOUTS}
              activeId={activeId}
              onSelect={onSelect}
              onHover={onHover}
              activeRingRef={activeRingRef}
            />
          </svg>
        )}
      </div>
    </div>
  );
}

export const HardwareSchematicCard = memo(HardwareSchematicCardInner);
