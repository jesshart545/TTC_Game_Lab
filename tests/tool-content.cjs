const assert = require('node:assert/strict');
const load = require('./load.cjs');

// The Library's "Game tools" rule (Jessica, 2026-12-12, hard rule):
// the Library lists ONLY tools explicitly designed and made for the
// game, with their real contents. Blank tool/card templates — empty,
// unused, never asked for — never appear as rows inside the library.
// A tool still carrying exactly its stock defaults never had anything
// of its own put into it, so it counts as blank. Unknown types
// default to real: never hide what this test cannot judge.

const { toolHasRealContent, realProjectTools } = load('lib/tool-content.ts');

function baseProject(overrides = {}) {
  return {
    id: 'p1', name: 'Show', slug: 'p1-x', description: '', status: 'Draft', theme: 'cyan',
    updatedAt: 'now', prompt: '', messages: [], controls: [], assets: [], assetPools: [], compositions: [],
    overlay: { title: '', subtitle: '', showChat: false, showAlerts: false, showCharacter: false },
    wheel: { enabled: false, title: '', segments: [], spinning: false, visible: false },
    gameTools: [], gamePlan: {},
    ...overrides,
  };
}
const tool = (type, name, config = {}) => ({ id: `${type}-1`, type, name, enabled: true, config });
const real = (project, t) => assert.equal(toolHasRealContent(project, t), true, `${t.type} "${t.name}" should count as real`);
const blank = (project, t) => assert.equal(toolHasRealContent(project, t), false, `${t.type} "${t.name}" should count as blank`);

// --- Cards, lists, trivia: content is the test --------------------------
{
  const project = baseProject();
  blank(project, tool('trivia-list', 'Empty list', { questions: [] }));
  blank(project, tool('trivia-list', 'No answers', { questions: [{ question: 'Q?', answer: '' }] }));
  real(project, tool('trivia-list', 'Real list', { questions: [{ question: 'Q?', answer: 'A' }] }));
  blank(project, tool('question-card', 'No pool', { poolId: 'missing' }));
  blank(project, tool('blank-card', 'No text', { cards: [] }));
  real(project, tool('blank-card', 'Has text', { text: 'Say something kind' }));
  real(project, tool('blank-card', 'Has cards', { cards: [{ id: 'c1', text: 'Card one' }] }));
  blank(project, tool('card-list', 'Empty list', { entries: [], cards: [] }));
  real(project, tool('card-list', 'Has entries', { entries: [{ id: 'e1', text: 'Entry one' }], cards: [] }));
  real(project, tool('card-list', 'Has cards', { entries: [], cards: [{ id: 'c1', text: 'Card one' }] }));
  const withPool = baseProject({ gameTools: [tool('trivia-list', 'Pool', { questions: [{ question: 'Q?', answer: 'A' }] })] });
  withPool.gameTools[0].id = 'pool-1';
  real(withPool, { id: 'qc-1', type: 'question-card', name: 'Paired', enabled: true, config: { poolId: 'pool-1' } });
  blank(project, tool('trivia-board', 'No questions', { categories: [{ name: 'Cat', questions: [] }] }));
  real(project, tool('trivia-board', 'Has questions', { categories: [{ name: 'Cat', questions: [{ value: 100 }] }] }));
  blank(project, tool('blank-board', 'No art', { areas: [] }));
  real(project, tool('blank-board', 'Has art', { backgroundAssetKey: 'bg-1', areas: [] }));
  console.log('PASS: cards, lists, trivia and boards count as real only with real content.');
}

// --- Chance tools: stock defaults are blank ----------------------------
{
  const project = baseProject();
  blank(project, tool('wheel', 'Stock wheel', { segments: ['Prize', 'Challenge', 'Bonus', 'Mystery'] }));
  real(project, tool('wheel', 'Own labels', { segments: ['Sing', 'Dance', 'Act'] }));
  blank(project, tool('poll', 'Stock poll', { question: 'Choose what happens next', options: ['Option A', 'Option B'] }));
  real(project, tool('poll', 'Own poll', { question: 'Sing or dance?', options: ['Sing', 'Dance'] }));
  blank(project, tool('plinko', 'Stock slots', { slots: ['10', '50', '100', '500', '1000', '500', '100', '50', '10'], rows: 9 }));
  real(project, tool('plinko', 'Own slots', { slots: ['A', 'B', 'C'], rows: 9 }));
  blank(project, tool('higher-lower', 'Stock deck', { cards: [{ label: '4', value: 4 }, { label: '9', value: 9 }, { label: '2', value: 2 }, { label: '7', value: 7 }, { label: 'K', value: 13 }, { label: '5', value: 5 }, { label: 'A', value: 1 }, { label: 'Q', value: 12 }, { label: '6', value: 6 }, { label: 'J', value: 11 }] }));
  real(project, tool('higher-lower', 'Own deck', { cards: [{ label: '3', value: 3 }] }));
  blank(project, tool('cliffhanger', 'Stock items', { items: [{ label: 'Coffee maker', price: 49 }, { label: 'Bluetooth speaker', price: 79 }, { label: 'Stand mixer', price: 129 }] }));
  real(project, tool('cliffhanger', 'Own items', { items: [{ label: 'Guitar', price: 300 }] }));
  blank(project, tool('dice', 'No portrait', { sides: 6 }));
  real(project, tool('dice', 'Has portrait', { sides: 6, artKey: 'dice-face-1' }));
  blank(project, tool('random-picker', 'No source', { source: 'cards', listId: '' }));
  blank(project, tool('dj-deck', 'No tracks', { tracks: [], poolIds: [] }));
  blank(project, tool('sound-board', 'No pads', { pads: [] }));
  blank(project, tool('game-tool-list', 'No entries', { entries: [] }));
  console.log('PASS: chance, picker, music and list tools count as real only with their own content — stock defaults are blank.');
}

// --- Functional tools have no empty state -------------------------------
{
  const project = baseProject();
  for (const type of ['countdown', 'coin-toss', 'bank', 'scoreboard', 'city-crime-scene']) {
    real(project, tool(type, `My ${type}`, {}));
  }
  real(project, tool('youtube', 'Video', {}));
  real(project, tool('something-new', 'Future tool', {}));
  console.log('PASS: functional tools and unknown types stay listed — never hide what cannot be judged blank.');
}

// --- realProjectTools filters a whole project ---------------------------
{
  const project = baseProject({
    gameTools: [
      tool('trivia-list', 'Empty', { questions: [] }),
      tool('trivia-list', 'Full', { questions: [{ question: 'Q?', answer: 'A' }] }),
      tool('wheel', 'Stock', { segments: ['Prize', 'Challenge', 'Bonus', 'Mystery'] }),
      tool('countdown', 'Timer', { seconds: 30 }),
    ],
  });
  assert.deepEqual(realProjectTools(project).map(t => t.name), ['Full', 'Timer']);
  console.log('PASS: realProjectTools keeps only the designed tools.');
}

console.log('tool-content: all assertions passed');
