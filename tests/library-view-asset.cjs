const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// Opening a Library asset (Jessica, 2026-12-17): clicking an asset —
// its picture or its name — or its View button must open the asset
// details box right where the creator is, in any area (Imagine and
// Create, Set the Stage, Showtime). It used to live only in the
// workshop panel, which does not render on the step the old View
// button navigated to, so View closed the drawer and opened nothing.
// These tests fail if opening an asset stops working in the drawer.

const Null = () => null;

// ---------- Source pins: the broken navigation is gone ----------
const drawerSrc = fs.readFileSync('components/ProjectLibraryDrawer.tsx', 'utf8');
assert(!drawerSrc.includes('onViewAsset'), 'the drawer no longer takes a View handler that navigates away');
assert(!drawerSrc.includes('openSavedWorkshop'), 'the drawer never navigates to the workshop to open an asset');
assert(drawerSrc.includes('AssetDetailsDialog'), 'the drawer renders the asset details box itself');
assert(drawerSrc.includes('AssetDetailsContent'), 'the drawer uses the shared asset details content');
const pageSrc = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
assert(!/onViewAsset=\{/.test(pageSrc), 'the page no longer passes the broken View navigation to the drawer');

// ---------- Shared jsdom + compile harness ----------
const moduleCache = {};
function compileModule(relPath) {
  const abs = path.resolve(relPath);
  if (moduleCache[abs]) return moduleCache[abs];
  const exports = {};
  moduleCache[abs] = exports;
  // The JSX transform is only for .tsx components: applying it to a
  // plain .ts lib file misparses it (city-crime-scene.ts fails to run).
  const isTsx = abs.endsWith('.tsx');
  const code = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, ...(isTsx ? { jsx: ts.JsxEmit.ReactJSX } : {}) },
  }).outputText;
  const dir = path.dirname(abs);
  const localRequire = (id) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id.endsWith('.css')) return {};
    // Stubbed: the folders render nothing here (tiles are tested via
    // Recently added); boards/preview never render without a
    // blank-board tool in the test project.
    if (id === './AssetFolders') return { default: Null };
    if (id === './BoardDesigner') return { BoardSurface: Null };
    if (id === './BuildOverlayPreview') return { default: Null };
    if (id.startsWith('./') || id.startsWith('../')) {
      const base = path.resolve(dir, id);
      for (const ext of ['.tsx', '.ts', '']) {
        const f = base + ext;
        if (fs.existsSync(f)) return compileModule(f);
      }
      // Type-only import (e.g. ../lib/project) — no runtime value needed.
      return {};
    }
    return require(id);
  };
  vm.runInNewContext(code, {
    exports, require: localRequire, console,
    setTimeout, clearTimeout, setInterval, clearInterval, Date, Math,
    window: global.window, document: global.document,
  });
  return exports;
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(dom.window.document, 'fonts', { value: { load: async () => [] }, configurable: true });
  // jsdom does not implement <dialog> showModal; make it mark the dialog open.
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };

  const { default: ProjectLibraryDrawer } = compileModule('components/ProjectLibraryDrawer.tsx');

  const imageAsset = { storageKey: 'img-1', name: 'frame.jpg', type: 'image/jpeg', url: 'https://example.test/frame.jpg', inProject: true };
  const videoAsset = { storageKey: 'vid-1', name: 'clip.mp4', type: 'video/mp4', url: 'https://example.test/clip.mp4', inProject: true };
  const audioAsset = { storageKey: 'aud-1', name: 'line.mp3', type: 'audio/mpeg', url: 'https://example.test/line.mp3', inProject: true };
  const cardTool = {
    id: 'cards', type: 'question-card', name: 'Question Cards', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: {
      poolId: 'list1',
      questionCard: { backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48, x: 17.5, y: 30, width: 65, height: 25 },
      answerCard: { backgroundColor: '#241139', textColor: '#ffffff', fontSize: 48, x: 17.5, y: 30, width: 65, height: 25 },
    },
  };
  function testProject(assets) {
    return {
      id: 'lib-view-test', name: 'Library view test', kind: 'gameshow', status: 'Draft', updatedAt: 'now',
      assets, assetPools: [], compositions: [], controls: [], gameTools: [cardTool],
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }

  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return {
      container, root,
      rerender: async (next) => { await React.act(async () => root.render(next)); },
      unmount: async () => { await React.act(async () => root.unmount()); container.remove(); },
    };
  }
  async function click(button) {
    await React.act(async () => { button.click(); });
  }
  function drawerProps(project, area, calls) {
    return {
      project, area,
      onClose: () => { calls.closed += 1; },
      onPlaceAsset: () => {},
      onUseAsCardBackground: () => 1,
      onOpenWorkshopSection: () => {},
      onEditAsset: (index) => { calls.edited.push(index); },
      onMakeVariation: (asset) => { calls.varied.push(asset); },
      onRenameAsset: (index, name) => { calls.renamed.push([index, name]); },
      onDeleteAsset: (asset) => { calls.deleted.push(asset); },
      onPoolsChange: () => {},
      onPersist: (next) => { calls.persisted.push(next); },
    };
  }
  const dialog = (container) => container.querySelector('.asset-details-dialog');
  const tileButtons = (container, label) => [...container.querySelectorAll('.library-drawer-asset-open')].filter(b => b.getAttribute('aria-label') === label);
  const viewButtons = (container) => [...container.querySelectorAll('.library-drawer-asset button')].filter(b => b.textContent.trim() === 'View');

  // ---------- 1. Clicking the asset picture/name opens its details in place (area 0) ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 0, calls)));
    assert(!dialog(container), 'no details box before anything is clicked');
    const openers = tileButtons(container, 'View frame.jpg');
    assert.equal(openers.length, 1, 'the image tile has one clickable picture/name');
    await click(openers[0]);
    const box = dialog(container);
    assert(box, 'clicking the asset picture opens its details box');
    assert(box.hasAttribute('open'), 'the details box is open');
    assert(box.querySelector('h3')?.textContent === 'frame.jpg', 'the box shows the clicked asset');
    assert(box.textContent.includes('Download to your device'), 'the box offers the download action');
    assert(box.textContent.includes('Delete asset'), 'the box offers delete');
    assert.equal(calls.closed, 0, 'the drawer stays open — opening an asset does not close or navigate away');
    assert(container.querySelector('.library-drawer'), 'the drawer is still on screen behind the details box');
    await unmount();
  }

  // ---------- 2. The View button opens the details (area 0) ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 0, calls)));
    const views = viewButtons(container);
    assert(views.length >= 1, 'area 0 tiles have a View button');
    const imageTile = tileButtons(container, 'View frame.jpg')[0].closest('.library-drawer-asset');
    const view = [...imageTile.querySelectorAll('button')].find(b => b.textContent.trim() === 'View');
    await click(view);
    const box = dialog(container);
    assert(box, 'the View button opens the details box');
    assert(box.querySelector('h3')?.textContent === 'frame.jpg', 'View opens the details for its own asset');
    assert.equal(calls.closed, 0, 'View does not close the drawer');
    await unmount();
  }

  // ---------- 3. Set the Stage images get a View button, and it opens the details (area 1) ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 1, calls)));
    const tile = tileButtons(container, 'View frame.jpg')[0].closest('.library-drawer-asset');
    const labels = [...tile.querySelectorAll('button')].map(b => b.textContent.trim());
    assert(labels.includes('Set as background'), 'area 1 still offers Set as background');
    assert(labels.includes('Add as layer'), 'area 1 still offers Add as layer');
    assert(labels.includes('View'), 'area 1 images get a View button to just look at one');
    const view = [...tile.querySelectorAll('button')].find(b => b.textContent.trim() === 'View');
    await click(view);
    const box = dialog(container);
    assert(box, 'the area 1 View button opens the details box');
    assert(box.querySelector('h3')?.textContent === 'frame.jpg', 'the area 1 View opens the details for its image');
    assert.equal(calls.closed, 0, 'View in Set the Stage does not close the drawer');
    await unmount();
  }

  // ---------- 4. The View button opens the details in Showtime (area 2) ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 2, calls)));
    const imageTile = tileButtons(container, 'View frame.jpg')[0].closest('.library-drawer-asset');
    const view = [...imageTile.querySelectorAll('button')].find(b => b.textContent.trim() === 'View');
    await click(view);
    const box = dialog(container);
    assert(box, 'the View button opens the details box in Showtime');
    assert(box.querySelector('h3')?.textContent === 'frame.jpg', 'Showtime View opens the details for its asset');
    await unmount();
  }

  // ---------- 5. The details box actions work, and closing it leaves the drawer open ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 0, calls)));
    await click(tileButtons(container, 'View clip.mp4')[0]);
    let box = dialog(container);
    assert(box.querySelector('h3')?.textContent === 'clip.mp4', 'the video details open');
    assert(box.textContent.includes('Edit video'), 'a video offers Edit video');
    // Rename opens a name box prefilled with the asset name, and Save
    // hands the name to the rename callback for the right asset.
    // (Typing into the box is React's controlled-input mechanism; the
    // wiring — prefill, index, save — is what this pins.)
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Rename'));
    box = dialog(container);
    const input = box.querySelector('input[aria-label="New asset name"]');
    assert(input, 'Rename opens a name box');
    assert.equal(input.value, 'clip.mp4', 'the name box starts with the asset name');
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save name'));
    assert.deepEqual(calls.renamed, [[1, 'clip.mp4']], 'Save name hands the name to the rename callback for the right asset');
    // Cancel closes the name box back to the Rename button.
    box = dialog(container);
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Rename'));
    box = dialog(container);
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel'));
    box = dialog(container);
    assert(box.querySelectorAll('button') && [...box.querySelectorAll('button')].some(b => b.textContent.trim() === 'Rename'), 'Cancel closes the name box');
    assert(!box.querySelector('input[aria-label="New asset name"]'), 'the name box is gone after Cancel');
    // Edit hands the asset index to the editor.
    box = dialog(container);
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit video'));
    assert.deepEqual(calls.edited, [1], 'Edit opens the editor for the right asset');
    // Delete hands the asset to the delete confirm.
    await click(tileButtons(container, 'View line.mp3')[0]);
    box = dialog(container);
    await click([...box.querySelectorAll('button')].find(b => b.textContent.trim() === 'Delete asset'));
    assert.equal(calls.deleted.length, 1, 'Delete is offered');
    assert.equal(calls.deleted[0].name, 'line.mp3', 'Delete targets the open asset');
    // Closing the box leaves the drawer open.
    box = dialog(container);
    await click(box.querySelector('.asset-detail-close'));
    assert(!dialog(container), 'closing the details box removes it');
    assert(container.querySelector('.library-drawer'), 'the drawer stays open after the box closes');
    assert.equal(calls.closed, 0, 'closing the box does not close the drawer');
    await unmount();
  }

  // ---------- 6. A deleted asset closes its own box ----------
  {
    const calls = { closed: 0, edited: [], varied: [], renamed: [], deleted: [], persisted: [] };
    const project = testProject([imageAsset, videoAsset, audioAsset]);
    const { container, rerender, unmount } = await render(React.createElement(ProjectLibraryDrawer, drawerProps(project, 0, calls)));
    await click(tileButtons(container, 'View frame.jpg')[0]);
    assert(dialog(container), 'the details box is open');
    await rerender(React.createElement(ProjectLibraryDrawer, drawerProps(testProject([videoAsset, audioAsset]), 0, calls)));
    assert(!dialog(container), 'removing the open asset closes its details box instead of showing stale data');
    assert(container.querySelector('.library-drawer'), 'the drawer itself stays open');
    await unmount();
  }

  console.log('PASS: clicking a Library asset or its View button opens its details box right in the drawer, in every area.');
})().catch(error => { console.error(error); process.exit(1); });
