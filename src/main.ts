import Phaser from 'phaser';
import './styles.css';
import { DEFAULT_WORLD_SEED, MACHINES, type MachineDef, type MachineId } from './game/data';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';
const MACHINE_REVIEW_STORAGE_KEY = 'hextorio:dev-machine-review';

type MenuPanel = 'home' | 'developer';

interface MachineDesignStudy {
  machineId: MachineId;
  concept: string;
  summary: string;
  parts: string;
}

interface MachineReviewDraft {
  machineIds: MachineId[];
  notes: string;
}

let game: Phaser.Game | null = null;

renderMainMenu('home');

window.addEventListener('beforeunload', () => {
  game?.destroy(true);
});

function renderMainMenu(panel: MenuPanel): void {
  const menu = document.getElementById('main-menu');
  if (!menu) throw new Error('Missing #main-menu element.');

  const savedName = localStorage.getItem(PLAYER_NAME_STORAGE_KEY) ?? '';
  const hasSave = Boolean(localStorage.getItem(GAME_SAVE_STORAGE_KEY));
  const homePanel = panel === 'home' ? renderHomePanel(savedName, hasSave) : '';
  const developerPanel = panel === 'developer' ? renderDeveloperPanel() : '';
  menu.innerHTML = `
    <section class="main-menu-card">
      <nav class="menu-nav" aria-label="Menu sections">
        <button class="menu-nav-button ${panel === 'home' ? 'active' : ''}" data-menu-panel="home" type="button">Play</button>
        <button class="menu-nav-button ${panel === 'developer' ? 'active' : ''}" data-menu-panel="developer" type="button">Development</button>
      </nav>
      ${homePanel}${developerPanel}
    </section>
  `;

  const nameInput = menu.querySelector<HTMLInputElement>('[data-player-name]');
  nameInput?.addEventListener('input', () => savePlayerName(nameInput.value));
  menu.querySelector<HTMLButtonElement>('[data-start-game]')?.addEventListener('click', () => {
    const seedInput = menu.querySelector<HTMLInputElement>('[data-world-seed]');
    const includeTestLoadout = menu.querySelector<HTMLInputElement>('[data-test-loadout]')?.checked ?? false;
    launchGame('new', nameInput?.value ?? '', { seed: seedInput?.value ?? DEFAULT_WORLD_SEED, includeTestLoadout });
  });
  menu.querySelector<HTMLButtonElement>('[data-load-game]')?.addEventListener('click', () => launchGame('load', nameInput?.value ?? ''));
  menu.querySelectorAll<HTMLButtonElement>('[data-menu-panel]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextPanel = button.dataset.menuPanel === 'developer' ? 'developer' : 'home';
      renderMainMenu(nextPanel);
    });
  });

  setupDeveloperReviewControls(menu);
}

function renderHomePanel(savedName: string, hasSave: boolean): string {
  return `
    <div class="menu-brand-mark" aria-hidden="true"></div>
    <p class="menu-kicker">Hextorio 0.1.0</p>
    <h1>Build The First Mesh</h1>
    <p class="menu-copy">Mine deposits, wake your controller storage, and bootstrap a small factory on the hex frontier.</p>
    <label class="menu-name-field">
      <span>Engineer name</span>
      <input data-player-name type="text" maxlength="28" value="${escapeHtml(savedName)}" placeholder="Enter your name" autocomplete="nickname" />
    </label>
    <section class="new-game-options" aria-label="New game settings">
      <div class="menu-section-title"><span>New Game Settings</span><em>used by Start Game</em></div>
      <label class="menu-name-field compact">
        <span>World seed</span>
        <input data-world-seed type="text" maxlength="48" value="${escapeHtml(DEFAULT_WORLD_SEED)}" placeholder="World seed" />
      </label>
      <label class="menu-check-field">
        <input data-test-loadout type="checkbox" />
        <span><b>Include test loadout</b><em>Starts with prototype machines, hatches, cables, and pipes for fast sandbox testing.</em></span>
      </label>
    </section>
    <div class="menu-actions">
      <button class="menu-button primary" data-start-game type="button">Start Game</button>
      <button class="menu-button" data-load-game type="button" ${hasSave ? '' : 'disabled'}>Load Game</button>
    </div>
    <p class="menu-save-note">${hasSave ? 'Saved game found on this browser.' : 'No saved game found yet.'}</p>
  `;
}

