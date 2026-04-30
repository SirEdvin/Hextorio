import { EDGES, HATCH_TYPES, MACHINES, type HatchTypeId, type MachineId } from '../game/data';

type ReviewState = 'paused' | 'idle' | 'working';

type MachineKind =
  | 'generator'
  | 'smelter'
  | 'macerator'
  | 'assembler'
  | 'centrifuge'
  | 'distiller'
  | 'solidifier'
  | 'reactor'
  | 'bender'
  | 'rolling'
  | 'washer'
  | 'drill'
  | 'excavator'
  | 'pump'
  | 'meshController'
  | 'storageController'
  | 'capacity'
  | 'storage'
  | 'tank'
  | 'battery'
  | 'turbine';

interface ReviewMachine {
  id: MachineId;
  name: string;
}

type MachineFrame = 'isometric' | 'block' | 'tower' | 'pod' | 'truss';

interface StyleDef {
  id: string;
  name: string;
  summary: string;
  tag: string;
  frame: MachineFrame;
  tile: string;
  tileEdge: string;
  tileDetail: string;
  plinthTop: string;
  plinthSide: string;
  plinthDark: string;
  body: string;
  bodyDark: string;
  bodyLight: string;
  accent: string;
  accentDeep: string;
  glass: string;
}

const STATES: ReviewState[] = ['paused', 'idle', 'working'];

const STYLES: StyleDef[] = [
  {
    id: 'reference-core',
    name: 'Reference Core',
    summary: 'Black hex plinths, creamy low-poly bodies, cyan function marks, and soft cozy shadows.',
    tag: 'closest match',
    frame: 'isometric',
    tile: '#86b96a',
    tileEdge: '#5d874f',
    tileDetail: '#bddb87',
    plinthTop: '#2b3033',
    plinthSide: '#171a1d',
    plinthDark: '#0b0d0f',
    body: '#d9d0bf',
    bodyDark: '#8d8679',
    bodyLight: '#f1eadb',
    accent: '#63d6df',
    accentDeep: '#16858f',
    glass: '#a8eff5',
  },
  {
    id: 'cream-cinder',
    name: 'Cream Cinder',
    summary: 'Low rectangular equipment blocks that fill the tile like compact industrial appliances.',
    tag: 'low block',
    frame: 'block',
    tile: '#7fac63',
    tileEdge: '#58794b',
    tileDetail: '#c5d988',
    plinthTop: '#262a2b',
    plinthSide: '#141618',
    plinthDark: '#07090a',
    body: '#d6c5aa',
    bodyDark: '#8b7a66',
    bodyLight: '#f2e5cf',
    accent: '#42c5d1',
    accentDeep: '#0d737e',
    glass: '#92e5ed',
  },
  {
    id: 'soft-foundry',
    name: 'Soft Foundry',
    summary: 'Tall cabinet and chimney silhouettes with stacked faces, vents, and vertical read points.',
    tag: 'tower form',
    frame: 'tower',
    tile: '#8dac73',
    tileEdge: '#607b55',
    tileDetail: '#d0d79b',
    plinthTop: '#303337',
    plinthSide: '#191d20',
    plinthDark: '#090b0d',
    body: '#c7c7ba',
    bodyDark: '#777d78',
    bodyLight: '#ebe9dc',
    accent: '#77dfe7',
    accentDeep: '#267e88',
    glass: '#b7f3f5',
  },
  {
    id: 'sunlit-workshop',
    name: 'Sunlit Workshop',
    summary: 'Rounded capsule pods with soft workshop bevels and large glass/accent function windows.',
    tag: 'round pod',
    frame: 'pod',
    tile: '#91bd6f',
    tileEdge: '#63884e',
    tileDetail: '#d8de8e',
    plinthTop: '#2e2d2b',
    plinthSide: '#181818',
    plinthDark: '#0a0a0a',
    body: '#dfc9a9',
    bodyDark: '#94785d',
    bodyLight: '#f6e6c9',
    accent: '#62d4dc',
    accentDeep: '#197d85',
    glass: '#a9edf1',
  },
  {
    id: 'night-plinth',
    name: 'Night Plinth',
    summary: 'Open-frame machinery with visible triangular bracing, rails, and exposed tool heads.',
    tag: 'open truss',
    frame: 'truss',
    tile: '#729f70',
    tileEdge: '#4a704d',
    tileDetail: '#9ecb82',
    plinthTop: '#1e2428',
    plinthSide: '#11161a',
    plinthDark: '#05080a',
    body: '#cfd3c7',
    bodyDark: '#6d7777',
    bodyLight: '#f0f2e7',
    accent: '#54e3ed',
    accentDeep: '#12818b',
    glass: '#8bf1f7',
  },
];

const machines: ReviewMachine[] = Object.values(MACHINES).map(({ id, name }) => ({ id, name }));
const TILE_HEX_PATH = 'M90 7 L168 45 L168 100 L90 144 L12 100 L12 45Z';
const TILE_CLIP_PATH = 'M90 9 L166 46 L166 99 L90 142 L14 99 L14 46Z';

const root = document.getElementById('review-root');
if (!root) throw new Error('Missing #review-root element.');

root.innerHTML = renderPage();
setupTabs();

function renderPage(): string {
  return `
    <header class="review-hero">
      <p class="kicker">Static Low-Poly SVG Review</p>
      <h1>Reference-Matched Machine Redesign</h1>
      <p class="hero-copy">Animations are removed. Each machine is a static SVG texture study using only machine names, built as chunky low-poly forms that occupy the whole hex tile.</p>
      <nav class="style-tabs" aria-label="Machine art styles">
        ${STYLES.map((style, index) => renderStyleTab(style, index === 0)).join('')}
      </nav>
    </header>
    <section class="legend-panel" aria-label="Hatch legend">
      <b>Hatches</b>
      <div class="legend-list">${renderHatchLegend()}</div>
    </section>
    ${STYLES.map((style, index) => renderStyleSection(style, index === 0)).join('')}
  `;
}

