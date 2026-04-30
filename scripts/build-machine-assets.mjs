import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const sourcePath = path.join(rootDir, 'assets/machines/machine-briefs.json');
const dataPath = path.join(rootDir, 'src/game/data.ts');
const outputDir = path.join(rootDir, 'public/assets/machines');
const svgDir = path.join(outputDir, 'svg');

const PALETTE = {
  ink: '#141820',
  stroke: '#10141a',
  shadow: '#05070a',
  plinthTop: '#252b34',
  plinthLeft: '#161b22',
  plinthFront: '#11161d',
  plinthRight: '#0d1117',
  cream: '#d9cfb8',
  creamLight: '#fff1d2',
  gray: '#5f6875',
  grayDark: '#303844',
  panel: '#46505d',
  glass: '#92e8f2',
  fluid: '#56b9d7',
  heat: '#f28c45',
  heatLight: '#ffc36e',
  ore: '#796655',
  drawer: '#efe3c9',
};

const FAMILY_ACCENT = {
  extraction: '#8fd36f',
  processing: '#75d8ea',
  fluid: '#4a9bc2',
  network: '#b785ef',
  logistics: '#d9a85f',
  power: '#f28c45',
};

const SHAPE_NAMES = new Set([
  'crank', 'furnace', 'crusher', 'gantry', 'spin_drum', 'column', 'mold_press', 'vat', 'bender', 'rollers',
  'washer', 'drill', 'excavator', 'pumpjack', 'hex_core', 'router', 'cell_rack', 'drawers', 'tank', 'batteries', 'turbine',
]);

async function main() {
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));
  const machineIds = await readMachineIdsFromData();
  validateSource(source, machineIds);

  await rm(svgDir, { recursive: true, force: true });
  await mkdir(svgDir, { recursive: true });

  for (const machine of source.machines) {
    await writeFile(path.join(svgDir, `${machine.id}.svg`), renderMachineSvg(machine), 'utf8');
  }

  await writeFile(path.join(outputDir, 'machine-assets.json'), `${JSON.stringify(buildManifest(source), null, 2)}\n`, 'utf8');
  await writeFile(path.join(outputDir, 'review-sheet.svg'), renderReviewSheet(source.machines), 'utf8');
  await writeFile(path.join(outputDir, 'review.html'), renderReviewHtml(source), 'utf8');
  await writeFile(path.join(outputDir, 'README.md'), renderGeneratedReadme(), 'utf8');

  console.log(`Generated ${source.machines.length} machine SVG assets in ${path.relative(rootDir, outputDir)}`);
}

async function readMachineIdsFromData() {
  const data = await readFile(dataPath, 'utf8');
  const match = data.match(/export type MachineId = ([^;]+);/);
  if (!match) throw new Error('Could not find MachineId union in src/game/data.ts.');
  return match[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
}

function validateSource(source, machineIds) {
  if (source.version !== 1) throw new Error('Unsupported machine brief version.');
  if (!Array.isArray(source.machines)) throw new Error('machine-briefs.json must contain a machines array.');

  const seen = new Set();
  for (const machine of source.machines) {
    for (const field of ['id', 'name', 'family', 'concept', 'shape']) {
      if (typeof machine[field] !== 'string' || machine[field].length === 0) {
        throw new Error(`Machine brief is missing string field: ${field}`);
      }
    }
    if (seen.has(machine.id)) throw new Error(`Duplicate machine asset brief: ${machine.id}`);
    if (!machineIds.includes(machine.id)) throw new Error(`Unknown machine id in asset brief: ${machine.id}`);
    if (!FAMILY_ACCENT[machine.family]) throw new Error(`Unknown machine family for ${machine.id}: ${machine.family}`);
    if (!SHAPE_NAMES.has(machine.shape)) throw new Error(`Unknown machine shape for ${machine.id}: ${machine.shape}`);
    seen.add(machine.id);
  }

  const missing = machineIds.filter((id) => !seen.has(id));
  if (missing.length > 0) throw new Error(`Missing machine asset briefs: ${missing.join(', ')}`);
}

function buildManifest(source) {
  return {
    version: source.version,
    spriteSize: source.spriteSize,
    styleTarget: source.styleTarget,
    source: 'assets/machines/machine-briefs.json',
    machines: source.machines.map((machine) => ({
      id: machine.id,
      name: machine.name,
      family: machine.family,
      concept: machine.concept,
      svg: `svg/${machine.id}.svg`,
    })),
  };
}

function renderMachineSvg(machine) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg class="dev-machine-svg family-${machine.family} machine-${machine.id}" xmlns="http://www.w3.org/2000/svg" width="128" height="104" viewBox="0 0 128 104" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(machine.name)} - ${escapeXml(machine.concept)}</title>
  <desc id="desc">${escapeXml(machine.notes ?? '')}</desc>
  <defs>
    <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="2" />
    </filter>
  </defs>
  <style><![CDATA[
${indent(renderEmbeddedMachineCss(), 4)}
  ]]></style>
  ${renderBase(machine)}
  <g id="rig" class="machine-rig" stroke-linecap="round" stroke-linejoin="round">
