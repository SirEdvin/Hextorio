/* global React */
// Hextorio — SVG primitives for hex tiles, ground, and machines.

// ───────────────────────── Hex tile (ground) ─────────────────────────

// Flat-top hex outline at unit size, scaled to fit a square viewBox.
function flatHexPath(cx, cy, size) {
  // 6 corners of a flat-top hex (angles 0, 60, 120, 180, 240, 300)
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i);
    pts.push([cx + size * Math.cos(a), cy + size * Math.sin(a)]);
  }
  return 'M' + pts.map(p => p.join(',')).join('L') + 'Z';
}

function HexTile({ size = 60, tilt = 0.55, terrain = 'baked', highlight = false, dim = false }) {
  const T = (window.HEX && window.HEX.TERRAINS && window.HEX.TERRAINS[terrain]) || { base: 'var(--ground-2)', edge: 'var(--ground-3)', accent: 'var(--ground-1)' };
  const fill = T.base;
  const stroke = T.edge;
  const w = size * 2 + 4;
  const h = size * 2 + 4;
  const cx = w / 2, cy = h / 2;
  const path = flatHexPath(cx, cy, size);
  const gradId = `hg-${terrain}-${size}`;
  // Water gets ripple lines; rock gets cracks; sand gets dotted speckle; grass gets tufts
  const decoration = (() => {
    if (terrain === 'water') {
      return (
        <g opacity="0.7">
          <path d={`M${cx-size*0.4},${cy-size*0.2} q ${size*0.15},-${size*0.08} ${size*0.3},0 t ${size*0.3},0`} fill="none" stroke={T.accent} strokeWidth="1.2" strokeLinecap="round" />
          <path d={`M${cx-size*0.3},${cy+size*0.15} q ${size*0.15},-${size*0.08} ${size*0.3},0 t ${size*0.3},0`} fill="none" stroke={T.accent} strokeWidth="1" strokeLinecap="round" opacity="0.8" />
        </g>
      );
    }
    if (terrain === 'rock') {
      return (
        <g opacity="0.55" stroke={T.edge} strokeWidth="0.9" fill="none" strokeLinecap="round">
          <path d={`M${cx-size*0.5},${cy-size*0.1} L${cx-size*0.2},${cy+size*0.05} L${cx-size*0.05},${cy-size*0.15}`} />
          <path d={`M${cx+size*0.1},${cy+size*0.2} L${cx+size*0.35},${cy+size*0.05}`} />
        </g>
      );
    }
    if (terrain === 'grass') {
      return (
        <g opacity="0.7">
          {[[-0.4,-0.1],[-0.1,0.15],[0.25,-0.05],[0.4,0.2],[0.05,-0.25]].map(([x,y],i)=>(
            <path key={i} d={`M${cx+size*x},${cy+size*y} l 1.5,-${size*0.1} M${cx+size*x+1.5},${cy+size*y} l 0,-${size*0.09}`}
                  stroke={T.accent} strokeWidth="1" strokeLinecap="round" fill="none" />
          ))}
        </g>
      );
    }
    if (terrain === 'sand') {
      return (
        <g opacity="0.55" fill={T.edge}>
          <circle cx={cx-size*0.3} cy={cy} r="1" />
          <circle cx={cx+size*0.1} cy={cy-size*0.2} r="0.9" />
          <circle cx={cx+size*0.25} cy={cy+size*0.15} r="0.9" />
          <circle cx={cx-size*0.05} cy={cy+size*0.25} r="0.8" />
        </g>
      );
    }
    if (terrain === 'dirt') {
      return (
        <g opacity="0.5" fill={T.edge}>
          <ellipse cx={cx-size*0.2} cy={cy+size*0.05} rx="2.2" ry="1.2" />
          <ellipse cx={cx+size*0.2} cy={cy-size*0.1} rx="1.8" ry="1" />
          <ellipse cx={cx+size*0.05} cy={cy+size*0.25} rx="1.6" ry="0.9" />
        </g>
      );
    }
    if (terrain === 'shore') {
      return (
        <g opacity="0.5">
          <circle cx={cx-size*0.2} cy={cy-size*0.05} r="0.9" fill={T.edge} />
          <circle cx={cx+size*0.15} cy={cy+size*0.1} r="0.8" fill={T.edge} />
        </g>
      );
    }
    return null;
  })();
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ transform: `scaleY(${tilt})`, display: 'block' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%"  stopColor={highlight ? T.accent : fill} />
          <stop offset="100%" stopColor={highlight ? fill : stroke} />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#${gradId})`}
            stroke={stroke}
            strokeWidth="1.2"
            opacity={dim ? 0.85 : 1}
            style={highlight ? { filter: 'brightness(1.06)' } : undefined} />
      <path d={path} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="1" transform={`translate(0 -1)`} />
      {decoration}
    </svg>
  );
}

// Selection ring — a glowing hex outline drawn on the ground
function SelectionRing({ size = 60, tilt = 0.55 }) {
  const w = size * 2 + 14;
  const h = size * 2 + 14;
  const path = flatHexPath(w/2, h/2, size + 2);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ transform: `scaleY(${tilt})`, display: 'block' }}>
      <path d={path} fill="none" stroke="var(--cyan)" strokeWidth="2.5" opacity="0.95" />
      <path d={path} fill="none" stroke="var(--cyan-glow)" strokeWidth="6" opacity="0.35"
            style={{ filter: 'blur(3px)' }} />
    </svg>
  );
}