function renderStyleTab(style: StyleDef, active: boolean): string {
  return `
    <button class="style-tab ${active ? 'active' : ''}" type="button" data-style-tab="${style.id}">
      <span>${escapeHtml(style.tag)}</span>
      <b>${escapeHtml(style.name)}</b>
      <em>${escapeHtml(style.summary)}</em>
    </button>
  `;
}

function renderStyleSection(style: StyleDef, active: boolean): string {
  return `
    <section class="style-section ${active ? 'active' : ''}" data-style-section="${style.id}" aria-label="${escapeHtml(style.name)}">
      <div class="style-heading">
        <div>
          <p class="kicker">${escapeHtml(style.tag)}</p>
          <h2>${escapeHtml(style.name)}</h2>
        </div>
        <p>${escapeHtml(style.summary)}</p>
      </div>
      <div class="machine-grid">
        ${machines.map((machine) => renderMachineCard(machine, style)).join('')}
      </div>
    </section>
  `;
}

function renderMachineCard(machine: ReviewMachine, style: StyleDef): string {
  const kind = inferMachineKind(machine.name);
  const hatches = hatchPlanForKind(kind);

  return `
    <article class="machine-card">
      <header class="machine-card-header">
        <span>${escapeHtml(kindLabel(kind))}</span>
        <h3>${escapeHtml(machine.name)}</h3>
        <div class="machine-hatch-strip">${hatches.map((hatch) => renderSmallHatch(hatch)).join('')}</div>
      </header>
      <div class="state-grid">
        ${STATES.map((state) => renderStatePreview(machine, style, state)).join('')}
      </div>
    </article>
  `;
}

function renderStatePreview(machine: ReviewMachine, style: StyleDef, state: ReviewState): string {
  return `
    <figure class="state-preview state-preview-${state}">
      ${renderMachineSvg(machine, style, state)}
      <figcaption>${state}</figcaption>
    </figure>
  `;
}

function renderMachineSvg(machine: ReviewMachine, style: StyleDef, state: ReviewState): string {
  const kind = inferMachineKind(machine.name);
  const clipId = `machine-clip-${style.id}-${machine.id}-${state}`;
  return `
    <svg class="machine-svg state-${state} kind-${kind}" style="${styleVars(style)}" viewBox="0 0 180 150" role="img" aria-label="${escapeHtml(machine.name)} ${state}">
      <title>${escapeHtml(machine.name)} ${state}</title>
      <defs><clipPath id="${clipId}"><path d="${TILE_CLIP_PATH}" /></clipPath></defs>
      ${renderTile()}
      <g class="machine-shell frame-${style.frame}" clip-path="url(#${clipId})">
        ${renderPlinth(style.frame)}
        <g transform="translate(90 78) scale(${rigScale(style.frame)}) translate(-90 -78)">
          ${renderStyleRig(style.frame, kind, state)}
        </g>
      </g>
      ${renderHatches(hatchPlanForKind(kind), style)}
      ${renderStateMark(state)}
    </svg>
  `;
}

function renderTile(): string {
  return `
    <g class="tile-layer" aria-hidden="true">
      <path class="far-shadow" d="M90 3 L174 42 L174 101 L90 148 L6 101 L6 42Z" />
      <path class="tile-cast" d="M90 13 L166 49 L166 98 L90 141 L14 98 L14 49Z" />
      <path class="tile-hex" d="${TILE_HEX_PATH}" />
      <path class="tile-grain" d="M31 53 L57 64 L83 52 M100 58 L128 48 L153 60 M33 93 L66 106 L94 94 M109 101 L137 89 L157 99" />
      <circle class="tile-dot" cx="39" cy="76" r="1.8" />
      <circle class="tile-dot" cx="139" cy="70" r="1.4" />
      <circle class="tile-dot" cx="95" cy="123" r="1.5" />
    </g>
  `;
}

function renderPlinth(frame: MachineFrame): string {
  if (frame === 'block') {
    return `
      <g class="plinth" aria-hidden="true">
        ${renderFullDeck()}
        <path class="plinth-inner" d="M34 58 L90 30 L146 58 L146 91 L90 123 L34 91Z" />
        <path class="plinth-trim" d="M28 89 L90 125 L152 89" />
      </g>
    `;
  }

  if (frame === 'tower') {
    return `
      <g class="plinth" aria-hidden="true">
        ${renderFullDeck()}
        <path class="plinth-inner" d="M39 55 L90 28 L141 55 L149 92 L90 126 L31 92Z" />
        <path class="plinth-trim" d="M33 88 L90 123 L147 88" />
      </g>
    `;
  }

  if (frame === 'pod') {
    return `
      <g class="plinth" aria-hidden="true">
        ${renderFullDeck()}
        <path class="plinth-inner" d="M31 73 C47 43 66 29 90 29 C114 29 133 43 149 73 C133 104 112 122 90 126 C68 122 47 104 31 73Z" />
        <path class="plinth-trim" d="M30 90 C51 111 73 122 90 125 C107 122 129 111 150 90" />
      </g>
    `;
  }

  if (frame === 'truss') {
    return `
      <g class="plinth" aria-hidden="true">
        ${renderFullDeck()}
        <path class="plinth-inner" d="M29 57 L90 26 L151 57 L151 94 L90 128 L29 94Z" />
        <path class="plinth-trim" d="M26 90 L90 127 L154 90" />
      </g>
    `;
  }

  return `
    <g class="plinth" aria-hidden="true">
      ${renderFullDeck()}
      <path class="plinth-inner" d="M32 56 L90 27 L148 56 L148 92 L90 125 L32 92Z" />
      <path class="plinth-trim" d="M28 89 L90 124 L152 89" />
      <rect class="plinth-port" x="82" y="117" width="16" height="7" rx="2" />
    </g>
  `;
}