${indent(renderRig(machine), 4)}
  </g>
</svg>
`;
}

function renderBase(machine) {
  return `
  <ellipse class="machine-shadow" cx="64" cy="94" rx="45" ry="8" filter="url(#softShadow)" />
  <g id="plinth" class="machine-plinth" stroke-linejoin="round" aria-hidden="true">
    <polygon class="plinth-left" points="22 67 64 81 64 98 22 84" />
    <polygon class="plinth-right" points="64 81 106 67 106 84 64 98" />
    <polygon class="plinth-top" points="22 67 64 53 106 67 64 81" />
    <path class="plinth-trim" d="M36 76 L64 86 L92 76" />
    <rect class="plinth-port" x="58" y="82" width="12" height="6" rx="2" />
  </g>`;
}

function renderRig(machine) {
  switch (machine.shape) {
    case 'crank':
      return join(
        line(36, 31, 36, 67, 'strut'), line(77, 32, 77, 67, 'strut'), rect(40, 39, 36, 26, 'creamLight', 7),
        circle(52, 52, 7, 'accent'), pathLine('M44 61 C52 66 64 66 73 61', 'accent'), rect(36, 64, 57, 7, 'grayDark', 4),
        circle(85, 51, 17, 'wheel'), circle(85, 51, 6, 'panel'), line(85, 51, 103, 44, 'crank'), circle(104, 44, 4, 'accent'),
      );
    case 'furnace':
      return join(
        rect(35, 24, 9, 38, 'grayDark', 3), rect(85, 19, 10, 43, 'grayDark', 3), rect(41, 38, 47, 30, 'cream', 7),
        rect(47, 43, 35, 17, 'heat', 5), ellipse(64, 37, 36, 10, 'creamLight'), ellipse(64, 36, 24, 6, 'heatLight'),
        pathFill('M56 58 C58 50 62 48 64 41 C67 48 72 51 72 58 C72 64 56 64 56 58Z', 'heatLight'), rect(49, 68, 31, 7, 'grayDark', 4),
        pathLine('M50 70 C58 74 70 74 78 70', 'heat'),
      );
    case 'crusher':
      return join(
        polygon('31 23 62 23 56 42 37 42', 'cream'), rect(32, 52, 30, 13, 'grayDark', 4), circle(61, 51, 16, 'wheel'),
        circle(82, 46, 13, 'wheel'), circle(61, 51, 4, 'panel'), circle(82, 46, 3, 'panel'), pathFill('M24 58 L46 58 L39 67 L19 67Z', 'gray'),
        polygon('91 58 100 61 94 67 85 64', 'ore'),
      );
    case 'gantry':
      return join(
        line(34, 25, 34, 68, 'strut'), line(94, 25, 94, 68, 'strut'), rect(31, 22, 66, 8, 'panel', 3),
        rect(52, 34, 24, 18, 'accent', 5), line(64, 52, 64, 61, 'accent'), rect(39, 62, 50, 8, 'grayDark', 4),
        polygon('51 54 63 49 76 54 64 60', 'creamLight'),
      );
    case 'spin_drum':
      return join(
        ellipse(64, 29, 31, 10, 'creamLight'), rect(36, 29, 56, 36, 'cream', 12), ellipse(64, 65, 48, 10, 'grayDark'),
        ellipse(64, 42, 40, 7, 'glass'), ellipse(64, 55, 38, 6, 'accent'), circle(64, 20, 6, 'accent'),
      );
    case 'column':
      return join(
        rect(51, 18, 26, 52, 'cream', 8), ellipse(64, 18, 24, 7, 'creamLight'), ellipse(64, 70, 24, 7, 'grayDark'),
        rect(49, 29, 30, 4, 'accent', 2), rect(49, 42, 30, 4, 'accent', 2), rect(49, 55, 30, 4, 'accent', 2),
        pathLine('M77 36 C89 36 94 40 94 48 L94 53', 'pipe'), ellipse(96, 57, 5, 8, 'fluid'), rect(40, 68, 48, 6, 'grayDark', 4),
      );
    case 'mold_press':
      return join(
        line(41, 25, 41, 69, 'strut'), line(87, 25, 87, 69, 'strut'), rect(36, 22, 56, 8, 'panel', 3),
        rect(50, 31, 28, 18, 'panel', 5), rect(33, 56, 62, 16, 'cream', 6), rect(43, 60, 42, 7, 'accent', 4),
        pathLine('M80 39 C91 39 96 43 96 50', 'pipe'), circle(96, 51, 5, 'fluid'),
      );
    case 'vat':
      return join(
        rect(40, 24, 42, 43, 'cream', 12), rect(46, 34, 30, 24, 'glass', 4), circle(55, 49, 4, 'fluid'), circle(68, 42, 3, 'fluid'),
        pathLine('M82 39 L101 39 C105 39 105 47 101 47 L82 47', 'pipe'), circle(102, 43, 7, 'heat'), rect(34, 65, 58, 7, 'grayDark', 4),
      );
    case 'bender':
      return join(
        line(40, 25, 40, 70, 'strut'), line(88, 25, 88, 70, 'strut'), rect(36, 22, 56, 8, 'panel', 3), rect(55, 30, 18, 30, 'panel', 4),
        rect(45, 57, 38, 7, 'creamLight', 3), pathFill('M36 61 L53 61 L62 53 L72 61 L91 61 L91 67 L74 67 L63 59 L55 67 L36 67Z', 'accent'),
        rect(33, 69, 62, 8, 'grayDark', 4), circle(34, 38, 5, 'fluid'), circle(94, 38, 5, 'fluid'),
      );
    case 'rollers':
      return join(
        rect(33, 23, 62, 7, 'panel', 3), circle(47, 40, 10, 'wheel'), circle(81, 40, 10, 'wheel'), rect(29, 49, 70, 6, 'creamLight', 3),
        circle(47, 64, 10, 'wheel'), circle(81, 64, 10, 'wheel'), rect(33, 72, 62, 7, 'panel', 3),
      );
    case 'washer':
      return join(
        rect(30, 50, 68, 21, 'cream', 7), ellipse(64, 49, 44, 9, 'fluid'), pathLine('M48 44 C44 36 47 30 53 25', 'fluid'),
        pathLine('M69 44 C66 34 70 27 78 22', 'fluid'), circle(51, 25, 2, 'fluid'), circle(78, 22, 2, 'fluid'), polygon('84 54 96 58 88 64 78 61', 'ore'),
        circle(40, 57, 5, 'wheel'),
      );
    case 'drill':
      return join(
        line(43, 25, 43, 67, 'strut'), line(85, 25, 85, 67, 'strut'), rect(53, 20, 22, 14, 'creamLight', 5), circle(64, 38, 12, 'wheel'),
        polygon('54 47 74 47 66 73 62 73', 'cream'), line(58, 55, 70, 55, 'accent'), line(56, 63, 67, 63, 'accent'),
        polygon('34 68 45 65 50 72 39 76', 'ore'), polygon('79 69 92 65 98 72 86 77', 'ore'), rect(35, 64, 58, 7, 'grayDark', 4),
      );
    case 'excavator':
      return join(
        rect(27, 62, 64, 14, 'track', 7), circle(43, 69, 3, 'panel'), circle(59, 69, 3, 'panel'), circle(75, 69, 3, 'panel'),
        rect(34, 41, 31, 24, 'cream', 7), rect(41, 48, 12, 8, 'glass', 2), circle(63, 48, 4, 'panel'),
        line(62, 47, 90, 33, 'boom'), line(90, 33, 106, 49, 'boom'), pathFill('M98 48 L116 53 L109 68 L91 61 L96 55Z', 'gray'),
        polygon('88 70 99 66 108 72 94 78', 'ore'), polygon('102 66 114 62 119 69 106 74', 'ore'),
      );
    case 'pumpjack':
      return join(
        rect(51, 50, 18, 22, 'cream', 5), line(43, 68, 58, 37, 'strut'), line(77, 68, 62, 37, 'strut'), circle(60, 36, 6, 'accent'),
        pathLine('M28 32 L86 29 L98 36', 'boom'), circle(30, 32, 9, 'grayDark'), pathFill('M88 30 L103 38 L88 45Z', 'panel'),
        line(92, 42, 92, 68, 'pipe'), pathLine('M69 62 C80 61 87 64 92 70', 'fluid'), ellipse(97, 67, 7, 10, 'fluid'),
      );
    case 'hex_core':
      return join(
        pathFill('M64 21 L91 36 L91 62 L64 77 L37 62 L37 36Z', 'grayDark'), polygon('64 30 80 39 80 57 64 66 48 57 48 39', 'accent'),
        line(48, 39, 29, 31, 'accent'), line(80, 39, 99, 31, 'accent'), line(64, 66, 64, 83, 'accent'), circle(29, 31, 4, 'accent'),
        circle(99, 31, 4, 'accent'), circle(64, 83, 4, 'accent'),
      );
    case 'router':
      return join(
        rect(42, 28, 44, 39, 'cream', 9), rect(49, 36, 30, 15, 'glass', 4), line(64, 28, 64, 15, 'antenna'), circle(64, 14, 4, 'accent'),
        pathLine('M43 45 C26 37 26 60 43 53', 'accent'), pathLine('M85 45 C102 37 102 60 85 53', 'accent'), circle(32, 49, 4, 'accent'),
        circle(96, 49, 4, 'accent'), rect(37, 66, 54, 8, 'grayDark', 4),
      );
    case 'cell_rack':
      return join(
        rect(35, 23, 58, 47, 'cream', 9), rect(43, 32, 42, 7, 'accent', 3), rect(43, 44, 42, 7, 'accent', 3), rect(43, 56, 42, 7, 'accent', 3),
        line(35, 29, 27, 22, 'accent'), line(93, 29, 101, 22, 'accent'), circle(27, 22, 3, 'accent'), circle(101, 22, 3, 'accent'),
      );
    case 'drawers':
      return join(
        rect(36, 28, 56, 42, 'cream', 7), rect(43, 35, 42, 8, 'drawer', 3), rect(43, 47, 42, 8, 'drawer', 3), rect(43, 59, 42, 8, 'drawer', 3),
        rect(59, 38, 10, 2, 'panel', 1), rect(59, 50, 10, 2, 'panel', 1), rect(59, 62, 10, 2, 'panel', 1), rect(28, 55, 16, 13, 'grayDark', 3),
      );
    case 'tank':
      return join(
        ellipse(64, 27, 27, 12, 'creamLight'), rect(37, 27, 54, 41, 'cream', 12), ellipse(64, 68, 48, 9, 'cream'), rect(46, 65, 36, 6, 'grayDark', 3),
        circle(64, 43, 11, 'gauge'), pathLine('M61 43 L68 39', 'needle'), circle(93, 54, 8, 'valve'), pathLine('M91 54 L105 54', 'pipe'), ellipse(105, 60, 6, 9, 'fluid'),
      );
    case 'batteries':
      return join(
        rect(40, 29, 20, 40, 'cream', 5), rect(68, 29, 20, 40, 'cream', 5), rect(45, 24, 10, 6, 'terminal', 2), rect(73, 24, 10, 6, 'terminal', 2),
        rect(44, 39, 12, 18, 'accent', 3), rect(72, 39, 12, 18, 'accent', 3), polygon('64 15 72 32 66 32 72 48 55 27 62 28', 'heatLight'),
        rect(34, 69, 60, 7, 'panel', 3),
      );
    case 'turbine':
      return join(
        rect(35, 37, 45, 31, 'cream', 9), circle(57, 52, 17, 'wheel'), pathFill('M57 35 L63 52 L57 69 L51 52Z', 'accent'),
        pathFill('M40 52 L57 46 L74 52 L57 58Z', 'accent'), rect(82, 20, 12, 42, 'grayDark', 4), circle(88, 12, 6, 'smoke'), circle(94, 4, 8, 'smoke'),
        rect(31, 66, 61, 8, 'grayDark', 4),
      );
    default:
      throw new Error(`Unhandled shape: ${machine.shape}`);
  }

  function rect(x, y, width, height, kind, radius = 0) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ${shapeStyle(kind, machine)} />`;
  }

  function circle(cx, cy, radius, kind) {
    return `<circle cx="${cx}" cy="${cy}" r="${radius}" ${shapeStyle(kind, machine)} />`;
  }

  function ellipse(cx, cy, rx, ry, kind) {
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${shapeStyle(kind, machine)} />`;
  }

  function polygon(points, kind) {
    return `<polygon points="${points}" ${shapeStyle(kind, machine)} />`;
  }

  function pathFill(d, kind) {
    return `<path d="${d}" ${shapeStyle(kind, machine)} />`;
  }

  function pathLine(d, kind) {
    return `<path d="${d}" ${lineStyle(kind, machine)} />`;
  }

  function line(x1, y1, x2, y2, kind) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${lineStyle(kind, machine)} />`;
  }
}