function renderDeveloperPanel(): string {
  const reviewDraft = loadMachineReviewDraft();

  return `
    <div class="developer-menu">
      <p class="menu-kicker">Development Lab</p>
      <h1>Selected Machine Design Direction</h1>
      <p class="menu-copy">A cleaned-up catalog of the chosen machine concepts. Each design keeps a shared warm plinth, one family-colored accent, and a clear functional silhouette that can translate into 128x128 Phaser sprites.</p>
      ${renderMachineCatalogPage(reviewDraft)}
    </div>
  `;
}

function renderMachineCatalogPage(reviewDraft: MachineReviewDraft): string {
  const markedMachineIds = new Set(reviewDraft.machineIds);
  const cards = SELECTED_MACHINE_DESIGNS
    .map((study, index) => renderSelectedMachineDesign(study, index, markedMachineIds.has(study.machineId)))
    .join('');

  return `
    <section class="dev-design-principles" aria-label="Machine design principles">
      <article><b>Functional first</b><span>Every icon shows the part that explains what the machine does.</span></article>
      <article><b>Shared footprint</b><span>All machines sit on the same compact base so they read consistently on hex tiles.</span></article>
      <article><b>Readable accents</b><span>Motion, heat, fluid, storage, and network cues use small bright details instead of full palette swaps.</span></article>
    </section>
    ${renderMachineReviewPanel(reviewDraft)}
    <section class="dev-selected-machine-grid" aria-label="Selected machine designs">
      ${cards}
    </section>
  `;
}

function renderMachineReviewPanel(reviewDraft: MachineReviewDraft): string {
  const hasSelection = reviewDraft.machineIds.length > 0;
  return `
    <section class="dev-review-panel" aria-label="Machine design improvement queue">
      <div class="dev-review-header">
        <div>
          <b>Improvement Queue</b>
          <span data-dev-review-count>${reviewCountLabel(reviewDraft.machineIds.length)}</span>
        </div>
        <div class="dev-review-actions">
          <button class="dev-review-button" data-dev-copy-review type="button" ${hasSelection ? '' : 'disabled'}>Copy For Assistant</button>
          <button class="dev-review-button subtle" data-dev-clear-review type="button" ${hasSelection || reviewDraft.notes ? '' : 'disabled'}>Clear</button>
        </div>
      </div>
      <p>Mark any machines that feel off, add what needs work, then copy the generated request and send it in chat.</p>
      <label class="dev-review-notes">
        <span>Notes for selected designs</span>
        <textarea data-dev-review-notes maxlength="1200" placeholder="Example: Drill silhouette is unclear; ore washer needs more machinery; storage tank feels too flat.">${escapeHtml(reviewDraft.notes)}</textarea>
      </label>
      <textarea class="dev-review-output" data-dev-review-output readonly>${escapeHtml(buildMachineReviewPrompt(reviewDraft))}</textarea>
      <p class="dev-review-status" data-dev-review-status>${hasSelection ? 'Ready to copy.' : 'No designs marked yet.'}</p>
    </section>
  `;
}

function renderSelectedMachineDesign(study: MachineDesignStudy, index: number, markedForImprovement: boolean): string {
  const machine = MACHINES[study.machineId];
  const delay = (index * 0.04).toFixed(2);
  return `
    <article class="dev-selected-machine-card family-${machine.family}${markedForImprovement ? ' needs-improvement' : ''}" data-dev-review-card="${machine.id}" style="--delay:${delay}s">
      <div class="dev-machine-stage">
        <div class="dev-machine-shadow"></div>
        ${renderDeveloperMachine(machine, study)}
      </div>
      <div class="dev-selected-machine-copy">
        <span>${escapeHtml(machine.family)}</span>
        <h2>${escapeHtml(machine.name)}</h2>
        <b>${escapeHtml(study.concept)}</b>
        <p>${escapeHtml(study.summary)}</p>
      </div>
      <div class="dev-card-actions">
        <button class="dev-review-toggle" data-dev-review-toggle="${machine.id}" type="button" aria-pressed="${markedForImprovement ? 'true' : 'false'}">
          ${markedForImprovement ? 'Marked for improvement' : 'Needs improvement'}
        </button>
      </div>
    </article>
  `;
}