function renderFullDeck(): string {
  return `
    <ellipse class="machine-shadow" cx="90" cy="135" rx="79" ry="11" />
    <path class="plinth-left" d="M16 47 L90 84 L90 139 L16 98Z" />
    <path class="plinth-right" d="M90 84 L164 47 L164 98 L90 139Z" />
    <path class="plinth-top" d="M90 12 L164 47 L164 98 L90 139 L16 98 L16 47Z" />
  `;
}

function rigScale(frame: MachineFrame): number {
  if (frame === 'block') return 1.2;
  if (frame === 'tower') return 1.14;
  if (frame === 'pod') return 1.15;
  if (frame === 'truss') return 1.16;
  return 1.16;
}

function renderStyleRig(frame: MachineFrame, kind: MachineKind, state: ReviewState): string {
  if (frame === 'isometric') return renderKindRig(kind, state);
  if (frame === 'block') return renderBlockRig(kind, state);
  if (frame === 'tower') return renderTowerRig(kind, state);
  if (frame === 'pod') return renderPodRig(kind, state);
  return renderTrussRig(kind, state);
}

function renderBlockRig(kind: MachineKind, state: ReviewState): string {
  return group('rig block-rig', [
    poly('M30 68 L63 42 H124 L153 68 L140 109 H43Z', 'body-fill'),
    poly('M43 78 H139 L130 105 H51Z', 'body-light-fill'),
    poly('M52 55 H126 L139 68 L43 68Z', 'body-dark-fill'),
    renderMachineIcon(kind, state, 'block'),
  ].join(''));
}

function renderTowerRig(kind: MachineKind, state: ReviewState): string {
  return group('rig tower-rig', [
    poly('M62 31 L91 16 L122 31 L132 103 L91 125 L50 103Z', 'body-fill'),
    poly('M69 39 L91 27 L114 39 L120 92 L91 108 L62 92Z', 'body-light-fill'),
    poly('M55 71 L91 91 L127 71 L132 103 L91 125 L50 103Z', 'body-dark-fill'),
    renderMachineIcon(kind, state, 'tower'),
  ].join(''));
}

function renderPodRig(kind: MachineKind, state: ReviewState): string {
  return group('rig pod-rig', [
    poly('M35 73 C44 43 64 27 91 26 C119 27 140 44 148 74 C140 105 116 121 89 119 C62 118 43 101 35 73Z', 'body-fill'),
    poly('M52 72 C60 51 74 41 91 41 C109 41 124 52 130 73 C122 92 108 101 90 101 C73 101 60 91 52 72Z', 'body-light-fill'),
    poly('M43 86 C60 105 74 112 90 114 C107 111 126 101 139 86 C130 111 112 126 89 128 C64 126 49 111 43 86Z', 'body-dark-fill'),
    renderMachineIcon(kind, state, 'pod'),
  ].join(''));
}

function renderTrussRig(kind: MachineKind, state: ReviewState): string {
  return group('rig truss-rig', [
    line('M35 108 L66 42 L113 42 L146 108 M49 82 H132 M62 57 H118 M52 104 L91 50 L130 104', 'dark-line'),
    poly('M66 43 L91 28 L116 43 L108 72 H74Z', 'body-fill'),
    poly('M55 77 H126 L137 103 L91 122 L44 103Z', 'body-light-fill'),
    renderMachineIcon(kind, state, 'truss'),
  ].join(''));
}

