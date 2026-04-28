import { MATERIAL_BY_NAME, type Inventory, type MachinePlacement, type PipeLink } from '../data';
import { hexKey } from '../hex';
import type { MachineStateSnapshot } from './factory';

export interface QuestDefinition {
  id: string;
  title: string;
  summary: string;
  objective: string;
  rewards: Inventory;
}

export interface QuestStats {
  manualMined: number;
}

export interface QuestProgressContext {
  playerName: string;
  storageOnline: boolean;
  placements: MachinePlacement[];
  inventoryCount(item: string): number;
  machineStates: Record<string, MachineStateSnapshot>;
  pipeLinks: PipeLink[];
  objectiveComplete: boolean;
  stats: QuestStats;
}

export interface QuestView extends QuestDefinition {
  completed: boolean;
  active: boolean;
  ready: boolean;
}

export const DEFAULT_QUEST_STATS: QuestStats = {
  manualMined: 0,
};

export const QUESTS: QuestDefinition[] = [
  {
    id: 'place_controller',
    title: 'Wake The Mesh',
    summary: 'Place the Mesh Controller to bring controller storage online.',
    objective: 'Drag the Mesh Controller from Build onto any empty hex.',
    rewards: { 'Iron Ore': 8, 'Copper Ore': 8, 'Tin Ore': 4, Coal: 4, Quartz: 2 },
  },
  {
    id: 'mine_deposit',
    title: 'Survey A Deposit',
    summary: 'Select an ore or crystal deposit and mine it by hand once.',
    objective: 'Click a visible deposit, then use Mine in the inspector.',
    rewards: { 'Iron Ore': 6, 'Copper Ore': 4, 'Tin Ore': 4, Quartz: 2 },
  },
  {
    id: 'craft_plate',
    title: 'Make A Plate',
    summary: 'Use Manual Crafting to turn ore into an ingot and an ingot into a plate.',
    objective: 'Have any iron, copper, tin, or bronze plate in controller storage.',
    rewards: { 'LV Energy Cable': 8, 'LV Energy Input Hatch': 2, 'LV Energy Output Hatch': 1, 'Bronze Item Output Hatch': 2 },
  },
  {
    id: 'place_miner',
    title: 'Build Extraction',
    summary: 'Place a Basic Miner on an ore or crystal deposit.',
    objective: 'Place a Rotary Drill/Basic Miner on a solid deposit.',
    rewards: { 'LV Energy Cable': 8, 'LV Energy Output Hatch': 1, 'Bronze Item Input Hatch': 2, 'Tin Item Pipe': 8, Coal: 6 },
  },
  {
    id: 'run_miner',
    title: 'Run The Miner',
    summary: 'Power the miner and let it produce an item into an output hatch.',
    objective: 'Have mined output waiting in a Basic Miner item output hatch.',
    rewards: { 'Tin Item Pipe': 12, 'Bronze Item Input Hatch': 2, 'Bronze Item Output Hatch': 2 },
  },
  {
    id: 'link_items',
    title: 'Link Item Flow',
    summary: 'Connect two item hatches with a direct item pipe link.',
    objective: 'Create at least one item logistics pipe link.',
    rewards: { 'Copper Fluid Pipe': 12, 'Bronze Fluid Input Hatch': 2, 'Bronze Fluid Output Hatch': 2, 'LV Energy Cable': 8 },
  },
  {
    id: 'make_rubber',
    title: 'Cast Rubber',
    summary: 'Use oil processing to make the first Rubber Sheet.',
    objective: 'Have a Rubber Sheet in controller storage.',
    rewards: { 'Bronze Plate': 3, 'Polished Quartz': 1, 'Copper Wire': 2 },
  },
  {
    id: 'low_circuit',
    title: 'First Circuit',
    summary: 'Assemble a Low-Level Circuit and keep the sandbox running.',
    objective: 'Craft one Low-Level Circuit.',
    rewards: { 'Storage Container': 1, 'Battery Buffer': 1, 'LV Energy Cable': 16 },
  },
];

export function getQuestViews(completedQuestIds: Set<string>, context: QuestProgressContext): QuestView[] {
  const activeQuest = QUESTS.find((quest) => !completedQuestIds.has(quest.id));
  return QUESTS.map((quest) => ({
    ...quest,
    completed: completedQuestIds.has(quest.id),
    active: activeQuest?.id === quest.id,
    ready: activeQuest?.id === quest.id && isQuestComplete(quest.id, context),
  }));
}

export function firstCompletableQuest(completedQuestIds: Set<string>, context: QuestProgressContext): QuestDefinition | null {
  const quest = QUESTS.find((candidate) => !completedQuestIds.has(candidate.id));
  return quest && isQuestComplete(quest.id, context) ? quest : null;
}

export function isQuestComplete(questId: string, context: QuestProgressContext): boolean {
  if (questId === 'place_controller') return context.storageOnline;
  if (questId === 'mine_deposit') return context.stats.manualMined > 0;
  if (questId === 'craft_plate') return ['Iron Plate', 'Copper Plate', 'Tin Plate', 'Bronze Plate'].some((item) => context.inventoryCount(item) > 0);
  if (questId === 'place_miner') return context.placements.some((placement) => placement.machineId === 'drill');
  if (questId === 'run_miner') return context.placements.some((placement) => drillHasOutput(placement, context.machineStates[hexKey(placement)]));
  if (questId === 'link_items') return context.pipeLinks.some((link) => MATERIAL_BY_NAME[link.pipeItem]?.pipe?.medium === 'item');
  if (questId === 'make_rubber') return context.inventoryCount('Rubber Sheet') > 0;
  if (questId === 'low_circuit') return context.objectiveComplete;
  return false;
}

function drillHasOutput(placement: MachinePlacement, state: MachineStateSnapshot | undefined): boolean {
  if (placement.machineId !== 'drill' || !state) return false;
  return state.hatches.some((hatch) => hatch.typeId === 'item_out' && hatch.content && hatch.stored > 0);
}