function setupDeveloperReviewControls(menu: HTMLElement): void {
  menu.querySelectorAll<HTMLButtonElement>('[data-dev-review-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const machineId = parseMachineId(button.dataset.devReviewToggle);
      if (!machineId) return;

      const draft = loadMachineReviewDraft();
      draft.machineIds = draft.machineIds.includes(machineId)
        ? draft.machineIds.filter((id) => id !== machineId)
        : [...draft.machineIds, machineId];
      saveMachineReviewDraft(draft);
      updateDeveloperReviewUi(menu, draft);
    });
  });

  const notesInput = menu.querySelector<HTMLTextAreaElement>('[data-dev-review-notes]');
  notesInput?.addEventListener('input', () => {
    const draft = loadMachineReviewDraft();
    draft.notes = notesInput.value;
    saveMachineReviewDraft(draft);
    updateDeveloperReviewUi(menu, draft);
  });

  if (notesInput || menu.querySelector('[data-dev-review-toggle], [data-dev-copy-review], [data-dev-clear-review]')) {
    menu.querySelector<HTMLButtonElement>('[data-dev-clear-review]')?.addEventListener('click', () => {
      const draft: MachineReviewDraft = { machineIds: [], notes: '' };
      saveMachineReviewDraft(draft);
      if (notesInput) notesInput.value = '';
      updateDeveloperReviewUi(menu, draft, 'Selection cleared.');
    });

    menu.querySelector<HTMLButtonElement>('[data-dev-copy-review]')?.addEventListener('click', async () => {
      const draft = loadMachineReviewDraft();
      const output = buildMachineReviewPrompt(draft);
      const outputField = menu.querySelector<HTMLTextAreaElement>('[data-dev-review-output]');
      const status = menu.querySelector<HTMLElement>('[data-dev-review-status]');

      if (!draft.machineIds.length) {
        if (status) status.textContent = 'Mark at least one design first.';
        return;
      }

      try {
        await navigator.clipboard.writeText(output);
        if (status) status.textContent = 'Copied. Paste it into chat.';
      } catch {
        outputField?.select();
        if (status) status.textContent = 'Clipboard unavailable. The request text is selected.';
      }
    });

    updateDeveloperReviewUi(menu, loadMachineReviewDraft());
  }

}

function updateDeveloperReviewUi(menu: HTMLElement, draft: MachineReviewDraft, statusMessage?: string): void {
  const selected = new Set(draft.machineIds);
  const hasSelection = draft.machineIds.length > 0;
  const hasDraft = hasSelection || draft.notes.trim().length > 0;
  const output = buildMachineReviewPrompt(draft);

  menu.querySelectorAll<HTMLElement>('[data-dev-review-card]').forEach((card) => {
    const machineId = parseMachineId(card.dataset.devReviewCard);
    card.classList.toggle('needs-improvement', Boolean(machineId && selected.has(machineId)));
  });

  menu.querySelectorAll<HTMLButtonElement>('[data-dev-review-toggle]').forEach((button) => {
    const machineId = parseMachineId(button.dataset.devReviewToggle);
    const marked = Boolean(machineId && selected.has(machineId));
    button.setAttribute('aria-pressed', marked ? 'true' : 'false');
    button.textContent = marked ? 'Marked for improvement' : 'Needs improvement';
  });

  const count = menu.querySelector<HTMLElement>('[data-dev-review-count]');
  if (count) count.textContent = reviewCountLabel(draft.machineIds.length);

  const outputField = menu.querySelector<HTMLTextAreaElement>('[data-dev-review-output]');
  if (outputField) outputField.value = output;

  const copyButton = menu.querySelector<HTMLButtonElement>('[data-dev-copy-review]');
  if (copyButton) copyButton.disabled = !hasSelection;

  const clearButton = menu.querySelector<HTMLButtonElement>('[data-dev-clear-review]');
  if (clearButton) clearButton.disabled = !hasDraft;

  const status = menu.querySelector<HTMLElement>('[data-dev-review-status]');
  if (status) status.textContent = statusMessage ?? (hasSelection ? 'Ready to copy.' : 'No designs marked yet.');
}

