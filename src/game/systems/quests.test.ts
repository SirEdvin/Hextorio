import { describe, expect, it } from 'vitest';
import type { QuestProgressContext } from './quests';
import { DEFAULT_QUEST_STATS, firstCompletableQuest, getQuestViews } from './quests';

function context(overrides: Partial<QuestProgressContext> = {}): QuestProgressContext {
  return {
    playerName: 'Tester',
    storageOnline: false,
    placements: [],
    inventoryCount: () => 0,
    machineStates: {},
    pipeLinks: [],
    objectiveComplete: false,
    stats: { ...DEFAULT_QUEST_STATS },
    ...overrides,
  };
}

describe('quest progression', () => {
  it('only activates the first incomplete quest', () => {
    const views = getQuestViews(new Set(), context());

    expect(views[0].active).toBe(true);
    expect(views[0].ready).toBe(false);
    expect(views[1].active).toBe(false);
  });

  it('reports the first ready quest in sequence', () => {
    const completed = new Set(['place_controller']);
    const ready = firstCompletableQuest(completed, context({ storageOnline: true, stats: { manualMined: 1 } }));

    expect(ready?.id).toBe('mine_deposit');
  });

  it('does not skip ahead to later completed conditions', () => {
    const ready = firstCompletableQuest(new Set(), context({
      inventoryCount: (item) => item === 'Rubber Sheet' ? 1 : 0,
    }));

    expect(ready).toBeNull();
  });
});
