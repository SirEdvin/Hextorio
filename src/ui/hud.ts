import { BUILDABLE_MACHINE_IDS, BUILD_ITEM_BY_MACHINE_ID, DEPOSITS, EDGES, HATCH_TYPES, MACHINES, MATERIAL_BY_NAME, TERRAINS, type DepositPlacement, type MachineDef, type MachineId, type MachinePlacement, type ManualRecipeDef, type MapTile, type SlotGrid } from '../game/data';

interface ManualCraftJobView {
  id: number;
  recipeId: string;
  name: string;
  remainingSeconds: number;
  totalSeconds: number;
}

export interface HudState {
  selectedKey: string | null;
  selectedTile?: MapTile;
  selectedPlacement?: MachinePlacement;
  selectedMachine?: MachineDef;
  selectedDeposit?: DepositPlacement;
  slots?: SlotGrid;
  buildMachineId: MachineId | null;
  inventory: [string, number][];
  powerStored: number;
  powerCapacity: number;
  meshChannelsUsed: number;
  meshChannelsCapacity: number;
  tick: number;
  runningLastTick: number;
  placementsCount: number;
  message: string;
  manualRecipes: ManualRecipeDef[];
  manualCraftQueue: ManualCraftJobView[];
  activeNetworkName: string;
  manualGeneratorSeconds: number;
  objectiveComplete: boolean;
}

interface HudCallbacks {
  pickMachine(machineId: MachineId): void;
  cancelBuild(): void;
  centerCamera(): void;
  startCraft(recipeId: string): void;
  crankManualGenerator(): void;
  pageChanged(page: HudPage): void;
}

export type HudPage = 'world' | 'crafting';