// ───────────────────────── Deposits ─────────────────────────

function Deposit({ depositId, richness = 2, size = 50 }) {
  const D = (window.HEX && window.HEX.DEPOSITS && window.HEX.DEPOSITS[depositId]) || null;
  if (!D) return null;
  const isCrystal = D.kind === 'crystal';
  const w = size, h = size * 0.95;
  // shadow
  const shadow = <ellipse cx={w/2} cy={h*0.92} rx={w*0.36} ry={h*0.08} fill="rgba(40,28,18,.32)" style={{ filter: 'blur(2.5px)' }} />;
  if (isCrystal) {
    // Cluster of faceted shards
    const n = richness === 1 ? 2 : richness === 2 ? 3 : 4;
    const shards = [];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + 0.3;
      const cx = w/2 + Math.cos(angle) * w*0.12;
      const cy = h*0.62 + Math.sin(angle) * h*0.06;
      const tilt = (i % 2 === 0 ? -10 : 12) + i * 4;
      const sw = w * 0.18, sh = h * 0.45;
      shards.push(
        <g key={i} transform={`translate(${cx} ${cy}) rotate(${tilt})`}>
          <path d={`M0,${-sh} L${sw*0.5},0 L0,${sh*0.15} L${-sw*0.5},0 Z`} fill={D.color} stroke={D.vein} strokeWidth="0.8" strokeLinejoin="round" />
          <path d={`M0,${-sh} L${sw*0.5},0 L0,${sh*0.15} Z`} fill={D.spec} opacity="0.55" />
          <path d={`M0,${-sh} L${-sw*0.5},0 L0,${sh*0.15} Z`} fill={D.vein} opacity="0.4" />
        </g>
      );
    }
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', overflow: 'visible' }}>
        {shadow}
        {shards}
      </svg>
    );
  }
  // ORE: rocky lump with metallic veins
  const lumps = [];
  const cnt = richness === 1 ? 2 : richness === 2 ? 3 : 4;
  for (let i = 0; i < cnt; i++) {
    const cx = w/2 + (i - cnt/2 + 0.5) * w * 0.16;
    const cy = h*0.65 + ((i % 2) ? -h*0.05 : h*0.02);
    const r = w * (0.14 - i * 0.012);
    lumps.push(
      <g key={i}>
        <ellipse cx={cx} cy={cy + r*0.15} rx={r*1.05} ry={r*0.9} fill={D.color} stroke={D.vein} strokeWidth="0.8" />
        <path d={`M${cx-r*0.6},${cy-r*0.15} q ${r*0.4},-${r*0.5} ${r*0.9},-${r*0.1} q ${r*0.4},${r*0.4} ${r*0.1},${r*0.7} q -${r*0.6},${r*0.1} -${r*1.0},-${r*0.4} Z`} fill={D.color} stroke={D.vein} strokeWidth="0.8" strokeLinejoin="round" />
        {/* metallic vein highlight */}
        <ellipse cx={cx - r*0.25} cy={cy - r*0.25} rx={r*0.35} ry={r*0.15} fill={D.spec} opacity="0.7" />
        <circle cx={cx + r*0.2} cy={cy + r*0.05} r={r*0.13} fill={D.spec} opacity="0.6" />
      </g>
    );
  }
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', overflow: 'visible' }}>
      {shadow}
      {lumps}
    </svg>
  );
}


// ───────────────────────── Tier system ─────────────────────────

const TIER_INFO = {
  0: { name: 'Unpowered', volt: '—',         notches: 0, led: 'oklch(0.55 0.01 60)',  trim: 0.7, glow: 0    },
  1: { name: 'LV',        volt: '32 EU/t',   notches: 1, led: 'oklch(0.72 0.18 145)', trim: 1.0, glow: 0    },
  2: { name: 'MV',        volt: '128 EU/t',  notches: 2, led: 'oklch(0.78 0.14 195)', trim: 1.4, glow: 0.25 },
  3: { name: 'HV',        volt: '512 EU/t',  notches: 3, led: 'oklch(0.70 0.20 320)', trim: 1.8, glow: 0.45 },
  4: { name: 'EV',        volt: '2048 EU/t', notches: 4, led: 'oklch(0.84 0.16 90)',  trim: 2.2, glow: 0.65 },
  5: { name: 'IV',        volt: '8192 EU/t', notches: 5, led: 'oklch(0.96 0.02 90)',  trim: 2.6, glow: 0.85 },
};

window.HEX_TIER_INFO = TIER_INFO;

// Each machine is drawn as a stylized 3D-ish SVG (compositional, not photo-real).
// Common base: a cozy hex prism plinth with a cyan trim band, tier collar,
// and a small control panel — all driven by tier 0..5.

