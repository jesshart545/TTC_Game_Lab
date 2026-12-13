const assert=require('node:assert/strict'),load=require('./load.cjs');
const {instantiateTemplateTools}=load('lib/game-templates.ts');

// One Question Cards tool per project (owner ruling, 2026-11-12) — the
// template path is held to the same rule as the card factory: applying a
// card-bearing template to a project that ALREADY has a question-card
// tool must not add a second one, while a project without one gets the
// template's card tool. And picking a template files its tools in the
// library only (Jessica, 2026-12-12): every tool lands unplaced
// (inOverlayBuild false) with no pre-built dashboard buttons at all —
// the creator wires a tool in Set the Stage when they choose to, never
// as a side effect of picking a template. The three card-bearing
// templates: trivia-night (tn-card), million-quiz (mq-card),
// escape-room (er-active).

// --- Without an existing Question Cards tool: tools file, nothing wires. ---
for(const opts of [undefined,{}, {projectHasQuestionCardTool:false}]){
  const added=instantiateTemplateTools('trivia-night',opts);
  assert.equal(added.gameTools.length,4,'trivia-night adds all four tools');
  assert.equal(added.gameTools.filter(t=>t.type==='question-card').length,1,'exactly one question-card tool');
  assert.equal(added.controls.length,0,'no pre-built dashboard buttons from a template');
  assert.ok(added.gameTools.every(t=>t.inOverlayBuild===false),'every template tool lands filed in the library only, never on the overlay');
  const card=added.gameTools.find(t=>t.type==='question-card');
  assert.notEqual(card.id,'tn-card','the card tool id is remapped to a fresh id');
  const pool=added.gameTools.find(t=>t.type==='trivia-list');
  assert.equal(card.config.poolId,pool.id,'the card tool points at the instantiated pool');
}

// --- With an existing Question Cards tool: the template's is skipped. ---
{
  const added=instantiateTemplateTools('trivia-night',{projectHasQuestionCardTool:true});
  assert.equal(added.gameTools.filter(t=>t.type==='question-card').length,0,'no second question-card tool');
  assert.equal(added.gameTools.length,3,'the board, pool and scoreboard still apply');
  assert.ok(added.gameTools.some(t=>t.type==='trivia-list'),'the template question pool still lands');
  assert.equal(added.controls.length,0,'no pre-built dashboard buttons from a template');
  assert.ok(added.gameTools.every(t=>t.inOverlayBuild===false),'every template tool lands filed in the library only, never on the overlay');
}
{
  const added=instantiateTemplateTools('million-quiz',{projectHasQuestionCardTool:true});
  assert.equal(added.gameTools.filter(t=>t.type==='question-card').length,0,'million-quiz adds no second question-card tool');
  assert.equal(added.gameTools.length,4,'its other four tools still apply');
  assert.equal(added.controls.length,0,'no pre-built dashboard buttons from a template');
  const open=instantiateTemplateTools('million-quiz');
  assert.equal(open.gameTools.filter(t=>t.type==='question-card').length,1,'without the flag the quiz card tool applies as today');
  assert.equal(open.controls.length,0,'no pre-built dashboard buttons from a template');
}
{
  const added=instantiateTemplateTools('escape-room',{projectHasQuestionCardTool:true});
  assert.equal(added.gameTools.filter(t=>t.type==='question-card').length,0,'escape-room adds no second question-card tool');
  assert.equal(added.gameTools.length,5,'clues, pool, timer, lock and progress still apply');
  assert.equal(added.controls.length,0,'no pre-built dashboard buttons from a template');
}

// --- Templates without a card tool are untouched by the guard. ---
{
  const added=instantiateTemplateTools('guess-the-word',{projectHasQuestionCardTool:true});
  const open=instantiateTemplateTools('guess-the-word');
  assert.equal(added.gameTools.length,open.gameTools.length,'a card-free template adds the same tools either way');
  assert.equal(added.controls.length,open.controls.length,'a card-free template adds the same controls either way');
  assert.ok(open.gameTools.every(t=>t.inOverlayBuild===false),'every template tool lands filed in the library only, never on the overlay');
}

console.log('PASS: template question-card guard — a card-bearing template applied to a project that already has Question Cards skips the duplicate tool; every template files its tools in the library only, with no pre-built dashboard buttons.');
