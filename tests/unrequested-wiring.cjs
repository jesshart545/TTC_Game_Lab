const assert=require('node:assert/strict'),load=require('./load.cjs');
const {validateUnrequestedWiring}=load('lib/ai-edit-validation.ts');

// Wiring is never a side effect (Jessica, 2026-12-12): Jewel must not
// connect, stage or wire anything — dashboard connections, timer
// buttons, timer auto-hide, or a coin press-cycle — unless the creator
// explicitly asked for that connection in the same request. When refused
// she says so in plain words instead of wiring it.

// --- Connections in the create area: refused without an explicit ask. ---
const conn={connections:[{kind:'tool',id:'scoreboard-1',label:'Scores'}]};
assert.throws(()=>validateUnrequestedWiring('Add a scoreboard',conn,'workshop'),/did not ask for anything to be placed or wired/);
assert.throws(()=>validateUnrequestedWiring('Add a scoreboard',conn),/did not ask for anything to be placed or wired/);
assert.throws(()=>validateUnrequestedWiring('Show me the scoreboard',conn,'workshop'),/did not ask for anything to be placed or wired/);
validateUnrequestedWiring('Put the scoreboard on my dashboard',conn,'workshop');
validateUnrequestedWiring('Add the scoreboard to the stage',conn,'workshop');
validateUnrequestedWiring('Connect the scoreboard to a dashboard button',conn,'workshop');
validateUnrequestedWiring('Put it on my overlay',conn,'workshop');
// --- In Set the Stage, adding an existing item IS the ask. ---
validateUnrequestedWiring('Add the scoreboard',conn,'build');
validateUnrequestedWiring('Add the scoreboard',{connections:[{kind:'asset',id:'bg-1'}]},'build');

// --- Timer wiring: needs its own explicit ask, in either area. ---
const timer={timerControls:[{toolId:'timer-1'}]};
assert.throws(()=>validateUnrequestedWiring('Add a countdown timer',timer,'workshop'),/did not ask for a timer button/);
assert.throws(()=>validateUnrequestedWiring('Add a countdown timer',timer,'build'),/did not ask for a timer button/);
validateUnrequestedWiring('Add a show-only button for the timer',timer,'workshop');
validateUnrequestedWiring('Give the countdown a start and stop button',timer,'build');
const lifecycle={timerLifecycle:[{toolId:'timer-1',autoHide:true}]};
assert.throws(()=>validateUnrequestedWiring('Add a countdown timer',lifecycle,'build'),/did not ask for a timer button/);
validateUnrequestedWiring('Hide the timer automatically when time reaches zero',lifecycle,'build');

// --- Coin press-cycle: needs its own explicit ask. ---
const coin={coinCycles:[{toolId:'coin-1'}]};
assert.throws(()=>validateUnrequestedWiring('Add a coin toss',coin,'workshop'),/did not ask for a coin press-cycle/);
assert.throws(()=>validateUnrequestedWiring('Add a coin toss',coin,'build'),/did not ask for a coin press-cycle/);
validateUnrequestedWiring('Make the coin flip each press: show, flip and reveal, then remove',coin,'workshop');

// --- No wiring fields at all: always passes. ---
validateUnrequestedWiring('Make the background purple',{gameTools:[{id:'bg'}]},'workshop');
validateUnrequestedWiring('Add a scoreboard',{newTools:[{type:'scoreboard',name:'Scores'}]},'workshop');

console.log('PASS: unrequested wiring — Jewel never connects, wires a timer, or cycles a coin unless the creator explicitly asked for that connection in the same request.');