function MachineBase({ width = 110, height = 80, tier = 1, family = 'processing' }) {
  // Hex prism plinth seen 3/4 from above — flat-top hex (broad sides L/R, points U/D)
  const w = width;
  const h = height;
  // Top hex (squashed) — flat-top means broadest along X
  const tx = w/2, ty = h*0.42, hx = w*0.40, hy = h*0.20;
  // Flat-top hex: 6 corners at angles 0, 60, 120, 180, 240, 300 (math convention)
  // Squash via hy for isometric. Corners (clockwise from right):
  const R  = [tx + hx,        ty];
  const TR = [tx + hx*0.5,    ty - hy];
  const TL = [tx - hx*0.5,    ty - hy];
  const L  = [tx - hx,        ty];
  const BL = [tx - hx*0.5,    ty + hy];
  const BR = [tx + hx*0.5,    ty + hy];
  const topPath = `M${R[0]},${R[1]} L${TR[0]},${TR[1]} L${TL[0]},${TL[1]} L${L[0]},${L[1]} L${BL[0]},${BL[1]} L${BR[0]},${BR[1]} Z`;

  // Front 3 visible faces: L→BL, BL→BR, BR→R bottom edges, dropped by baseDepth
  const baseDepth = h * 0.40;
  const Lb  = [L[0],  L[1]  + baseDepth];
  const BLb = [BL[0], BL[1] + baseDepth];
  const BRb = [BR[0], BR[1] + baseDepth];
  const Rb  = [R[0],  R[1]  + baseDepth];

  // Family palette
  const isMesh = family === 'network';
  const isPower = family === 'power';
  const trimColor = isMesh ? 'oklch(0.66 0.18 295)' : isPower ? 'oklch(0.70 0.18 35)' : 'var(--cyan)';
  const trimGlow  = isMesh ? 'oklch(0.78 0.14 295)' : isPower ? 'oklch(0.82 0.14 40)' : 'var(--cyan-glow)';

  const T = TIER_INFO[tier] || TIER_INFO[0];
  const trimW = T.trim;

  // Tier collar: small notches sit on the upper rim of the plinth front
  const notches = [];
  for (let i = 0; i < T.notches; i++) {
    // distribute along front-center face from BL to BR
    const t = (i + 1) / (T.notches + 1);
    const nx = BL[0] + (BR[0] - BL[0]) * t;
    const ny = BL[1] + (BR[1] - BL[1]) * t + baseDepth * 0.18;
    notches.push(
      <rect key={i} x={nx - 1.4} y={ny - 1.6} width="2.8" height="3.2" rx="0.6"
            fill={T.led} stroke="rgba(0,0,0,.25)" strokeWidth="0.4" />
    );
  }

  // Control panel — center-front face, small rounded square + LED
  const panelCx = (BL[0] + BR[0]) / 2;
  const panelCy = (BL[1] + BR[1]) / 2 + baseDepth * 0.55;

  return (
    <g>
      {/* drop shadow under plinth */}
      <ellipse cx={tx} cy={ty + baseDepth + 4} rx={hx*1.05} ry={hy*1.15}
               fill="rgba(40,28,18,.36)" style={{ filter: 'blur(4px)' }} />

      {/* left front face (darker) — L→BL */}
      <path d={`M${L[0]},${L[1]} L${BL[0]},${BL[1]} L${BLb[0]},${BLb[1]} L${Lb[0]},${Lb[1]} Z`}
            fill="var(--plinth-2)" />
      {/* center front face — BL→BR (lit) */}
      <path d={`M${BL[0]},${BL[1]} L${BR[0]},${BR[1]} L${BRb[0]},${BRb[1]} L${BLb[0]},${BLb[1]} Z`}
            fill="var(--plinth-1)" />
      {/* right front face — BR→R */}
      <path d={`M${BR[0]},${BR[1]} L${R[0]},${R[1]} L${Rb[0]},${Rb[1]} L${BRb[0]},${BRb[1]} Z`}
            fill="var(--plinth-3)" />

      {/* warm bottom shadow line */}
      <path d={`M${Lb[0]},${Lb[1]} L${BLb[0]},${BLb[1]} L${BRb[0]},${BRb[1]} L${Rb[0]},${Rb[1]}`}
            fill="none" stroke="var(--plinth-edge)" strokeWidth="1" strokeLinejoin="round" opacity="0.7" />

      {/* trim band wrapping the front (color varies by family + tier) */}
      <path d={`M${L[0]},${L[1]+baseDepth*0.30} L${BL[0]},${BL[1]+baseDepth*0.30} L${BR[0]},${BR[1]+baseDepth*0.30} L${R[0]},${R[1]+baseDepth*0.30}`}
            stroke={trimColor} strokeWidth={trimW} fill="none"
            strokeLinecap="round" strokeLinejoin="round" />
      {T.glow > 0 && (
        <path d={`M${L[0]},${L[1]+baseDepth*0.30} L${BL[0]},${BL[1]+baseDepth*0.30} L${BR[0]},${BR[1]+baseDepth*0.30} L${R[0]},${R[1]+baseDepth*0.30}`}
              stroke={trimGlow} strokeWidth={trimW * 3} fill="none"
              strokeLinecap="round" strokeLinejoin="round" opacity={T.glow}
              style={{ filter: 'blur(2px)' }} />
      )}

      {/* tier collar notches */}
      {notches}

      {/* control panel on center-front face */}
      <g>
        <rect x={panelCx - 4.5} y={panelCy - 3.5} width="9" height="7" rx="1.2"
              fill="var(--plinth-panel)" stroke="var(--plinth-edge)" strokeWidth="0.6" />
        <circle cx={panelCx - 1.5} cy={panelCy - 0.3} r="1.1" fill={T.led} />
        <rect x={panelCx + 0.5} y={panelCy - 1.3} width="3" height="0.7" rx="0.3" fill="var(--plinth-edge)" opacity="0.6" />
        <rect x={panelCx + 0.5} y={panelCy + 0.0} width="3" height="0.7" rx="0.3" fill="var(--plinth-edge)" opacity="0.4" />
      </g>

      {/* top hex face (warm lit) */}
      <path d={topPath} fill="var(--plinth-top)" stroke="var(--plinth-edge)" strokeWidth="1" />
      {/* top inner highlight (rim light) */}
      <path d={`M${L[0]},${L[1]} L${TL[0]},${TL[1]} L${TR[0]},${TR[1]} L${R[0]},${R[1]}`}
            fill="none" stroke="rgba(255,255,255,.32)" strokeWidth="1.2" strokeLinejoin="round" />
      {/* subtle hex inner ring */}
      <path d={`M${R[0]-3},${R[1]} L${TR[0]-1.5},${TR[1]+1.5} L${TL[0]+1.5},${TL[1]+1.5} L${L[0]+3},${L[1]} L${BL[0]+1.5},${BL[1]-1.5} L${BR[0]-1.5},${BR[1]-1.5} Z`}
            fill="none" stroke="var(--plinth-edge)" strokeWidth="0.5" opacity="0.55" />
    </g>
  );
}