function shapeStyle(kind, machine) {
  return `class="${shapeClass(kind)}"`;
}

function lineStyle(kind, machine) {
  return `class="${lineClass(kind)}"`;
}

function shapeClass(kind) {
  switch (kind) {
    case 'accent': return 'accent pulse';
    case 'cream': return 'body';
    case 'creamLight': return 'white';
    case 'drawer': return 'drawer';
    case 'fluid': return 'fluid drip';
    case 'gauge': return 'gauge pulse';
    case 'glass': return 'glass pulse';
    case 'gray': return 'body-dark';
    case 'grayDark': return 'body-dark';
    case 'heat': return 'heat flicker';
    case 'heatLight': return 'heat flicker';
    case 'ore': return 'ore';
    case 'panel': return 'panel';
    case 'smoke': return 'smoke-puff puff-a';
    case 'terminal': return 'terminal';
    case 'track': return 'track';
    case 'valve': return 'valve spin-slow';
    case 'wheel': return 'wheel spin-slow';
    default: return 'body';
  }
}

function lineClass(kind) {
  switch (kind) {
    case 'accent': return 'accent-line pulse';
    case 'boom': return 'boom dig';
    case 'crank': return 'crank spin-slow';
    case 'fluid': return 'fluid-line drip';
    case 'heat': return 'pour glow';
    case 'needle': return 'needle';
    case 'pipe': return 'pipe-line';
    case 'strut': return 'strut';
    default: return 'strut';
  }
}