function buildMachineReviewPrompt(draft: MachineReviewDraft): string {
  if (!draft.machineIds.length) {
    return 'Mark machine designs that need improvement to generate a request for the assistant.';
  }

  const markedDesigns = draft.machineIds
    .map((machineId) => SELECTED_MACHINE_DESIGNS.find((study) => study.machineId === machineId))
    .filter((study): study is MachineDesignStudy => Boolean(study));
  const lines = [
    'Please improve these Hextorio development page machine designs.',
    'Style target: match the reference in uploads/зображення.png: chunky low-poly machines, black plinths, cream/gray bodies, cyan or family accents, soft shadows, clear silhouettes, and no strange details.',
    '',
    'Marked designs:',
    ...markedDesigns.map((study) => {
      const machine = MACHINES[study.machineId];
      return `- ${machine.name} (${machine.id}) / ${study.concept}: ${study.summary}`;
    }),
  ];

  const notes = draft.notes.trim();
  if (notes) lines.push('', 'Notes:', notes);

  lines.push('', 'Please update the actual dev-page SVG/CSS designs in src/main.ts and src/styles.css.');
  return lines.join('\n');
}

function loadMachineReviewDraft(): MachineReviewDraft {
  const fallback: MachineReviewDraft = { machineIds: [], notes: '' };
  const raw = localStorage.getItem(MACHINE_REVIEW_STORAGE_KEY);
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as Partial<MachineReviewDraft>;
    return {
      machineIds: Array.isArray(parsed.machineIds) ? parsed.machineIds.filter(isMachineId) : [],
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    };
  } catch {
    return fallback;
  }
}

function saveMachineReviewDraft(draft: MachineReviewDraft): void {
  localStorage.setItem(MACHINE_REVIEW_STORAGE_KEY, JSON.stringify({
    machineIds: draft.machineIds,
    notes: draft.notes,
  }));
}

function parseMachineId(value: string | undefined): MachineId | null {
  return value && isMachineId(value) ? value : null;
}

function isMachineId(value: unknown): value is MachineId {
  return typeof value === 'string' && value in MACHINES;
}

function reviewCountLabel(count: number): string {
  return count === 1 ? '1 design marked' : `${count} designs marked`;
}

function renderDeveloperMachine(machine: MachineDef, study: MachineDesignStudy): string {
  return `
    <svg class="dev-machine-svg family-${machine.family} machine-${machine.id}" viewBox="0 0 128 104" role="img" aria-label="${escapeHtml(machine.name)} concept">
      <g class="machine-plinth" aria-hidden="true">
        <polygon class="plinth-left" points="22 67 64 81 64 98 22 84"></polygon>
        <polygon class="plinth-right" points="64 81 106 67 106 84 64 98"></polygon>
        <polygon class="plinth-top" points="22 67 64 53 106 67 64 81"></polygon>
        <path class="plinth-trim" d="M36 76 L64 86 L92 76"></path>
        <rect class="plinth-port" x="58" y="82" width="12" height="6" rx="2"></rect>
      </g>
      <g class="machine-rig">
      ${study.parts}
      </g>
    </svg>
  `;
}

