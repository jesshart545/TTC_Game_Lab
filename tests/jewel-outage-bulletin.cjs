const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// The Jewel outage bulletin (Jessica, 2026-12-17): a site-wide service
// notice on the main opening page while Jewel is temporarily out of
// service. Jessica directed its removal on 2026-12-29 (the outage notice
// was deleted from the admin bulletins the same day, and Jewel is back
// up) — the notice must NOT render on either opening page anymore. The
// component file is kept in place so the notice can be restored if
// Jewel's status changes; only its renders are removed. These tests
// fail if the notice comes back onto Home or the landing, or if its
// wording changes (the component's exact words are still pinned).

const HEADLINE = 'Jewel is experiencing a temporary outage';
const BODY = "We appreciate everyone's patience and are working to resolve this issue in a timely fashion.";

// ---------- Part 1: the bulletin itself — exact words, same system ----------
const component = read('components/JewelOutageBulletin.tsx');
assert(component.includes(`JEWEL_OUTAGE_HEADLINE = "${HEADLINE}"`), 'headline is Jessica’s exact wording');
assert(component.includes(BODY), 'body is Jessica’s exact wording');
assert(component.includes('import BulletinCard from "./BulletinCard"'), 'the notice renders through the shared bulletin component');
assert(component.includes('<BulletinCard bulletin={JEWEL_OUTAGE_BULLETIN} />'), 'the notice renders through the shared bulletin component');
assert(component.includes('layout: "banner"'), 'the notice is a banner, not a small card');
assert(component.includes('placement: "top"'), 'the notice sits at the top');
assert(component.includes('size: "large"'), 'the notice is large — the dominant bulletin on the page');
assert(component.includes('textAlign: "center"'), 'the notice is centered');
console.log('PASS: the Jewel outage bulletin carries Jessica’s exact words through the shared bulletin component.');

// ---------- Part 2: removed from both opening pages ----------
// Jessica directed the removal on 2026-12-29. Neither opening page may
// import or render the outage bulletin anymore; the owner bulletins
// underneath are untouched.
const home = read('app/home-page.tsx');
assert(!home.includes('import JewelOutageBulletin from "../components/JewelOutageBulletin"'), 'Home does not import the outage bulletin');
assert(!home.includes('<JewelOutageBulletin />'), 'Home does not render the outage bulletin');
assert(home.includes('/api/admin/bulletins'), 'Home still loads the owner bulletins');
console.log('PASS: on the signed-in Home the outage bulletin is gone; owner bulletins still load.');

const landing = read('app/landing.tsx');
assert(!landing.includes('import JewelOutageBulletin from "../components/JewelOutageBulletin"'), 'the public landing does not import the outage bulletin');
assert(!landing.includes('<JewelOutageBulletin />'), 'the public landing does not render the outage bulletin');
assert(!landing.includes('/api/admin/bulletins'), 'the public landing still never loads owner bulletins');
assert(!landing.includes('renderBulletins'), 'the public landing still never renders owner bulletins');
console.log('PASS: on the signed-out landing the outage bulletin is gone; no bulletins render there.');

// ---------- Part 3: it actually renders — banner, exact words, first ----------
function compile(file, requireMap) {
  const exportsObject = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(code, {
    exports: exportsObject,
    require: id => {
      if (requireMap && Object.prototype.hasOwnProperty.call(requireMap, id)) return requireMap[id];
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id.endsWith('.css')) return {};
      throw new Error('unstubbed import in Jewel outage harness: ' + id);
    },
    console, setTimeout, clearTimeout, Date, Math,
  });
  return exportsObject;
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;

  const cardExports = compile('components/BulletinCard.tsx');
  const outageExports = compile('components/JewelOutageBulletin.tsx', { './BulletinCard': cardExports });
  const { default: JewelOutageBulletin, JEWEL_OUTAGE_BULLETIN } = outageExports;
  assert.equal(JEWEL_OUTAGE_BULLETIN.headline, HEADLINE, 'the exported bulletin data carries the exact headline');
  assert.equal(JEWEL_OUTAGE_BULLETIN.body, BODY, 'the exported bulletin data carries the exact body');
  assert.equal(JEWEL_OUTAGE_BULLETIN.layout, 'banner', 'the exported bulletin data is a banner');
  assert.equal(JEWEL_OUTAGE_BULLETIN.placement, 'top', 'the exported bulletin data sits at the top');

  const container = document.createElement('div');
  document.body.appendChild(container);
  const rootHandle = createRoot(container);
  await React.act(async () => rootHandle.render(React.createElement(JewelOutageBulletin)));
  const article = container.querySelector('article.bltn');
  assert(article, 'the bulletin renders as a bulletin card');
  assert(article.className.includes('bltn-layout-banner'), 'it renders as a banner — the dominant bulletin look');
  assert(article.className.includes('bltn-size-large'), 'it renders large');
  const text = article.textContent || '';
  assert(text.includes(HEADLINE), 'the rendered bulletin shows the headline');
  assert(text.includes(BODY), 'the rendered bulletin shows the message');
  assert(text.indexOf(HEADLINE) < text.indexOf(BODY), 'headline reads before the message');
  assert(!text.includes('credit') && !text.includes('billing'), 'the rendered bulletin shows no credit/billing detail');
  await React.act(async () => rootHandle.unmount());
  console.log('PASS: the outage bulletin renders as a large banner with Jessica’s exact words.');
  console.log('jewel-outage-bulletin: all assertions passed');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