function renderEmbeddedMachineCss() {
  return `.dev-machine-svg,
svg {
  --accent: #25c7dc;
  --accent-deep: #087b8b;
  --body: #ded2bf;
  --body-2: #9d9080;
  --edge: #292622;
  --panel: #232629;
  --glass: #a7edf5;
  --light: #fff1bf;
  overflow: visible;
}
.family-processing,
.family-extraction,
.family-fluid,
.family-logistics { --accent: #25c7dc; --accent-deep: #087b8b; --glass: #a7edf5; }
.family-network { --accent: #a768ff; --accent-deep: #56308f; --glass: #d4b8ff; }
.family-power { --accent: #ff9c32; --accent-deep: #9e531f; --glass: #ffd68f; }
* { vector-effect: non-scaling-stroke; }
.machine-shadow { fill: #05070a; opacity: 0.24; animation: dev-shadow 1.9s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.machine-rig { animation: dev-machine-bob 1.9s ease-in-out infinite; }
.plinth-left { fill: #17191b; stroke: #0e1011; stroke-width: 2; }
.plinth-right { fill: #0f1112; stroke: #0e1011; stroke-width: 2; }
.plinth-top { fill: #2d3033; stroke: #101214; stroke-width: 2; }
.plinth-trim { fill: none; stroke: var(--accent); stroke-linecap: round; stroke-linejoin: round; stroke-width: 4.5; }
.plinth-port { fill: #0e1011; stroke: rgba(255, 255, 255, 0.18); stroke-width: 1; }
.body { fill: var(--body); stroke: var(--edge); stroke-width: 2; stroke-linejoin: round; }
.white { fill: #f2eadf; stroke: var(--edge); stroke-width: 2; stroke-linejoin: round; }
.body-dark { fill: #393633; stroke: #151719; stroke-width: 2; stroke-linejoin: round; }
.panel,
.terminal { fill: var(--panel); stroke: #111315; stroke-width: 2; stroke-linejoin: round; }
.drawer { fill: #c9b9a4; stroke: var(--edge); stroke-width: 1.8; stroke-linejoin: round; }
.track { fill: #2b2d2f; stroke: #111315; stroke-width: 2; stroke-linejoin: round; }
.ore { fill: #4a4039; stroke: #201b17; stroke-width: 1.8; stroke-linejoin: round; }
.glass { fill: var(--glass); stroke: var(--accent-deep); stroke-width: 1.8; opacity: 0.82; stroke-linejoin: round; }
.accent,
.gauge { fill: var(--accent); stroke: var(--accent-deep); stroke-width: 1.7; stroke-linejoin: round; }
.heat { fill: #ff9c32; stroke: #9e531f; stroke-width: 1.5; stroke-linejoin: round; }
.fluid { fill: #62d5e8; stroke: #229eb4; stroke-width: 1.5; stroke-linejoin: round; }
.wheel,
.valve { fill: #d9cbb6; stroke: var(--panel); stroke-width: 4; stroke-linejoin: round; }
.smoke-puff { fill: rgba(214, 224, 229, 0.72); stroke: rgba(116, 128, 134, 0.54); stroke-width: 1; stroke-linejoin: round; }
.strut,
.pipe-line,
.fluid-line,
.accent-line,
.boom,
.crank,
.needle,
.pour { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.strut,
.pipe-line,
.boom,
.crank { stroke: var(--panel); stroke-width: 5; }
.fluid-line,
.accent-line { stroke: var(--accent); stroke-width: 4; }
.pour { stroke: #ff9c32; stroke-width: 5; }
.needle { stroke: #151719; stroke-width: 2; }
.spin-slow,
.spin-fast,
.pulse,
.flicker,
.glow,
.dig,
.drip,
.puff-a,
.puff-b { transform-box: fill-box; transform-origin: center; }
.spin-slow { animation: dev-rotor-spin 2s linear infinite; }
.spin-fast { animation: dev-rotor-spin 0.7s linear infinite; }
.crank.spin-slow { transform-box: view-box; transform-origin: 85px 51px; }
.pulse { animation: dev-light-pulse 1.2s ease-in-out infinite; }
.flicker { animation: dev-flicker 0.45s ease-in-out infinite; }
.glow { animation: dev-glow 1s ease-in-out infinite; }
.dig { animation: dev-dig 1.7s ease-in-out infinite; transform-box: fill-box; transform-origin: left center; }
.drip { animation: dev-drip 1.3s ease-in infinite; }
.puff-a { animation: dev-smoke 1.55s ease-out infinite; }
.puff-b { animation: dev-smoke 1.55s ease-out infinite 0.55s; }
@keyframes dev-machine-bob { 0%, 100% { transform: translateY(1px); } 50% { transform: translateY(-4px); } }
@keyframes dev-shadow { 0%, 100% { transform: scaleX(1); opacity: 0.22; } 50% { transform: scaleX(0.84); opacity: 0.15; } }
@keyframes dev-rotor-spin { to { transform: rotate(360deg); } }
@keyframes dev-light-pulse { 0%, 100% { opacity: 0.55; transform: scale(0.9); } 50% { opacity: 1; transform: scale(1.08); } }
@keyframes dev-flicker { 0%, 100% { transform: scaleY(0.86); } 50% { transform: scaleY(1.12); } }
@keyframes dev-glow { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes dev-dig { 0%, 100% { transform: rotate(-17deg); } 50% { transform: rotate(18deg); } }
@keyframes dev-drip { 0% { transform: translateY(-4px); opacity: 0; } 35% { opacity: 1; } 100% { transform: translateY(18px); opacity: 0; } }
@keyframes dev-smoke { 0% { transform: translateY(7px) scale(0.55); opacity: 0; } 30% { opacity: 0.58; } 100% { transform: translateY(-18px) scale(1.3); opacity: 0; } }`;
}