const SELECTED_MACHINE_DESIGNS: MachineDesignStudy[] = [
  d('manual_generator', 'Hand Crank Dynamo', 'A starter generator with an upright coil, crank wheel, and output bulb, so manual power reads instantly.', classicMachineParts('manual_generator')),
  d('smelter', 'Brick Furnace', 'A squat refractory furnace with chimney, firebox, and molten pour line to clearly signal heat processing.', classicMachineParts('smelter')),
  d('macerator', 'Twin Gear Crusher', 'A hopper-fed crusher where paired gears and an output chute make ore grinding explicit.', classicMachineParts('macerator')),
  d('assembler', 'Gantry Printer', 'A two-post gantry with a sliding head over a work plate, representing precise automated assembly.', classicMachineParts('assembler')),
  d('centrifuge', 'Vertical Spin Drum', 'A central rotor with horizontal bands and a glowing cap, communicating high-speed separation.', classicMachineParts('centrifuge')),
  d('distiller', 'Plate Column', 'A tall tray column with repeated internal plates and a side outlet, matching distillation as staged separation.', classicMachineParts('distiller')),
  d('solidifier', 'Mold Press', 'A press head over a mold tray with a cooling accent, showing liquid material being cast into sheets.', classicMachineParts('solidifier')),
  d('reactor', 'Bubble Vat', 'A sealed tank with bubbles and side piping, making chemical mixing and reaction activity legible.', classicMachineParts('reactor')),
  d('bender', 'Hydraulic Press', 'A vertical ram pushing into an anvil with a bent sheet, the most direct read for plate bending.', classicMachineParts('bender')),
  d('rolling', 'Four-High Stand', 'Four stacked rollers around a passing sheet, making pressure rolling more distinct than the bender.', classicMachineParts('rolling')),
  d('orewasher', 'Rinse Basin', 'An open basin with water, spray, and small gears, clearly presenting ore cleaning with fluid input.', classicMachineParts('orewasher')),
  d('drill', 'Derrick Drill', 'A mast and pointed bit over ore chips, keeping extraction readable even at small sprite sizes.', classicMachineParts('drill')),
  d('excavator', 'Tracked Bucket Arm', 'A crawler base, boom, cab, and bucket provide a strong large-scale digging silhouette.', classicMachineParts('excavator')),
  d('pump', 'Pumpjack', 'A grounded A-frame, rocking beam, wellhead, and connected outlet make fluid extraction visually unambiguous.', classicMachineParts('pump')),
  d('controller', 'Hex Core Controller', 'A glowing central hex core with network links, establishing it as the brain of the mesh.', classicMachineParts('controller')),
  d('netctrl', 'Signal Router', 'A screen tower with antennae and linked nodes reads as the routing controller for storage logistics.', classicMachineParts('netctrl')),
  d('netcap', 'Data Cell Rack', 'A vertical rack of charged bars reads as added network capacity and stored channel infrastructure.', classicMachineParts('netcap')),
  d('storage', 'Drawer Cabinet', 'A labeled drawer cabinet communicates organized item storage better than a loose crate pile.', classicMachineParts('storage')),
  d('storage_tank', 'Round Gauge Tank', 'A rounded tank with gauge, valve, and pipe details communicates fluid storage at a glance.', classicMachineParts('storage_tank')),
  d('battery_buffer', 'Twin Battery Cells', 'Paired charge cells, terminals, and a spark make buffered electrical energy explicit.', classicMachineParts('battery_buffer')),
  d('turbine', 'Steam Rotor', 'A rotor body, steam pipe, and smoke puffs make steam-to-power conversion readable.', classicMachineParts('turbine')),
];

function d(machineId: MachineId, concept: string, summary: string, parts: string): MachineDesignStudy {
  return { machineId, concept, summary, parts };
}

