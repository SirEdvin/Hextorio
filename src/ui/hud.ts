import { BUILDABLE_MACHINE_IDS, BUILD_ITEM_BY_MACHINE_ID, compatibleHatchesForMachine, DEPOSITS, EDGES, ENERGY_TICKS_PER_SECOND, HATCH_TYPE_BY_ITEM, HATCH_TYPES, hasFixedHatches, LV_CABLE_ITEM, MACHINES, MATERIAL_BY_NAME, TERRAINS, type DepositPlacement, type EdgeId, type HatchTypeId, type MachineDef, type MachineId, type MachinePlacement, type ManualRecipeDef, type MaterialDef, type MapTile, type SlotGrid } from '../game/data';
import type { MachineStateSnapshot, PowerGridSnapshot } from '../game/systems/factory';
import type { QuestView } from '../game/systems/quests';

interface ManualCraftJobView {
  id: number;
  recipeId: string;
  name: string;
  remainingSeconds: number;
  totalSeconds: number;
  waiting: boolean;
  started: boolean;
}

interface ManualCraftPlanView {
  craftable: boolean;
  direct: boolean;
  jobCount: number;
  missing: [string, number][];
}

export interface LogisticsPipeSummary {
  item: string;
  medium: 'item' | 'fluid';
  rate: number;
  unit: string;
  segments: number;
  networks: number;
}

export interface LogisticsNetworkDetail {
  id: string;
  item: string;
  medium: 'item' | 'fluid';
  rate: number;
  unit: string;
  segments: number;
  endpoints: string[];
  machineCount: number;
  endpointCount: number;
}

export interface LogisticsSummary {
  connectorTiles: number;
  machineConnectorTiles: number;
  linkedEndpoints: number;
  energySegments: number;
  energyNetworks: number;
  pipeSegments: number;
  itemPipeSegments: number;
  fluidPipeSegments: number;
  pipeNetworks: LogisticsPipeSummary[];
  pipeNetworkDetails: LogisticsNetworkDetail[];
}

export interface QolSettings {
  autoInstallHatches: boolean;
}

export interface HudState {
  playerName: string;
  selectedKey: string | null;
  selectedTile?: MapTile;
  selectedPlacement?: MachinePlacement;
  selectedMachine?: MachineDef;
  selectedDeposit?: DepositPlacement;
  slots?: SlotGrid;
  selectedMachineState?: MachineStateSnapshot;
  connectionMode: ConnectionMode;
  selectedConnectorItem: string | null;
  connectionSourceKey: string | null;
  buildMachineId: MachineId | null;
  inventory: [string, number][];
  reservedInventory: [string, number][];
  powerStored: number;
  powerCapacity: number;
  powerGrids: PowerGridSnapshot[];
  selectedPowerGridId: string | null;
  meshChannelsUsed: number;
  meshChannelsCapacity: number;
  storageSlotsUsed: number;
  storageSlotsCapacity: number;
  storageOnline: boolean;
  tick: number;
  runningLastTick: number;
  placementsCount: number;
  message: string;
  manualRecipes: ManualRecipeDef[];
  manualCraftQueue: ManualCraftJobView[];
  manualCraftPlans: Record<string, ManualCraftPlanView>;
  activeNetworkName: string;
  manualGeneratorSeconds: number;
  objectiveComplete: boolean;
  logisticsSummary: LogisticsSummary;
  qolSettings: QolSettings;
  quests: QuestView[];
}

interface HudCallbacks {
  startBuildDrag(machineId: MachineId, clientX: number, clientY: number): void;
  moveBuildDrag(clientX: number, clientY: number): void;
  finishBuildDrag(clientX: number, clientY: number): void;
  cancelBuild(): void;
  centerCamera(): void;
  startCraft(recipeId: string): void;
  cancelCraft(jobId: number): void;
  installHatch(edgeId: EdgeId, slotIndex: number, hatchType: HatchTypeId): void;
  moveHatch(fromEdgeId: EdgeId, fromSlotIndex: number, toEdgeId: EdgeId, toSlotIndex: number): void;
  removeHatch(edgeId: EdgeId, slotIndex: number): void;
  previewHatch(edgeId: EdgeId | null, slotIndex: number | null, hatchType: HatchTypeId | null): void;
  previewHatchAt(clientX: number, clientY: number, hatchType: HatchTypeId): boolean;
  dropHatchAt(clientX: number, clientY: number, hatchType: HatchTypeId, fromEdgeId?: EdgeId, fromSlotIndex?: number): boolean;
  collectMachineBuffer(): void;
  setHatchFilter(hatchId: string, filter: string): void;
  setConnectionMode(mode: ConnectionMode): void;
  selectConnector(item: string, mode: ConnectionMode): void;
  mineSelectedDeposit(): void;
  returnSelectedBuilding(): void;
  crankManualGenerator(): void;
  pageChanged(page: HudPage): void;
  setQolSetting(setting: keyof QolSettings, enabled: boolean): void;
  saveGame(): void;
  loadGame(): void;
}

export type HudPage = 'world' | 'crafting' | 'logistics' | 'quests' | 'settings';
export type ConnectionMode = 'none' | 'energy' | 'item_logistics' | 'fluid_logistics';
type LogisticsTab = 'energy' | 'items' | 'fluids';

