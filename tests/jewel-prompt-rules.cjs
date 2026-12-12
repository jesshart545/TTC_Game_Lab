const assert=require('node:assert/strict'),fs=require('node:fs');
const route=fs.readFileSync('app/api/jewel/route.ts','utf8');

// Jewel's prompt must not contradict her own locked rules (Jessica,
// 2026-12-12, audit item 7): approve before building, hold generated
// results for approval, never direct the creator into another stage
// unasked, no fixed talk checklist, background first even on radio.
assert(!route.includes('never ask permission to start work'),'Jewel never starts work unasked — the approve-before-build rule governs');
assert(route.includes("wait for the creator's yes before you make it"),'a large build names its first piece and waits for the creator\u2019s yes');
assert(!route.includes('obvious next step'),'Jewel never navigates the creator on her own guess of the next step');
assert(route.includes('only when the creator asks to go somewhere'),'navigation happens only when the creator asks to go somewhere');
assert(!route.includes('files every generated result'),'generated results are not auto-filed');
assert(route.includes("holds every generated result for the creator's approval first"),'a generated result is held for approval, then filed once approved');
assert(!route.includes('in this order — (a) BACKGROUND'),'the talk topics are not a fixed checklist');
assert(route.includes('never a fixed checklist'),'the talk order follows what the creator pitched');
assert(!route.includes('ahead of decoration'),'the playlist is not ahead of the background on radio');
assert(route.includes("The show's look comes first, like every show — start with the background"),'radio starts with the background, like every show');

console.log('PASS: Jewel prompt rules — approve before building, hold results for approval, navigate only when asked, no fixed talk checklist, background first on radio.');