// Smelter — open crucible with glowing ore on top
function MachineSmelter({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      {/* upright frame: 4 corner posts */}
      <g transform="translate(65 30)">
        {/* posts */}
        <rect x="-26" y="-30" width="4" height="34" rx="1" fill="var(--slate-2)" />
        <rect x="22"  y="-30" width="4" height="34" rx="1" fill="var(--slate-3)" />
        <rect x="-22" y="-32" width="4" height="34" rx="1" fill="var(--slate-1)" />
        <rect x="18"  y="-32" width="4" height="34" rx="1" fill="var(--slate-2)" />
        {/* crucible bowl — back ellipse, glow, front ellipse */}
        <ellipse cx="0" cy="-2" rx="22" ry="8" fill="var(--slate-3)" />
        <ellipse cx="0" cy="-3" rx="20" ry="6.5" fill="var(--slate-edge)" />
        {/* lava glow */}
        <ellipse cx="0" cy="-3" rx="17" ry="5" fill="var(--heat)" />
        <ellipse cx="0" cy="-3.5" rx="13" ry="3.5" fill="oklch(0.92 0.16 65)" opacity="0.85" />
        {/* rim */}
        <ellipse cx="0" cy="-2" rx="22" ry="8" fill="none" stroke="var(--slate-1)" strokeWidth="2" />
        {/* heat haze */}
        <circle cx="-6" cy="-12" r="3.5" fill="var(--heat)" opacity="0.45" style={{ filter: 'blur(2px)' }} />
        <circle cx="6"  cy="-15" r="3" fill="var(--heat)" opacity="0.4" style={{ filter: 'blur(2px)' }} />
      </g>
    </svg>
  );
}

// Macerator — gear/wheel cluster on top
function MachineMacerator({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(65 28)">
        {/* big crusher gear, three-quarter view */}
        <g>
          {[0,1,2,3,4,5,6,7,8,9].map(i => {
            const a = (Math.PI*2/10) * i;
            const x = Math.cos(a)*18, y = Math.sin(a)*9;
            return <rect key={i} x={x-2.5} y={y-2.5} width="5" height="5" rx="1"
                         fill="var(--slate-3)" transform={`rotate(${i*36} ${x} ${y})`} />;
          })}
          <ellipse cx="0" cy="0" rx="16" ry="9" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="1" />
          <ellipse cx="0" cy="-1.5" rx="13" ry="6" fill="var(--slate-2)" />
          <circle cx="0" cy="-1" r="3.5" fill="var(--cyan)" />
          <circle cx="0" cy="-1" r="1.6" fill="var(--cyan-glow)" />
        </g>
        {/* hopper feeder on left */}
        <path d="M -28 -22 L -12 -22 L -8 -10 L -28 -10 Z" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="1" />
        <path d="M -28 -22 L -12 -22 L -12 -19 L -28 -19 Z" fill="var(--slate-1)" />
        {/* dust puffs */}
        <circle cx="22" cy="-4" r="1.6" fill="oklch(0.78 0.05 60)" opacity="0.6" />
        <circle cx="24" cy="-7" r="1.2" fill="oklch(0.82 0.04 60)" opacity="0.5" />
      </g>
    </svg>
  );
}

