import { DEPOSITS, EDGES, HATCH_TYPES, MACHINES, TERRAINS, type DepositPlacement, type MachineDef, type MachineId, type MachinePlacement, type MapTile, type SlotGrid } from '../game/data';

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
}

interface HudCallbacks {
  pickMachine(machineId: MachineId): void;
  cancelBuild(): void;
  centerCamera(): void;
}

export class HudController {
  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: HudCallbacks,
  ) {}

  update(state: HudState): void {
    this.root.innerHTML = `
      ${this.renderTopbar(state)}
      ${this.renderBuildPanel(state)}
      ${this.renderInspector(state)}
      ${this.renderStatusbar(state)}
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.pickMachine(button.dataset.build as MachineId));
    });

    this.root.querySelector<HTMLButtonElement>('[data-cancel-build]')?.addEventListener('click', () => this.callbacks.cancelBuild());
    this.root.querySelector<HTMLButtonElement>('[data-center-camera]')?.addEventListener('click', () => this.callbacks.centerCamera());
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
          <span class="tab active">World</span>
          <span class="tab">Logistics</span>
          <span class="tab">Research</span>
          <span class="tab">Mesh</span>
        </nav>
        <div class="topbar-spacer"></div>
        <div class="variant-switch"><span class="active">Cozy</span><span>Phaser 3</span></div>
        <div class="resource-strip">
          <span class="resource"><i class="resource-dot power"></i>Power <b>${Math.round(state.powerStored)} / ${state.powerCapacity}</b><em style="--value:${powerPercent}%"></em></span>
          <span class="resource"><i class="resource-dot heat"></i>Heat <b>62%</b></span>
          <span class="resource"><i class="resource-dot mesh"></i>Mesh <b>${state.meshChannelsUsed}/${state.meshChannelsCapacity}</b></span>
        </div>
        <span class="build-readout">Build <b>${escapeHtml(build)}</b></span>
        <button class="hud-button" data-center-camera type="button">Center</button>
        ${state.buildMachineId ? '<button class="hud-button warm" data-cancel-build type="button">Cancel build</button>' : ''}
      </header>
    `;
  }

  private renderBuildPanel(state: HudState): string {
    const machineCards = (Object.keys(MACHINES) as MachineId[]).map((machineId) => {
      const machine = MACHINES[machineId];
      const active = state.buildMachineId === machineId ? ' active' : '';
      return `
        <button class="machine-card${active}" data-build="${machineId}" type="button">
          <span class="machine-glyph ${machine.family}"></span>
          <strong>${escapeHtml(machine.name)}</strong>
          <small>${escapeHtml(machine.tierLabel)} | ${machine.power < 0 ? `+${Math.abs(machine.power)}` : machine.power} EU/t</small>
        </button>
      `;
    }).join('');

    return `
      <aside class="hud-panel build-panel">
        <div class="panel-title"><span>Build</span><em>${state.placementsCount} placed</em></div>
        <div class="machine-grid">${machineCards}</div>
        <div class="panel-title compact"><span>Inventory</span><em>${state.inventory.length} stacks</em></div>
        <div class="inventory-grid">${this.renderInventory(state)}</div>
      </aside>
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
          <p class="muted">Place a drill or excavator here to bring this resource into the factory loop.</p>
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
        <div class="metric-row"><span>Power</span><b>${machine.power < 0 ? `Generates ${Math.abs(machine.power)}` : `Consumes ${machine.power}`} EU/t</b></div>
        <div class="metric-row"><span>Hatches</span><b>${hatchCount} / 18 installed</b></div>
        <div class="slot-list">${this.renderSlots(slots)}</div>
      </aside>
    `;
  }

  private renderInventory(state: HudState): string {
    return state.inventory.slice(0, 12).map(([item, amount]) => {
      return `<div class="inventory-item"><span>${escapeHtml(shortItem(item))}</span><b>${amount}</b><em>${escapeHtml(item)}</em></div>`;
    }).join('');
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
  const words = item.split(' ');
  if (words.length === 1) return item.slice(0, 3).toUpperCase();
  return words.map((word) => word[0]).join('').slice(0, 3).toUpperCase();
}