function classicMachineParts(machineId: MachineId): string {
  switch (machineId) {
    case 'manual_generator':
      return [
        line(36, 31, 36, 67, 'strut'),
        line(77, 32, 77, 67, 'strut'),
        rect(40, 39, 36, 26, 'white', 7),
        circle(52, 52, 7, 'light pulse'),
        path('M44 61 C52 66 64 66 73 61', 'accent-line'),
        rect(36, 64, 57, 7, 'body-dark', 4),
        circle(85, 51, 17, 'wheel spin-slow'),
        circle(85, 51, 6, 'panel'),
        line(85, 51, 103, 44, 'crank spin-slow'),
        circle(104, 44, 4, 'accent'),
      ].join('');
    case 'smelter':
      return [
        rect(35, 24, 9, 38, 'pipe smoke', 3),
        rect(85, 19, 10, 43, 'pipe smoke', 3),
        rect(41, 38, 47, 30, 'body', 7),
        rect(47, 43, 35, 17, 'heat-window flicker', 5),
        ellipse(64, 37, 36, 10, 'white'),
        ellipse(64, 36, 24, 6, 'heat flicker'),
        path('M56 58 C58 50 62 48 64 41 C67 48 72 51 72 58 C72 64 56 64 56 58Z', 'flame flicker'),
        rect(49, 68, 31, 7, 'body-dark', 4),
        path('M50 70 C58 74 70 74 78 70', 'pour glow'),
      ].join('');
    case 'macerator':
      return [
        polygon('31 23 62 23 56 42 37 42', 'body'),
        rect(32, 52, 30, 13, 'body-dark', 4),
        circle(61, 51, 16, 'gear spin'),
        circle(82, 46, 13, 'gear spin-reverse'),
        circle(61, 51, 4, 'panel'),
        circle(82, 46, 3, 'panel'),
        path('M24 58 L46 58 L39 67 L19 67Z', 'chute'),
        polygon('91 58 100 61 94 67 85 64', 'ore'),
      ].join('');
    case 'assembler':
      return [
        line(34, 25, 34, 68, 'strut'),
        line(94, 25, 94, 68, 'strut'),
        rect(31, 22, 66, 8, 'panel', 3),
        rect(52, 34, 24, 18, 'accent slide', 5),
        line(64, 52, 64, 61, 'accent-line'),
        rect(39, 62, 50, 8, 'body-dark', 4),
        polygon('51 54 63 49 76 54 64 60', 'white pulse'),
      ].join('');
    case 'centrifuge':
      return [
        ellipse(64, 29, 31, 10, 'white'),
        rect(36, 29, 56, 36, 'body', 12),
        ellipse(64, 65, 48, 10, 'body-dark'),
        ellipse(64, 42, 40, 7, 'glass pulse'),
        ellipse(64, 55, 38, 6, 'accent pulse'),
        circle(64, 20, 6, 'light pulse'),
      ].join('');
    case 'distiller':
      return [
        rect(51, 18, 26, 52, 'body', 8),
        ellipse(64, 18, 24, 7, 'white'),
        ellipse(64, 70, 24, 7, 'body-dark'),
        rect(49, 29, 30, 4, 'accent', 2),
        rect(49, 42, 30, 4, 'accent', 2),
        rect(49, 55, 30, 4, 'accent', 2),
        path('M77 36 C89 36 94 40 94 48 L94 53', 'pipe-line'),
        ellipse(96, 57, 5, 8, 'fluid drip'),
        rect(40, 68, 48, 6, 'body-dark', 4),
      ].join('');
    case 'solidifier':
      return [
        line(41, 25, 41, 69, 'strut'),
        line(87, 25, 87, 69, 'strut'),
        rect(36, 22, 56, 8, 'panel', 3),
        rect(50, 31, 28, 18, 'panel press-pulse', 5),
        rect(33, 56, 62, 16, 'body', 6),
        rect(43, 60, 42, 7, 'accent slide', 4),
        path('M80 39 C91 39 96 43 96 50', 'fluid-line'),
        circle(96, 51, 5, 'fluid'),
      ].join('');
    case 'reactor':
      return [
        rect(40, 24, 42, 43, 'body', 12),
        rect(46, 34, 30, 24, 'glass'),
        circle(55, 49, 4, 'fluid bubble-a'),
        circle(68, 42, 3, 'fluid bubble-b'),
        path('M82 39 L101 39 C105 39 105 47 101 47 L82 47', 'pipe-line'),
        circle(102, 43, 7, 'heat pulse'),
        rect(34, 65, 58, 7, 'body-dark', 4),
      ].join('');
    case 'bender':
      return [
        line(40, 25, 40, 70, 'strut'),
        line(88, 25, 88, 70, 'strut'),
        rect(36, 22, 56, 8, 'panel', 3),
        rect(55, 30, 18, 30, 'panel press-pulse', 4),
        rect(45, 57, 38, 7, 'white', 3),
        path('M36 61 L53 61 L62 53 L72 61 L91 61 L91 67 L74 67 L63 59 L55 67 L36 67Z', 'accent bend'),
        rect(33, 69, 62, 8, 'body-dark', 4),
        circle(34, 38, 5, 'fluid pulse'),
        circle(94, 38, 5, 'fluid pulse'),
      ].join('');
    case 'rolling':
      return [
        rect(33, 23, 62, 7, 'panel', 3),
        circle(47, 40, 10, 'roller spin'),
        circle(81, 40, 10, 'roller spin-reverse'),
        rect(29, 49, 70, 6, 'light feed', 3),
        circle(47, 64, 10, 'roller spin-reverse'),
        circle(81, 64, 10, 'roller spin'),
        rect(33, 72, 62, 7, 'panel', 3),
      ].join('');
    case 'orewasher':
      return [
        rect(30, 50, 68, 21, 'body', 7),
        ellipse(64, 49, 44, 9, 'fluid slosh'),
        path('M48 44 C44 36 47 30 53 25', 'spray spray-a'),
        path('M69 44 C66 34 70 27 78 22', 'spray spray-b'),
        circle(51, 25, 2, 'fluid spray-a'),
        circle(78, 22, 2, 'fluid spray-b'),
        polygon('84 54 96 58 88 64 78 61', 'ore'),
        circle(40, 57, 5, 'gear spin-slow'),
      ].join('');
    case 'drill':
      return [
        line(43, 25, 43, 67, 'strut'),
        line(85, 25, 85, 67, 'strut'),
        rect(53, 20, 22, 14, 'white', 5),
        circle(64, 38, 12, 'wheel spin-slow'),
        polygon('54 47 74 47 66 73 62 73', 'body'),
        line(58, 55, 70, 55, 'accent-line'),
        line(56, 63, 67, 63, 'accent-line'),
        polygon('34 68 45 65 50 72 39 76', 'ore chip-a'),
        polygon('79 69 92 65 98 72 86 77', 'ore chip-b'),
        rect(35, 64, 58, 7, 'body-dark', 4),
      ].join('');
    case 'excavator':
      return [
        rect(27, 62, 64, 14, 'track', 7),
        circle(43, 69, 3, 'panel'),
        circle(59, 69, 3, 'panel'),
        circle(75, 69, 3, 'panel'),
        rect(34, 41, 31, 24, 'body', 7),
        rect(41, 48, 12, 8, 'glass', 2),
        circle(63, 48, 4, 'panel'),
        line(62, 47, 90, 33, 'boom dig'),
        line(90, 33, 106, 49, 'boom dig'),
        path('M98 48 L116 53 L109 68 L91 61 L96 55Z', 'bucket'),
        polygon('88 70 99 66 108 72 94 78', 'ore'),
        polygon('102 66 114 62 119 69 106 74', 'ore'),
      ].join('');
    case 'pump':
      return [
        rect(51, 50, 18, 22, 'body', 5),
        line(43, 68, 58, 37, 'strut'),
        line(77, 68, 62, 37, 'strut'),
        circle(60, 36, 6, 'accent'),
        path('M28 32 L86 29 L98 36', 'pump-beam nod'),
        circle(30, 32, 9, 'body-dark'),
        path('M88 30 L103 38 L88 45Z', 'panel nod'),
        line(92, 42, 92, 68, 'pipe-line'),
        path('M69 62 C80 61 87 64 92 70', 'fluid-line'),
        ellipse(97, 67, 7, 10, 'fluid drip'),
      ].join('');
    case 'controller':
      return [
        path('M64 21 L91 36 L91 62 L64 77 L37 62 L37 36Z', 'network-shell'),
        polygon('64 30 80 39 80 57 64 66 48 57 48 39', 'core pulse'),
        line(48, 39, 29, 31, 'accent-link pulse'),
        line(80, 39, 99, 31, 'accent-link pulse'),
        line(64, 66, 64, 83, 'accent-link pulse'),
        circle(29, 31, 4, 'accent'),
        circle(99, 31, 4, 'accent'),
        circle(64, 83, 4, 'accent'),
      ].join('');
    case 'netctrl':
      return [
        rect(42, 28, 44, 39, 'body', 9),
        rect(49, 36, 30, 15, 'glass pulse', 4),
        line(64, 28, 64, 15, 'antenna'),
        circle(64, 14, 4, 'accent pulse'),
        path('M43 45 C26 37 26 60 43 53', 'orbit orbit-a'),
        path('M85 45 C102 37 102 60 85 53', 'orbit orbit-b'),
        circle(32, 49, 4, 'accent'),
        circle(96, 49, 4, 'accent'),
        rect(37, 66, 54, 8, 'body-dark', 4),
      ].join('');
    case 'netcap':
      return [
        rect(35, 23, 58, 47, 'body', 9),
        rect(43, 32, 42, 7, 'accent charge', 3),
        rect(43, 44, 42, 7, 'accent charge delay-a', 3),
        rect(43, 56, 42, 7, 'accent charge delay-b', 3),
        line(35, 29, 27, 22, 'accent-link pulse'),
        line(93, 29, 101, 22, 'accent-link pulse'),
        circle(27, 22, 3, 'accent'),
        circle(101, 22, 3, 'accent'),
      ].join('');
    case 'storage':
      return [
        rect(36, 28, 56, 42, 'body', 7),
        rect(43, 35, 42, 8, 'drawer', 3),
        rect(43, 47, 42, 8, 'drawer', 3),
        rect(43, 59, 42, 8, 'drawer', 3),
        rect(59, 38, 10, 2, 'panel', 1),
        rect(59, 50, 10, 2, 'panel', 1),
        rect(59, 62, 10, 2, 'panel', 1),
        rect(28, 55, 16, 13, 'body-dark', 3),
      ].join('');
    case 'storage_tank':
      return [
        ellipse(64, 27, 27, 12, 'white'),
        rect(37, 27, 54, 41, 'body', 12),
        ellipse(64, 68, 48, 9, 'body'),
        rect(46, 65, 36, 6, 'body-dark', 3),
        circle(64, 43, 11, 'gauge pulse'),
        path('M61 43 L68 39', 'needle'),
        circle(93, 54, 8, 'valve spin-slow'),
        path('M91 54 L105 54', 'pipe-line'),
        ellipse(105, 60, 6, 9, 'fluid drip'),
      ].join('');
    case 'battery_buffer':
      return [
        rect(40, 29, 20, 40, 'body charge', 5),
        rect(68, 29, 20, 40, 'body charge delay-a', 5),
        rect(45, 24, 10, 6, 'terminal', 2),
        rect(73, 24, 10, 6, 'terminal', 2),
        rect(44, 39, 12, 18, 'accent charge', 3),
        rect(72, 39, 12, 18, 'accent charge delay-b', 3),
        polygon('64 15 72 32 66 32 72 48 55 27 62 28', 'spark zap'),
        rect(34, 69, 60, 7, 'panel', 3),
      ].join('');
    case 'turbine':
      return [
        rect(35, 37, 45, 31, 'body', 9),
        circle(57, 52, 17, 'wheel spin-fast'),
        path('M57 35 L63 52 L57 69 L51 52Z', 'fan spin-fast'),
        path('M40 52 L57 46 L74 52 L57 58Z', 'fan spin-fast'),
        rect(82, 20, 12, 42, 'pipe smoke', 4),
        circle(88, 12, 6, 'smoke-puff puff-a'),
        circle(94, 4, 8, 'smoke-puff puff-b'),
        rect(31, 66, 61, 8, 'body-dark', 4),
      ].join('');
  }

  const exhaustive: never = machineId;
  return exhaustive;
}

