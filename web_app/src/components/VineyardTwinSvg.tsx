import { memo, useEffect, useMemo, useRef } from 'react';
import { emitterFlowLpm } from '../core/physics';
import type { AiStatus, SimulationOutput } from '../core/types';

export interface VineyardTwinSvgProps {
  sim: SimulationOutput;
  aiStatus: AiStatus;
  zone1Lpm: number;
  zone2Lpm: number;
}

interface IsoRow {
  id: string;
  v: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
}

// ---------------------------------------------------------------------------
// Isometric projection helper (true 2:1 diamond aligned to soil bed)
// Origin (0,0) = NW corner of vineyard soil bed
// U runs along each grapevine row (NW -> SE)
// V runs across rows (Zone 2 back-right -> Zone 1 front-left)
// ---------------------------------------------------------------------------
const BED_OX = 615;
const BED_OY = 248;
const BED_UX = 270;
const BED_UY = 135;
const BED_VX = -230;
const BED_VY = 115;

function iso(u: number, v: number): [number, number] {
  return [BED_OX + u * BED_UX + v * BED_VX, BED_OY + u * BED_UY + v * BED_VY];
}

function isoStr(points: Array<[number, number]>): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function mixHexColor(a: string, b: string, t: number): string {
  const k = clamp01(t);
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

function getZone2Palette(clogFrac: number): {
  water: string;
  bead: string;
  droplet: string;
  border: string;
  label: string;
  tint: string;
  statusText: string;
} {
  // Smooth color ramp: cyan (#06B6D4) -> amber (#F59E0B) -> red (#EF4444)
  let water: string;
  if (clogFrac <= 0.1) {
    water = mixHexColor('#06B6D4', '#F59E0B', clogFrac / 0.1);
  } else {
    water = mixHexColor('#F59E0B', '#EF4444', (clogFrac - 0.1) / 0.14);
  }

  if (clogFrac >= 0.15) {
    return {
      water,
      bead: '#FECACA',
      droplet: water,
      border: '#EF4444',
      label: '#FCA5A5',
      tint: 'rgba(239, 68, 68, 0.12)',
      statusText: `${Math.round(clogFrac * 100)}% Severe`,
    };
  }
  if (clogFrac >= 0.05) {
    return {
      water,
      bead: '#FEF3C7',
      droplet: water,
      border: '#F59E0B',
      label: '#FCD34D',
      tint: 'rgba(245, 158, 11, 0.11)',
      statusText: `${Math.round(clogFrac * 100)}% Clog`,
    };
  }
  return {
    water,
    bead: '#E0F2FE',
    droplet: water,
    border: '#06B6D4',
    label: '#67E8F9',
    tint: 'rgba(6, 182, 212, 0.08)',
    statusText: 'Healthy',
  };
}

function getLedColor(status: AiStatus): string {
  switch (status) {
    case 'ok':
      return '#10B981';
    case 'warn':
      return '#F59E0B';
    case 'danger':
      return '#EF4444';
    case 'gate':
    default:
      return '#06B6D4';
  }
}

// Precomputed 6 parallel isometric trellis rows (3 Zone 2 back-right + wider aisle + 3 Zone 1 front-left)
const Z2_V_STOPS = [0.04, 0.2, 0.36] as const;
const Z1_V_STOPS = [0.6, 0.76, 0.92] as const;

const Z2_ROWS: IsoRow[] = Z2_V_STOPS.map((v, i) => {
  const [sx, sy] = iso(0, v);
  const [ex, ey] = iso(1, v);
  return { id: `z2-r${i + 1}`, v, sx, sy, ex, ey };
});

const Z1_ROWS: IsoRow[] = Z1_V_STOPS.map((v, i) => {
  const [sx, sy] = iso(0, v);
  const [ex, ey] = iso(1, v);
  return { id: `z1-r${i + 1}`, v, sx, sy, ex, ey };
});

const VINE_STOPS = [0.16, 0.38, 0.6, 0.82, 0.97] as const;
const POST_STOPS = [0.06, 0.36, 0.68, 0.98] as const;
const DRIP_STOPS = [0.22, 0.5, 0.78] as const;

// Fixed deterministic micro-bubbles inside the borewell water shaft
const BUBBLES = [
  { cx: 151, offset: 0.05, r: 2.1, drift: 2.2 },
  { cx: 158, offset: 0.31, r: 1.5, drift: -1.8 },
  { cx: 164, offset: 0.62, r: 1.8, drift: 1.5 },
  { cx: 187, offset: 0.18, r: 2.2, drift: -2.0 },
  { cx: 194, offset: 0.49, r: 1.6, drift: 1.8 },
  { cx: 201, offset: 0.78, r: 2.0, drift: -1.4 },
  { cx: 154, offset: 0.87, r: 1.3, drift: 1.2 },
  { cx: 198, offset: 0.11, r: 1.4, drift: -1.6 },
] as const;

// Fixed deterministic windbreak trees (cleanly framed behind north edge, clear of labels & lens)
const WINDBREAK_TREES = [
  { x: 560, y: 172, s: 0.86 },
  { x: 598, y: 186, s: 1.05 },
  { x: 636, y: 202, s: 0.94 },
  { x: 678, y: 222, s: 1.02 },
  { x: 718, y: 240, s: 0.82 },
] as const;

// Soil pebbles embedded on cutaway sides (deterministic coordinates)
const LEFT_PEBBLES = [
  { cx: 262, cy: 368, rx: 4.5, ry: 2.4, fill: '#8B684B' },
  { cx: 318, cy: 406, rx: 3.5, ry: 2.0, fill: '#574233' },
  { cx: 374, cy: 422, rx: 5.2, ry: 2.8, fill: '#7B5A40' },
  { cx: 432, cy: 468, rx: 4.0, ry: 2.2, fill: '#4E3B2F' },
  { cx: 486, cy: 492, rx: 5.5, ry: 2.6, fill: '#8A6749' },
  { cx: 544, cy: 526, rx: 3.8, ry: 2.1, fill: '#6D4F39' },
  { cx: 618, cy: 554, rx: 4.8, ry: 2.5, fill: '#4C392E' },
  { cx: 654, cy: 590, rx: 3.6, ry: 2.0, fill: '#6F5848' },
  { cx: 292, cy: 414, rx: 6.0, ry: 2.8, fill: '#4A392E' },
  { cx: 586, cy: 568, rx: 5.0, ry: 2.4, fill: '#564337' },
] as const;

const RIGHT_PEBBLES = [
  { cx: 736, cy: 568, rx: 4.5, ry: 2.4, fill: '#5D4432' },
  { cx: 794, cy: 544, rx: 5.2, ry: 2.6, fill: '#47362A' },
  { cx: 856, cy: 500, rx: 4.2, ry: 2.2, fill: '#6F513A' },
  { cx: 912, cy: 478, rx: 5.0, ry: 2.5, fill: '#4E3B2E' },
  { cx: 964, cy: 446, rx: 3.8, ry: 2.0, fill: '#664B36' },
  { cx: 998, cy: 442, rx: 4.6, ry: 2.2, fill: '#433329' },
] as const;

// Precomputed polygons for the isometric soil terrace & beds
const GRASS_TOP = '225,326 565,156 1025,386 685,556';
const SOIL_LEFT_TOP = '225,326 685,556 685,574 225,344';
const SOIL_LEFT_CLAY = '225,344 685,574 685,604 225,374';
const SOIL_LEFT_ROCK = '225,374 685,604 685,618 225,388';
const SOIL_RIGHT_TOP = '685,556 1025,386 1025,404 685,574';
const SOIL_RIGHT_CLAY = '685,574 1025,404 1025,434 685,604';
const SOIL_RIGHT_ROCK = '685,604 1025,434 1025,448 685,618';

const SOIL_BED_POLY = isoStr([
  iso(-0.04, -0.06),
  iso(1.05, -0.06),
  iso(1.05, 1.01),
  iso(-0.04, 1.01),
]);

const ZONE2_HIGHLIGHT_POLY = isoStr([
  iso(-0.03, -0.05),
  iso(1.04, -0.05),
  iso(1.04, 0.455),
  iso(-0.03, 0.455),
]);

const AISLE_START = iso(-0.02, 0.48);
const AISLE_END = iso(1.03, 0.48);

// Key pipe paths (strictly ordered upstream -> downstream so decreasing dashoffset flows forward!)
const SHAFT_RISER_PATH = 'M175,518 L175,356';
const ABOVE_RISER_PATH = 'M175,360 L175,298 Q175,286 187,286 L266,286';
const SUB_MAIN_PATH = 'M328,286 L390,286 Q400,286 409,281 L494,239 Q505,233 505,246 L505,305';
const HEADER_Z2_PATH = 'M505,305 L606,255';
const HEADER_Z1_PATH = 'M505,305 L403,356';

// Emitter Labyrinth cross-section path (tortuous micro-channel inside circle cx=1004, cy=148, r=90)
const LABYRINTH_PATH =
  'M906,154 L942,154 Q950,154 954,146 L964,122 Q968,112 976,122 L994,166 Q1000,178 1008,166 L1026,122 Q1032,110 1040,122 L1052,146 Q1056,154 1064,154 L1102,154';

// Calcite mineral specks distributed around the labyrinth bends
const CALCITE_SPECKS = [
  { cx: 956, cy: 138, r: 2.0 },
  { cx: 969, cy: 127, r: 2.2 },
  { cx: 981, cy: 138, r: 1.8 },
  { cx: 993, cy: 162, r: 2.4 },
  { cx: 1006, cy: 161, r: 1.9 },
  { cx: 1021, cy: 136, r: 2.1 },
  { cx: 1034, cy: 126, r: 2.3 },
  { cx: 1048, cy: 141, r: 1.8 },
  { cx: 938, cy: 148, r: 1.7 },
  { cx: 1068, cy: 160, r: 1.8 },
] as const;

// Highlighted Zone 2 emitter linked to the magnifying lens
const LENS_TARGET_ROW = Z2_ROWS[0];
const LENS_TARGET_T = 0.36;
const LENS_TARGET_X = lerp(LENS_TARGET_ROW.sx, LENS_TARGET_ROW.ex, LENS_TARGET_T);
const LENS_TARGET_Y = lerp(LENS_TARGET_ROW.sy, LENS_TARGET_ROW.ey, LENS_TARGET_T);

// Leak rupture point on Zone 2 back row (t=0.68 -> open visible spray zone!)
const LEAK_ROW = Z2_ROWS[0];
const LEAK_T = 0.68;
const LEAK_X = lerp(LEAK_ROW.sx, LEAK_ROW.ex, LEAK_T);
const LEAK_Y = lerp(LEAK_ROW.sy, LEAK_ROW.ey, LEAK_T);

// Utility to map static lift (10..35 m) to borewell water surface Y inside shaft [394..506]
function liftToWaterY(hStaticM: number): number {
  const norm = clamp01((hStaticM - 10) / 25);
  return 394 + norm * 112;
}

// Utility to map pressure (0..2.0 bar) to analog gauge angle (-122° .. +122°)
function pressureToGaugeDeg(pBar: number): number {
  return -122 + clamp01(pBar / 2.0) * 244;
}

// Small helper to render a grapevine trellis row (stakes, wire, trunks, canopy, grapes, emitters)
interface RowProps {
  row: IsoRow;
  zone: 'z1' | 'z2';
  rowIdx: number;
  pipeWaterColor: string;
  pipeBeadColor: string;
  dropletColor: string;
  registerPipeRef: (el: SVGLineElement | null) => void;
  registerBeadRef: (el: SVGLineElement | null) => void;
  registerDropRef: (idx: number, el: SVGPathElement | null) => void;
  registerRippleRef: (idx: number, el: SVGEllipseElement | null) => void;
}

function TrellisRow({
  row,
  zone,
  rowIdx,
  pipeWaterColor,
  pipeBeadColor,
  dropletColor,
  registerPipeRef,
  registerBeadRef,
  registerDropRef,
  registerRippleRef,
}: RowProps) {
  const ridgePoints = `${(row.sx - 10).toFixed(1)},${(row.sy + 4).toFixed(1)} ${(row.ex + 10).toFixed(1)},${(row.ey + 4).toFixed(1)}`;

  return (
    <g>
      {/* Tilled soil mound shadow along row */}
      <polyline
        points={ridgePoints}
        fill="none"
        stroke="#3A281A"
        strokeWidth="18"
        strokeLinecap="round"
        strokeOpacity="0.58"
      />
      <polyline
        points={ridgePoints}
        fill="none"
        stroke="#6B4C33"
        strokeWidth="10"
        strokeLinecap="round"
        strokeOpacity="0.45"
      />

      {/* Wooden trellis posts */}
      {POST_STOPS.map((t, pi) => {
        const px = lerp(row.sx, row.ex, t);
        const py = lerp(row.sy, row.ey, t);
        return (
          <g key={pi}>
            <line
              x1={px + 2}
              y1={py + 1}
              x2={px + 10}
              y2={py + 5}
              stroke="#1E140C"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.38"
            />
            <line
              x1={px}
              y1={py + 2}
              x2={px}
              y2={py - 38}
              stroke="#4B3421"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <line
              x1={px - 0.8}
              y1={py}
              x2={px - 0.8}
              y2={py - 37}
              stroke="#8B6644"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>
        );
      })}

      {/* Taut upper & lower horizontal trellis wires */}
      <line
        x1={lerp(row.sx, row.ex, POST_STOPS[0])}
        y1={lerp(row.sy, row.ey, POST_STOPS[0]) - 31}
        x2={lerp(row.sx, row.ex, POST_STOPS[3])}
        y2={lerp(row.sy, row.ey, POST_STOPS[3]) - 31}
        stroke="#CBD5E1"
        strokeWidth="0.85"
        opacity="0.52"
      />
      <line
        x1={lerp(row.sx, row.ex, POST_STOPS[0])}
        y1={lerp(row.sy, row.ey, POST_STOPS[0]) - 19}
        x2={lerp(row.sx, row.ex, POST_STOPS[3])}
        y2={lerp(row.sy, row.ey, POST_STOPS[3]) - 19}
        stroke="#94A3B8"
        strokeWidth="0.65"
        opacity="0.4"
      />

      {/* Woody grapevine trunks & lush multi-tone foliage clusters + purple grapes */}
      {VINE_STOPS.map((t, vi) => {
        const vx = lerp(row.sx, row.ex, t);
        const vy = lerp(row.sy, row.ey, t);
        const jitter = ((rowIdx * 3 + vi) % 2 === 0 ? 1 : -1) * 1.4;
        return (
          <g key={vi}>
            {/* Gnarled trunk */}
            <path
              d={`M${vx},${vy} Q${vx + jitter},${vy - 11} ${vx},${vy - 20}`}
              fill="none"
              stroke="#5A3E28"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <g transform={`translate(${vx}, ${vy - 26})`}>
              {/* Soft shadow beneath canopy */}
              <ellipse cx="1.5" cy="11" rx="14" ry="5" fill="#1C140D" opacity="0.28" />
              {/* Layered foliage canopy (deep olive -> mid -> sunlit lime) */}
              <ellipse cx="-8" cy="-1" rx="10" ry="7.5" fill="#2E4A16" />
              <ellipse cx="8" cy="1" rx="9.5" ry="7" fill="#2B4414" />
              <ellipse cx="0" cy="-4" rx="13" ry="8.5" fill="#3F661B" />
              <ellipse cx="-5" cy="-6" rx="8.5" ry="5.8" fill="#5A8C24" />
              <ellipse cx="5" cy="-3" rx="7.8" ry="5.2" fill="#4D7A1E" />
              <ellipse cx="-2" cy="-8.5" rx="5.6" ry="3.4" fill="#7CB332" opacity="0.72" />
              <circle cx="8" cy="-5" r="3.4" fill="#6DA32B" opacity="0.62" />
              {/* Hanging purple grape clusters */}
              <g transform={`translate(${(vi % 2 === 0 ? -3 : 3)}, 4)`}>
                <circle cx="-2.4" cy="0.5" r="2.2" fill="#5B21B6" />
                <circle cx="0.2" cy="0.0" r="2.3" fill="#7C3AED" />
                <circle cx="2.7" cy="0.8" r="2.1" fill="#4C1D95" />
                <circle cx="-1.1" cy="3.2" r="2.2" fill="#6D28D9" />
                <circle cx="1.6" cy="3.5" r="2.0" fill="#5B21B6" />
                <circle cx="0.2" cy="6.0" r="1.9" fill="#4C1D95" />
                <circle cx="-0.4" cy="-0.6" r="0.65" fill="#C4B5FD" opacity="0.7" />
              </g>
            </g>
          </g>
        );
      })}

      {/* 16 mm LDPE lateral drip pipe (multi-layer fluid visual) */}
      <line
        x1={row.sx}
        y1={row.sy}
        x2={row.ex}
        y2={row.ey}
        stroke="#0F172A"
        strokeWidth="7.4"
        strokeLinecap="round"
      />
      <line
        x1={row.sx}
        y1={row.sy}
        x2={row.ex}
        y2={row.ey}
        stroke="#334155"
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      {/* Translucent glowing inner water core */}
      <line
        x1={row.sx}
        y1={row.sy}
        x2={row.ex}
        y2={row.ey}
        stroke={pipeWaterColor}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
      {/* Smooth rAF-driven rounded flow pills */}
      <line
        ref={registerPipeRef}
        x1={row.sx}
        y1={row.sy}
        x2={row.ex}
        y2={row.ey}
        stroke={pipeWaterColor}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeDasharray="9 19"
        filter="url(#waterGlow)"
        opacity="0.92"
      />
      <line
        ref={registerBeadRef}
        x1={row.sx}
        y1={row.sy}
        x2={row.ex}
        y2={row.ey}
        stroke={pipeBeadColor}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="4 24"
        opacity="0.9"
      />

      {/* Dripper emitter collars, rAF falling droplets, and expanding soil-moisture ripple rings */}
      {DRIP_STOPS.map((t, di) => {
        const dx = lerp(row.sx, row.ex, t);
        const dy = lerp(row.sy, row.ey, t);
        const idx = rowIdx * DRIP_STOPS.length + di;
        return (
          <g key={`${zone}-d-${idx}`}>
            {/* Emitter collar molded on lateral */}
            <ellipse
              cx={dx}
              cy={dy + 1.5}
              rx="3.8"
              ry="2.2"
              fill="#0F172A"
              stroke={dropletColor}
              strokeWidth="1"
            />
            {/* Expanding concentric soil-moisture ripple ring (driven by rAF) */}
            <ellipse
              ref={(el) => registerRippleRef(idx, el)}
              cx={dx}
              cy={dy + 19}
              rx="2.5"
              ry="1.2"
              fill="none"
              stroke={dropletColor}
              strokeWidth="1.25"
              opacity="0"
            />
            {/* Static subtle damp soil spot beneath emitter */}
            <ellipse cx={dx} cy={dy + 19} rx="5.5" ry="2.4" fill="#0B131E" opacity="0.32" />
            {/* Falling glossy teardrop (driven by rAF) */}
            <path
              ref={(el) => registerDropRef(idx, el)}
              d={`M${dx},${dy + 2} C${dx + 3.2},${dy + 7} ${dx + 3.6},${dy + 10.6} ${dx},${dy + 11.4} C${dx - 3.6},${dy + 10.6} ${dx - 3.2},${dy + 7} ${dx},${dy + 2}Z`}
              fill={dropletColor}
              stroke="#FFFFFF"
              strokeOpacity="0.45"
              strokeWidth="0.55"
              opacity="0"
            />
          </g>
        );
      })}
    </g>
  );
}

// Crisp dark-glass pill flange helper along pipes
function PipeFlange({ x, y, vertical = false }: { x: number; y: number; vertical?: boolean }) {
  return vertical ? (
    <rect
      x={x - 9}
      y={y - 2.6}
      width="18"
      height="5.2"
      rx="1.6"
      fill="#94A3B8"
      stroke="#1E293B"
      strokeWidth="1"
    />
  ) : (
    <rect
      x={x - 2.6}
      y={y - 9}
      width="5.2"
      height="18"
      rx="1.6"
      fill="#94A3B8"
      stroke="#1E293B"
      strokeWidth="1"
    />
  );
}

function VineyardTwinSvgInner({
  sim,
  aiStatus,
  zone1Lpm,
  zone2Lpm,
}: VineyardTwinSvgProps) {
  const { clogFrac, voltageV, hStaticM, leakLpmNominal, filterFouling, emitterType } = sim.inputs;

  // Strictly noiseless physics targets (immune to 600ms Sensor Noise ticks!)
  const qTrue = sim.Q_lpm_true;
  const pTrue = sim.P_bar_true;
  const isFlowingTrue = qTrue > 0.5;
  const qZ1True = useMemo(() => {
    if (qTrue <= 0.01) return 0;
    const healthyShare = emitterFlowLpm(sim.H_sub_m_true, 0.0, emitterType) * (13 / 25);
    return Math.min(qTrue, healthyShare);
  }, [qTrue, sim.H_sub_m_true, emitterType]);
  const qZ2True = Math.max(0, qTrue - qZ1True);

  // Display rounding guaranteed to satisfy zone1 + zone2 === Q_total
  const totalDisp = Number((zone1Lpm + zone2Lpm).toFixed(1));
  const zone1Disp = Math.min(totalDisp, Number(zone1Lpm.toFixed(1)));
  const zone2Disp = Math.max(0, Number((totalDisp - zone1Disp).toFixed(1)));

  const clogPct = Math.round(clogFrac * 100);
  const foulingPct = Math.round(filterFouling * 100);
  const voltageWarn = voltageV < 380;
  const hasLeak = leakLpmNominal > 1.0;
  const showZone2Outline = clogFrac > 0.03 || leakLpmNominal > 1.0;
  const zone2 = getZone2Palette(clogFrac);
  const ledColor = getLedColor(aiStatus);

  // Initial static visual geometry (smoothly lerped in rAF thereafter)
  const initWaterY = liftToWaterY(hStaticM);
  const initGaugeDeg = pressureToGaugeDeg(pTrue);
  const calciteThickness = 1.0 + (clogFrac / 0.45) * 19.5;
  const streamWidth = Math.max(2.4, 15.5 - (clogFrac / 0.45) * 12.6);
  const showFilterFouling = foulingPct > 10;

  // ---------------------------------------------------------------------------
  // Single 60 FPS requestAnimationFrame animation engine (zero setState calls!)
  // ---------------------------------------------------------------------------
  const mainPhaseRef = useRef(0);
  const z1PhaseRef = useRef(0);
  const z2PhaseRef = useRef(0);
  const dropPhaseRef = useRef(0);
  const z2DropPhaseRef = useRef(0);
  const bubblePhaseRef = useRef(0);
  const leakPhaseRef = useRef(0);

  const velRef = useRef({
    main: isFlowingTrue ? Math.max(22, Math.min(180, qTrue * 1.45)) : 0,
    z1: isFlowingTrue ? Math.max(16, Math.min(125, qZ1True * 1.95)) : 0,
    z2: isFlowingTrue ? Math.max(8, Math.min(120, qZ2True * 1.85 * Math.max(0.28, 1 - clogFrac * 1.35))) : 0,
    z1Drip: isFlowingTrue ? Math.max(0.32, Math.min(1.1, (qZ1True / 52) * 0.78)) : 0,
    z2Drip: isFlowingTrue ? Math.max(0.14, Math.min(1.05, (qZ2True / 48) * 0.74 * Math.max(0.24, 1 - clogFrac * 1.55))) : 0,
    bubble: isFlowingTrue ? Math.max(18, Math.min(68, qTrue * 0.56)) : 7,
    leak: hasLeak ? Math.min(1.5, 0.6 + leakLpmNominal / 18) : 0,
    waterY: initWaterY,
    gaugeDeg: initGaugeDeg,
  });

  const targetsRef = useRef({
    mainVel: 0,
    z1Vel: 0,
    z2Vel: 0,
    z1DripFreq: 0,
    z2DripFreq: 0,
    bubbleSpeed: 7,
    leakFreq: 0,
    waterY: initWaterY,
    gaugeDeg: initGaugeDeg,
    isFlowing: isFlowingTrue,
    hasLeak,
  });

  // Sync noiseless targets whenever true physics inputs change (ignored on noisy jitter ticks!)
  useEffect(() => {
    targetsRef.current = {
      mainVel: isFlowingTrue ? Math.max(22, Math.min(180, qTrue * 1.45)) : 0,
      z1Vel: isFlowingTrue ? Math.max(16, Math.min(125, qZ1True * 1.95)) : 0,
      z2Vel: isFlowingTrue
        ? Math.max(8, Math.min(120, qZ2True * 1.85 * Math.max(0.28, 1 - clogFrac * 1.35)))
        : 0,
      z1DripFreq: isFlowingTrue ? Math.max(0.32, Math.min(1.1, (qZ1True / 52) * 0.78)) : 0,
      z2DripFreq: isFlowingTrue
        ? Math.max(0.14, Math.min(1.05, (qZ2True / 48) * 0.74 * Math.max(0.24, 1 - clogFrac * 1.55)))
        : 0,
      bubbleSpeed: isFlowingTrue ? Math.max(18, Math.min(68, qTrue * 0.56)) : 7,
      leakFreq: hasLeak ? Math.min(1.5, 0.6 + leakLpmNominal / 18) : 0,
      waterY: liftToWaterY(hStaticM),
      gaugeDeg: pressureToGaugeDeg(pTrue),
      isFlowing: isFlowingTrue,
      hasLeak,
    };
  }, [isFlowingTrue, qTrue, qZ1True, qZ2True, clogFrac, hasLeak, leakLpmNominal, hStaticM, pTrue]);

  // DOM element refs updated directly inside rAF
  const mainFlowRefs = useRef<Array<SVGPathElement | null>>([]);
  const mainBeadRefs = useRef<Array<SVGPathElement | null>>([]);
  const z1PipeRefs = useRef<Array<SVGLineElement | null>>([]);
  const z1BeadRefs = useRef<Array<SVGLineElement | null>>([]);
  const z2PipeRefs = useRef<Array<SVGLineElement | null>>([]);
  const z2BeadRefs = useRef<Array<SVGLineElement | null>>([]);
  const z1DropRefs = useRef<Array<SVGPathElement | null>>([]);
  const z1RippleRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const z2DropRefs = useRef<Array<SVGPathElement | null>>([]);
  const z2RippleRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const bubbleRefs = useRef<Array<SVGCircleElement | null>>([]);
  const labyrinthFlowRef = useRef<SVGPathElement | null>(null);
  const labyrinthBeadRef = useRef<SVGPathElement | null>(null);
  const waterRectRef = useRef<SVGRectElement | null>(null);
  const waterMeniscusRef = useRef<SVGEllipseElement | null>(null);
  const waterMeniscusRingRef = useRef<SVGEllipseElement | null>(null);
  const liftBadgeRef = useRef<SVGGElement | null>(null);
  const gaugeNeedleRef = useRef<SVGGElement | null>(null);
  const podLedRef = useRef<SVGCircleElement | null>(null);
  const podGlowRef = useRef<SVGCircleElement | null>(null);
  const signalArcRefs = useRef<Array<SVGPathElement | null>>([]);
  const leakDropRefs = useRef<Array<SVGCircleElement | null>>([]);
  const leakRippleRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const leakSprayRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;
    let lastTime = performance.now();

    const applyFrame = (reducedStatic: boolean) => {
      const vel = velRef.current;
      const tgt = targetsRef.current;

      // 1. Main pipes (period = 40px)
      const mainOff = (-mainPhaseRef.current).toFixed(2);
      const mainBeadOff = (-(mainPhaseRef.current + 4) % 40).toFixed(2);
      const mainVis = vel.main > 0.6 ? '0.94' : '0.18';
      for (let i = 0; i < mainFlowRefs.current.length; i += 1) {
        const el = mainFlowRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', mainOff);
          el.setAttribute('opacity', mainVis);
        }
      }
      for (let i = 0; i < mainBeadRefs.current.length; i += 1) {
        const el = mainBeadRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', mainBeadOff);
          el.setAttribute('opacity', vel.main > 0.6 ? '0.92' : '0');
        }
      }

      // 2. Zone 1 laterals (period = 28px)
      const z1Off = (-z1PhaseRef.current).toFixed(2);
      const z1BeadOff = (-(z1PhaseRef.current + 3) % 28).toFixed(2);
      const z1Vis = vel.z1 > 0.6 ? '0.92' : '0.18';
      for (let i = 0; i < z1PipeRefs.current.length; i += 1) {
        const el = z1PipeRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', z1Off);
          el.setAttribute('opacity', z1Vis);
        }
      }
      for (let i = 0; i < z1BeadRefs.current.length; i += 1) {
        const el = z1BeadRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', z1BeadOff);
          el.setAttribute('opacity', vel.z1 > 0.6 ? '0.9' : '0');
        }
      }

      // 3. Zone 2 laterals & Emitter Labyrinth stream (period = 28px)
      const z2Off = (-z2PhaseRef.current).toFixed(2);
      const z2BeadOff = (-(z2PhaseRef.current + 3) % 28).toFixed(2);
      const z2Vis = vel.z2 > 0.5 ? '0.92' : '0.18';
      for (let i = 0; i < z2PipeRefs.current.length; i += 1) {
        const el = z2PipeRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', z2Off);
          el.setAttribute('opacity', z2Vis);
        }
      }
      for (let i = 0; i < z2BeadRefs.current.length; i += 1) {
        const el = z2BeadRefs.current[i];
        if (el) {
          el.setAttribute('stroke-dashoffset', z2BeadOff);
          el.setAttribute('opacity', vel.z2 > 0.5 ? '0.88' : '0');
        }
      }
      if (labyrinthFlowRef.current) {
        labyrinthFlowRef.current.setAttribute('stroke-dashoffset', z2Off);
        labyrinthFlowRef.current.setAttribute('opacity', vel.z2 > 0.5 ? '0.95' : '0.28');
      }
      if (labyrinthBeadRef.current) {
        labyrinthBeadRef.current.setAttribute('stroke-dashoffset', z2BeadOff);
        labyrinthBeadRef.current.setAttribute('opacity', vel.z2 > 0.5 ? '0.9' : '0');
      }

      // 4. Falling droplets & concentric soil-moisture ripple rings
      const updateDrops = (
        dropArr: Array<SVGPathElement | null>,
        rippleArr: Array<SVGEllipseElement | null>,
        phaseBase: number,
        freqVel: number,
        phaseStep: number,
      ) => {
        const active = freqVel > 0.04;
        for (let i = 0; i < dropArr.length; i += 1) {
          const drop = dropArr[i];
          const ripple = rippleArr[i];
          if (!active) {
            if (drop) drop.setAttribute('opacity', '0');
            if (ripple) ripple.setAttribute('opacity', '0');
            continue;
          }
          const t = reducedStatic ? (0.35 + i * 0.17) % 1 : (phaseBase + i * phaseStep) % 1;
          if (drop) {
            const fallT = Math.min(1, t / 0.72);
            const yShift = fallT * fallT * 14.5;
            const op = t < 0.72 ? Math.min(1, fallT * 4.5) * (1 - Math.max(0, (fallT - 0.85) / 0.15)) : 0;
            drop.setAttribute('transform', `translate(0, ${yShift.toFixed(2)})`);
            drop.setAttribute('opacity', op.toFixed(3));
          }
          if (ripple) {
            if (t >= 0.58) {
              const rt = (t - 0.58) / 0.42;
              const rx = 2.2 + rt * 11.5;
              const ry = 1.0 + rt * 5.0;
              const rop = (1 - rt) * (1 - rt) * 0.82;
              ripple.setAttribute('rx', rx.toFixed(2));
              ripple.setAttribute('ry', ry.toFixed(2));
              ripple.setAttribute('opacity', rop.toFixed(3));
            } else {
              ripple.setAttribute('opacity', '0');
            }
          }
        }
      };

      updateDrops(z1DropRefs.current, z1RippleRefs.current, dropPhaseRef.current, vel.z1Drip, 0.23);
      updateDrops(z2DropRefs.current, z2RippleRefs.current, z2DropPhaseRef.current, vel.z2Drip, 0.29);

      // 5. Dynamic borewell water surface & Lift callout badge
      const wy = vel.waterY;
      const wHeight = Math.max(40, 588 - wy);
      if (waterRectRef.current) {
        waterRectRef.current.setAttribute('y', wy.toFixed(2));
        waterRectRef.current.setAttribute('height', wHeight.toFixed(2));
      }
      if (waterMeniscusRef.current) {
        waterMeniscusRef.current.setAttribute('cy', wy.toFixed(2));
      }
      if (waterMeniscusRingRef.current) {
        const pulseRx = reducedStatic ? 31 : 28 + 4 * (0.5 + 0.5 * Math.sin(leakPhaseRef.current * 2.2));
        waterMeniscusRingRef.current.setAttribute('cy', wy.toFixed(2));
        waterMeniscusRingRef.current.setAttribute('rx', pulseRx.toFixed(2));
      }
      if (liftBadgeRef.current) {
        liftBadgeRef.current.setAttribute('transform', `translate(0, ${wy.toFixed(2)})`);
      }

      // 6. Rising micro-bubbles inside borewell water column
      const colTop = wy + 6;
      const colSpan = Math.max(24, 578 - colTop);
      for (let i = 0; i < bubbleRefs.current.length; i += 1) {
        const b = bubbleRefs.current[i];
        const spec = BUBBLES[i];
        if (!b || !spec) continue;
        const bt = (bubblePhaseRef.current * 0.011 + spec.offset) % 1;
        const cy = 576 - bt * colSpan;
        const cx = spec.cx + Math.sin(bt * Math.PI * 2 + i) * spec.drift;
        const op = Math.sin(bt * Math.PI) * (tgt.isFlowing ? 0.62 : 0.24);
        b.setAttribute('cx', cx.toFixed(2));
        b.setAttribute('cy', cy.toFixed(2));
        b.setAttribute('opacity', op.toFixed(3));
      }

      // 7. Analog pressure gauge needle
      if (gaugeNeedleRef.current) {
        gaugeNeedleRef.current.setAttribute(
          'transform',
          `translate(296, 212) rotate(${vel.gaugeDeg.toFixed(2)})`,
        );
      }

      // 8. Pod status LED subtle breathe & 4G concentric signal pulse arcs
      const wave = 0.5 + 0.5 * Math.sin(leakPhaseRef.current * 2.6);
      if (podLedRef.current) {
        podLedRef.current.setAttribute('opacity', (0.68 + wave * 0.32).toFixed(3));
      }
      if (podGlowRef.current) {
        podGlowRef.current.setAttribute('opacity', (0.3 + wave * 0.4).toFixed(3));
      }
      for (let i = 0; i < signalArcRefs.current.length; i += 1) {
        const arc = signalArcRefs.current[i];
        if (!arc) continue;
        const st = reducedStatic ? i * 0.35 : (leakPhaseRef.current * 0.34 + i * 0.33) % 1;
        const op = Math.sin(st * Math.PI) * 0.78 * (1 - st * 0.45);
        const sc = 0.85 + st * 1.15;
        arc.setAttribute('transform', `translate(483, 166) scale(${sc.toFixed(3)})`);
        arc.setAttribute('opacity', op.toFixed(3));
      }

      // 9. Lateral leak spray droplets & puddle ripple rings
      if (tgt.hasLeak) {
        if (leakSprayRef.current) {
          const sprayOp = 0.65 + 0.25 * Math.sin(leakPhaseRef.current * 8.0);
          leakSprayRef.current.setAttribute('opacity', sprayOp.toFixed(3));
        }
        for (let i = 0; i < leakDropRefs.current.length; i += 1) {
          const d = leakDropRefs.current[i];
          if (!d) continue;
          const lt = (leakPhaseRef.current * 1.45 + i * 0.165) % 1;
          const angle = i % 2 === 0 ? 1 : -1;
          const x = angle * (lt * (i % 3 === 0 ? 34 : 26));
          const y = -lt * (42 - i * 2) + lt * lt * 54;
          const op = (1 - lt) * 0.92;
          d.setAttribute('cx', x.toFixed(2));
          d.setAttribute('cy', y.toFixed(2));
          d.setAttribute('opacity', op.toFixed(3));
        }
        for (let i = 0; i < leakRippleRefs.current.length; i += 1) {
          const r = leakRippleRefs.current[i];
          if (!r) continue;
          const rt = (leakPhaseRef.current * 0.9 + i * 0.5) % 1;
          r.setAttribute('rx', (6 + rt * 28).toFixed(2));
          r.setAttribute('ry', (3 + rt * 12).toFixed(2));
          r.setAttribute('opacity', ((1 - rt) * 0.65).toFixed(3));
        }
      }
    };

    if (prefersReduced) {
      velRef.current.waterY = targetsRef.current.waterY;
      velRef.current.gaugeDeg = targetsRef.current.gaugeDeg;
      velRef.current.main = targetsRef.current.mainVel;
      velRef.current.z1 = targetsRef.current.z1Vel;
      velRef.current.z2 = targetsRef.current.z2Vel;
      velRef.current.z1Drip = targetsRef.current.z1DripFreq;
      velRef.current.z2Drip = targetsRef.current.z2DripFreq;
      applyFrame(true);
      return;
    }

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastTime = now;

      const k = Math.min(1, dt * 6);
      const vel = velRef.current;
      const tgt = targetsRef.current;

      vel.main += (tgt.mainVel - vel.main) * k;
      vel.z1 += (tgt.z1Vel - vel.z1) * k;
      vel.z2 += (tgt.z2Vel - vel.z2) * k;
      vel.z1Drip += (tgt.z1DripFreq - vel.z1Drip) * k;
      vel.z2Drip += (tgt.z2DripFreq - vel.z2Drip) * k;
      vel.bubble += (tgt.bubbleSpeed - vel.bubble) * k;
      vel.leak += (tgt.leakFreq - vel.leak) * k;
      vel.waterY += (tgt.waterY - vel.waterY) * Math.min(1, dt * 7);
      vel.gaugeDeg += (tgt.gaugeDeg - vel.gaugeDeg) * Math.min(1, dt * 7);

      mainPhaseRef.current = (mainPhaseRef.current + vel.main * dt) % 40;
      z1PhaseRef.current = (z1PhaseRef.current + vel.z1 * dt) % 28;
      z2PhaseRef.current = (z2PhaseRef.current + vel.z2 * dt) % 28;
      dropPhaseRef.current = (dropPhaseRef.current + vel.z1Drip * dt) % 1000;
      z2DropPhaseRef.current = (z2DropPhaseRef.current + vel.z2Drip * dt) % 1000;
      bubblePhaseRef.current = (bubblePhaseRef.current + vel.bubble * dt) % 1000;
      // Keep gentle pulse time advancing even when leak === 0 so 4G antenna & LED breathe continuously
      leakPhaseRef.current = (leakPhaseRef.current + (tgt.hasLeak ? Math.max(0.85, vel.leak) : 1.0) * dt) % 1000;

      applyFrame(false);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <svg
      viewBox="0 0 1200 680"
      preserveAspectRatio="xMidYMid meet"
      className="block h-full w-full max-h-[calc(100vh-262px)] select-none"
      role="img"
      aria-label="Isometric 1-acre vineyard drip irrigation digital twin showing borewell cutaway with 5 HP submersible pump, bolted screen filter with pressure gauge, semi-translucent 63 mm PVC sub-mainline, downstream solar Edge-AI pod, Zone 1 healthy rows, Zone 2 monitored rows, and zoomed emitter labyrinth cross-section"
    >
      <defs>
        {/* Soft water glow for flowing fluid pills */}
        <filter id="waterGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.1" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Soft glow for emitter lens border & zone highlight */}
        <filter id="lensGlow" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Subtle card badge shadow */}
        <filter id="badgeShadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#000000" floodOpacity="0.45" />
        </filter>

        {/* Ambient floating shadow underneath isometric block */}
        <radialGradient id="ambientAura" cx="52%" cy="56%" r="48%">
          <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.09" />
          <stop offset="55%" stopColor="#0B1117" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#0B1117" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="blockDropShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.68" />
          <stop offset="68%" stopColor="#000000" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        {/* Grass terrace multi-stop gradient + subtle tilled pattern */}
        <linearGradient id="grassSurface" x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="#658843" />
          <stop offset="38%" stopColor="#527136" />
          <stop offset="72%" stopColor="#435E2D" />
          <stop offset="100%" stopColor="#354B24" />
        </linearGradient>
        <pattern id="grassHatch" width="22" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(26.5)">
          <line x1="0" y1="0" x2="22" y2="0" stroke="#789E52" strokeWidth="1.2" strokeOpacity="0.14" />
          <line x1="0" y1="5.5" x2="22" y2="5.5" stroke="#26361A" strokeWidth="1.2" strokeOpacity="0.16" />
        </pattern>
        <linearGradient id="soilBedGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7C5A3E" />
          <stop offset="50%" stopColor="#674931" />
          <stop offset="100%" stopColor="#533925" />
        </linearGradient>

        {/* 3-layer Deccan soil cutaway gradients */}
        <linearGradient id="topsoilLeft" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#5B422D" />
          <stop offset="100%" stopColor="#443020" />
        </linearGradient>
        <linearGradient id="clayLeft" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#85563B" />
          <stop offset="55%" stopColor="#6C432D" />
          <stop offset="100%" stopColor="#533221" />
        </linearGradient>
        <linearGradient id="bedrockLeft" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#463830" />
          <stop offset="100%" stopColor="#2B221D" />
        </linearGradient>
        <linearGradient id="topsoilRight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#493424" />
          <stop offset="100%" stopColor="#352519" />
        </linearGradient>
        <linearGradient id="clayRight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6E452F" />
          <stop offset="55%" stopColor="#583524" />
          <stop offset="100%" stopColor="#422619" />
        </linearGradient>
        <linearGradient id="bedrockRight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#382C25" />
          <stop offset="100%" stopColor="#211A16" />
        </linearGradient>

        {/* Metallic & concrete gradients */}
        <linearGradient id="shaftInner" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#091018" />
          <stop offset="28%" stopColor="#172433" />
          <stop offset="58%" stopColor="#1E2F42" />
          <stop offset="100%" stopColor="#0B131D" />
        </linearGradient>
        <linearGradient id="shaftWall" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="30%" stopColor="#94A3B8" />
          <stop offset="68%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="waterColumnGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0E7490" stopOpacity="0.62" />
          <stop offset="32%" stopColor="#22D3EE" stopOpacity="0.78" />
          <stop offset="62%" stopColor="#38BDF8" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#0369A1" stopOpacity="0.64" />
        </linearGradient>
        <linearGradient id="waterDepthFade" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="40%" stopColor="#06B6D4" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#082F49" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id="steelCyl" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="26%" stopColor="#94A3B8" />
          <stop offset="44%" stopColor="#CBD5E1" />
          <stop offset="72%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="pumpBodyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="35%" stopColor="#E2E8F0" />
          <stop offset="65%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="concreteRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#CBD5E1" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id="pvcPipeOuter" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#E2E8F0" stopOpacity="0.86" />
          <stop offset="35%" stopColor="#CBD5E1" stopOpacity="0.62" />
          <stop offset="75%" stopColor="#64748B" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#334155" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="ip65Box" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="55%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id="solarGlass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#264E86" />
          <stop offset="48%" stopColor="#173259" />
          <stop offset="100%" stopColor="#0D1D36" />
        </linearGradient>
        <linearGradient id="solarSheen" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sedimentFill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.85" />
          <stop offset="45%" stopColor="#B45309" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#6D3714" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id="podLedHalo" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={ledColor} stopOpacity="0.9" />
          <stop offset="100%" stopColor={ledColor} stopOpacity="0" />
        </linearGradient>
        <radialGradient id="podRadialGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={ledColor} stopOpacity="0.65" />
          <stop offset="100%" stopColor={ledColor} stopOpacity="0" />
        </radialGradient>

        {/* Emitter labyrinth lens gradients */}
        <radialGradient id="lensBg" cx="42%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#3B322C" />
          <stop offset="65%" stopColor="#231D19" />
          <stop offset="100%" stopColor="#14110E" />
        </radialGradient>
        <linearGradient id="polymerWall" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="lensSpecular" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="42%" stopColor="#FFFFFF" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Clip paths */}
        <clipPath id="borewellShaftClip">
          <rect x="139" y="366" width="72" height="226" rx="4" />
        </clipPath>
        <clipPath id="filterWindowClip">
          <rect x="278" y="263" width="36" height="46" rx="4" />
        </clipPath>
        <clipPath id="emitterLensClip">
          <circle cx="1004" cy="148" r="89" />
        </clipPath>
      </defs>

      {/* Seamless ambient radial aura & drop shadow beneath floating block */}
      <ellipse cx="620" cy="390" rx="520" ry="270" fill="url(#ambientAura)" />
      <ellipse cx="625" cy="596" rx="455" ry="64" fill="url(#blockDropShadow)" />

      {/* ================= 1. FLOATING ISOMETRIC VINEYARD CUTAWAY ================= */}
      <g>
        {/* Left 3-layer soil cutaway face */}
        <polygon points={SOIL_LEFT_TOP} fill="url(#topsoilLeft)" />
        <polygon points={SOIL_LEFT_CLAY} fill="url(#clayLeft)" />
        <polygon points={SOIL_LEFT_ROCK} fill="url(#bedrockLeft)" />
        {/* Right 3-layer soil cutaway face */}
        <polygon points={SOIL_RIGHT_TOP} fill="url(#topsoilRight)" />
        <polygon points={SOIL_RIGHT_CLAY} fill="url(#clayRight)" />
        <polygon points={SOIL_RIGHT_ROCK} fill="url(#bedrockRight)" />

        {/* Subtle geological strata lines & edge seam */}
        <path d="M225,344 L685,574 L1025,404" fill="none" stroke="#312115" strokeWidth="1.4" opacity="0.78" />
        <path d="M225,374 L685,604 L1025,434" fill="none" stroke="#221914" strokeWidth="1.4" opacity="0.82" />
        <line x1="685" y1="556" x2="685" y2="618" stroke="#1F1611" strokeWidth="1.6" opacity="0.65" />

        {/* Embedded cutaway pebbles */}
        {LEFT_PEBBLES.map((p, idx) => (
          <ellipse key={`lp-${idx}`} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={p.fill} opacity="0.72" />
        ))}
        {RIGHT_PEBBLES.map((p, idx) => (
          <ellipse key={`rp-${idx}`} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={p.fill} opacity="0.68" />
        ))}

        {/* Top olive-green grass terrace + subtle tilled shading */}
        <polygon
          points={GRASS_TOP}
          fill="url(#grassSurface)"
          stroke="#7CA354"
          strokeWidth="1.5"
        />
        <polygon points={GRASS_TOP} fill="url(#grassHatch)" />
        {/* Grass overhang highlight rim */}
        <path
          d="M225,326 L685,556 L1025,386"
          fill="none"
          stroke="#8BB55D"
          strokeWidth="3.2"
          strokeLinejoin="round"
          opacity="0.62"
        />

        {/* Tilled vineyard soil bed */}
        <polygon
          points={SOIL_BED_POLY}
          fill="url(#soilBedGrad)"
          fillOpacity="0.86"
          stroke="#856347"
          strokeWidth="1.1"
        />

        {/* Central aisle dashed divider between Zone 2 and Zone 1 */}
        <line
          x1={AISLE_START[0]}
          y1={AISLE_START[1]}
          x2={AISLE_END[0]}
          y2={AISLE_END[1]}
          stroke="#E2E8F0"
          strokeWidth="1.2"
          strokeDasharray="6 6"
          strokeOpacity="0.45"
        />

        {/* Soft translucent border + tint wash around Zone 2 ONLY when clogFrac > 0.03 or leakLpm > 1 */}
        {showZone2Outline && (
          <g filter="url(#lensGlow)">
            <polygon
              points={ZONE2_HIGHLIGHT_POLY}
              fill={zone2.tint}
              stroke={zone2.border}
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeOpacity="0.9"
            />
          </g>
        )}

        {/* Windbreak trees behind the north-east edge */}
        {WINDBREAK_TREES.map((tree, idx) => (
          <g key={`tree-${idx}`} transform={`translate(${tree.x},${tree.y}) scale(${tree.s})`}>
            <ellipse cx="3" cy="24" rx="14" ry="5" fill="#1F2F18" opacity="0.35" />
            <rect x="-3" y="8" width="6" height="17" rx="2" fill="#4E3522" />
            <ellipse cx="0" cy="-2" rx="16" ry="18" fill="#2A4C24" />
            <ellipse cx="-5" cy="-7" rx="11" ry="13" fill="#3D6B31" />
            <ellipse cx="5" cy="1" rx="9" ry="10" fill="#23401E" opacity="0.65" />
            <circle cx="-7" cy="-11" r="5.5" fill="#5A8E42" opacity="0.58" />
          </g>
        ))}

        {/* Small stone utility pad under screen filter */}
        <polygon
          points="252,318 296,296 346,321 302,343"
          fill="#64748B"
          stroke="#334155"
          strokeWidth="1.1"
          opacity="0.88"
        />
        <polygon points="252,318 302,343 302,349 252,324" fill="#475569" />
        <polygon points="302,343 346,321 346,327 302,349" fill="#334155" />
      </g>

      {/* ================= 2. BOREWELL CUTAWAY & 5 HP PUMP ================= */}
      <g>
        {/* Concrete ground apron under borewell collar */}
        <polygon
          points="132,360 178,337 224,360 178,383"
          fill="#94A3B8"
          stroke="#475569"
          strokeWidth="1.2"
        />
        {/* Outer cylindrical steel casing backing */}
        <rect
          x="133"
          y="360"
          width="84"
          height="236"
          rx="10"
          fill="url(#shaftWall)"
          stroke="#1E293B"
          strokeWidth="1.8"
        />
        {/* Cutaway dark inner shaft wall */}
        <rect
          x="139"
          y="366"
          width="72"
          height="226"
          rx="4"
          fill="url(#shaftInner)"
        />
        {/* Subtle depth tick marks inside cutaway wall */}
        {[406, 444, 482, 520, 558].map((tickY) => (
          <g key={tickY} opacity="0.28">
            <line x1="141" y1={tickY} x2="149" y2={tickY} stroke="#94A3B8" strokeWidth="1" />
            <line x1="201" y1={tickY} x2="209" y2={tickY} stroke="#94A3B8" strokeWidth="1" />
          </g>
        ))}

        {/* Clipped dynamic water column, meniscus, bubbles, cable, riser & pump */}
        <g clipPath="url(#borewellShaftClip)">
          {/* Dynamic water column height controlled by rAF */}
          <rect
            ref={waterRectRef}
            x="139"
            y={initWaterY}
            width="72"
            height={Math.max(40, 588 - initWaterY)}
            fill="url(#waterColumnGrad)"
          />
          <rect
            x="139"
            y="366"
            width="72"
            height="226"
            fill="url(#waterDepthFade)"
            pointerEvents="none"
          />
          {/* Rising micro-bubbles driven by bubblePhaseRef */}
          {BUBBLES.map((b, i) => (
            <circle
              key={`bub-${i}`}
              ref={(el) => {
                bubbleRefs.current[i] = el;
              }}
              cx={b.cx}
              cy={540}
              r={b.r}
              fill="#E0F2FE"
              opacity="0"
            />
          ))}
          {/* Curved glowing top meniscus ellipse */}
          <ellipse
            ref={waterMeniscusRef}
            cx="175"
            cy={initWaterY}
            rx="36"
            ry="6.5"
            fill="#7DD3FC"
            fillOpacity="0.62"
            stroke="#E0F2FE"
            strokeWidth="1.2"
            strokeOpacity="0.72"
          />
          <ellipse
            ref={waterMeniscusRingRef}
            cx="175"
            cy={initWaterY}
            rx="28"
            ry="4.2"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="0.9"
            strokeOpacity="0.55"
          />

          {/* Insulated submersible pump power cable */}
          <path
            d="M158,360 L158,470 Q158,492 162,516"
            fill="none"
            stroke="#1E293B"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M158,360 L158,470 Q158,492 162,516"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="1.2"
            strokeDasharray="4 4"
            opacity="0.75"
          />

          {/* Flanged vertical steel riser pipe inside borewell */}
          <rect x="167" y="356" width="16" height="162" fill="url(#steelCyl)" stroke="#1E293B" strokeWidth="1" />
          <rect x="171" y="356" width="4" height="162" fill="#FFFFFF" opacity="0.22" />
          <PipeFlange x={175} y={422} vertical />
          <PipeFlange x={175} y={488} vertical />
          {/* Inner water core & rAF rising beads inside borewell riser */}
          <path
            d={SHAFT_RISER_PATH}
            fill="none"
            stroke="#06B6D4"
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />
          <path
            ref={(el) => {
              mainFlowRefs.current[0] = el;
            }}
            d={SHAFT_RISER_PATH}
            fill="none"
            stroke="#22D3EE"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeDasharray="10 30"
            filter="url(#waterGlow)"
          />
          <path
            ref={(el) => {
              mainBeadRefs.current[0] = el;
            }}
            d={SHAFT_RISER_PATH}
            fill="none"
            stroke="#ECFEFF"
            strokeWidth="2.0"
            strokeLinecap="round"
            strokeDasharray="4 36"
          />

          {/* Detailed brushed-steel 5 HP submersible pump */}
          <g transform="translate(157, 514)">
            {/* Discharge head & flange */}
            <rect x="4" y="0" width="28" height="8" rx="2.5" fill="#94A3B8" stroke="#1E293B" strokeWidth="1.1" />
            {/* Upper pump stage barrel */}
            <rect x="2" y="7" width="32" height="32" rx="4" fill="url(#pumpBodyGrad)" stroke="#1E293B" strokeWidth="1.2" />
            {/* Glowing cyan intake mesh band */}
            <rect x="4" y="36" width="28" height="11" rx="1.5" fill="#0F172A" stroke="#334155" strokeWidth="0.9" />
            {[7, 11, 15, 19, 23, 27].map((mx) => (
              <line key={mx} x1={mx} y1="37.5" x2={mx} y2="45.5" stroke="#22D3EE" strokeWidth="1.1" opacity="0.72" />
            ))}
            {/* Lower motor housing with cooling ribs */}
            <rect x="3" y="47" width="30" height="23" rx="5" fill="url(#pumpBodyGrad)" stroke="#1E293B" strokeWidth="1.2" />
            <line x1="6" y1="53" x2="30" y2="53" stroke="#334155" strokeWidth="1.2" />
            <line x1="6" y1="58" x2="30" y2="58" stroke="#334155" strokeWidth="1.2" />
            <line x1="6" y1="63" x2="30" y2="63" stroke="#334155" strokeWidth="1.2" />
            {/* Specular vertical sheen */}
            <rect x="10" y="9" width="4.5" height="26" rx="2" fill="#FFFFFF" opacity="0.32" />
          </g>
        </g>

        {/* Concrete wellhead collar rim (sits cleanly over shaft top) */}
        <ellipse cx="175" cy="360" rx="44" ry="13" fill="url(#concreteRim)" stroke="#334155" strokeWidth="1.6" />
        <ellipse cx="175" cy="360" rx="34" ry="8.5" fill="#0F172A" stroke="#64748B" strokeWidth="1.2" />
        {/* Collar bolts */}
        {[140, 156, 194, 210].map((bx, bi) => (
          <circle key={bi} cx={bx} cy="361" r="1.9" fill="#334155" />
        ))}
        {/* Cutaway outer glass/steel highlight edge */}
        <rect
          x="133"
          y="360"
          width="84"
          height="236"
          rx="10"
          fill="none"
          stroke="#94A3B8"
          strokeWidth="1.2"
          strokeOpacity="0.48"
        />
      </g>

      {/* ================= 3. RISER PIPE & BOLTED SCREEN FILTER ================= */}
      <g>
        {/* Above-ground riser pipe connecting wellhead to screen filter */}
        <path
          d={ABOVE_RISER_PATH}
          fill="none"
          stroke="#0F172A"
          strokeWidth="21"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={ABOVE_RISER_PATH}
          fill="none"
          stroke="url(#pvcPipeOuter)"
          strokeWidth="16.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={ABOVE_RISER_PATH}
          fill="none"
          stroke="#06B6D4"
          strokeWidth="7.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.34"
        />
        <path
          ref={(el) => {
            mainFlowRefs.current[1] = el;
          }}
          d={ABOVE_RISER_PATH}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="10 30"
          filter="url(#waterGlow)"
        />
        <path
          ref={(el) => {
            mainBeadRefs.current[1] = el;
          }}
          d={ABOVE_RISER_PATH}
          fill="none"
          stroke="#ECFEFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="4 36"
        />
        <PipeFlange x={175} y={338} vertical />
        <PipeFlange x={262} y={286} />

        {/* Screen Filter Assembly (centered at x=296) */}
        <g>
          {/* Ground contact shadow */}
          <ellipse cx="296" cy="336" rx="30" ry="8" fill="#000000" opacity="0.34" />
          {/* Steel tripod mounting legs */}
          <line x1="280" y1="318" x2="274" y2="334" stroke="#475569" strokeWidth="4.2" strokeLinecap="round" />
          <line x1="312" y1="318" x2="318" y2="334" stroke="#334155" strokeWidth="4.2" strokeLinecap="round" />
          <line x1="296" y1="322" x2="296" y2="338" stroke="#64748B" strokeWidth="4.6" strokeLinecap="round" />
          {/* Bottom flush drain valve plug */}
          <rect x="288" y="317" width="16" height="8" rx="2" fill="#B45309" stroke="#1E293B" strokeWidth="1" />
          <circle cx="296" cy="328" r="3.4" fill="#F59E0B" stroke="#78350F" strokeWidth="1" />

          {/* Main cylindrical brushed-steel tank */}
          <rect
            x="266"
            y="246"
            width="60"
            height="74"
            rx="10"
            fill="url(#steelCyl)"
            stroke="#1E293B"
            strokeWidth="1.6"
          />
          {/* Bolted top & bottom flanges */}
          <rect x="260" y="240" width="72" height="10" rx="3" fill="#CBD5E1" stroke="#334155" strokeWidth="1.2" />
          {[268, 282, 296, 310, 324].map((bx) => (
            <circle key={bx} cx={bx} cy="245" r="1.8" fill="#334155" />
          ))}
          <rect x="262" y="310" width="68" height="8" rx="2.5" fill="#94A3B8" stroke="#334155" strokeWidth="1.1" />

          {/* Translucent sediment sight window */}
          <rect
            x="277"
            y="262"
            width="38"
            height="48"
            rx="4.5"
            fill="#0A131E"
            stroke="#475569"
            strokeWidth="1.4"
          />
          <g clipPath="url(#filterWindowClip)">
            {/* Fine stainless mesh lines */}
            {[270, 278, 286, 294, 302].map((my) => (
              <line key={my} x1="278" y1={my} x2="314" y2={my} stroke="#38BDF8" strokeWidth="0.9" opacity="0.4" />
            ))}
            {[286, 296, 306].map((mx) => (
              <line key={mx} x1={mx} y1="263" x2={mx} y2="309" stroke="#38BDF8" strokeWidth="0.7" opacity="0.28" />
            ))}
            {/* Dynamic amber/brown silt fill rising smoothly with filterFouling */}
            {filterFouling > 0.008 && (
              <g>
                <rect
                  x="278"
                  y={309 - filterFouling * 45}
                  width="36"
                  height={filterFouling * 45}
                  fill="url(#sedimentFill)"
                />
                <ellipse
                  cx="296"
                  cy={309 - filterFouling * 45}
                  rx="18"
                  ry="2.5"
                  fill="#FCD34D"
                  fillOpacity="0.45"
                />
              </g>
            )}
            {/* Diagonal glass glare */}
            <polygon points="278,263 292,263 278,289" fill="#FFFFFF" opacity="0.14" />
          </g>

          {/* Top pressure gauge dial */}
          <rect x="292.5" y="229" width="7" height="12" rx="1.5" fill="#94A3B8" stroke="#334155" strokeWidth="1" />
          <circle cx="296" cy="212" r="19" fill="url(#steelCyl)" stroke="#1E293B" strokeWidth="1.5" />
          <circle cx="296" cy="212" r="15.2" fill="#0F172A" stroke="#475569" strokeWidth="0.8" />
          {/* Dial arc bands */}
          <path d="M284.5 218.5 A13 13 0 0 1 293 199.5" fill="none" stroke="#F59E0B" strokeWidth="2" opacity="0.85" />
          <path d="M293 199.5 A13 13 0 0 1 307.5 218.5" fill="none" stroke="#10B981" strokeWidth="2" opacity="0.85" />
          {/* Rotating needle driven smoothly by rAF */}
          <g ref={gaugeNeedleRef} transform={`translate(296, 212) rotate(${initGaugeDeg.toFixed(1)})`}>
            <line
              x1="0"
              y1="2.5"
              x2="0"
              y2="-11.5"
              stroke={pTrue < 0.6 ? '#F59E0B' : '#22D3EE'}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </g>
          <circle cx="296" cy="212" r="2.6" fill="#E2E8F0" stroke="#0F172A" strokeWidth="0.8" />
          <path d="M284,205 A14,14 0 0 1 302,199" fill="none" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.22" strokeLinecap="round" />
        </g>
      </g>

      {/* ================= 4. SEMI-TRANSLUCENT 63 mm PVC SUB-MAINLINE & MANIFOLD ================= */}
      <g>
        {/* Downstream sub-mainline from filter to center aisle T-junction */}
        <path
          d={SUB_MAIN_PATH}
          fill="none"
          stroke="#0F172A"
          strokeWidth="21"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={SUB_MAIN_PATH}
          fill="none"
          stroke="url(#pvcPipeOuter)"
          strokeWidth="16.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Translucent glowing inner water core */}
        <path
          d={SUB_MAIN_PATH}
          fill="none"
          stroke="#06B6D4"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.38"
        />
        <path
          ref={(el) => {
            mainFlowRefs.current[2] = el;
          }}
          d={SUB_MAIN_PATH}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="10 30"
          filter="url(#waterGlow)"
        />
        <path
          ref={(el) => {
            mainBeadRefs.current[2] = el;
          }}
          d={SUB_MAIN_PATH}
          fill="none"
          stroke="#ECFEFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="4 36"
        />
        <PipeFlange x={330} y={286} />
        <PipeFlange x={392} y={286} />

        {/* Header manifold splitting at central T-junction (505, 305) into Zone 2 (up-right) & Zone 1 (down-left) */}
        <path d={HEADER_Z2_PATH} fill="none" stroke="#0F172A" strokeWidth="15" strokeLinecap="round" />
        <path d={HEADER_Z2_PATH} fill="none" stroke="url(#pvcPipeOuter)" strokeWidth="11.2" strokeLinecap="round" />
        <path d={HEADER_Z2_PATH} fill="none" stroke={zone2.water} strokeWidth="5.4" strokeLinecap="round" strokeOpacity="0.45" />
        <path
          ref={(el) => {
            mainFlowRefs.current[3] = el;
          }}
          d={HEADER_Z2_PATH}
          fill="none"
          stroke={zone2.water}
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeDasharray="10 30"
          filter="url(#waterGlow)"
        />
        <path
          ref={(el) => {
            mainBeadRefs.current[3] = el;
          }}
          d={HEADER_Z2_PATH}
          fill="none"
          stroke={zone2.bead}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray="4 36"
        />

        <path d={HEADER_Z1_PATH} fill="none" stroke="#0F172A" strokeWidth="15" strokeLinecap="round" />
        <path d={HEADER_Z1_PATH} fill="none" stroke="url(#pvcPipeOuter)" strokeWidth="11.2" strokeLinecap="round" />
        <path d={HEADER_Z1_PATH} fill="none" stroke="#06B6D4" strokeWidth="5.4" strokeLinecap="round" strokeOpacity="0.45" />
        <path
          ref={(el) => {
            mainFlowRefs.current[4] = el;
          }}
          d={HEADER_Z1_PATH}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeDasharray="10 30"
          filter="url(#waterGlow)"
        />
        <path
          ref={(el) => {
            mainBeadRefs.current[4] = el;
          }}
          d={HEADER_Z1_PATH}
          fill="none"
          stroke="#ECFEFF"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray="4 36"
        />

        {/* Central flanged Tee junction */}
        <circle cx="505" cy="305" r="9.5" fill="#475569" stroke="#1E293B" strokeWidth="1.6" />
        <circle cx="505" cy="305" r="4.8" fill="#22D3EE" fillOpacity="0.82" />
      </g>

      {/* ================= 5. DOWNSTREAM SOLAR EDGE-AI POD ================= */}
      <g>
        {/* Stainless sensor saddle clamp seated on downstream 63 mm PVC sub-mainline */}
        <rect x="441" y="246" width="30" height="24" rx="4" fill="#1E293B" stroke="#22D3EE" strokeWidth="1.6" />
        <circle cx="456" cy="258" r="4.2" fill="#22D3EE" />
        {/* Mounting mast rising from saddle clamp to solar panel */}
        <rect x="452" y="156" width="8" height="92" fill="url(#steelCyl)" stroke="#1E293B" strokeWidth="1" />

        {/* Light-gray IP65 waterproof enclosure */}
        <rect
          x="434"
          y="186"
          width="44"
          height="54"
          rx="5"
          fill="url(#ip65Box)"
          stroke="#334155"
          strokeWidth="1.5"
        />
        {/* Door seam & side latch */}
        <rect x="438" y="190" width="36" height="46" rx="3" fill="none" stroke="#64748B" strokeWidth="0.9" />
        <rect x="470" y="210" width="3.5" height="9" rx="1" fill="#475569" />
        {/* Cable glands underneath box */}
        <rect x="445" y="239" width="5" height="6" rx="1" fill="#334155" />
        <rect x="462" y="239" width="5" height="6" rx="1" fill="#334155" />
        {/* Miniature OLED waveform readout screen */}
        <rect x="441" y="195" width="30" height="15" rx="2" fill="#0B1117" stroke="#334155" strokeWidth="1" />
        <path
          d="M444,202.5 h5 l2,-4.5 l2.6,8.5 l2.2,-4 h11.2"
          fill="none"
          stroke={ledColor}
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Status LED + radial halo driven by rAF */}
        <circle ref={podGlowRef} cx="456" cy="224" r="11" fill="url(#podRadialGlow)" opacity="0.55" />
        <circle ref={podLedRef} cx="456" cy="224" r="4.2" fill={ledColor} stroke="#0F172A" strokeWidth="0.8" />

        {/* Short 4G LTE antenna + concentric rAF pulse arcs */}
        <line x1="474" y1="188" x2="483" y2="166" stroke="#CBD5E1" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="483" cy="166" r="2.6" fill="#38BDF8" />
        {[0, 1, 2].map((i) => (
          <path
            key={`sig-${i}`}
            ref={(el) => {
              signalArcRefs.current[i] = el;
            }}
            d="M4,-6 A9,9 0 0 1 9,4"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0"
          />
        ))}

        {/* Glossy tilted monocrystalline solar panel */}
        <g transform="translate(410, 110)">
          {/* Panel cast shadow rim */}
          <polygon points="4,30 62,2 96,26 38,54" fill="#0F172A" opacity="0.45" />
          {/* Anodized aluminum outer frame */}
          <polygon points="2,27 60,0 94,24 36,51" fill="url(#solarGlass)" stroke="#CBD5E1" strokeWidth="2.2" strokeLinejoin="round" />
          {/* Crisp monocrystalline cell grid */}
          <line x1="16.5" y1="20.25" x2="50.5" y2="44.25" stroke="#60A5FA" strokeWidth="0.85" opacity="0.55" />
          <line x1="31" y1="13.5" x2="65" y2="37.5" stroke="#60A5FA" strokeWidth="0.85" opacity="0.55" />
          <line x1="45.5" y1="6.75" x2="79.5" y2="30.75" stroke="#60A5FA" strokeWidth="0.85" opacity="0.55" />
          <line x1="13.3" y1="35" x2="71.3" y2="8" stroke="#60A5FA" strokeWidth="0.85" opacity="0.55" />
          <line x1="24.6" y1="43" x2="82.6" y2="16" stroke="#60A5FA" strokeWidth="0.85" opacity="0.55" />
          {/* Glossy diagonal glass reflection highlight */}
          <polygon points="10,23 36,11 66,32 40,44" fill="url(#solarSheen)" />
        </g>
      </g>

      {/* ================= 6. ZONE 2 & ZONE 1 TRELLIS ROWS (PAINTER'S ORDER BACK-TO-FRONT) ================= */}
      {/* Zone 2 (Monitored, 3 back-right rows) */}
      {Z2_ROWS.map((row, rowIdx) => (
        <TrellisRow
          key={row.id}
          row={row}
          zone="z2"
          rowIdx={rowIdx}
          pipeWaterColor={zone2.water}
          pipeBeadColor={zone2.bead}
          dropletColor={zone2.droplet}
          registerPipeRef={(el) => {
            z2PipeRefs.current[rowIdx] = el;
          }}
          registerBeadRef={(el) => {
            z2BeadRefs.current[rowIdx] = el;
          }}
          registerDropRef={(idx, el) => {
            z2DropRefs.current[idx] = el;
          }}
          registerRippleRef={(idx, el) => {
            z2RippleRefs.current[idx] = el;
          }}
        />
      ))}

      {/* Lateral Leak Pressurized Spray & Shimmering Puddle on Zone 2 */}
      {hasLeak && (
        <g transform={`translate(${LEAK_X.toFixed(1)}, ${LEAK_Y.toFixed(1)})`}>
          {/* Expanding concentric puddle ripples driven by rAF */}
          <ellipse cx="0" cy="14" rx="22" ry="9.5" fill="#0284C7" fillOpacity="0.46" />
          <ellipse cx="0" cy="14" rx="12" ry="5.2" fill="#38BDF8" fillOpacity="0.56" />
          {[0, 1].map((i) => (
            <ellipse
              key={`lr-${i}`}
              ref={(el) => {
                leakRippleRefs.current[i] = el;
              }}
              cx="0"
              cy="14"
              rx="8"
              ry="4"
              fill="none"
              stroke="#BAE6FD"
              strokeWidth="1.5"
              opacity="0"
            />
          ))}
          {/* Pressurized spray fan arcs */}
          <path
            ref={leakSprayRef}
            d="M0,0 Q-14,-24 -26,-30 M0,0 Q2,-30 14,-38 M0,0 Q18,-22 30,-20"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.8"
            strokeLinecap="round"
            filter="url(#waterGlow)"
          />
          {/* Airborne spray droplets driven by leakPhaseRef */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle
              key={`ld-${i}`}
              ref={(el) => {
                leakDropRefs.current[i] = el;
              }}
              cx="0"
              cy="0"
              r={i % 2 === 0 ? 2.5 : 1.9}
              fill="#E0F2FE"
              opacity="0"
            />
          ))}
          <circle cx="0" cy="1" r="4.2" fill="#EF4444" stroke="#FECACA" strokeWidth="1.4" />
        </g>
      )}

      {/* Zone 1 (Healthy, 3 front-left rows) */}
      {Z1_ROWS.map((row, rowIdx) => (
        <TrellisRow
          key={row.id}
          row={row}
          zone="z1"
          rowIdx={rowIdx}
          pipeWaterColor="#06B6D4"
          pipeBeadColor="#ECFEFF"
          dropletColor="#38BDF8"
          registerPipeRef={(el) => {
            z1PipeRefs.current[rowIdx] = el;
          }}
          registerBeadRef={(el) => {
            z1BeadRefs.current[rowIdx] = el;
          }}
          registerDropRef={(idx, el) => {
            z1DropRefs.current[idx] = el;
          }}
          registerRippleRef={(idx, el) => {
            z1RippleRefs.current[idx] = el;
          }}
        />
      ))}

      {/* ================= 7. ZOOMED EMITTER LABYRINTH CROSS-SECTION (OPEN TOP-RIGHT) ================= */}
      <g>
        {/* Target reticle on Zone 2 emitter & crisp angled leader line to magnifying frame */}
        <circle
          cx={LENS_TARGET_X}
          cy={LENS_TARGET_Y}
          r="10"
          fill="none"
          stroke={zone2.border}
          strokeWidth="2"
          strokeDasharray="3 3"
        />
        <line
          x1={LENS_TARGET_X + 7}
          y1={LENS_TARGET_Y - 7}
          x2="932"
          y2="204"
          stroke={zone2.border}
          strokeWidth="1.6"
          strokeOpacity="0.85"
        />

        {/* Subtle glowing outer halo ring */}
        <circle
          cx="1004"
          cy="148"
          r="92"
          fill="none"
          stroke={zone2.border}
          strokeWidth="3.2"
          strokeOpacity="0.32"
          filter="url(#lensGlow)"
        />

        {/* Clipped tortuous micro-channel interior */}
        <g clipPath="url(#emitterLensClip)">
          <rect x="904" y="48" width="200" height="200" fill="url(#lensBg)" />
          {/* Subtle micro-grid background */}
          <line x1="904" y1="108" x2="1104" y2="108" stroke="#FFFFFF" strokeWidth="0.6" strokeOpacity="0.06" />
          <line x1="904" y1="148" x2="1104" y2="148" stroke="#FFFFFF" strokeWidth="0.6" strokeOpacity="0.06" />
          <line x1="904" y1="188" x2="1104" y2="188" stroke="#FFFFFF" strokeWidth="0.6" strokeOpacity="0.06" />

          {/* Dark beveled polymer casing walls */}
          <path
            d={LABYRINTH_PATH}
            fill="none"
            stroke="url(#polymerWall)"
            strokeWidth="34"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={LABYRINTH_PATH}
            fill="none"
            stroke="#0A1118"
            strokeWidth="25"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Dynamic amber/ochre calcite scale deposits thickening proportionally to clogFrac */}
          {clogFrac > 0.004 && (
            <path
              d={LABYRINTH_PATH}
              fill="none"
              stroke={clogFrac >= 0.15 ? '#B45309' : '#D97706'}
              strokeWidth={Math.min(22.2, calciteThickness).toFixed(1)}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeOpacity="0.94"
            />
          )}

          {/* Narrowing water stream core */}
          <path
            d={LABYRINTH_PATH}
            fill="none"
            stroke={zone2.water}
            strokeWidth={streamWidth.toFixed(1)}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeOpacity={isFlowingTrue ? 0.94 : 0.3}
          />
          {/* rAF-driven glowing micro-beads gliding smoothly through the labyrinth */}
          <path
            ref={labyrinthFlowRef}
            d={LABYRINTH_PATH}
            fill="none"
            stroke={zone2.water}
            strokeWidth={Math.max(1.8, streamWidth * 0.72).toFixed(1)}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray="8 20"
            filter="url(#waterGlow)"
          />
          <path
            ref={labyrinthBeadRef}
            d={LABYRINTH_PATH}
            fill="none"
            stroke="#ECFEFF"
            strokeWidth={Math.max(1.2, Math.min(2.6, streamWidth * 0.35)).toFixed(1)}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray="3 25"
          />

          {/* Textured mineral calcite grain specks when clogged */}
          {clogFrac >= 0.04 && (
            <g fill="#FDE68A" opacity={Math.min(0.85, 0.35 + clogFrac * 1.6)}>
              {CALCITE_SPECKS.map((sp, i) => (
                <circle key={i} cx={sp.cx} cy={sp.cy} r={sp.r} />
              ))}
            </g>
          )}

          {/* Glass lens specular sheen */}
          <circle cx="1004" cy="148" r="89" fill="url(#lensSpecular)" pointerEvents="none" />
        </g>

        {/* Crisp circular magnifying ring */}
        <circle cx="1004" cy="148" r="90" fill="none" stroke={zone2.border} strokeWidth="2.8" />
        <circle cx="1004" cy="148" r="85" fill="none" stroke="#FFFFFF" strokeWidth="0.8" strokeOpacity="0.18" />

        {/* ALL text strictly OUTSIDE the circular lens with generous margin */}
        <text
          x="1004"
          y="34"
          textAnchor="middle"
          fill="#F1F5F9"
          fontSize="14.5"
          fontWeight="600"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          Emitter Cross-Section
        </text>
        <text
          x="1004"
          y="262"
          textAnchor="middle"
          fill="#94A3B8"
          fontSize="12.5"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          0.2&ndash;1.2 mm labyrinth
        </text>
        <g transform="translate(928, 271)" filter="url(#badgeShadow)">
          <rect
            x="0"
            y="0"
            width="152"
            height="27"
            rx="13.5"
            fill="#0B1117"
            fillOpacity="0.9"
            stroke={clogFrac >= 0.15 ? '#EF4444' : clogFrac >= 0.05 ? '#F59E0B' : '#10B981'}
            strokeWidth="1.3"
          />
          <text
            x="76"
            y="18"
            textAnchor="middle"
            fill={clogFrac >= 0.15 ? '#FCA5A5' : clogFrac >= 0.05 ? '#FCD34D' : '#6EE7B7'}
            fontSize="13"
            fontWeight="700"
            fontFamily="'JetBrains Mono', ui-monospace, monospace"
          >
            {clogPct}% Blocked
          </text>
        </g>
      </g>

      {/* ================= 8. STRICTLY NON-OVERLAPPING DARK-GLASS CALLOUT BADGES ================= */}
      {/* 8a. Lift badge (left of borewell shaft, tracks dynamic water level smoothly via rAF) */}
      <g ref={liftBadgeRef} transform={`translate(0, ${initWaterY.toFixed(1)})`} filter="url(#badgeShadow)">
        <line x1="117" y1="0" x2="136" y2="0" stroke="#38BDF8" strokeWidth="1.8" />
        <circle cx="136" cy="0" r="2.6" fill="#7DD3FC" />
        <rect
          x="14"
          y="-15"
          width="103"
          height="30"
          rx="8"
          fill="#0B1117"
          fillOpacity="0.88"
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
        <text
          x="65.5"
          y="4.5"
          textAnchor="middle"
          fill="#BAE6FD"
          fontSize="13"
          fontWeight="600"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          Lift: {hStaticM.toFixed(1)} m
        </text>
      </g>

      {/* 8b. 5 HP Pump badge (amber border/text when voltage < 380 V) */}
      <g filter="url(#badgeShadow)">
        <line x1="236" y1="500" x2="195" y2="538" stroke={voltageWarn ? '#F59E0B' : '#64748B'} strokeWidth="1.3" strokeDasharray="3 3" />
        <rect
          x="236"
          y="478"
          width="168"
          height="36"
          rx="8"
          fill={voltageWarn ? '#1F170B' : '#0B1117'}
          fillOpacity="0.9"
          stroke={voltageWarn ? '#F59E0B' : 'rgba(255,255,255,0.14)'}
          strokeWidth="1.3"
        />
        <circle cx="251" cy="496" r="4" fill={voltageWarn ? '#F59E0B' : '#10B981'} />
        <text
          x="262"
          y="500.5"
          fill={voltageWarn ? '#FCD34D' : '#E2E8F0'}
          fontSize="13"
          fontWeight="600"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          5 HP Pump &middot; {voltageV.toFixed(0)} V
        </text>
      </g>

      {/* 8c. Screen Filter badge (CLEANLY TOP-LEFT of filter; zero overlap with Solar Pod) */}
      <g filter="url(#badgeShadow)">
        <line x1="226" y1="190" x2="274" y2="244" stroke="#94A3B8" strokeWidth="1.3" strokeDasharray="3 3" />
        <circle cx="274" cy="244" r="2.6" fill="#CBD5E1" />
        <rect
          x="100"
          y="160"
          width="126"
          height={showFilterFouling ? 54 : 36}
          rx="9"
          fill="#0B1117"
          fillOpacity="0.88"
          stroke={showFilterFouling ? '#F59E0B' : 'rgba(255,255,255,0.14)'}
          strokeWidth="1.2"
        />
        <text
          x="114"
          y="183"
          fill="#F1F5F9"
          fontSize="14"
          fontWeight="600"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          Screen Filter
        </text>
        {showFilterFouling && (
          <text
            x="114"
            y="204"
            fill="#FCD34D"
            fontSize="12.5"
            fontWeight="600"
            fontFamily="'JetBrains Mono', ui-monospace, monospace"
          >
            {foulingPct}% fouled
          </text>
        )}
      </g>

      {/* 8d. Solar Edge-AI Pod badge (CLEANLY TOP-RIGHT of solar panel; >300px from Screen Filter!) */}
      <g filter="url(#badgeShadow)">
        <line x1="534" y1="118" x2="496" y2="132" stroke="#38BDF8" strokeWidth="1.3" strokeDasharray="3 3" />
        <circle cx="496" cy="132" r="2.6" fill="#38BDF8" />
        <rect
          x="534"
          y="88"
          width="246"
          height="52"
          rx="9"
          fill="#0B1117"
          fillOpacity="0.88"
          stroke="rgba(56,189,248,0.34)"
          strokeWidth="1.2"
        />
        <text
          x="548"
          y="110"
          fill="#F1F5F9"
          fontSize="14"
          fontWeight="600"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          Solar Edge-AI Pod
        </text>
        <text
          x="548"
          y="129"
          fill="#67E8F9"
          fontSize="12"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          ESP32 + ADS1115 &middot; Downstream
        </text>
      </g>

      {/* 8e. Zone 2 callout (right edge, cleanly below emitter lens pill & above East tip) */}
      <g filter="url(#badgeShadow)">
        <line x1="922" y1="352" x2="818" y2="358" stroke={zone2.border} strokeWidth="1.4" strokeDasharray="3 3" strokeOpacity="0.88" />
        <circle cx="818" cy="358" r="2.8" fill={zone2.border} />
        <rect
          x="922"
          y="322"
          width="260"
          height="52"
          rx="9"
          fill="#0B1117"
          fillOpacity="0.9"
          stroke={zone2.border}
          strokeOpacity="0.6"
          strokeWidth="1.3"
        />
        <text
          x="936"
          y="343"
          fill={zone2.label}
          fontSize="13.5"
          fontWeight="700"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          Zone 2 &middot; Monitored (12 lat)
        </text>
        <text
          x="936"
          y="363"
          fill="#E2E8F0"
          fontSize="12.5"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          {zone2Disp.toFixed(1)} LPM &middot; {zone2.statusText}
        </text>
      </g>

      {/* 8f. Zone 1 callout (bottom-left/center, cleanly below left cutaway face) */}
      <g filter="url(#badgeShadow)">
        <line x1="448" y1="564" x2="516" y2="416" stroke="#06B6D4" strokeWidth="1.4" strokeDasharray="3 3" strokeOpacity="0.85" />
        <circle cx="516" cy="416" r="2.8" fill="#22D3EE" />
        <rect
          x="258"
          y="564"
          width="284"
          height="52"
          rx="9"
          fill="#0B1117"
          fillOpacity="0.9"
          stroke="#06B6D4"
          strokeOpacity="0.55"
          strokeWidth="1.3"
        />
        <text
          x="272"
          y="585"
          fill="#67E8F9"
          fontSize="13.5"
          fontWeight="700"
          fontFamily="'Inter', system-ui, sans-serif"
        >
          Zone 1 &middot; Healthy (13 lat)
        </text>
        <text
          x="272"
          y="605"
          fill="#E2E8F0"
          fontSize="12.5"
          fontFamily="'JetBrains Mono', ui-monospace, monospace"
        >
          {zone1Disp.toFixed(1)} LPM &middot; Clean Drip
        </text>
      </g>

      {/* 8g. Lateral leak pill badge (only when leakLpm > 1; cleanly outside right cutaway edge) */}
      {hasLeak && (
        <g filter="url(#badgeShadow)">
          <line
            x1="936"
            y1="528"
            x2={LEAK_X.toFixed(1)}
            y2={(LEAK_Y + 4).toFixed(1)}
            stroke="#EF4444"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
          <circle cx={LEAK_X.toFixed(1)} cy={(LEAK_Y + 4).toFixed(1)} r="2.8" fill="#EF4444" />
          <rect
            x="936"
            y="514"
            width="148"
            height="30"
            rx="8"
            fill="#1D0F13"
            fillOpacity="0.94"
            stroke="#EF4444"
            strokeWidth="1.3"
          />
          <text
            x="1010"
            y="533.5"
            textAnchor="middle"
            fill="#FCA5A5"
            fontSize="13"
            fontWeight="700"
            fontFamily="'JetBrains Mono', ui-monospace, monospace"
          >
            ~{Math.round(leakLpmNominal)} LPM leak
          </text>
        </g>
      )}
    </svg>
  );
}

export const VineyardTwinSvg = memo(VineyardTwinSvgInner);