export class HudController {
  private activePage: HudPage = 'world';
  private lastState?: HudState;

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: HudCallbacks,
  ) {
    ['pointerdown', 'pointerup', 'click', 'wheel'].forEach((eventName) => {
      this.root.addEventListener(eventName, (event) => event.stopPropagation());
    });
  }

  update(state: HudState): void {
    this.lastState = state;
    this.root.innerHTML = `
      ${this.renderTopbar(state)}
      ${this.activePage === 'world' ? this.renderBuildPanel(state) : this.renderStoragePanel(state)}
      ${this.activePage === 'world' ? this.renderInspector(state) : this.renderCraftingPage(state)}
      ${this.renderStatusbar(state)}
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((button) => {
      button.addEventListener('click', () => {
        const page = button.dataset.page;
        if (page === 'world' || page === 'crafting') {
          this.activePage = page;
          this.callbacks.pageChanged(page);
          if (this.lastState) this.update(this.lastState);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.pickMachine(button.dataset.build as MachineId));
    });

    this.root.querySelector<HTMLButtonElement>('[data-cancel-build]')?.addEventListener('click', () => this.callbacks.cancelBuild());
    this.root.querySelector<HTMLButtonElement>('[data-center-camera]')?.addEventListener('click', () => this.callbacks.centerCamera());
    this.root.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.startCraft(button.dataset.craft ?? ''));
    });
    this.root.querySelector<HTMLButtonElement>('[data-crank-generator]')?.addEventListener('click', () => this.callbacks.crankManualGenerator());
  }

  private renderTopbar(state: HudState): string {
    const powerPercent = Math.round((state.powerStored / Math.max(1, state.powerCapacity)) * 100);
    const build = state.buildMachineId ? MACHINES[state.buildMachineId].name : 'None';

    return `
      <header class="hud-top">
        <div class="brand-mark" aria-hidden="true"></div>
        <div class="brand-copy">
          <strong>Hextorio</strong>
          <span>alpha 0.2.0</span>
        </div>
        <nav class="tabs" aria-label="Main sections">
          <button class="tab ${this.activePage === 'world' ? 'active' : ''}" data-page="world" type="button">World</button>
          <button class="tab ${this.activePage === 'crafting' ? 'active' : ''}" data-page="crafting" type="button">Manual Crafting</button>
          <button class="tab" type="button" disabled>Logistics</button>
          <button class="tab" type="button" disabled>Mesh</button>
        </nav>
        <div class="topbar-spacer"></div>
        <div class="variant-switch"><span class="active">Cozy</span><span>Phaser 3</span></div>
        <div class="resource-strip">
          <span class="resource"><i class="resource-dot power"></i>Power <b>${Math.round(state.powerStored)} / ${state.powerCapacity}</b><em style="--value:${powerPercent}%"></em></span>
          <span class="resource"><i class="resource-dot heat"></i>Heat <b>62%</b></span>
          <span class="resource"><i class="resource-dot mesh"></i>${escapeHtml(state.activeNetworkName)} <b>${state.meshChannelsUsed}/${state.meshChannelsCapacity}</b></span>
        </div>
        <span class="build-readout">Build <b>${escapeHtml(build)}</b></span>
        <button class="hud-button" data-center-camera type="button">Center</button>
        ${state.buildMachineId ? '<button class="hud-button warm" data-cancel-build type="button">Cancel build</button>' : ''}
      </header>
    `;
  }

  private renderBuildPanel(state: HudState): string {
    const inventory = new Map(state.inventory);
    const availableMachineIds = BUILDABLE_MACHINE_IDS.filter((machineId) => {
      const buildItem = BUILD_ITEM_BY_MACHINE_ID[machineId];
      return buildItem ? (inventory.get(buildItem) ?? 0) > 0 : false;
    });

    const machineCards = availableMachineIds.map((machineId) => {
      const machine = MACHINES[machineId];
      const active = state.buildMachineId === machineId ? ' active' : '';
      const buildItem = BUILD_ITEM_BY_MACHINE_ID[machineId];
      const count = buildItem ? inventory.get(buildItem) ?? 0 : 0;
      return `
        <button class="machine-card${active}" data-build="${machineId}" type="button">
          <span class="machine-glyph ${machine.family}"></span>
          <strong>${escapeHtml(machine.name)}</strong>
          <small>${escapeHtml(machine.tierLabel)} | ${buildItem ? `${count} stored` : 'locked'}</small>
        </button>
      `;
    }).join('');

    return `
      <aside class="hud-panel build-panel">
        <div class="panel-title"><span>Build</span><em>${state.placementsCount} placed</em></div>
        <div class="machine-grid">${machineCards || '<p class="empty-note">No stored buildings. Craft machines on the Manual Crafting page.</p>'}</div>
        <div class="panel-title compact"><span>Inventory</span><em>${state.inventory.length} stacks</em></div>
        <div class="inventory-grid">${this.renderInventory(state)}</div>
      </aside>
    `;
  }

  private renderStoragePanel(state: HudState): string {
    return `
      <aside class="hud-panel storage-panel">
        <div class="panel-title"><span>Storage</span><em>${escapeHtml(state.activeNetworkName)}</em></div>
        <div class="inventory-grid expanded">${this.renderInventory(state, state.inventory.length)}</div>
      </aside>
    `;
  }

  private renderCraftingPage(state: HudState): string {
    return `
      <main class="page-panel crafting-page">
        <div class="page-title">
          <div>
            <h2>Manual Crafting</h2>
            <p>Tier 0 recipes craft slowly by hand and output directly into ${escapeHtml(state.activeNetworkName)}.</p>
          </div>
          <span>${state.manualCraftQueue.length} queued</span>
        </div>
        ${this.renderManualCrafting(state)}
      </main>
    `;
  }

  private renderInspector(state: HudState): string {
    if (state.selectedPlacement && state.selectedMachine) {
      return this.renderMachineInspector(state);
    }

    if (state.selectedDeposit) {
      const deposit = DEPOSITS[state.selectedDeposit.depositId];
      const terrain = state.selectedTile ? TERRAINS[state.selectedTile.terrain] : undefined;
      return `
        <aside class="hud-panel inspector-panel">
          <div class="panel-title"><span>${escapeHtml(deposit.name)}</span><em>${escapeHtml(state.selectedKey ?? '')}</em></div>
          <div class="hero-row">
            <span class="deposit-chip ${deposit.kind}"></span>
            <div><strong>${escapeHtml(deposit.kind)}</strong><p>Richness ${state.selectedDeposit.richness}/3 on ${terrain ? escapeHtml(terrain.name) : 'unknown'} terrain.</p></div>
          </div>
          <p class="muted">${deposit.kind === 'fluid' ? 'Build a pump to extract this fluid.' : 'Click to manually mine one item, or place a miner later.'}</p>
        </aside>
      `;
    }

    const terrain = state.selectedTile ? TERRAINS[state.selectedTile.terrain] : undefined;
    return `
      <aside class="hud-panel inspector-panel">
        <div class="panel-title"><span>Selection</span><em>${escapeHtml(state.selectedKey ?? 'none')}</em></div>
        <p class="muted">${terrain ? `Empty ${escapeHtml(terrain.name)} tile. Pick a machine and click here to place it.` : 'Click a tile or machine to inspect it.'}</p>
      </aside>
    `;
  }

  private renderMachineInspector(state: HudState): string {
    const machine = state.selectedMachine;
    if (!machine) return '';

    const slots = state.slots;
    const hatchCount = slots ? EDGES.reduce((total, edge) => total + slots[edge.id].filter((slot) => slot !== 'empty').length, 0) : 0;
    const fixedHatches = machine.id === 'controller';

    return `
      <aside class="hud-panel inspector-panel">
        <div class="panel-title"><span>${escapeHtml(machine.name)}</span><em>${escapeHtml(state.selectedKey ?? '')}</em></div>
        <div class="hero-row">
          <span class="machine-glyph large ${machine.family}"></span>
          <div>
            <strong>${escapeHtml(machine.tierLabel)} | ${escapeHtml(machine.family)}</strong>
            <p>${escapeHtml(machine.description)}</p>
          </div>
        </div>
        <div class="metric-row"><span>Power</span><b>${renderPowerText(machine.power)}</b></div>
        ${machine.id === 'manual_generator' ? `<button class="hud-action" data-crank-generator type="button">Crank generator (${state.manualGeneratorSeconds}s buffered)</button>` : ''}
        <div class="metric-row"><span>${fixedHatches ? 'Fixed Hatches' : 'Hatches'}</span><b>${fixedHatches ? `${hatchCount} built-in` : `${hatchCount} / 18 installed`}</b></div>
        <div class="slot-list">${this.renderSlots(slots)}</div>
      </aside>
    `;
  }

  private renderInventory(state: HudState, limit = 12): string {
    const entries = state.inventory.slice(0, limit);
    if (entries.length === 0) return '<p class="empty-note">Storage is empty.</p>';

    return entries.map(([item, amount]) => {
      return `<div class="inventory-item"><span>${escapeHtml(shortItem(item))}</span><b>${amount}</b><em>${escapeHtml(item)}</em></div>`;
    }).join('');
  }

  private renderManualCrafting(state: HudState): string {
    const inventory = new Map(state.inventory);
    let queue = '<section class="craft-queue-panel"><div class="craft-queue empty">No active craft. Pick a recipe below to queue it.</div></section>';

    if (state.manualCraftQueue.length > 0) {
      const activeJob = state.manualCraftQueue[0];
      const activeProgress = Math.round(((activeJob.totalSeconds - activeJob.remainingSeconds) / Math.max(1, activeJob.totalSeconds)) * 100);
      const waitingJobs = state.manualCraftQueue.slice(1);
      queue = `
        <section class="craft-queue-panel">
          <div class="queue-heading"><span>Active Craft Queue</span><em>${state.manualCraftQueue.length} jobs</em></div>
          <div class="craft-queue-current" style="--progress:${activeProgress}%">
            <span>Now Crafting</span>
            <b>${escapeHtml(activeJob.name)}</b>
            <em>${activeJob.remainingSeconds}s / ${activeJob.totalSeconds}s</em>
          </div>
          <div class="craft-waiting-strip" aria-label="Waiting crafts">
            ${waitingJobs.length > 0 ? waitingJobs.map((job, index) => {
              return `
                <span class="queue-chip">
                  <b>${index + 2}</b>
                  ${escapeHtml(job.name)}
                  <em>${job.totalSeconds}s</em>
                </span>
              `;
            }).join('') : '<span class="queue-chip empty">No waiting jobs</span>'}
          </div>
        </section>
      `;
    }

    const recipes = state.manualRecipes.map((recipe) => {
      const affordable = canAfford(recipe, inventory);
      const inputs = Object.entries(recipe.inputs).map(([item, amount]) => `${amount} ${item}`).join(', ');
      const outputs = Object.entries(recipe.outputs).map(([item, amount]) => `${amount} ${item}`).join(', ');
      return `
        <button class="craft-card" ${affordable ? `data-craft="${recipe.id}"` : 'disabled'} type="button">
          <strong>${escapeHtml(recipe.name)}</strong>
          <small>${escapeHtml(outputs)}</small>
          <em>${escapeHtml(inputs)} · ${recipe.seconds}s</em>
          <span>Queue</span>
        </button>
      `;
    }).join('');

    return `<div class="manual-crafting">${queue}<div class="craft-grid">${recipes}</div></div>`;
  }

  private renderSlots(slots: SlotGrid | undefined): string {
    if (!slots) return '<p class="muted">No hatch data.</p>';

    return EDGES.map((edge) => {
      const chips = slots[edge.id].map((slot) => {
        const hatch = HATCH_TYPES[slot];
        return `<span class="slot-chip ${slot === 'empty' ? 'empty' : ''}" style="--chip:${toCssColor(hatch.color)}">${escapeHtml(hatch.short)}</span>`;
      }).join('');

      return `<div class="slot-row"><b>${edge.id}</b>${chips}</div>`;
    }).join('');
  }

  private renderStatusbar(state: HudState): string {
    return `
      <footer class="hud-status">
        <span>tick <b>${state.tick}</b></span>
        <span>running <b>${state.runningLastTick}</b></span>
        <span>objective <b>${state.objectiveComplete ? 'low circuit complete' : 'craft low-level circuit'}</b></span>
        <span>${escapeHtml(state.message)}</span>
      </footer>
    `;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toCssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function shortItem(item: string): string {
  const material = MATERIAL_BY_NAME[item];
  if (material?.short) return material.short;

  const words = item.split(' ');
  if (words.length === 1) return item.slice(0, 3).toUpperCase();
  return words.map((word) => word[0]).join('').slice(0, 3).toUpperCase();
}

function renderPowerText(power: number): string {
  if (power === 0) return 'No power required';
  if (power < 0) return `Generates ${Math.abs(power)} EU/t`;
  return `Consumes ${power} EU/t`;
}

function canAfford(recipe: ManualRecipeDef, inventory: Map<string, number>): boolean {
  return Object.entries(recipe.inputs).every(([item, amount]) => (inventory.get(item) ?? 0) >= amount);
}
