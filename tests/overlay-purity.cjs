const assert=require('node:assert/strict'),fs=require('node:fs');
const overlay=fs.readFileSync('app/published/[slug]/overlay/page.tsx','utf8');

// Published overlay purity (Jessica, 2026-12-12, audit item 15): the
// audience surface shows only what the creator put there — no invented
// labels, no audience-fired controls.
assert(!overlay.includes('LIVE POLL'),'a question-less poll never invents a "LIVE POLL" label');
assert(overlay.includes('{activeTool.config?.question || activeTool.name}'),'a question-less poll shows its own name');
assert(!overlay.includes('runtime-wheel-spin') && !overlay.includes('>SPIN<'),'no SPIN button on the audience surface');
const layers=fs.readFileSync('components/RuntimeActionLayers.tsx','utf8');
assert(layers.includes('control.action === "wheel.spin"'),'the host still fires spins from the dashboard through the wheel.spin control');

console.log('PASS: overlay purity — no invented LIVE POLL label, no audience SPIN button; the host fires spins from the dashboard.');