function renderMachineIcon(kind: MachineKind, state: ReviewState, frame: MachineFrame): string {
  const centerY = frame === 'tower' ? 63 : frame === 'pod' ? 72 : 78;
  const wideY = frame === 'truss' ? 84 : centerY;

  switch (kind) {
    case 'generator': return wheel(120, wideY, 17) + line(`M70 ${centerY + 12} C68 ${centerY - 5} 80 ${centerY - 17} 94 ${centerY - 13} C109 ${centerY - 10} 111 ${centerY + 4} 104 ${centerY + 16}`, 'accent-line') + stateGlow(state, 83, centerY - 8);
    case 'smelter': return hotWindow(state) + flame(state, 82, centerY + 18) + flame(state, 101, centerY + 18) + vent(123, centerY - 39, 3);
    case 'macerator': return gear(75, centerY, 19) + gear(109, centerY - 4, 15) + chips(state);
    case 'assembler': return panel(`M57 ${centerY - 29} H125 V${centerY - 17} H57Z`) + panel(`M80 ${centerY - 14} H106 V${centerY + 13} H80Z`) + poly(`M88 ${centerY + 12} L101 ${centerY + 12} L95 ${centerY + 25}Z`, 'accent-fill');
    case 'centrifuge': return ellipse(90, centerY - 20, 36, 10, 'body-light-fill') + ellipse(90, centerY, 34, 8, state === 'working' ? 'accent-fill' : 'glass-fill') + ellipse(90, centerY + 18, 30, 7, 'body-dark-fill');
    case 'distiller': return body(`M75 ${centerY - 39} H105 L111 ${centerY + 35} H69Z`) + line(`M71 ${centerY - 19} H109 M70 ${centerY} H110 M69 ${centerY + 19} H111`, 'accent-line') + line(`M109 ${centerY - 8} C132 ${centerY - 9} 142 ${centerY + 2} 138 ${centerY + 22}`, 'pipe-line');
    case 'solidifier': return panel(`M69 ${centerY - 36} H112 L106 ${centerY - 7} H76Z`) + panel(`M50 ${centerY + 8} L131 ${centerY + 8} L120 ${centerY + 31} H61Z`) + line(`M58 ${centerY + 16} C75 ${centerY + 10} 91 ${centerY + 22} 108 ${centerY + 15} C117 ${centerY + 12} 126 ${centerY + 14} 132 ${centerY + 19}`, 'accent-line');
    case 'reactor': return poly(`M66 ${centerY - 24} L90 ${centerY - 38} L115 ${centerY - 23} L117 ${centerY + 10} L91 ${centerY + 27} L65 ${centerY + 10}Z`, state === 'paused' ? 'glass-muted-fill' : 'glass-fill') + line(`M62 ${centerY} C78 ${centerY - 23} 113 ${centerY - 22} 125 ${centerY} C110 ${centerY + 22} 78 ${centerY + 23} 62 ${centerY}Z`, 'accent-line') + bubble(state, 83, centerY + 5, 4) + bubble(state, 102, centerY - 8, 3);
    case 'bender': return panel(`M56 ${centerY - 34} H124 V${centerY - 19} H104 V${centerY + 9} H124 V${centerY + 22} H56 V${centerY + 9} H76 V${centerY - 19} H56Z`) + panel(`M82 ${centerY - 30} H99 V${centerY + 7} H82Z`) + poly(`M50 ${centerY + 16} L77 ${centerY + 16} L90 ${centerY + 3} L105 ${centerY + 16} L131 ${centerY + 16} L131 ${centerY + 26} H102 L90 ${centerY + 14} L78 ${centerY + 26} H50Z`, state === 'working' ? 'accent-fill' : 'light-fill');
    case 'rolling': return roller(68, centerY - 12) + roller(112, centerY - 12) + poly(`M39 ${centerY + 1} H141 V${centerY + 10} H39Z`, state === 'working' ? 'accent-fill' : 'light-fill') + roller(68, centerY + 24) + roller(112, centerY + 24);
    case 'washer': return poly(`M50 ${centerY - 2} C69 ${centerY - 15} 111 ${centerY - 13} 130 ${centerY - 1} L120 ${centerY + 25} H58Z`, 'glass-fill') + line(`M55 ${centerY + 1} C70 ${centerY - 8} 83 ${centerY + 8} 98 ${centerY - 1} C110 ${centerY - 7} 120 ${centerY - 3} 129 ${centerY + 3}`, state === 'working' ? 'accent-line' : 'muted-line') + line(`M69 ${centerY - 9} C61 ${centerY - 23} 65 ${centerY - 34} 78 ${centerY - 43} M105 ${centerY - 9} C97 ${centerY - 24} 104 ${centerY - 36} 117 ${centerY - 43}`, 'accent-line');
    case 'drill': return line(`M55 ${centerY + 33} L90 ${centerY - 48} L125 ${centerY + 33} M67 ${centerY + 5} H113 M77 ${centerY - 18} H103`, 'dark-line') + panel(`M72 ${centerY - 43} H108 L103 ${centerY - 24} H77Z`) + poly(`M83 ${centerY - 18} L98 ${centerY - 18} L94 ${centerY + 36} L90 ${centerY + 48} L86 ${centerY + 36}Z`, 'accent-fill');
    case 'excavator': return poly(`M38 ${centerY + 20} L117 ${centerY + 20} L134 ${centerY + 34} L122 ${centerY + 46} H50 L34 ${centerY + 34}Z`, 'dark-fill') + poly(`M50 ${centerY - 17} L81 ${centerY - 31} L105 ${centerY - 14} L98 ${centerY + 17} H55Z`, 'body-light-fill') + line(`M94 ${centerY - 14} L132 ${centerY - 37} L147 ${centerY - 24} M130 ${centerY - 35} L142 ${centerY + 1}`, 'dark-line') + poly(`M135 ${centerY + 1} L161 ${centerY + 9} L149 ${centerY + 30} L125 ${centerY + 17}Z`, 'body-dark-fill');
    case 'pump': return line(`M50 ${centerY + 33} L82 ${centerY - 22} L114 ${centerY + 33}`, 'dark-line') + line(`M34 ${centerY - 27} L105 ${centerY - 33} L143 ${centerY - 19}`, 'dark-line') + poly(`M132 ${centerY - 23} L154 ${centerY - 13} L133 ${centerY + 1}Z`, 'body-dark-fill') + line(`M143 ${centerY - 12} V${centerY + 33}`, 'pipe-line');
    case 'meshController': return poly(`M90 ${centerY - 43} L130 ${centerY - 17} L130 ${centerY + 21} L90 ${centerY + 46} L50 ${centerY + 21} L50 ${centerY - 17}Z`, 'dark-fill') + poly(`M90 ${centerY - 27} L115 ${centerY - 11} L115 ${centerY + 15} L90 ${centerY + 31} L65 ${centerY + 15} L65 ${centerY - 11}Z`, state === 'paused' ? 'glass-muted-fill' : 'accent-fill') + line(`M66 ${centerY - 11} L39 ${centerY - 27} M114 ${centerY - 11} L142 ${centerY - 28} M90 ${centerY + 31} V${centerY + 58}`, 'accent-line');
    case 'storageController': return poly(`M64 ${centerY - 25} H117 L123 ${centerY} L60 ${centerY + 1}Z`, 'glass-fill') + line(`M69 ${centerY - 18} H113 M69 ${centerY - 9} H113`, state === 'working' ? 'accent-line' : 'muted-line') + line(`M90 ${centerY - 40} V${centerY - 56} M76 ${centerY - 47} L90 ${centerY - 56} L104 ${centerY - 47}`, 'accent-line') + panel(`M60 ${centerY + 10} H123 V${centerY + 24} H60Z`);
    case 'capacity': return cell(65, centerY - 28, 55, state) + cell(62, centerY - 9, 61, state) + cell(60, centerY + 10, 65, state) + line(`M58 ${centerY - 23} L37 ${centerY - 39} M126 ${centerY - 22} L148 ${centerY - 38}`, 'accent-line') + node(37, centerY - 39) + node(148, centerY - 38);
    case 'storage': return drawer(56, centerY - 24, 67) + drawer(52, centerY - 6, 75) + drawer(58, centerY + 13, 63) + line(`M82 ${centerY - 17} H98 M80 ${centerY + 1} H101 M82 ${centerY + 20} H96`, 'accent-line');
    case 'tank': return ellipse(90, centerY - 30, 42, 14, 'body-fill') + poly(`M49 ${centerY - 30} C53 ${centerY - 42} 127 ${centerY - 42} 131 ${centerY - 30} L124 ${centerY + 36} C118 ${centerY + 48} 62 ${centerY + 48} 56 ${centerY + 36}Z`, 'body-fill') + poly(`M59 ${centerY + 6} C75 ${centerY - 3} 93 ${centerY + 14} 109 ${centerY + 4} C116 ${centerY} 124 ${centerY + 2} 130 ${centerY + 7} L124 ${centerY + 31} C116 ${centerY + 42} 64 ${centerY + 42} 57 ${centerY + 31}Z`, state === 'paused' ? 'glass-muted-fill' : 'glass-fill') + gauge(state);
    case 'battery': return line(`M47 ${centerY + 19} H134`, 'dark-line') + batteryCell(48, centerY - 22, state) + batteryCell(81, centerY - 28, state) + batteryCell(116, centerY - 17, state) + poly(`M92 ${centerY - 55} L105 ${centerY - 26} H96 L109 ${centerY + 4} L80 ${centerY - 32} H91Z`, state === 'working' ? 'accent-fill' : 'light-fill');
    case 'turbine': return wheel(88, centerY, 27) + poly(`M88 ${centerY - 26} L98 ${centerY} L88 ${centerY + 26} L78 ${centerY}Z`, 'accent-fill') + poly(`M62 ${centerY} L88 ${centerY - 10} L114 ${centerY} L88 ${centerY + 10}Z`, 'accent-fill') + vent(129, centerY - 38, 4) + steamPuffs(state);
  }
}