function rect(x: number, y: number, width: number, height: number, className: string, radius = 0): string {
  return `<rect class="${className}" x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"></rect>`;
}

function circle(cx: number, cy: number, radius: number, className: string): string {
  return `<circle class="${className}" cx="${cx}" cy="${cy}" r="${radius}"></circle>`;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, className: string): string {
  return `<ellipse class="${className}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"></ellipse>`;
}

function line(x1: number, y1: number, x2: number, y2: number, className: string): string {
  return `<line class="${className}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>`;
}

function path(d: string, className: string): string {
  return `<path class="${className}" d="${d}"></path>`;
}

function polygon(points: string, className: string): string {
  return `<polygon class="${className}" points="${points}"></polygon>`;
}

function launchGame(mode: 'new' | 'load', rawName: string, settings = { seed: DEFAULT_WORLD_SEED, includeTestLoadout: false }): void {
  savePlayerName(rawName);
  sessionStorage.setItem(LAUNCH_MODE_STORAGE_KEY, mode);
  if (mode === 'new') {
    localStorage.removeItem(GAME_SAVE_STORAGE_KEY);
    sessionStorage.setItem(NEW_GAME_SETTINGS_STORAGE_KEY, JSON.stringify({
      seed: settings.seed.trim() || DEFAULT_WORLD_SEED,
      includeTestLoadout: settings.includeTestLoadout,
    }));
  }

  document.getElementById('main-menu')?.classList.add('hidden');
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#df9d74',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    render: {
      antialias: true,
      pixelArt: false,
    },
    input: {
      activePointers: 3,
    },
    scene: [GameScene],
  });
}

function savePlayerName(rawName: string): void {
  const name = rawName.trim() || 'Engineer';
  localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