// Drill — vertical drill bit with helix and motor housing
function MachineDrill({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="extraction" />
      <g transform="translate(65 30)">
        {/* motor housing — boxy with cooling fins */}
        <rect x="-13" y="-24" width="26" height="22" rx="2" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <rect x="-13" y="-24" width="26" height="6"  rx="2" fill="var(--slate-1)" />
        {/* cooling fins on side */}
        {[0,1,2].map(i => (
          <rect key={i} x={-15} y={-20 + i*5} width="2.5" height="3" rx="0.5" fill="var(--slate-3)" />
        ))}
        {[0,1,2].map(i => (
          <rect key={i} x={12.5} y={-20 + i*5} width="2.5" height="3" rx="0.5" fill="var(--slate-3)" />
        ))}
        {/* indicator window */}
        <rect x="-6" y="-19" width="12" height="4" rx="1" fill="oklch(0.20 0.02 220)" />
        <circle cx="-3" cy="-17" r="1.1" fill="oklch(0.74 0.16 145)" />
        <circle cx="0"  cy="-17" r="1.1" fill="oklch(0.74 0.16 145)" />
        <circle cx="3"  cy="-17" r="1.1" fill="oklch(0.55 0.06 145)" opacity="0.6" />
        {/* drill shaft */}
        <rect x="-2.5" y="-4" width="5" height="6" fill="var(--slate-1)" />
        {/* helix — alternating triangles winding down */}
        <g transform="translate(0 2)">
          {[0,1,2,3].map(i => {
            const y = i * 4.2;
            return (
              <g key={i}>
                <path d={`M -4 ${y} L 4 ${y+2} L 4 ${y+4} L -4 ${y+2} Z`} fill="var(--slate-3)" stroke="var(--slate-edge)" strokeWidth="0.5" />
                <path d={`M -4 ${y+2} L 4 ${y+4} L -4 ${y+4} Z`} fill="var(--slate-2)" />
              </g>
            );
          })}
          {/* point */}
          <path d="M -3 18 L 3 18 L 0 22 Z" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.5" />
        </g>
      </g>
    </svg>
  );
}

// Bender — angled press with a bent metal sheet
function MachineBender({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(65 30)">
        {/* anvil bed */}
        <rect x="-22" y="-4" width="44" height="6" rx="1" fill="var(--slate-2)" />
        <rect x="-22" y="-6" width="44" height="3" rx="1" fill="var(--slate-1)" />
        {/* bent metal sheet on bed */}
        <path d="M -16 -6 L -2 -6 L 4 -12 L 18 -12 L 18 -10 L 5 -10 L -1 -4 L -16 -4 Z"
              fill="oklch(0.76 0.04 60)" stroke="oklch(0.50 0.06 50)" strokeWidth="0.7" />
        {/* press arm — angled hammer head */}
        <rect x="-2" y="-32" width="6" height="16" rx="1" fill="var(--slate-3)" />
        <path d="M -8 -18 L 10 -18 L 10 -14 L -8 -14 Z" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <path d="M -8 -14 L 10 -14 L 6 -10 L -4 -10 Z" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        {/* hydraulic side cylinders */}
        <rect x="-26" y="-26" width="4" height="20" rx="1" fill="var(--slate-2)" />
        <rect x="22"  y="-26" width="4" height="20" rx="1" fill="var(--slate-2)" />
        <circle cx="-24" cy="-28" r="2.2" fill="var(--cyan)" />
        <circle cx="24"  cy="-28" r="2.2" fill="var(--cyan)" />
      </g>
    </svg>
  );
}

// Rolling machine — pair of rollers feeding a sheet through
function MachineRolling({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(65 30)">
        {/* frame side rails */}
        <rect x="-26" y="-22" width="5" height="22" rx="1" fill="var(--slate-3)" />
        <rect x="21"  y="-22" width="5" height="22" rx="1" fill="var(--slate-3)" />
        {/* upper roller */}
        <rect x="-22" y="-19" width="44" height="7" rx="3.5" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <ellipse cx="-22" cy="-15.5" rx="2.5" ry="3.5" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        <ellipse cx="22"  cy="-15.5" rx="2.5" ry="3.5" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        {/* lower roller */}
        <rect x="-22" y="-7" width="44" height="7" rx="3.5" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <ellipse cx="-22" cy="-3.5" rx="2.5" ry="3.5" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        <ellipse cx="22"  cy="-3.5" rx="2.5" ry="3.5" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        {/* sheet through middle */}
        <rect x="-30" y="-12.5" width="60" height="3" fill="oklch(0.80 0.04 60)" stroke="oklch(0.55 0.06 50)" strokeWidth="0.5" />
        {/* roller end caps with cyan accent */}
        <circle cx="-22" cy="-15.5" r="1.5" fill="var(--cyan)" />
        <circle cx="-22" cy="-3.5"  r="1.5" fill="var(--cyan)" />
        {/* gauge on top */}
        <rect x="-4" y="-30" width="8" height="6" rx="1" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        <circle cx="0" cy="-27" r="1.5" fill="oklch(0.94 0.04 80)" />
      </g>
    </svg>
  );
}