function renderKindRig(kind: MachineKind, state: ReviewState): string {
  switch (kind) {
    case 'generator':
      return group('rig generator-rig', body('M45 65 L69 42 L112 45 L134 69 L122 96 L75 102 L45 85Z') + panel('M62 63 L82 50 L108 55 L116 72 L104 86 L76 83Z') + wheel(130, 69, 18) + line('M112 73 L130 69 L148 60', 'accent-line') + line('M72 82 C69 66 78 54 91 54 C106 55 111 67 106 84', 'accent-line') + stateGlow(state, 84, 60));
    case 'smelter':
      return group('rig smelter-rig', vent(50, 34, -3) + vent(119, 30, 5) + body('M40 64 L61 40 L120 41 L140 66 L130 101 L52 102Z') + hotWindow(state) + flame(state, 82, 81) + flame(state, 101, 82) + line('M81 91 C86 99 88 105 86 113', 'heat-line'));
    case 'macerator':
      return group('rig macerator-rig', body('M42 61 L122 55 L139 86 L116 105 L50 101Z') + panel('M46 37 L98 35 L86 59 L57 61Z') + gear(75, 77, 20) + gear(110, 73, 16) + poly('M43 86 L22 91 L36 106 L60 97Z', 'dark-fill') + chips(state));
    case 'assembler':
      return group('rig assembler-rig', body('M38 66 L65 44 L119 44 L145 66 L128 103 L53 103Z') + panel('M50 47 H131 V61 H50Z') + panel('M79 61 H108 V84 H79Z') + poly('M88 83 L100 83 L95 97Z', 'accent-fill') + line('M58 72 L82 82 M124 71 L102 82', 'accent-line') + poly('M62 94 L90 81 L119 94 L91 106Z', 'light-fill'));
    case 'centrifuge':
      return group('rig centrifuge-rig', ellipse(90, 43, 39, 14, 'body-fill') + body('M52 43 C56 34 124 34 128 43 L121 100 C116 111 64 111 59 100Z') + ellipse(90, 63, 35, 8, state === 'working' ? 'accent-fill' : 'glass-fill') + ellipse(90, 84, 32, 7, 'body-dark-fill') + line('M63 73 C79 80 104 80 119 73', 'accent-line') + stateGlow(state, 90, 30));
    case 'distiller':
      return group('rig distiller-rig', body('M69 28 H103 L110 103 H62Z') + line('M66 47 H107 M65 64 H108 M64 81 H109', 'accent-line') + line('M108 53 C132 52 144 62 140 84', 'pipe-line') + ellipse(132, 92, 18, 12, 'glass-fill') + droplet(state, 140, 87));
    case 'solidifier':
      return group('rig solidifier-rig', body('M43 60 L63 40 H119 L139 60 L130 104 H52Z') + panel('M70 42 H112 L106 71 H76Z') + panel('M51 82 L130 82 L119 104 H62Z') + line('M59 90 C75 84 90 96 107 88 C116 85 124 87 131 92', 'accent-line') + droplet(state, 128, 54));
    case 'reactor':
      return group('rig reactor-rig', body('M48 55 L72 35 H109 L133 55 L128 99 L105 112 H72 L50 99Z') + poly('M65 52 L89 40 L114 53 L117 84 L91 101 L66 85Z', state === 'paused' ? 'glass-muted-fill' : 'glass-fill') + line('M62 72 C78 50 113 51 125 73 C110 94 78 95 62 72Z', 'accent-line') + bubble(state, 82, 77, 4) + bubble(state, 102, 64, 3) + line('M129 69 H153', 'pipe-line'));
    case 'bender':
      return group('rig bender-rig', body('M45 46 H133 L126 104 H54Z') + panel('M55 48 H125 V62 H105 V92 H126 V103 H55 V92 H76 V62 H55Z') + panel('M82 50 H99 V84 H82Z') + poly('M50 90 L77 90 L90 77 L105 90 L131 90 L131 100 H102 L90 88 L78 100 H50Z', state === 'working' ? 'accent-fill' : 'light-fill'));
    case 'rolling':
      return group('rig rolling-rig', body('M39 50 L141 50 L132 104 H48Z') + roller(67, 66) + roller(112, 66) + poly('M39 78 H141 V87 H39Z', state === 'working' ? 'accent-fill' : 'light-fill') + roller(67, 98) + roller(112, 98));
    case 'washer':
      return group('rig washer-rig', body('M39 65 L64 44 H122 L143 66 L132 104 H49Z') + poly('M49 74 C69 63 110 64 130 75 L120 99 H58Z', 'glass-fill') + line('M55 77 C70 69 83 85 98 76 C110 70 120 74 129 80', state === 'working' ? 'accent-line' : 'muted-line') + line('M69 64 C61 52 65 41 78 32 M105 64 C97 50 104 38 117 31', 'accent-line') + gear(62, 89, 10));
    case 'drill':
      return group('rig drill-rig', line('M54 102 L90 30 L126 102 M66 79 H114 M76 58 H104', 'dark-line') + panel('M72 35 H108 L103 54 H77Z') + poly('M83 58 L98 58 L94 112 L90 122 L86 112Z', 'accent-fill') + line('M84 69 H97 M85 82 H96 M86 95 H95', 'dark-line') + chips(state));
    case 'excavator':
      return group('rig excavator-rig', poly('M39 93 L119 93 L134 106 L122 118 H50 L34 106Z', 'dark-fill') + body('M49 58 L81 44 L105 61 L98 91 H55Z') + poly('M61 59 L82 51 L95 63 L89 76 H63Z', 'glass-fill') + line('M94 62 L132 39 L147 52 M130 41 L142 77', 'dark-line') + poly('M135 77 L161 85 L149 106 L125 93Z', 'body-dark-fill'));
    case 'pump':
      return group('rig pump-rig', body('M59 71 L84 52 L111 70 L103 105 H66Z') + line('M50 106 L82 51 L114 106', 'dark-line') + line('M34 46 L105 40 L143 54', 'dark-line') + poly('M132 50 L154 60 L133 74Z', 'body-dark-fill') + line('M143 61 V106 M103 94 C124 94 133 100 142 113', 'pipe-line'));
    case 'meshController':
      return group('rig mesh-controller-rig', poly('M90 24 L132 51 L132 90 L90 118 L48 90 L48 51Z', 'dark-fill') + poly('M90 40 L115 56 L115 84 L90 100 L65 84 L65 56Z', state === 'paused' ? 'glass-muted-fill' : 'accent-fill') + line('M66 56 L39 41 M114 56 L142 40 M90 100 V130', 'accent-line') + node(39, 41) + node(142, 40) + node(90, 130));
    case 'storageController':
      return group('rig storage-controller-rig', body('M47 58 L73 38 H117 L140 61 L126 106 H55Z') + poly('M65 54 H116 L121 78 L61 79Z', 'glass-fill') + line('M69 61 H113 M69 70 H113', state === 'working' ? 'accent-line' : 'muted-line') + line('M90 39 V23 M76 32 L90 23 L104 32', 'accent-line') + panel('M60 87 H123 V100 H60Z'));
    case 'capacity':
      return group('rig capacity-rig', body('M49 46 L69 32 H124 L137 49 L128 109 H56Z') + cell(65, 48, 55, state) + cell(62, 67, 61, state) + cell(60, 86, 65, state) + line('M58 53 L37 37 M126 54 L148 38', 'accent-line') + node(37, 37) + node(148, 38));
    case 'storage':
      return group('rig storage-rig', body('M41 55 L72 35 H125 L144 58 L132 108 H48Z') + drawer(58, 55, 63) + drawer(54, 73, 71) + drawer(59, 92, 59) + line('M82 62 H98 M80 80 H101 M82 99 H96', 'accent-line'));
    case 'tank':
      return group('rig tank-rig', ellipse(90, 40, 43, 16, 'body-fill') + body('M48 40 C52 27 128 27 132 40 L124 104 C118 117 62 117 56 104Z') + poly('M59 76 C75 67 93 84 109 74 C116 70 124 72 130 77 L124 101 C116 112 64 112 57 101Z', state === 'paused' ? 'glass-muted-fill' : 'glass-fill') + gauge(state) + line('M128 86 H153', 'pipe-line'));
    case 'battery':
      return group('rig battery-rig', line('M47 91 H134', 'dark-line') + batteryCell(48, 50, state) + batteryCell(81, 44, state) + batteryCell(116, 55, state) + poly('M92 17 L105 46 H96 L109 76 L80 40 H91Z', state === 'working' ? 'accent-fill' : 'light-fill'));
    case 'turbine':
      return group('rig turbine-rig', body('M38 61 L64 43 H124 L143 65 L132 104 H48Z') + wheel(88, 77, 27) + poly('M88 51 L98 77 L88 103 L78 77Z', 'accent-fill') + poly('M62 77 L88 67 L114 77 L88 87Z', 'accent-fill') + vent(129, 39, 4) + steamPuffs(state));
  }
}

