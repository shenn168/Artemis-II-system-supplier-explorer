/*
 * Artemis II Explorer — Manifest V3 Service Worker
 * -------------------------------------------------
 * Responsibilities:
 *   1. Open the side panel when the toolbar icon is clicked.
 *   2. Load the bundled JSON dataset on install / startup and cache
 *      it into chrome.storage.local so the side panel can read it
 *      synchronously without re-fetching.
 *   3. Expose an online-sync stub (Phase 2) behind a message API.
 */

// ── Open Side Panel on Action Click ────────────────────────────
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('[SW] setPanelBehavior error:', err));

// ── Dataset Bootstrapping ──────────────────────────────────────
async function loadBundledDataset() {
  try {
    const url = chrome.runtime.getURL('data/artemis2-dataset.json');
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const dataset = await resp.json();

    // Build lightweight search index: id → node, plus text tokens
    const index = {};
    const tokens = {}; // token → [nodeId, …]
    for (const node of dataset.nodes) {
      index[node.id] = node;
      const text = `${node.label} ${node.description} ${node.type}`.toLowerCase();
      const words = text.split(/\W+/).filter(Boolean);
      for (const w of words) {
        if (!tokens[w]) tokens[w] = [];
        if (!tokens[w].includes(node.id)) tokens[w].push(node.id);
      }
    }

    await chrome.storage.local.set({
      dataset,
      searchIndex: index,
      tokenIndex: tokens,
      datasetVersion: dataset.meta.version,
      lastLoaded: new Date().toISOString()
    });

    console.log('[SW] Dataset loaded and indexed:', dataset.nodes.length, 'nodes,', dataset.edges.length, 'edges');
  } catch (err) {
    console.error('[SW] Failed to load bundled dataset:', err);
  }
}

// Load on install and on every service-worker wake
chrome.runtime.onInstalled.addListener(() => {
  loadBundledDataset();
});

// Also re-hydrate when the worker restarts (edge case after idle kill)
loadBundledDataset();

// ── Message API ────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'SYNC_ONLINE') {
    // Phase 2 stub — replace with real endpoint fetch
    handleOnlineSync()
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // keep channel open for async response
  }

  if (msg.type === 'RELOAD_DATASET') {
    loadBundledDataset()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});

// ── Online Sync Stub (Phase 2) ────────────────────────────────
async function handleOnlineSync() {
  /*
   * TODO (Phase 2): Replace this stub with a real fetch to an
   * approved endpoint, e.g.:
   *
   * const resp = await fetch('https://api.example.com/artemis/dataset');
   * const fresh = await resp.json();
   * ... validate, merge, store ...
   *
   * For now we simply return a placeholder acknowledgement.
   */
  console.log('[SW] Online sync requested — stub active, no remote call made.');
  return {
    ok: true,
    synced: false,
    message: 'Online sync is not yet configured. Using bundled dataset.'
  };
}