export class HudController {
  private activePage: HudPage = 'world';
  private logisticsTab: LogisticsTab = 'energy';
  private lastState?: HudState;
  private dragGhost?: HTMLElement;
  private itemTooltip?: HTMLElement;
  private recipeSearch = '';
  private recipeCategory: ManualRecipeDef['category'] | 'All' = 'All';
  private suppressHatchClick = false;
  private readonly scrollPositions = new Map<string, { top: number; left: number }>();

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: HudCallbacks,
  ) {
    ['pointerdown', 'pointerup', 'click', 'wheel'].forEach((eventName) => {
      this.root.addEventListener(eventName, (event) => event.stopPropagation());
    });
    this.root.addEventListener('pointermove', (event) => this.updateItemTooltip(event));
    this.root.addEventListener('pointerleave', () => this.hideItemTooltip());
  }

  update(state: HudState): void {
    const activeElement = document.activeElement;
    const restoreRecipeSearch = activeElement instanceof HTMLInputElement && activeElement.matches('[data-recipe-search-input]');
    const restoreHatchFilter = activeElement instanceof HTMLInputElement && activeElement.matches('[data-hatch-filter]');
    const hatchFilterId = restoreHatchFilter ? activeElement.dataset.hatchFilter ?? '' : '';
    const inputSelectionStart = restoreRecipeSearch || restoreHatchFilter ? activeElement.selectionStart : null;
    const inputSelectionEnd = restoreRecipeSearch || restoreHatchFilter ? activeElement.selectionEnd : null;

    this.captureScrollPositions();

    this.lastState = state;
    this.root.innerHTML = `
      ${this.renderTopbar(state)}
      ${this.activePage === 'world' ? this.renderBuildPanel(state) : this.renderStoragePanel(state)}
      ${this.renderMainPanel(state)}
      ${this.renderStatusbar(state)}
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((button) => {
      button.addEventListener('click', () => {
        const page = button.dataset.page;
        if (isHudPage(page)) {
          this.activePage = page;
          this.callbacks.pageChanged(page);
          if (this.lastState) this.update(this.lastState);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((button) => {
      button.addEventListener('pointerdown', (event) => this.beginBuildDrag(button, button.dataset.build as MachineId, event));
    });

    this.root.querySelectorAll<HTMLElement>('[data-hatch-drag]').forEach((element) => {
      const hatch = element.dataset.hatchDrag;
      if (isHatchTypeId(hatch)) element.addEventListener('pointerdown', (event) => this.beginHatchDrag(element, hatch, event));
    });

    this.root.querySelector<HTMLButtonElement>('[data-cancel-build]')?.addEventListener('click', () => this.callbacks.cancelBuild());
    this.root.querySelector<HTMLButtonElement>('[data-center-camera]')?.addEventListener('click', () => this.callbacks.centerCamera());
    this.root.querySelector<HTMLButtonElement>('[data-mine-deposit]')?.addEventListener('click', () => this.callbacks.mineSelectedDeposit());
    this.root.querySelector<HTMLButtonElement>('[data-return-building]')?.addEventListener('click', () => this.callbacks.returnSelectedBuilding());
    this.root.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.startCraft(button.dataset.craft ?? ''));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cancel-craft]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.cancelCraft(Number(button.dataset.cancelCraft ?? 0)));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-remove-hatch]').forEach((button) => {
      button.addEventListener('click', () => {
        if (this.suppressHatchClick) return;
        const edge = button.dataset.edge;
        const slotIndex = Number(button.dataset.slotIndex ?? -1);
        if (isEdgeId(edge)) this.callbacks.removeHatch(edge, slotIndex);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-connection-mode]').forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.connectionMode;
        if (isConnectionMode(mode)) this.callbacks.setConnectionMode(mode);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-select-connector]').forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.connectorMode;
        const item = button.dataset.selectConnector;
        if (item && isConnectionMode(mode)) this.callbacks.selectConnector(item, mode);
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-collect-machine-buffer]')?.addEventListener('click', () => this.callbacks.collectMachineBuffer());
    this.root.querySelectorAll<HTMLInputElement>('[data-hatch-filter]').forEach((input) => {
      input.addEventListener('input', () => this.callbacks.setHatchFilter(input.dataset.hatchFilter ?? '', input.value));
    });
    this.root.querySelector<HTMLInputElement>('[data-recipe-search-input]')?.addEventListener('input', (event) => {
      this.recipeSearch = (event.currentTarget as HTMLInputElement).value;
      this.applyRecipeSearch();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-recipe-category]').forEach((button) => {
      button.addEventListener('click', () => {
        const category = button.dataset.recipeCategory;
        if (isRecipeCategoryFilter(category)) {
          this.recipeCategory = category;
          if (this.lastState) this.update(this.lastState);
        }
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-logistics-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        const tab = button.dataset.logisticsTab;
        if (isLogisticsTab(tab)) {
          this.logisticsTab = tab;
          if (this.lastState) this.update(this.lastState);
        }
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-crank-generator]')?.addEventListener('click', () => this.callbacks.crankManualGenerator());
    this.root.querySelectorAll<HTMLInputElement>('[data-qol-setting]').forEach((input) => {
      input.addEventListener('change', () => {
        const setting = input.dataset.qolSetting;
        if (isQolSetting(setting)) this.callbacks.setQolSetting(setting, input.checked);
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-save-game]')?.addEventListener('click', () => this.callbacks.saveGame());
    this.root.querySelector<HTMLButtonElement>('[data-load-game]')?.addEventListener('click', () => this.callbacks.loadGame());
    this.applyRecipeSearch();

    if (restoreRecipeSearch) {
      const searchInput = this.root.querySelector<HTMLInputElement>('[data-recipe-search-input]');
      searchInput?.focus();
      if (inputSelectionStart !== null && inputSelectionEnd !== null) searchInput?.setSelectionRange(inputSelectionStart, inputSelectionEnd);
    }

    if (restoreHatchFilter) {
      const hatchInput = [...this.root.querySelectorAll<HTMLInputElement>('[data-hatch-filter]')].find((input) => input.dataset.hatchFilter === hatchFilterId);
      hatchInput?.focus();
      if (inputSelectionStart !== null && inputSelectionEnd !== null) hatchInput?.setSelectionRange(inputSelectionStart, inputSelectionEnd);
    }

    this.restoreScrollPositions();
  }

  private captureScrollPositions(): void {
    this.root.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((element) => {
      const key = element.dataset.scrollKey;
      if (!key) return;
      this.scrollPositions.set(key, { top: element.scrollTop, left: element.scrollLeft });
    });
  }

  private restoreScrollPositions(): void {
    this.root.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((element) => {
      const key = element.dataset.scrollKey;
      const position = key ? this.scrollPositions.get(key) : undefined;
      if (!position) return;
      element.scrollTop = position.top;
      element.scrollLeft = position.left;
    });
  }

  private applyRecipeSearch(): void {
    const query = this.recipeSearch.trim().toLowerCase();
    const recipeCards = [...this.root.querySelectorAll<HTMLElement>('[data-recipe-text]')];
    let visibleCount = 0;

    recipeCards.forEach((card) => {
      const matches = query.length === 0 || (card.dataset.recipeText ?? '').includes(query);
      card.hidden = !matches;
      if (matches) visibleCount += 1;
    });

    const emptyNote = this.root.querySelector<HTMLElement>('[data-recipe-empty]');
    if (emptyNote) emptyNote.hidden = visibleCount > 0;
  }

  private updateItemTooltip(event: PointerEvent): void {
    const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-item-tooltip]') : null;
    const text = target?.dataset.itemTooltip;
    if (!text) {
      this.hideItemTooltip();
      return;
    }

    if (!this.itemTooltip) {
      this.itemTooltip = document.createElement('div');
      this.itemTooltip.className = 'item-tooltip-popover';
      document.body.appendChild(this.itemTooltip);
    }

    this.itemTooltip.textContent = text;
    this.itemTooltip.hidden = false;
    this.positionItemTooltip(event.clientX, event.clientY);
  }

  private positionItemTooltip(clientX: number, clientY: number): void {
    if (!this.itemTooltip) return;

    const margin = 12;
    const offset = 14;
    const rect = this.itemTooltip.getBoundingClientRect();
    const left = Math.min(window.innerWidth - rect.width - margin, clientX + offset);
    const top = Math.min(window.innerHeight - rect.height - margin, clientY + offset);
    this.itemTooltip.style.left = `${Math.max(margin, left)}px`;
    this.itemTooltip.style.top = `${Math.max(margin, top)}px`;
  }

  private hideItemTooltip(): void {
    if (this.itemTooltip) this.itemTooltip.hidden = true;
  }

  private beginBuildDrag(source: HTMLElement, machineId: MachineId, event: PointerEvent): void {
    if (event.button !== 0) return;

    event.preventDefault();
    this.removeDragGhost();

    this.dragGhost = source.cloneNode(true) as HTMLElement;
    this.dragGhost.classList.add('drag-ghost');
    this.dragGhost.style.width = `${source.getBoundingClientRect().width}px`;
    document.body.appendChild(this.dragGhost);
    this.moveDragGhost(event.clientX, event.clientY);

    const handleMove = (moveEvent: PointerEvent) => {
      this.moveDragGhost(moveEvent.clientX, moveEvent.clientY);
      this.callbacks.moveBuildDrag(moveEvent.clientX, moveEvent.clientY);
    };
    const handleUp = (upEvent: PointerEvent) => {
      document.removeEventListener('pointermove', handleMove, true);
      document.removeEventListener('pointerup', handleUp, true);
      this.removeDragGhost();
      this.callbacks.finishBuildDrag(upEvent.clientX, upEvent.clientY);
    };

    document.addEventListener('pointermove', handleMove, true);
    document.addEventListener('pointerup', handleUp, true);
    this.callbacks.startBuildDrag(machineId, event.clientX, event.clientY);
  }

  private beginHatchDrag(source: HTMLElement, hatchType: HatchTypeId, event: PointerEvent): void {
    if (event.button !== 0) return;

    event.preventDefault();
    this.removeDragGhost();

    this.dragGhost = source.cloneNode(true) as HTMLElement;
    this.dragGhost.classList.add('drag-ghost');
    this.dragGhost.style.width = `${source.getBoundingClientRect().width}px`;
    document.body.appendChild(this.dragGhost);
    this.moveDragGhost(event.clientX, event.clientY);

    const sourceEdge = source.dataset.hatchSourceEdge;
    const sourceSlotIndex = Number(source.dataset.hatchSourceIndex ?? -1);
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      moved = moved || Math.abs(moveEvent.clientX - event.clientX) + Math.abs(moveEvent.clientY - event.clientY) > 6;
      this.moveDragGhost(moveEvent.clientX, moveEvent.clientY);
      if (moved) this.previewHatchDropTarget(moveEvent.clientX, moveEvent.clientY, hatchType);
    };
    const handleUp = (upEvent: PointerEvent) => {
      document.removeEventListener('pointermove', handleMove, true);
      document.removeEventListener('pointerup', handleUp, true);
      this.removeDragGhost();
      this.callbacks.previewHatch(null, null, null);

      if (!moved) return;
      if (isEdgeId(sourceEdge)) {
        this.suppressHatchClick = true;
        window.setTimeout(() => { this.suppressHatchClick = false; }, 0);
      }

      const dropTarget = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
      const slot = dropTarget instanceof HTMLElement ? dropTarget.closest<HTMLElement>('[data-hatch-drop-edge]') : null;
      const edge = slot?.dataset.hatchDropEdge;
      const slotIndex = Number(slot?.dataset.hatchDropIndex ?? -1);
      if (!isEdgeId(edge)) {
        this.callbacks.dropHatchAt(upEvent.clientX, upEvent.clientY, hatchType, isEdgeId(sourceEdge) ? sourceEdge : undefined, Number.isInteger(sourceSlotIndex) ? sourceSlotIndex : undefined);
        return;
      }

      if (isEdgeId(sourceEdge) && Number.isInteger(sourceSlotIndex)) {
        this.callbacks.moveHatch(sourceEdge, sourceSlotIndex, edge, slotIndex);
        return;
      }

      this.callbacks.installHatch(edge, slotIndex, hatchType);
    };

    document.addEventListener('pointermove', handleMove, true);
    document.addEventListener('pointerup', handleUp, true);
  }

  private previewHatchDropTarget(clientX: number, clientY: number, hatchType: HatchTypeId): void {
    const dropTarget = document.elementFromPoint(clientX, clientY);
    const slot = dropTarget instanceof HTMLElement ? dropTarget.closest<HTMLElement>('[data-hatch-drop-edge]') : null;
    const edge = slot?.dataset.hatchDropEdge;
    const slotIndex = Number(slot?.dataset.hatchDropIndex ?? -1);
    if (isEdgeId(edge) && Number.isInteger(slotIndex)) {
      this.callbacks.previewHatch(edge, slotIndex, hatchType);
      return;
    }

    if (!this.callbacks.previewHatchAt(clientX, clientY, hatchType)) this.callbacks.previewHatch(null, null, null);
  }

  private moveDragGhost(clientX: number, clientY: number): void {
    if (!this.dragGhost) return;
    this.dragGhost.style.transform = `translate(${clientX + 14}px, ${clientY + 14}px)`;
  }

  private removeDragGhost(): void {
    this.dragGhost?.remove();
    this.dragGhost = undefined;
  }

  private renderTopbar(state: HudState): string {
    const selectedPowerGrid = state.selectedPowerGridId ? state.powerGrids.find((grid) => grid.id === state.selectedPowerGridId) : undefined;
    const shownPowerGrid = selectedPowerGrid ?? (state.powerGrids.length === 1 ? state.powerGrids[0] : undefined);
    const powerPercent = shownPowerGrid ? Math.round((shownPowerGrid.stored / Math.max(1, shownPowerGrid.capacity)) * 100) : 0;
    const powerText = shownPowerGrid
      ? `${Math.round(shownPowerGrid.stored)} / ${shownPowerGrid.capacity} EU (${shownPowerGrid.label})`
      : state.powerGrids.length > 1 ? `${state.powerGrids.length} separate grids` : 'no EU hatch buffers';
    const storageText = formatStorageSlots(state);
    const build = state.connectionMode !== 'none'
      ? `${connectionModeLabel(state.connectionMode)} overlay${state.selectedConnectorItem ? `: ${state.selectedConnectorItem}` : ''}`
      : state.buildMachineId ? `Placing ${MACHINES[state.buildMachineId].name}` : 'Drag buildings from Build';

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
          <button class="tab ${this.activePage === 'logistics' ? 'active' : ''}" data-page="logistics" type="button">Logistics</button>
          <button class="tab ${this.activePage === 'quests' ? 'active' : ''}" data-page="quests" type="button">Quests</button>
          <button class="tab ${this.activePage === 'settings' ? 'active' : ''}" data-page="settings" type="button">Game Settings</button>
          <button class="tab" type="button" disabled>Mesh</button>
        </nav>
        <div class="overlay-switch" aria-label="World overlay modes">
          <button class="overlay-mode ${state.connectionMode === 'none' ? 'active' : ''}" data-connection-mode="none" type="button">Build</button>
          <button class="overlay-mode energy ${state.connectionMode === 'energy' ? 'active' : ''}" data-connection-mode="energy" type="button">Energy</button>
          <button class="overlay-mode item-logistics ${state.connectionMode === 'item_logistics' ? 'active' : ''}" data-connection-mode="item_logistics" type="button">Items</button>
          <button class="overlay-mode fluid-logistics ${state.connectionMode === 'fluid_logistics' ? 'active' : ''}" data-connection-mode="fluid_logistics" type="button">Fluids</button>
        </div>
        <div class="topbar-spacer"></div>
        <div class="resource-strip">
          <span class="resource"><i class="resource-dot power"></i>Local Power <b>${escapeHtml(powerText)}</b><em style="--value:${powerPercent}%"></em></span>
          <span class="resource"><i class="resource-dot storage"></i>Storage <b>${escapeHtml(storageText)}</b></span>
          <span class="resource"><i class="resource-dot mesh"></i>Machines <b>${state.placementsCount} placed</b></span>
        </div>
        <span class="player-readout">${escapeHtml(state.playerName)}</span>
        <span class="build-readout"><b>${escapeHtml(build)}</b></span>
        <button class="hud-button" data-save-game type="button">Save</button>
        <button class="hud-button" data-load-game type="button">Load</button>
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
          <small>${buildItem ? `${count} stored | drag to place` : 'locked'}</small>
        </button>
      `;
    }).join('');

    return `
      <aside class="hud-panel build-panel">
        <div class="panel-title"><span>Build</span><em>${state.placementsCount} placed</em></div>
        <div class="machine-grid" data-scroll-key="world-machines">${machineCards || '<p class="empty-note">No stored buildings. Craft machines on the Manual Crafting page.</p>'}</div>
        ${this.renderConnectionTools(state)}
        ${this.renderHatchInventory(state)}
        <div class="panel-title compact"><span>Inventory</span><em>${state.inventory.length} stacks</em></div>
        <div class="inventory-grid" data-scroll-key="world-inventory">${this.renderInventory(state, 12, false)}</div>
      </aside>
    `;
  }

  private renderConnectionTools(state: HudState): string {
    const inventory = new Map(state.inventory);
    const cableCount = inventory.get(LV_CABLE_ITEM) ?? 0;
    const pipeItems = state.inventory.filter(([item, amount]) => amount > 0 && MATERIAL_BY_NAME[item]?.pipe);
    const source = state.connectionSourceKey ? `last target ${state.connectionSourceKey}` : 'direct links';
    const cableCard = `<button class="connector-card ${state.selectedConnectorItem === LV_CABLE_ITEM ? 'active' : ''}" data-select-connector="${escapeHtml(LV_CABLE_ITEM)}" data-connector-mode="energy" type="button" ${cableCount <= 0 ? 'disabled' : ''}><b>LV Cable</b><em>${cableCount} stored</em></button>`;
    const renderPipeCards = (medium: 'item' | 'fluid') => pipeItems.filter(([item]) => MATERIAL_BY_NAME[item]?.pipe?.medium === medium).map(([item, amount]) => {
      const pipe = MATERIAL_BY_NAME[item]?.pipe;
      const mode = medium === 'fluid' ? 'fluid_logistics' : 'item_logistics';
      return `<button class="connector-card ${medium} ${state.selectedConnectorItem === item ? 'active' : ''}" data-select-connector="${escapeHtml(item)}" data-connector-mode="${mode}" type="button"><b>${escapeHtml(pipe?.medium === 'fluid' ? 'Fluid Pipe' : 'Item Pipe')}</b><em>${amount} ${escapeHtml(item)}</em></button>`;
    }).join('');
    const itemPipeCards = renderPipeCards('item');
    const fluidPipeCards = renderPipeCards('fluid');

    return `
      <div class="connection-tools">
        <div class="panel-title compact"><span>Connections</span><em>${escapeHtml(source)}</em></div>
        <p class="connection-help">Pick a cable, item pipe, or fluid pipe, then drag directly between compatible hatch endpoints.</p>
        <div class="connector-grid">${cableCard}${itemPipeCards || '<span class="connector-empty">Craft item pipes for item links.</span>'}${fluidPipeCards || '<span class="connector-empty">Craft fluid pipes for fluid links.</span>'}</div>
      </div>
    `;
  }

  private renderStoragePanel(state: HudState): string {
    return `
      <aside class="hud-panel storage-panel">
        <div class="panel-title"><span>Storage</span><em>${escapeHtml(formatStorageSlots(state))}</em></div>
        <div class="inventory-grid expanded" data-scroll-key="storage-inventory">${this.renderInventory(state, state.inventory.length, true)}</div>
      </aside>
    `;
  }

  private renderMainPanel(state: HudState): string {
    if (this.activePage === 'world') return this.renderInspector(state);
    if (this.activePage === 'logistics') return this.renderLogisticsPage(state);
    if (this.activePage === 'quests') return this.renderQuestsPage(state);
    if (this.activePage === 'settings') return this.renderSettingsPage(state);
    return this.renderCraftingPage(state);
  }

  private renderHatchInventory(state: HudState): string {
    const entries = state.inventory.filter(([item, amount]) => amount > 0 && HATCH_TYPE_BY_ITEM[item]);
    if (entries.length === 0) return '';

    return `
      <div class="panel-title compact"><span>Hatches</span><em>Drag to sockets</em></div>
      <div class="inventory-grid hatch-inventory" data-scroll-key="hatch-inventory">${this.renderInventoryEntries(entries, state.reservedInventory)}</div>
    `;
  }

  private renderCraftingPage(state: HudState): string {
    return `
      <main class="page-panel crafting-page">
        <div class="page-title">
          <div>
            <h2>Manual Crafting</h2>
            <p>Tier 0 recipes craft slowly by hand and output into active controller storage. Installed hatches hold machine items, fluids, and EU.</p>
          </div>
          <span>${state.manualCraftQueue.length} queued</span>
        </div>
        ${this.renderManualCrafting(state)}
      </main>
    `;
  }

  private renderLogisticsPage(state: HudState): string {
    const summary = state.logisticsSummary;
    const itemPipeTypes = summary.pipeNetworks.filter((pipe) => pipe.medium === 'item').length;
    const fluidPipeTypes = summary.pipeNetworks.filter((pipe) => pipe.medium === 'fluid').length;
    const renderPipeRows = (medium: 'item' | 'fluid') => summary.pipeNetworks.filter((pipe) => pipe.medium === medium).map((pipe) => {
      return `
        <div class="network-row ${pipe.medium}">
          <b>${escapeHtml(pipe.item)}</b>
          <span>${pipe.segments} direct link${pipe.segments === 1 ? '' : 's'}</span>
          <em>${pipe.networks} network${pipe.networks === 1 ? '' : 's'} | ${pipe.rate} ${escapeHtml(pipe.unit)}</em>
        </div>
      `;
    }).join('');
    const itemPipeRows = renderPipeRows('item');
    const fluidPipeRows = renderPipeRows('fluid');
    const powerGridRows = state.powerGrids.map((grid) => {
      const percent = Math.round((grid.stored / Math.max(1, grid.capacity)) * 100);
      return `
        <article class="network-detail-card energy">
          <div><b>${escapeHtml(grid.label)}</b><em>${grid.endpointCount} endpoint${grid.endpointCount === 1 ? '' : 's'} | ${grid.cableSegments} link${grid.cableSegments === 1 ? '' : 's'}</em></div>
          <span>${Math.round(grid.stored)} / ${grid.capacity} EU (${percent}%)</span>
          <p>${grid.endpoints.map((endpoint) => escapeHtml(endpoint)).join(' -> ')}</p>
        </article>
      `;
    }).join('');
    const renderPipeDetailRows = (medium: 'item' | 'fluid') => summary.pipeNetworkDetails.filter((network) => network.medium === medium).map((network) => {
      const networkIndex = network.id.split(':').pop() ?? '1';
      return `
        <article class="network-detail-card ${network.medium}">
          <div><b>${escapeHtml(network.item)} #${escapeHtml(networkIndex)}</b><em>${network.endpointCount} endpoint${network.endpointCount === 1 ? '' : 's'} | ${network.segments} link${network.segments === 1 ? '' : 's'}</em></div>
          <span>${escapeHtml(network.medium)} network | ${network.rate} ${escapeHtml(network.unit)}</span>
          <p>${network.endpoints.map((endpoint) => escapeHtml(endpoint)).join(' -> ')}</p>
        </article>
      `;
    }).join('');
    const itemPipeDetailRows = renderPipeDetailRows('item');
    const fluidPipeDetailRows = renderPipeDetailRows('fluid');
    const logisticsTabs: [LogisticsTab, string, string][] = [
      ['energy', 'Energy', `${summary.energyNetworks} grid${summary.energyNetworks === 1 ? '' : 's'}`],
      ['items', 'Items', `${summary.itemPipeSegments} link${summary.itemPipeSegments === 1 ? '' : 's'}`],
      ['fluids', 'Fluids', `${summary.fluidPipeSegments} link${summary.fluidPipeSegments === 1 ? '' : 's'}`],
    ];
    const tabButtons = logisticsTabs.map(([tab, label, meta]) => `
      <button class="logistics-type-tab ${this.logisticsTab === tab ? 'active' : ''}" data-logistics-tab="${tab}" type="button">
        <b>${label}</b><span>${escapeHtml(meta)}</span>
      </button>
    `).join('');
    const simulationScope = `
      <section class="logistics-section simulation-scope">
        <div class="panel-title"><span>Simulation Scope</span><em>global tick</em></div>
        <p class="logistics-help">${state.placementsCount} placed machine${state.placementsCount === 1 ? '' : 's'} are simulated every tick, even when outside the current camera render window.</p>
      </section>
    `;
    const itemPipeNetworkCount = summary.pipeNetworkDetails.filter((network) => network.medium === 'item').length;
    const fluidPipeNetworkCount = summary.pipeNetworkDetails.filter((network) => network.medium === 'fluid').length;
    const tabContent = this.logisticsTab === 'energy'
      ? `
        <section class="logistics-section network-detail-list energy">
          <div class="panel-title"><span>Energy Grid Detail</span><em>${state.powerGrids.length} grid${state.powerGrids.length === 1 ? '' : 's'}</em></div>
          <div class="network-section-scroll" data-scroll-key="logistics-energy-detail">${powerGridRows || '<p class="empty-note">No energy grids yet. Add energy hatches and direct LV cable links.</p>'}</div>
        </section>
        ${simulationScope}
      `
      : this.logisticsTab === 'items'
        ? `
          <section class="logistics-section network-list item">
            <div class="panel-title"><span>Item Pipe Networks</span><em>${summary.itemPipeSegments} links</em></div>
            <div class="network-section-scroll" data-scroll-key="logistics-item-types">${itemPipeRows || '<p class="empty-note">No item pipe networks placed yet. Use the Items overlay to drag between item hatches.</p>'}</div>
          </section>
          <section class="logistics-section network-detail-list pipes">
            <div class="panel-title"><span>Item Pipe Detail</span><em>${itemPipeNetworkCount} network${itemPipeNetworkCount === 1 ? '' : 's'}</em></div>
            <div class="network-section-scroll" data-scroll-key="logistics-item-detail">${itemPipeDetailRows || '<p class="empty-note">No item pipe network components yet.</p>'}</div>
          </section>
        `
        : `
          <section class="logistics-section network-list fluid">
            <div class="panel-title"><span>Fluid Pipe Networks</span><em>${summary.fluidPipeSegments} links</em></div>
            <div class="network-section-scroll" data-scroll-key="logistics-fluid-types">${fluidPipeRows || '<p class="empty-note">No fluid pipe networks placed yet. Use the Fluids overlay to drag between fluid hatches.</p>'}</div>
          </section>
          <section class="logistics-section network-detail-list pipes">
            <div class="panel-title"><span>Fluid Pipe Detail</span><em>${fluidPipeNetworkCount} network${fluidPipeNetworkCount === 1 ? '' : 's'}</em></div>
            <div class="network-section-scroll" data-scroll-key="logistics-fluid-detail">${fluidPipeDetailRows || '<p class="empty-note">No fluid pipe network components yet.</p>'}</div>
          </section>
        `;

    return `
      <main class="page-panel logistics-page">
        <div class="page-title">
          <div>
            <h2>Logistics</h2>
            <p>Connections are virtual direct links between hatch endpoints. Cables and pipes define grid membership without occupying world tiles.</p>
          </div>
          <span>${summary.energySegments + summary.pipeSegments} direct links</span>
        </div>
        <section class="logistics-dashboard">
          <div class="logistics-stat-grid">
            <article class="logistics-stat-card energy"><span>Energy Cable</span><b>${summary.energySegments}</b><em>${summary.energyNetworks} network${summary.energyNetworks === 1 ? '' : 's'}</em></article>
            <article class="logistics-stat-card item"><span>Item Pipe</span><b>${summary.itemPipeSegments}</b><em>${itemPipeTypes} item pipe type${itemPipeTypes === 1 ? '' : 's'}</em></article>
            <article class="logistics-stat-card fluid"><span>Fluid Pipe</span><b>${summary.fluidPipeSegments}</b><em>${fluidPipeTypes} fluid pipe type${fluidPipeTypes === 1 ? '' : 's'}</em></article>
            <article class="logistics-stat-card blocked"><span>Linked Endpoints</span><b>${summary.linkedEndpoints}</b><em>${summary.machineConnectorTiles} machine${summary.machineConnectorTiles === 1 ? '' : 's'} | 0 blocked tiles</em></article>
          </div>
          <section class="logistics-section connector-inventory">
            <div class="panel-title"><span>Connector Inventory</span><em>select tools</em></div>
            ${this.renderConnectionTools(state)}
            <p class="logistics-help">Select a connector here, switch to the World tab, then drag directly between matching hatch endpoints. Drag the same pair again to remove that direct link. Hotkeys: 1 Build, 2 Energy, 3 Items, 4 Fluids.</p>
          </section>
          <div class="logistics-type-tabs">${tabButtons}</div>
          <div class="logistics-tab-panel">${tabContent}</div>
        </section>
      </main>
    `;
  }

  private renderQuestsPage(state: HudState): string {
    const completedCount = state.quests.filter((quest) => quest.completed).length;
    const questCards = state.quests.map((quest, index) => {
      const status = quest.completed ? 'complete' : quest.active ? quest.ready ? 'ready' : 'active' : 'locked';
      const statusText = quest.completed ? 'Complete' : quest.active ? quest.ready ? 'Ready' : 'Active' : 'Locked';
      const rewards = Object.entries(quest.rewards)
        .map(([item, amount]) => `<span>${amount} ${escapeHtml(item)}</span>`)
        .join('');
      return `
        <article class="quest-card ${status}">
          <div class="quest-step">${index + 1}</div>
          <div class="quest-copy">
            <div class="quest-heading"><h3>${escapeHtml(quest.title)}</h3><span>${statusText}</span></div>
            <p>${escapeHtml(quest.summary)}</p>
            <em>${escapeHtml(quest.objective)}</em>
            <div class="quest-rewards"><b>Reward</b>${rewards}</div>
          </div>
        </article>
      `;
    }).join('');

    return `
      <main class="page-panel quests-page">
        <div class="page-title">
          <div>
            <h2>Quests</h2>
            <p>Follow these steps to bootstrap storage, mining, logistics, rubber, and your first circuit.</p>
          </div>
          <span>${completedCount}/${state.quests.length} complete</span>
        </div>
        <section class="quest-list" data-scroll-key="quest-list">${questCards}</section>
      </main>
    `;
  }

  private renderSettingsPage(state: HudState): string {
    const autoChecked = state.qolSettings.autoInstallHatches ? 'checked' : '';

    return `
      <main class="page-panel settings-page">
        <div class="page-title">
          <div>
            <h2>Game Settings</h2>
            <p>Adjust helpers that affect setup clicks. These settings never create free resources.</p>
          </div>
          <span>${state.qolSettings.autoInstallHatches ? 'helpers on' : 'manual setup'}</span>
        </div>
        <section class="settings-dashboard">
          <article class="qol-setting-card primary">
            <label class="qol-toggle">
              <input data-qol-setting="autoInstallHatches" type="checkbox" ${autoChecked} />
              <span><b>Auto-install sensible hatches on placement</b><em>Consumes hatch items from controller storage</em></span>
            </label>
            <p>When enabled, newly placed machines consume matching stored hatch items for their common input/output roles.</p>
          </article>
        </section>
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
      const mineButton = deposit.kind === 'fluid'
        ? '<button class="hud-action" type="button" disabled>Requires Pump</button>'
        : `<button class="hud-action" data-mine-deposit type="button">Mine 1 ${escapeHtml(deposit.item)}</button>`;
      return `
        <aside class="hud-panel inspector-panel">
          <div class="panel-title"><span>${escapeHtml(deposit.name)}</span><em>${escapeHtml(state.selectedKey ?? '')}</em></div>
          <div class="hero-row">
            <span class="deposit-chip ${deposit.kind}"></span>
            <div><strong>${escapeHtml(deposit.kind)}</strong><p>Richness ${state.selectedDeposit.richness}/3 on ${terrain ? escapeHtml(terrain.name) : 'unknown'} terrain.</p></div>
          </div>
          <p class="muted">${deposit.kind === 'fluid' ? 'Build a pump on this deposit to extract fluid.' : 'Manual mining is explicit so selection never consumes the tile.'}</p>
          ${mineButton}
        </aside>
      `;
    }

    const terrain = state.selectedTile ? TERRAINS[state.selectedTile.terrain] : undefined;
    return `
      <aside class="hud-panel inspector-panel">
        <div class="panel-title"><span>Selection</span><em>${escapeHtml(state.selectedKey ?? 'none')}</em></div>
        <p class="muted">${terrain ? `Empty ${escapeHtml(terrain.name)} tile. Drag a stored building here to place it.` : 'Click a tile or machine to inspect it.'}</p>
      </aside>
    `;
  }

  private renderMachineInspector(state: HudState): string {
    const machine = state.selectedMachine;
    if (!machine) return '';

    const slots = state.slots;
    const machineState = state.selectedMachineState;
    const hatchCount = slots ? EDGES.reduce((total, edge) => total + slots[edge.id].filter((slot) => slot !== 'empty').length, 0) : 0;
    const fixedHatches = hasFixedHatches(machine.id);
    const buildItem = BUILD_ITEM_BY_MACHINE_ID[machine.id];
    const workSeconds = machineState?.workSeconds ?? 0;
    const hasCollectableOutput = (machineState?.hatches.some((hatch) => hatch.typeId === 'item_out' && hatch.stored > 0) ?? false)
      || (machine.id === 'storage' && (machineState?.internalContents.some(([content, amount]) => content !== 'EU' && amount > 0) ?? false));

    return `
      <aside class="hud-panel inspector-panel">
        <div class="panel-title"><span>${escapeHtml(machine.name)}</span><em>${escapeHtml(state.selectedKey ?? '')}</em></div>
        <div class="hero-row">
          <span class="machine-glyph large ${machine.family}"></span>
          <div>
            <strong>${escapeHtml(machine.family)}</strong>
            <p>${escapeHtml(machine.description)}</p>
          </div>
        </div>
        <div class="metric-row"><span>Power</span><b>${renderPowerText(machine.power)}</b></div>
        ${machineState ? this.renderLocalMachineState(machineState) : ''}
        ${machine.id === 'manual_generator' ? `<button class="hud-action" data-crank-generator type="button" ${workSeconds >= 60 ? 'disabled' : ''}>Crank generator (${workSeconds}s / 60s buffered)</button>` : ''}
        ${hasCollectableOutput ? '<button class="hud-action secondary" data-collect-machine-buffer type="button">Collect item output hatches</button>' : ''}
        ${buildItem ? `<button class="hud-action secondary" data-return-building type="button">Return ${escapeHtml(buildItem)} to storage</button>` : ''}
        <div class="metric-row"><span>${fixedHatches ? 'Fixed Hatches' : 'Hatches'}</span><b>${fixedHatches ? `${hatchCount} built-in` : `${hatchCount} / 18 installed`}</b></div>
        <div class="slot-list">${this.renderSlots(slots, !fixedHatches)}</div>
        ${fixedHatches ? '' : this.renderHatchHelp(state)}
      </aside>
    `;
  }

  private renderLocalMachineState(machineState: MachineStateSnapshot): string {
    const energyText = machineState.energyCapacity > 0 ? `${Math.round(machineState.energyStored)} / ${machineState.energyCapacity} EU` : 'No EU hatch buffer';
    const internalText = machineState.internalCapacity > 0 ? `${Math.round(machineState.internalStored)} / ${machineState.internalCapacity}` : '';
    const internalRows = machineState.internalContents.map(([content, amount]) => `<div class="hatch-buffer-row internal"><b>${escapeHtml(content)}</b><em>${Math.round(amount)}</em></div>`).join('');
    const hatchRows = machineState.hatches.map((hatch) => {
      const label = `${hatch.edgeId}${hatch.slotIndex + 1} ${HATCH_TYPES[hatch.typeId].short}`;
      const storedText = hatchStorageText(hatch);
      const filter = isFilterableHatch(hatch.typeId)
        ? `<label class="hatch-filter"><span>Filter</span><input data-hatch-filter="${escapeHtml(hatch.id)}" value="${escapeHtml(hatch.filter)}" placeholder="Any ${hatch.typeId.startsWith('fluid') ? 'fluid' : 'item'}" /></label>`
        : '';
      return `<div class="hatch-buffer-row"><b>${escapeHtml(label)}</b><em>${escapeHtml(storedText)}</em>${filter}</div>`;
    }).join('');

    return `
      <div class="metric-row"><span>Hatch EU</span><b>${escapeHtml(energyText)}</b></div>
      ${machineState.internalCapacity > 0 ? `<div class="metric-row"><span>Internal Buffer</span><b>${escapeHtml(internalText)}</b></div>${internalRows ? `<div class="hatch-buffer-list">${internalRows}</div>` : ''}` : ''}
      ${hatchRows ? `<div class="hatch-buffer-list">${hatchRows}</div>` : '<p class="machine-status">No installed storage hatches.</p>'}
      ${machineState.activeRecipe ? this.renderMachineRecipe(machineState.activeRecipe) : ''}
      <p class="machine-status ${machineState.active ? 'active' : ''}">${escapeHtml(machineState.status)}</p>
    `;
  }

  private renderMachineRecipe(recipe: MachineStateSnapshot['activeRecipe']): string {
    if (!recipe) return '';
    const renderRows = (items: [string, string][]) => items.map(([item, amount]) => `<span>${escapeHtml(amount)} ${escapeHtml(item)}</span>`).join('');
    return `
      <section class="machine-recipe-card ${recipe.outputs.some(([item]) => item === 'EU') ? 'power' : ''}">
        <div class="panel-title compact"><span>${escapeHtml(recipe.name)}</span><em>${escapeHtml(recipe.interval)}</em></div>
        <div class="machine-recipe-flow">
          <div><b>Consumes</b>${recipe.inputs.length > 0 ? renderRows(recipe.inputs) : '<span>Nothing</span>'}</div>
          <div><b>Produces</b>${recipe.outputs.length > 0 ? renderRows(recipe.outputs) : '<span>Nothing</span>'}</div>
        </div>
        <p>${escapeHtml(recipe.note)}</p>
      </section>
    `;
  }

  private renderHatchHelp(state: HudState): string {
    if (!state.selectedMachine) return '';

    const compatible = compatibleHatchesForMachine(state.selectedMachine.id).map((hatchType) => HATCH_TYPES[hatchType].short).join(', ');
    return `
      <div class="install-panel">
        <div class="panel-title compact"><span>Hatch Editing</span><em>Drag/drop</em></div>
        <p class="hatch-edit-help">Drag a hatch item from the left inventory onto a socket. Drag installed hatches between sockets, or click one to remove it after its buffer is empty.</p>
        <p class="hatch-edit-help muted-compatible">Compatible: ${escapeHtml(compatible || 'none')}</p>
      </div>
    `;
  }

  private renderInventory(state: HudState, limit = 12, includeSeparatedItems = false): string {
    const visibleItems = includeSeparatedItems ? state.inventory : state.inventory.filter(([item]) => !isSeparatedInventoryItem(item));
    const entries = visibleItems.slice(0, limit);
    if (entries.length === 0) return '<p class="empty-note">Storage is empty.</p>';
    return this.renderInventoryEntries(entries, state.reservedInventory);
  }

  private renderInventoryEntries(entries: [string, number][], reservedEntries: [string, number][]): string {
    const reserved = new Map(reservedEntries);

    return entries.map(([item, amount]) => {
      const reservedAmount = reserved.get(item) ?? 0;
      const tooltip = itemTooltipText(item, amount, reservedAmount);
      const hatchType = HATCH_TYPE_BY_ITEM[item];
      const dragAttrs = hatchType ? ` data-hatch-drag="${hatchType}"` : '';
      return `<div class="inventory-item ${hatchType ? 'draggable-hatch' : ''}"${dragAttrs} data-item-tooltip="${escapeHtml(tooltip)}" title="${escapeHtml(tooltip)}">${renderItemIcon(item)}<b>${amount}</b><em>${escapeHtml(item)}</em></div>`;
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
          <div class="craft-queue-current ${activeJob.waiting ? 'waiting' : ''}" style="--progress:${activeProgress}%">
            <span>${activeJob.waiting ? 'Waiting For Inputs' : 'Now Crafting'}</span>
            <b>${escapeHtml(activeJob.name)}</b>
            <em>${activeJob.remainingSeconds}s / ${activeJob.totalSeconds}s</em>
            <button class="queue-cancel" data-cancel-craft="${activeJob.id}" type="button">Cancel</button>
          </div>
          <div class="craft-waiting-strip" aria-label="Waiting crafts">
            ${waitingJobs.length > 0 ? waitingJobs.map((job, index) => {
              return `
                <button class="queue-chip" data-cancel-craft="${job.id}" type="button" title="Cancel ${escapeHtml(job.name)}">
                  <b>${index + 2}</b>
                  ${escapeHtml(job.name)}
                  <em>${job.totalSeconds}s · cancel</em>
                </button>
              `;
            }).join('') : '<span class="queue-chip empty">No waiting jobs</span>'}
          </div>
        </section>
      `;
    }

    const categoryFilters: (ManualRecipeDef['category'] | 'All')[] = ['All', 'Material', 'Component', 'Machine', 'Logistics', 'Objective'];
    const filterBar = `
      <section class="recipe-filter-panel" aria-label="Manual recipe filters">
        <label class="recipe-search">
          <span>Search</span>
          <input data-recipe-search-input type="search" value="${escapeHtml(this.recipeSearch)}" placeholder="Filter recipes or ingredients" autocomplete="off" />
        </label>
        <div class="recipe-category-tabs" role="group" aria-label="Recipe type">
          ${categoryFilters.map((category) => {
            return `<button class="recipe-category ${this.recipeCategory === category ? 'active' : ''}" data-recipe-category="${category}" type="button">${escapeHtml(category)}</button>`;
          }).join('')}
        </div>
      </section>
    `;

    const recipes = state.manualRecipes
      .filter((recipe) => this.recipeCategory === 'All' || recipe.category === this.recipeCategory)
      .map((recipe) => ({ recipe, plan: state.manualCraftPlans[recipe.id] ?? directCraftPlan(recipe, inventory) }))
      .sort((a, b) => {
        if (a.plan.craftable !== b.plan.craftable) return a.plan.craftable ? -1 : 1;
        if (a.plan.direct !== b.plan.direct) return a.plan.direct ? -1 : 1;
        if (a.recipe.category !== b.recipe.category) return categoryOrder(a.recipe.category) - categoryOrder(b.recipe.category);
        return a.recipe.name.localeCompare(b.recipe.name);
      })
      .map(({ recipe, plan }) => {
      const inputs = renderRecipeItems(recipe.inputs);
      const outputs = renderRecipeItems(recipe.outputs);
      const action = plan.craftable ? (plan.direct ? 'Queue' : `Queue ${plan.jobCount} steps`) : 'Missing';
      const status = plan.craftable
        ? plan.direct ? 'Ready now' : `${plan.jobCount - 1} prerequisites will be queued`
        : formatMissing(plan.missing);
      const recipeText = recipeSearchText(recipe);
      return `
        <button class="craft-card ${plan.craftable ? 'craftable' : 'locked'}" data-recipe-text="${escapeHtml(recipeText)}" ${plan.craftable ? `data-craft="${recipe.id}"` : 'disabled'} type="button">
          <div class="craft-card-heading">
            <strong>${escapeHtml(recipe.name)}</strong>
            <span class="craft-action">${escapeHtml(action)}</span>
          </div>
          <div class="recipe-line"><b>Out</b><div class="recipe-items">${outputs}</div></div>
          <div class="recipe-line"><b>In</b><div class="recipe-items">${inputs}</div></div>
          <em class="craft-meta">${escapeHtml(recipe.category)} · ${recipe.seconds}s · ${escapeHtml(status)}</em>
        </button>
      `;
    }).join('');

    return `<div class="manual-crafting">${filterBar}${queue}<div class="craft-grid">${recipes}<p class="empty-note recipe-empty" data-recipe-empty>No recipes match the current filters.</p></div></div>`;
  }

  private renderSlots(slots: SlotGrid | undefined, editable: boolean): string {
    if (!slots) return '<p class="muted">No hatch data.</p>';

    return EDGES.map((edge) => {
      const chips = slots[edge.id].map((slot, slotIndex) => {
        const hatch = HATCH_TYPES[slot];
        const content = renderHatchSlotContent(slot);
        if (!editable) return `<span class="slot-chip ${slot === 'empty' ? 'empty' : ''}" style="--chip:${toCssColor(hatch.color)}">${content}</span>`;
        if (slot === 'empty') {
          return `<button class="slot-chip empty drop-target" data-hatch-drop-edge="${edge.id}" data-hatch-drop-index="${slotIndex}" style="--chip:${toCssColor(hatch.color)}" type="button" title="Drop a hatch here">+</button>`;
        }
        return `<button class="slot-chip removable" data-hatch-drag="${slot}" data-hatch-source-edge="${edge.id}" data-hatch-source-index="${slotIndex}" data-hatch-drop-edge="${edge.id}" data-hatch-drop-index="${slotIndex}" data-remove-hatch="${edge.id}:${slotIndex}" data-edge="${edge.id}" data-slot-index="${slotIndex}" style="--chip:${toCssColor(hatch.color)}" type="button" title="Drag or remove ${escapeHtml(hatch.name)}">${content}<span class="remove-mark">×</span></button>`;
      }).join('');

      return `<div class="slot-row"><b>${edge.id}</b>${chips}</div>`;
    }).join('');
  }

  private renderStatusbar(state: HudState): string {
    return `
      <footer class="hud-status">
        <span>objective <b>${state.objectiveComplete ? 'low circuit complete' : 'craft low-level circuit'}</b></span>
        <span>storage <b>${escapeHtml(formatStorageSlots(state))}</b></span>
        <span>${escapeHtml(state.message)}</span>
      </footer>
    `;
  }
}