function renderHatches(hatches: HatchTypeId[], style: StyleDef): string {
  const edgeOrder = ['NW', 'N', 'NE', 'SE', 'S', 'SW'];
  return `<g class="hatch-layer" aria-hidden="true">${hatches.map((hatch, index) => {
    const edgeId = edgeOrder[index % edgeOrder.length];
    const edge = EDGES.find((candidate) => candidate.id === edgeId) ?? EDGES[0];
    const angle = (Math.PI / 180) * edge.angle;
    const x = 90 + Math.sin(angle) * 72;
    const y = 75 - Math.cos(angle) * 50;
    return renderHatchSocket(hatch, style, x, y);
  }).join('')}</g>`;
}

function renderHatchSocket(hatchType: HatchTypeId, _style: StyleDef, x: number, y: number): string {
  const hatch = HATCH_TYPES[hatchType];
  const label = hatch.short.replace(' ', '').slice(0, 3);
  return `
    <g class="hatch-socket" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
      <path class="hatch-shell" d="M0 -10 L10 -5 L10 5 L0 10 L-10 5 L-10 -5Z" />
      <circle class="hatch-core" r="6" fill="${colorHex(hatch.color)}" />
      <text y="3.2">${escapeHtml(label)}</text>
    </g>
  `;
}

function renderStateMark(state: ReviewState): string {
  if (state === 'paused') {
    return `<g class="state-mark paused-mark"><circle cx="130" cy="44" r="10" /><rect x="126" y="38" width="3" height="12" rx="1" /><rect x="132" y="38" width="3" height="12" rx="1" /></g>`;
  }

  if (state === 'working') {
    return `<g class="state-mark working-mark"><circle cx="130" cy="44" r="10" /><path d="M127 37 L137 44 L127 51Z" /></g>`;
  }

  return `<g class="state-mark idle-mark"><circle cx="130" cy="44" r="10" /><circle cx="130" cy="44" r="4" /></g>`;
}