function accentFor(machine) {
  return FAMILY_ACCENT[machine.family];
}

function renderReviewSheet(machines) {
  const columns = 7;
  const cardW = 164;
  const cardH = 156;
  const rows = Math.ceil(machines.length / columns);
  const cards = machines.map((machine, index) => {
    const x = (index % columns) * cardW;
    const y = Math.floor(index / columns) * cardH;
    return `
  <g transform="translate(${x} ${y})">
    <rect x="8" y="8" width="148" height="140" rx="14" fill="#fff8eb" stroke="#d9c6b2" />
    <rect x="8" y="8" width="148" height="4" rx="2" fill="${accentFor(machine)}" />
    <image href="svg/${machine.id}.svg" x="18" y="18" width="128" height="104" />
    <text x="18" y="132" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="700" fill="#2c251d">${escapeXml(machine.name)}</text>
    <text x="18" y="144" font-family="JetBrains Mono, monospace" font-size="8" fill="#897766">${escapeXml(machine.concept)}</text>
  </g>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${columns * cardW}" height="${rows * cardH}" viewBox="0 0 ${columns * cardW} ${rows * cardH}">
  <rect width="100%" height="100%" fill="#f2e5d5" />${cards}
</svg>
`;
}

function renderReviewHtml(source) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Hextorio Machine Asset Review</title>
</head>
<body>
  <script type="module">
    import { renderReviewHtml } from '/src/game/rendering/machineArt.ts';
    document.open();
    document.write(renderReviewHtml());
    document.close();
  </script>
</body>
</html>
`;
}

function renderGeneratedReadme() {
  return `# Generated Machine Assets

Do not edit these files directly. Edit \`assets/machines/machine-briefs.json\`, then run:

\`\`\`sh
npm run assets:machines
\`\`\`

Open \`/assets/machines/review.html\` through the Vite dev server to review the shared game/review renderer.
`;
}

function join(...parts) {
  return parts.join('\n');
}

function indent(value, spaces) {
  const prefix = ' '.repeat(spaces);
  return value.split('\n').map((line) => `${prefix}${line}`).join('\n');
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