// Ore washer — open trough with water + rocks + scrubbing brushes
function MachineOreWasher({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="fluid" />
      <g transform="translate(65 30)">
        {/* trough body */}
        <path d="M -26 -22 L 26 -22 L 22 -2 L -22 -2 Z" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <path d="M -26 -22 L 26 -22 L 22 -2 L -22 -2 Z" fill="none" stroke="var(--slate-edge)" strokeWidth="0.5" opacity="0.6" />
        {/* water surface */}
        <path d="M -24 -20 L 24 -20 L 21 -6 L -21 -6 Z" fill="oklch(0.74 0.10 215)" />
        <path d="M -24 -20 L 24 -20 L 24 -17 L -24 -17 Z" fill="oklch(0.86 0.08 210)" opacity="0.7" />
        {/* ripples */}
        <path d="M -16 -12 q 6 -2 12 0 t 12 0" fill="none" stroke="oklch(0.92 0.06 205)" strokeWidth="0.8" strokeLinecap="round" opacity="0.7" />
        <path d="M -14 -8 q 6 -2 12 0 t 12 0" fill="none" stroke="oklch(0.92 0.06 205)" strokeWidth="0.7" strokeLinecap="round" opacity="0.5" />
        {/* rotating brush axles above */}
        <rect x="-22" y="-30" width="44" height="4" rx="1.5" fill="var(--slate-3)" />
        {[-14, 0, 14].map(x => (
          <g key={x}>
            <circle cx={x} cy="-22" r="4" fill="oklch(0.55 0.04 60)" stroke="var(--slate-edge)" strokeWidth="0.6" />
            {[0,1,2,3,4,5,6,7].map(i => {
              const a = (Math.PI*2/8) * i;
              return <line key={i} x1={x} y1="-22" x2={x + Math.cos(a)*4.5} y2={-22 + Math.sin(a)*4.5}
                           stroke="oklch(0.78 0.05 60)" strokeWidth="0.7" />;
            })}
            <circle cx={x} cy="-22" r="1.2" fill="var(--cyan)" />
          </g>
        ))}
        {/* drips */}
        <ellipse cx="-18" cy="0" rx="1.5" ry="0.8" fill="oklch(0.74 0.10 215)" opacity="0.7" />
        <ellipse cx="18"  cy="0" rx="1.5" ry="0.8" fill="oklch(0.74 0.10 215)" opacity="0.7" />
      </g>
    </svg>
  );
}

// Pump — dome with reciprocating beam (like an oil pumpjack head)
function MachinePump({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="fluid" />
      <g transform="translate(65 30)">
        {/* tank dome */}
        <ellipse cx="0" cy="-10" rx="16" ry="14" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <ellipse cx="0" cy="-10" rx="16" ry="14" fill="oklch(0.50 0.10 215)" opacity="0.25" />
        {/* horizontal cyan band */}
        <path d="M -16 -10 q 16 -4 32 0" fill="none" stroke="var(--cyan)" strokeWidth="1.4" opacity="0.85" />
        {/* fluid level meter */}
        <rect x="10" y="-18" width="3" height="14" rx="0.5" fill="var(--slate-edge)" />
        <rect x="10.5" y="-12" width="2" height="7" fill="oklch(0.66 0.12 215)" />
        {/* top valve */}
        <rect x="-3" y="-28" width="6" height="6" rx="1" fill="var(--slate-2)" />
        <rect x="-5" y="-30" width="10" height="3" rx="1" fill="var(--slate-1)" />
        <circle cx="0" cy="-28.5" r="1.2" fill="oklch(0.66 0.12 215)" />
        {/* spout pipe out */}
        <path d="M 14 -6 q 6 0 6 6 L 20 8 L 24 8 L 24 -1 q 0 -6 -6 -7" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.6" />
        {/* drip */}
        <ellipse cx="22" cy="10" rx="1.4" ry="2.2" fill="oklch(0.66 0.12 215)" />
      </g>
    </svg>
  );
}