function hatchPlanForKind(kind: MachineKind): HatchTypeId[] {
  switch (kind) {
    case 'generator': return ['energy_out', 'upgrade'];
    case 'turbine': return ['fluid_in', 'item_in', 'energy_out'];
    case 'battery': return ['energy_in', 'energy_out', 'energy_in', 'energy_out'];
    case 'pump': return ['energy_in', 'fluid_out'];
    case 'tank': return ['fluid_in', 'fluid_out', 'fluid_in', 'fluid_out'];
    case 'distiller':
    case 'solidifier':
    case 'washer': return ['energy_in', 'fluid_in', 'fluid_out', 'item_out'];
    case 'meshController':
    case 'storageController':
    case 'capacity': return ['energy_in', 'me_link', 'me_pattern'];
    case 'storage': return ['item_in', 'item_out', 'item_in', 'item_out'];
    case 'drill':
    case 'excavator': return ['energy_in', 'item_out', 'upgrade'];
    default: return ['energy_in', 'item_in', 'item_out'];
  }
}

function inferMachineKind(name: string): MachineKind {
  const value = name.toLowerCase();
  if (value.includes('manual generator')) return 'generator';
  if (value.includes('smelter')) return 'smelter';
  if (value.includes('macerator')) return 'macerator';
  if (value.includes('assembler')) return 'assembler';
  if (value.includes('centrifuge')) return 'centrifuge';
  if (value.includes('distiller')) return 'distiller';
  if (value.includes('solidifier')) return 'solidifier';
  if (value.includes('reactor')) return 'reactor';
  if (value.includes('bender')) return 'bender';
  if (value.includes('rolling')) return 'rolling';
  if (value.includes('washer')) return 'washer';
  if (value.includes('drill')) return 'drill';
  if (value.includes('excavator')) return 'excavator';
  if (value.includes('pump')) return 'pump';
  if (value.includes('storage controller')) return 'storageController';
  if (value.includes('mesh controller')) return 'meshController';
  if (value.includes('capacity')) return 'capacity';
  if (value.includes('storage tank')) return 'tank';
  if (value.includes('storage')) return 'storage';
  if (value.includes('battery')) return 'battery';
  if (value.includes('turbine')) return 'turbine';
  return 'assembler';
}

function kindLabel(kind: MachineKind): string {
  return kind.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}

function styleVars(style: StyleDef): string {
  return [
    `--tile:${style.tile}`,
    `--tile-edge:${style.tileEdge}`,
    `--tile-detail:${style.tileDetail}`,
    `--plinth-top:${style.plinthTop}`,
    `--plinth-side:${style.plinthSide}`,
    `--plinth-dark:${style.plinthDark}`,
    `--body:${style.body}`,
    `--body-dark:${style.bodyDark}`,
    `--body-light:${style.bodyLight}`,
    `--accent:${style.accent}`,
    `--accent-deep:${style.accentDeep}`,
    `--glass:${style.glass}`,
  ].join(';');
}

function renderHatchLegend(): string {
  const hatchTypes: HatchTypeId[] = ['item_in', 'item_out', 'fluid_in', 'fluid_out', 'energy_in', 'energy_out', 'me_link', 'me_pattern', 'upgrade'];
  return hatchTypes.map((hatchType) => {
    const hatch = HATCH_TYPES[hatchType];
    return `<span class="legend-chip"><i style="background:${colorHex(hatch.color)}"></i>${escapeHtml(hatch.short)}</span>`;
  }).join('');
}