function formatStorageSlots(state: HudState): string {
  return state.storageOnline ? `${state.storageSlotsUsed}/${state.storageSlotsCapacity} slots` : 'controller offline';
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

function renderItemIcon(item: string): string {
  const material = MATERIAL_BY_NAME[item];
  if (material) return renderMaterialIcon(material);

  return `<span class="item-icon fallback">${escapeHtml(shortItem(item))}</span>`;
}

function itemTooltipText(item: string, amount: number, reservedAmount: number): string {
  const material = MATERIAL_BY_NAME[item];
  const lines = [item, `${amount} available${reservedAmount > 0 ? `, ${reservedAmount} reserved` : ''}`];

  if (!material) return lines.join('\n');

  lines.push(`${formatItemType(material.type)} · Tier ${material.tier}`);
  if (material.tags && material.tags.length > 0) lines.push(`Tags: ${material.tags.join(', ')}`);

  if (material.pipe) {
    const pipeKind = material.pipe.medium === 'item' ? 'Item pipe' : 'Fluid pipe';
    lines.push(`${pipeKind}: ${material.pipe.rate} ${material.pipe.unit}`);
    lines.push(`Connects only to ${material.base ?? material.id} ${material.pipe.medium} pipes.`);
  }

  if (material.type === 'cable') {
    lines.push(`LV cable: 32 EU/t (${32 * ENERGY_TICKS_PER_SECOND} EU/s).`);
  }

  if (material.type === 'hatch') {
    lines.push('Crafted machine-edge hatch. Drag it onto a selected machine socket.');
    if (item.includes('Energy')) lines.push(`LV energy hatch: 32 EU/t (${32 * ENERGY_TICKS_PER_SECOND} EU/s).`);
  }

  return lines.join('\n');
}

function renderMaterialIcon(material: MaterialDef): string {
  const color = materialColor(material);
  const shade = shadeColor(color, -30);

  if (material.type === 'ore') {
    return `<svg class="item-icon material ore" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 20 10 12 17 8 24 11 27 19 21 26 12 25Z" fill="#756b61"/><path d="M10 19c4-4 7 1 11-5" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/><path d="M10 12 17 8 24 11" fill="none" stroke="#fff" stroke-width="1.8" opacity="0.25"/><circle cx="20" cy="17" r="2.2" fill="${color}"/><circle cx="13" cy="21" r="1.7" fill="${shade}"/></svg>`;
  }

  if (material.type === 'dust') {
    return `<svg class="item-icon material dust" viewBox="0 0 32 32" aria-hidden="true"><circle cx="12" cy="19" r="6" fill="${color}"/><circle cx="20" cy="15" r="5" fill="${shade}"/><circle cx="21" cy="23" r="3" fill="${color}" opacity="0.8"/></svg>`;
  }

  if (material.type === 'ingot') {
    return `<svg class="item-icon material ingot" viewBox="0 0 32 32" aria-hidden="true"><path d="M8 12h16l3 9H5l3-9Z" fill="${color}"/><path d="M8 12h16l-3 5H6l2-5Z" fill="#fff" opacity="0.28"/><path d="M5 21h22" stroke="${shade}" stroke-width="2"/></svg>`;
  }

  if (material.type === 'plate') {
    return `<svg class="item-icon material plate" viewBox="0 0 32 32" aria-hidden="true"><polygon points="7,11 23,8 27,20 10,24" fill="${color}"/><polyline points="9,13 23,10 25,18" fill="none" stroke="#fff" stroke-width="2" opacity="0.35"/></svg>`;
  }

  if (material.type === 'rod') {
    return `<svg class="item-icon material rod" viewBox="0 0 32 32" aria-hidden="true"><path d="M8 22 24 8" stroke="${shade}" stroke-width="7" stroke-linecap="round"/><path d="M8 22 24 8" stroke="${color}" stroke-width="4" stroke-linecap="round"/></svg>`;
  }

  if (material.type === 'screw') {
    return `<svg class="item-icon material screw" viewBox="0 0 32 32" aria-hidden="true"><path d="M9 22 23 8" stroke="${color}" stroke-width="5" stroke-linecap="round"/><path d="M11 20h8M14 17h8M17 14h6" stroke="${shade}" stroke-width="2" stroke-linecap="round"/></svg>`;
  }

  if (material.type === 'wire') {
    return `<svg class="item-icon material wire" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 20c4-10 8 10 12 0s4-6 7-4" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/><path d="M7 24c4-10 8 10 12 0s4-6 7-4" fill="none" stroke="${shade}" stroke-width="2" stroke-linecap="round" opacity="0.9"/></svg>`;
  }

  if (material.type === 'item_pipe') {
    return `<svg class="item-icon material pipe" viewBox="0 0 32 32" aria-hidden="true"><rect x="6" y="11" width="20" height="10" rx="5" fill="${color}"/><path d="M11 16h9" stroke="#fbf4e8" stroke-width="2.5" stroke-linecap="round"/><path d="m18 12 4 4-4 4" fill="none" stroke="#fbf4e8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 13h16" stroke="#fff" stroke-width="2" opacity="0.24"/></svg>`;
  }

  if (material.type === 'fluid_pipe') {
    return `<svg class="item-icon material pipe" viewBox="0 0 32 32" aria-hidden="true"><rect x="6" y="11" width="20" height="10" rx="5" fill="${color}"/><path d="M16 10c4 5 5 7 5 10a5 5 0 0 1-10 0c0-3 1-5 5-10Z" fill="#9fe0f2" opacity="0.95"/><path d="M8 13h16" stroke="#fff" stroke-width="2" opacity="0.24"/></svg>`;
  }

  if (material.type === 'pipe') {
    return `<svg class="item-icon material pipe" viewBox="0 0 32 32" aria-hidden="true"><rect x="7" y="11" width="18" height="11" rx="5" fill="${color}"/><rect x="11" y="14" width="10" height="5" rx="2.5" fill="#fbf4e8" opacity="0.9"/><path d="M8 13h16" stroke="#fff" stroke-width="2" opacity="0.28"/></svg>`;
  }

  if (material.type === 'cable') {
    return `<svg class="item-icon material cable" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 20c5-9 12 9 18-3" fill="none" stroke="${shade}" stroke-width="7" stroke-linecap="round"/><path d="M7 20c5-9 12 9 18-3" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/><path d="m18 9-4 7h5l-4 7" fill="none" stroke="#fff1a8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  if (material.type === 'hatch') {
    const typeId = HATCH_TYPE_BY_ITEM[material.name];
    return renderHatchIcon(typeId ?? 'empty', true);
  }

  if (material.type === 'crystal' || material.type === 'component') {
    return `<svg class="item-icon material crystal" viewBox="0 0 32 32" aria-hidden="true"><polygon points="16,5 24,15 17,28 8,17" fill="${color}"/><polygon points="16,5 17,28 12,17" fill="#fff" opacity="0.28"/><polyline points="8,17 16,15 24,15" fill="none" stroke="${shade}" stroke-width="1.8"/></svg>`;
  }

  if (material.type === 'building') {
    return `<svg class="item-icon material building" viewBox="0 0 32 32" aria-hidden="true"><rect x="7" y="12" width="18" height="13" rx="3" fill="${color}"/><path d="M10 12 16 7l6 5" fill="none" stroke="${shade}" stroke-width="3" stroke-linejoin="round"/><circle cx="22" cy="15" r="2" fill="#fff" opacity="0.45"/></svg>`;
  }

  return `<svg class="item-icon material" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="10" fill="${color}"/><circle cx="12" cy="12" r="3" fill="#fff" opacity="0.32"/></svg>`;
}

function shortItem(item: string): string {
  const material = MATERIAL_BY_NAME[item];
  if (material?.short) return material.short;

  const words = item.split(' ');
  if (words.length === 1) return item.slice(0, 3).toUpperCase();
  return words.map((word) => word[0]).join('').slice(0, 3).toUpperCase();
}

function renderRecipeItems(items: Record<string, number>): string {
  return Object.entries(items).map(([item, amount]) => {
    return `<span class="recipe-item">${renderItemIcon(item)}<span>${amount} ${escapeHtml(item)}</span></span>`;
  }).join('');
}

function directCraftPlan(recipe: ManualRecipeDef, inventory: Map<string, number>): ManualCraftPlanView {
  const craftable = canAfford(recipe, inventory);
  const missing = Object.entries(recipe.inputs)
    .map(([item, amount]) => [item, Math.max(0, amount - (inventory.get(item) ?? 0))] as [string, number])
    .filter(([, amount]) => amount > 0);
  return { craftable, direct: craftable, jobCount: craftable ? 1 : 0, missing };
}

function formatMissing(missing: [string, number][]): string {
  if (missing.length === 0) return 'Missing ingredients';
  return `Needs ${missing.slice(0, 3).map(([item, amount]) => `${amount} ${item}`).join(', ')}`;
}

function categoryOrder(category: ManualRecipeDef['category']): number {
  return ['Material', 'Component', 'Machine', 'Logistics', 'Objective'].indexOf(category);
}

function formatItemType(type: string): string {
  return type.split(/[_-]/g).map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');
}

function hatchStorageText(hatch: MachineStateSnapshot['hatches'][number]): string {
  if (hatch.capacity <= 0) return 'No buffer';
  if (hatch.typeId === 'energy_in' || hatch.typeId === 'energy_out') return `${Math.round(hatch.stored)} / ${hatch.capacity} EU`;
  const unit = hatch.typeId.startsWith('fluid') ? 'mB' : 'items';
  return `${hatch.content ?? 'Empty'} ${hatch.stored} / ${hatch.capacity} ${unit}`;
}

function recipeSearchText(recipe: ManualRecipeDef): string {
  return [
    recipe.name,
    recipe.category,
    ...Object.keys(recipe.inputs),
    ...Object.keys(recipe.outputs),
  ].join(' ').toLowerCase();
}

function renderHatchSlotContent(typeId: HatchTypeId): string {
  if (typeId === 'empty') return '+';
  return `${renderHatchIcon(typeId, false)}<span class="slot-label">${escapeHtml(HATCH_TYPES[typeId].short)}</span>`;
}

function renderHatchIcon(typeId: HatchTypeId, large: boolean): string {
  const direction = HATCH_TYPES[typeId].direction;
  const color = hatchDirectionColor(typeId);
  const className = large ? 'item-icon material hatch directional-hatch' : 'hatch-mini-icon';
  const frame = typeId === 'empty' ? '#9a927f' : '#aeb6c6';
  const inner = typeId === 'empty' ? '#5f5b50' : '#2d3032';

  if (direction === 'in') {
    return `<svg class="${className}" viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="2" fill="#6d7483"/><rect x="8" y="8" width="18" height="18" rx="1.5" fill="${frame}"/><rect x="12" y="12" width="10" height="10" rx="1.5" fill="${inner}"/><path d="M16 6v5M16 26v-5M6 16h5M26 16h-5" stroke="${color}" stroke-width="3" stroke-linecap="square"/><path d="m13 9 3 3 3-3M13 23l3-3 3 3M9 13l3 3-3 3M23 13l-3 3 3 3" fill="${color}"/></svg>`;
  }

  if (direction === 'out') {
    return `<svg class="${className}" viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="2" fill="#6d7483"/><rect x="8" y="8" width="18" height="18" rx="1.5" fill="${frame}"/><rect x="12" y="12" width="10" height="10" rx="1.5" fill="${inner}"/><path d="M16 11V6M16 21v5M11 16H6M21 16h5" stroke="${color}" stroke-width="3" stroke-linecap="square"/><path d="m13 8 3-3 3 3M13 24l3 3 3-3M8 13l-3 3 3 3M24 13l3 3-3 3" fill="${color}"/></svg>`;
  }

  return `<svg class="${className}" viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="2" fill="#6d7483"/><rect x="8" y="8" width="18" height="18" rx="1.5" fill="${frame}"/><rect x="12" y="12" width="10" height="10" rx="1.5" fill="${inner}"/><circle cx="16" cy="16" r="3" fill="${color}"/></svg>`;
}

function hatchDirectionColor(typeId: HatchTypeId): string {
  const direction = HATCH_TYPES[typeId].direction;
  if (direction === 'in') return '#2468b8';
  if (direction === 'out') return '#f28c28';
  return toCssColor(HATCH_TYPES[typeId].color);
}

function isSeparatedInventoryItem(item: string): boolean {
  return Boolean(HATCH_TYPE_BY_ITEM[item] || item === LV_CABLE_ITEM || MATERIAL_BY_NAME[item]?.pipe);
}

function isRecipeCategoryFilter(value: string | undefined): value is ManualRecipeDef['category'] | 'All' {
  return value === 'All' || value === 'Material' || value === 'Component' || value === 'Machine' || value === 'Logistics' || value === 'Objective';
}

function isEdgeId(value: string | undefined): value is EdgeId {
  return value === 'N' || value === 'NE' || value === 'SE' || value === 'S' || value === 'SW' || value === 'NW';
}

function isHatchTypeId(value: string | undefined): value is HatchTypeId {
  return value === 'item_in' || value === 'item_out' || value === 'fluid_in' || value === 'fluid_out' || value === 'me_link' || value === 'me_pattern' || value === 'energy_in' || value === 'energy_out' || value === 'parallel' || value === 'upgrade';
}

function isConnectionMode(value: string | undefined): value is ConnectionMode {
  return value === 'none' || value === 'energy' || value === 'item_logistics' || value === 'fluid_logistics';
}

function isLogisticsTab(value: string | undefined): value is LogisticsTab {
  return value === 'energy' || value === 'items' || value === 'fluids';
}

function isHudPage(value: string | undefined): value is HudPage {
  return value === 'world' || value === 'crafting' || value === 'logistics' || value === 'quests' || value === 'settings';
}

function isQolSetting(value: string | undefined): value is keyof QolSettings {
  return value === 'autoInstallHatches';
}

function connectionModeLabel(mode: ConnectionMode): string {
  if (mode === 'energy') return 'Energy';
  if (mode === 'item_logistics') return 'Item logistics';
  if (mode === 'fluid_logistics') return 'Fluid logistics';
  return 'Build';
}

function isFilterableHatch(value: HatchTypeId): boolean {
  return value === 'item_in' || value === 'item_out' || value === 'fluid_in' || value === 'fluid_out';
}

function materialColor(material: MaterialDef): string {
  const base = material.base ?? material.id;
  const colors: Record<string, string> = {
    iron: '#8f8b82',
    copper: '#c87543',
    tin: '#b9c1c9',
    bronze: '#b8844f',
    gold: '#d6ad3f',
    nickel: '#9ca77d',
    zinc: '#8fb8b6',
    aluminum: '#c5c2aa',
    quartz: '#9ed8ed',
    salt: '#e8dfcc',
    diamond: '#8ce0dc',
    apatite: '#70d39a',
  };

  if (colors[base]) return colors[base];
  if (material.type === 'building') return buildingColor(material.name);
  if (material.type === 'fluid') return '#4a9bc2';
  if (material.type === 'cable') return '#d7893b';
  if (material.type === 'hatch') return '#e2c052';
  return '#d9a85f';
}

function buildingColor(itemName: string): string {
  const entry = Object.entries(BUILD_ITEM_BY_MACHINE_ID).find(([, item]) => item === itemName);
  const machineId = entry?.[0] as MachineId | undefined;
  const family = machineId ? MACHINES[machineId]?.family : undefined;
  if (family === 'extraction') return '#72c97a';
  if (family === 'fluid') return '#4a9bc2';
  if (family === 'network') return '#9d63d9';
  if (family === 'logistics') return '#d9a85f';
  if (family === 'power') return '#f28c45';
  return '#75d8ea';
}

function shadeColor(hex: string, amount: number): string {
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  const r = clampByte((value >> 16) + amount);
  const g = clampByte(((value >> 8) & 0xff) + amount);
  const b = clampByte((value & 0xff) + amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, value));
}

function renderPowerText(power: number): string {
  if (power === 0) return 'No power required';
  if (power < 0) return `Generates ${Math.abs(power)} EU/t`;
  return `Consumes ${power} EU/t`;
}

function canAfford(recipe: ManualRecipeDef, inventory: Map<string, number>): boolean {
  return Object.entries(recipe.inputs).every(([item, amount]) => (inventory.get(item) ?? 0) >= amount);
}