// Excavator — boom arm with bucket scoop
function MachineExcavator({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="extraction" />
      <g transform="translate(65 30)">
        {/* turret cab */}
        <rect x="-10" y="-16" width="20" height="14" rx="2" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <rect x="-8"  y="-14" width="10" height="6" rx="1" fill="oklch(0.78 0.06 215)" />
        {/* boom — first arm up */}
        <path d="M -3 -10 L -16 -32 L -10 -34 L 3 -12 Z" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.7" />
        {/* boom joint */}
        <circle cx="-13" cy="-33" r="2" fill="var(--cyan)" stroke="var(--slate-edge)" strokeWidth="0.5" />
        {/* second arm angling back down */}
        <path d="M -13 -33 L 4 -28 L 6 -24 L -11 -29 Z" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.7" />
        {/* bucket — angular scoop */}
        <path d="M 4 -28 L 14 -22 L 14 -16 L 10 -14 L 2 -22 Z" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.7" />
        {/* bucket teeth */}
        <path d="M 14 -16 L 13 -14 M 11 -15 L 10 -13 M 8 -14 L 7 -12" stroke="var(--slate-edge)" strokeWidth="0.8" strokeLinecap="round" />
        {/* hydraulic line */}
        <line x1="-3" y1="-12" x2="-12" y2="-30" stroke="var(--slate-3)" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

// Network storage controller — central tower with floating data shards
function MachineNetCtrl({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="network" />
      <g transform="translate(65 30)">
        {/* tower body */}
        <rect x="-9" y="-32" width="18" height="30" rx="2" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <rect x="-9" y="-32" width="18" height="6" rx="2" fill="var(--slate-1)" />
        {/* server slots */}
        {[0,1,2,3].map(i => (
          <g key={i}>
            <rect x="-7" y={-25 + i*5} width="14" height="3" rx="0.5" fill="var(--slate-edge)" />
            <circle cx={-5 + i*0.5} cy={-23.5 + i*5} r="0.7" fill="oklch(0.72 0.16 295)" />
            <circle cx={-2 + i*0.5} cy={-23.5 + i*5} r="0.7" fill="oklch(0.72 0.16 295)" opacity="0.6" />
          </g>
        ))}
        {/* floating data shards (violet) */}
        <g>
          <path d="M -16 -22 L -12 -24 L -10 -20 L -14 -18 Z" fill="oklch(0.72 0.16 295)" opacity="0.85" />
          <path d="M 12 -28 L 16 -30 L 18 -26 L 14 -24 Z" fill="oklch(0.66 0.18 295)" opacity="0.9" />
          <path d="M 14 -10 L 18 -12 L 20 -8 L 16 -6 Z" fill="oklch(0.72 0.16 295)" opacity="0.7" />
        </g>
        {/* connection beams */}
        <line x1="-9" y1="-22" x2="-12" y2="-21" stroke="oklch(0.72 0.16 295)" strokeWidth="0.7" opacity="0.6" />
        <line x1="9"  y1="-26" x2="14" y2="-27" stroke="oklch(0.72 0.16 295)" strokeWidth="0.7" opacity="0.6" />
        {/* tower top antenna */}
        <line x1="0" y1="-32" x2="0" y2="-40" stroke="var(--slate-2)" strokeWidth="1.2" />
        <circle cx="0" cy="-40" r="1.8" fill="oklch(0.72 0.16 295)" />
        <circle cx="0" cy="-40" r="3.5" fill="none" stroke="oklch(0.78 0.14 295)" strokeWidth="0.5" opacity="0.5" />
      </g>
    </svg>
  );
}

// Network storage capacity expander — stacked drives
function MachineNetCap({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="network" />
      <g transform="translate(65 30)">
        {/* rack body */}
        <rect x="-13" y="-32" width="26" height="30" rx="1.5" fill="var(--slate-3)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <rect x="-13" y="-32" width="26" height="3" fill="var(--slate-2)" />
        {/* drive slots — 4 rows × 2 columns */}
        {[0,1,2,3].map(row => (
          <g key={row}>
            <rect x="-11" y={-28 + row*6} width="10" height="4.5" rx="0.5" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.4" />
            <rect x="1"   y={-28 + row*6} width="10" height="4.5" rx="0.5" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.4" />
            {/* eject buttons */}
            <rect x="-3" y={-26.5 + row*6} width="2" height="1.5" rx="0.3" fill="var(--slate-edge)" />
            <rect x="9"  y={-26.5 + row*6} width="2" height="1.5" rx="0.3" fill="var(--slate-edge)" />
            {/* status LEDs alternate violet */}
            <circle cx="-9" cy={-25.5 + row*6} r="0.8" fill={row < 3 ? "oklch(0.72 0.16 295)" : "oklch(0.55 0.05 295)"} />
            <circle cx="3"  cy={-25.5 + row*6} r="0.8" fill={row < 2 ? "oklch(0.72 0.16 295)" : "oklch(0.55 0.05 295)"} />
          </g>
        ))}
        {/* capacity gauge label strip */}
        <rect x="-13" y="-4" width="26" height="2.5" fill="var(--slate-edge)" />
        <rect x="-12" y="-3.5" width="18" height="1.5" fill="oklch(0.72 0.16 295)" />
      </g>
    </svg>
  );
}

// Assembler — armatures + central node
function MachineAssembler({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(65 30)">
        {/* central column */}
        <rect x="-3" y="-32" width="6" height="34" rx="2" fill="var(--slate-2)" />
        {/* arms */}
        <rect x="-26" y="-22" width="22" height="3" rx="1" fill="var(--slate-3)" transform="rotate(-12 -15 -20)" />
        <rect x="4"   y="-26" width="22" height="3" rx="1" fill="var(--slate-3)" transform="rotate(15 15 -24)" />
        {/* node */}
        <circle cx="0" cy="-30" r="6" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="1" />
        <circle cx="0" cy="-30" r="2.5" fill="var(--cyan)" />
        <circle cx="0" cy="-30" r="4.5" fill="none" stroke="var(--cyan-glow)" strokeWidth="0.8" opacity="0.7" />
        {/* end effectors */}
        <circle cx="-26" cy="-23" r="3" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <circle cx="26"  cy="-21" r="3" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

// Centrifuge — drum/coil stack
function MachineCentrifuge({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(65 30)">
        {/* base */}
        <rect x="-12" y="-4" width="24" height="6" rx="2" fill="var(--slate-2)" />
        {/* stacked rings */}
        {[0,1,2,3,4].map(i => (
          <ellipse key={i} cx="0" cy={-6 - i*5.5} rx={11 - i*0.7} ry={3 - i*0.15}
                   fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        ))}
        <circle cx="0" cy="-32" r="5" fill="var(--slate-2)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <circle cx="0" cy="-32" r="2" fill="oklch(0.94 0.02 70)" />
      </g>
    </svg>
  );
}

// Chem reactor — pipe + flask
function MachineReactor({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="processing" />
      <g transform="translate(60 30)">
        {/* tank */}
        <rect x="-14" y="-26" width="20" height="22" rx="3" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="1" />
        <rect x="-12" y="-22" width="16" height="14" rx="1" fill="oklch(0.62 0.14 215)" />
        <rect x="-12" y="-22" width="16" height="6"  rx="1" fill="oklch(0.78 0.12 215)" opacity="0.6" />
        {/* pipe coming out right */}
        <rect x="6"   y="-18" width="14" height="4" rx="1" fill="var(--slate-2)" />
        <circle cx="22" cy="-16" r="4.5" fill="var(--heat-deep)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        {/* gauge on top */}
        <circle cx="-4" cy="-30" r="4" fill="oklch(0.94 0.02 70)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <line x1="-4" y1="-30" x2="-2" y2="-32" stroke="var(--slate-edge)" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

// Mesh controller — orb floating on a pedestal
function MachineController({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="network" />
      <g transform="translate(65 28)">
        {/* pedestal cup */}
        <ellipse cx="0" cy="-2" rx="10" ry="3" fill="var(--slate-3)" />
        <ellipse cx="0" cy="-3" rx="9"  ry="2.5" fill="var(--slate-edge)" />
        {/* orb */}
        <circle cx="0" cy="-14" r="9" fill="oklch(0.66 0.16 295)" />
        <circle cx="-3" cy="-17" r="3" fill="oklch(0.86 0.14 295)" opacity="0.7" />
        <circle cx="0" cy="-14" r="9" fill="none" stroke="oklch(0.40 0.16 295)" strokeWidth="0.8" />
        {/* glow */}
        <circle cx="0" cy="-14" r="14" fill="none" stroke="oklch(0.78 0.14 295)" strokeWidth="0.8" opacity="0.5" style={{ filter: 'blur(2px)' }} />
        {/* antennas */}
        <line x1="-7" y1="-22" x2="-12" y2="-30" stroke="var(--slate-2)" strokeWidth="1.5" />
        <line x1="7"  y1="-22" x2="12"  y2="-30" stroke="var(--slate-2)" strokeWidth="1.5" />
        <circle cx="-12" cy="-30" r="1.5" fill="var(--cyan)" />
        <circle cx="12"  cy="-30" r="1.5" fill="var(--cyan)" />
      </g>
    </svg>
  );
}

// Quantum crate — cylinder with stack of cubes
function MachineStorage({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="logistics" />
      <g transform="translate(65 28)">
        {/* cylinder */}
        <ellipse cx="0" cy="-2" rx="16" ry="4" fill="oklch(0.85 0.02 60)" />
        <rect x="-16" y="-22" width="32" height="20" fill="oklch(0.92 0.02 60)" />
        <ellipse cx="0" cy="-22" rx="16" ry="4" fill="oklch(0.96 0.015 60)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        {/* cyan band */}
        <rect x="-16" y="-12" width="32" height="3" fill="var(--cyan)" />
        {/* cube on top */}
        <path d="M -7 -28 L 0 -32 L 7 -28 L 0 -24 Z" fill="var(--slate-2)" />
        <path d="M -7 -28 L 0 -24 L 0 -16 L -7 -20 Z" fill="var(--slate-3)" />
        <path d="M 7 -28 L 0 -24 L 0 -16 L 7 -20 Z"   fill="var(--slate-1)" />
      </g>
    </svg>
  );
}

// Steam turbine — horizontal cylinders
function MachineTurbine({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110" style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} family="power" />
      <g transform="translate(60 30)">
        {/* base block */}
        <rect x="-22" y="-12" width="42" height="14" rx="2" fill="var(--slate-2)" />
        {/* turbine cylinders */}
        <circle cx="-12" cy="-12" r="7" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <circle cx="-12" cy="-12" r="3" fill="var(--cyan)" />
        <circle cx="6"   cy="-12" r="7" fill="var(--slate-1)" stroke="var(--slate-edge)" strokeWidth="0.8" />
        <circle cx="6"   cy="-12" r="3" fill="oklch(0.65 0.18 30)" />
        {/* exhaust pipe */}
        <rect x="20"  y="-14" width="6" height="6" rx="1" fill="var(--slate-3)" />
      </g>
    </svg>
  );
}

const MACHINE_RENDERERS = {
  smelter: MachineSmelter,
  macerator: MachineMacerator,
  assembler: MachineAssembler,
  centrifuge: MachineCentrifuge,
  reactor: MachineReactor,
  controller: MachineController,
  storage: MachineStorage,
  turbine: MachineTurbine,
  drill: MachineDrill,
  bender: MachineBender,
  rolling: MachineRolling,
  orewasher: MachineOreWasher,
  pump: MachinePump,
  excavator: MachineExcavator,
  netctrl: MachineNetCtrl,
  netcap: MachineNetCap,
};

function Machine({ id, width = 130, height = 110, tier = 1 }) {
  const R = MACHINE_RENDERERS[id] || MachineSmelter;
  return <R width={width} height={height} tier={tier} />;
}

// Tiny machine icon for left-rail cards
function MachineMini({ id, tier = 1 }) {
  return <Machine id={id} width={64} height={56} tier={tier} />;
}

// Brand mark — hex + dot
function BrandMark({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22">
      <path d={flatHexPath(11, 11, 9)} fill="var(--slate-2)" />
      <path d={flatHexPath(11, 11, 9)} fill="none" stroke="var(--cyan)" strokeWidth="1.5" />
      <circle cx="11" cy="11" r="2.5" fill="var(--cyan-glow)" />
    </svg>
  );
}

Object.assign(window, {
  HexTile, SelectionRing, Machine, MachineMini, BrandMark, flatHexPath, Deposit,
});