function renderSmallHatch(hatchType: HatchTypeId): string {
  const hatch = HATCH_TYPES[hatchType];
  return `<span class="small-hatch" title="${escapeHtml(hatch.name)}"><i style="background:${colorHex(hatch.color)}"></i>${escapeHtml(hatch.short)}</span>`;
}

function setupTabs(): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-style-tab]')];
  const sections = [...document.querySelectorAll<HTMLElement>('[data-style-section]')];
  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.styleTab;
      buttons.forEach((candidate) => candidate.classList.toggle('active', candidate === button));
      sections.forEach((section) => section.classList.toggle('active', section.dataset.styleSection === id));
    });
  });
}

function group(className: string, content: string): string { return `<g class="${className}">${content}</g>`; }
function body(d: string): string { return `<path class="body-fill" d="${d}" />`; }
function panel(d: string): string { return `<path class="body-light-fill" d="${d}" />`; }
function poly(points: string, className: string): string { return `<path class="${className}" d="${points}" />`; }
function line(d: string, className: string): string { return `<path class="${className}" d="${d}" />`; }
function ellipse(cx: number, cy: number, rx: number, ry: number, className: string): string { return `<ellipse class="${className}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" />`; }
function wheel(cx: number, cy: number, r: number): string { return `<circle class="wheel" cx="${cx}" cy="${cy}" r="${r}" /><path class="dark-line thin" d="M${cx} ${cy - r} V${cy + r} M${cx - r} ${cy} H${cx + r}" /><circle class="hub" cx="${cx}" cy="${cy}" r="${Math.max(4, r * 0.28)}" />`; }
function gear(cx: number, cy: number, r: number): string { return `<circle class="gear" cx="${cx}" cy="${cy}" r="${r}" /><circle class="hub" cx="${cx}" cy="${cy}" r="${Math.max(4, r * 0.25)}" />`; }
function roller(cx: number, cy: number): string { return `<circle class="roller" cx="${cx}" cy="${cy}" r="12" /><path class="dark-line thin" d="M${cx - 8} ${cy - 5} H${cx + 8} M${cx - 8} ${cy + 5} H${cx + 8}" />`; }
function vent(x: number, y: number, skew: number): string { return `<path class="body-dark-fill" d="M${x} ${y} L${x + 14} ${y + skew} L${x + 18} ${y + 35} L${x + 3} ${y + 37}Z" />`; }
function flame(state: ReviewState, x: number, y: number): string { return `<path class="${state === 'paused' ? 'heat-muted-fill' : 'heat-fill'}" d="M${x} ${y} C${x - 11} ${y - 12} ${x} ${y - 17} ${x + 3} ${y - 27} C${x + 7} ${y - 15} ${x + 18} ${y - 9} ${x + 8} ${y + 2}Z" />`; }
function hotWindow(state: ReviewState): string { return `<path class="${state === 'paused' ? 'heat-muted-fill' : 'heat-fill'}" d="M62 59 L114 58 L120 84 L57 87Z" />`; }
function droplet(state: ReviewState, x: number, y: number): string { return `<path class="${state === 'paused' ? 'glass-muted-fill' : 'glass-fill'}" d="M${x} ${y - 10} C${x + 8} ${y - 1} ${x + 7} ${y + 8} ${x} ${y + 11} C${x - 8} ${y + 7} ${x - 7} ${y - 1} ${x} ${y - 10}Z" />`; }
function bubble(state: ReviewState, x: number, y: number, r: number): string { return `<circle class="${state === 'paused' ? 'glass-muted-fill' : 'accent-fill'}" cx="${x}" cy="${y}" r="${r}" />`; }
function node(x: number, y: number): string { return `<circle class="node" cx="${x}" cy="${y}" r="5" />`; }
function cell(x: number, y: number, width: number, state: ReviewState): string { return `<rect class="${state === 'paused' ? 'body-light-fill' : 'accent-fill'}" x="${x}" y="${y}" width="${width}" height="11" rx="3" />`; }
function drawer(x: number, y: number, width: number): string { return `<rect class="body-light-fill" x="${x}" y="${y}" width="${width}" height="13" rx="3" />`; }
function gauge(state: ReviewState): string { return `<circle class="${state === 'paused' ? 'body-light-fill' : 'accent-fill'}" cx="91" cy="60" r="12" /><path class="dark-line thin" d="M91 60 L101 54" />`; }
function batteryCell(x: number, y: number, state: ReviewState): string { return `<path class="${state === 'paused' ? 'body-fill' : 'accent-fill'}" d="M${x} ${y} L${x + 22} ${y - 13} L${x + 36} ${y - 1} L${x + 30} ${y + 50} H${x + 4}Z" />`; }
function steamPuffs(state: ReviewState): string { return `<circle class="${state === 'working' ? 'steam-fill' : 'body-light-fill'}" cx="145" cy="28" r="6" /><circle class="${state === 'working' ? 'steam-fill' : 'body-light-fill'}" cx="155" cy="16" r="8" />`; }
function chips(state: ReviewState): string { return `<path class="${state === 'working' ? 'accent-fill' : 'body-dark-fill'}" d="M52 104 L65 99 L71 110 L57 114Z" /><path class="${state === 'working' ? 'accent-fill' : 'body-dark-fill'}" d="M111 106 L126 100 L133 112 L117 117Z" />`; }
function stateGlow(state: ReviewState, x: number, y: number): string { return `<circle class="${state === 'paused' ? 'body-light-fill' : 'accent-fill'}" cx="${x}" cy="${y}" r="5" />`; }

function colorHex(value: number): string { return `#${value.toString(16).padStart(6, '0')}`; }

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
