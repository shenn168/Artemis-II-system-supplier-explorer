/* ═══════════════════════════════════════════════════════════════
   Artemis II Explorer — Side Panel Logic
   ═══════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  // ── DOM refs ──────────────────────────────────────────────────
  const $searchInput   = document.getElementById('search-input');
  const $filterBar     = document.getElementById('filter-bar');
  const $breadcrumb    = document.getElementById('breadcrumb');
  const $treeCtn       = document.getElementById('tree-container');
  const $listCtn       = document.getElementById('list-container');
  const $detailContent = document.getElementById('detail-content');
  const $statusText    = document.getElementById('status-text');
  const $datasetVer    = document.getElementById('dataset-version');
  const $btnSync       = document.getElementById('btn-sync');
  const $viewToggle    = document.getElementById('view-toggle');

  // ── State ─────────────────────────────────────────────────────
  let dataset      = null;   // full { meta, nodes, edges }
  let nodeMap      = {};     // id → node
  let tokenIndex   = {};     // token → [id, …]
  let edgeIndex    = { from: {}, to: {} }; // quick edge lookups
  let activeFilters = new Set();
  let breadcrumbTrail = [];
  let selectedId   = null;
  let currentView  = 'tree'; // 'tree' | 'list'

  const TYPE_ICONS = {
    mission:      '🚀',
    system:       '🛰️',
    component:    '🔩',
    organization: '🏢',
    contract:     '📄',
    source:       '📚'
  };

  const TYPE_ORDER = ['mission', 'system', 'component', 'organization', 'contract', 'source'];

  // ── Bootstrap ─────────────────────────────────────────────────
  init();

  async function init() {
    const stored = await chrome.storage.local.get(['dataset', 'tokenIndex', 'selectedId', 'breadcrumbTrail', 'activeFilters', 'currentView']);

    if (!stored.dataset) {
      $statusText.textContent = 'Dataset not yet loaded. Waiting…';
      // Retry after the SW finishes indexing
      setTimeout(init, 500);
      return;
    }

    dataset    = stored.dataset;
    tokenIndex = stored.tokenIndex || {};

    // Build runtime indexes
    dataset.nodes.forEach(n => { nodeMap[n.id] = n; });
    dataset.edges.forEach(e => {
      if (!edgeIndex.from[e.source]) edgeIndex.from[e.source] = [];
      if (!edgeIndex.to[e.target])   edgeIndex.to[e.target]   = [];
      edgeIndex.from[e.source].push(e);
      edgeIndex.to[e.target].push(e);
    });

    // Restore saved UI state
    if (stored.activeFilters)   activeFilters = new Set(stored.activeFilters);
    if (stored.breadcrumbTrail) breadcrumbTrail = stored.breadcrumbTrail;
    if (stored.selectedId)      selectedId = stored.selectedId;
    if (stored.currentView)     currentView = stored.currentView;

    $statusText.textContent = `${dataset.nodes.length} nodes · ${dataset.edges.length} edges`;
    $datasetVer.textContent = `v${dataset.meta.version}`;

    renderFilters();
    setActiveView(currentView);
    renderTree();
    renderList();

    if (selectedId && nodeMap[selectedId]) {
      renderDetail(selectedId);
      renderBreadcrumb();
    }

    bindEvents();
  }

  // ── Persist state helper ──────────────────────────────────────
  function saveState() {
    chrome.storage.local.set({
      selectedId,
      breadcrumbTrail,
      activeFilters: [...activeFilters],
      currentView
    });
  }

  // ── Event Binding ─────────────────────────────────────────────
  function bindEvents() {
    // Search
    let debounce;
    $searchInput.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        renderTree();
        renderList();
      }, 150);
    });

    // View toggle
    $viewToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('.toggle-btn');
      if (!btn) return;
      setActiveView(btn.dataset.view);
    });

    // Sync button
    $btnSync.addEventListener('click', async () => {
      $btnSync.classList.add('syncing');
      const resp = await chrome.runtime.sendMessage({ type: 'SYNC_ONLINE' });
      $btnSync.classList.remove('syncing');
      $statusText.textContent = resp.message || 'Sync complete';
      setTimeout(() => {
        $statusText.textContent = `${dataset.nodes.length} nodes · ${dataset.edges.length} edges`;
      }, 3000);
    });
  }

  // ── View Toggle ───────────────────────────────────────────────
  function setActiveView(view) {
    currentView = view;
    $viewToggle.querySelectorAll('.toggle-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    $treeCtn.classList.toggle('hidden', view !== 'tree');
    $listCtn.classList.toggle('hidden', view !== 'list');
    saveState();
  }

  // ── Filtering ─────────────────────────────────────────────────
  function renderFilters() {
    $filterBar.innerHTML = '';
    TYPE_ORDER.forEach(type => {
      const chip = document.createElement('button');
      chip.className = 'filter-chip' + (activeFilters.has(type) ? ' active' : '');
      chip.textContent = `${TYPE_ICONS[type]} ${type}`;
      chip.addEventListener('click', () => {
        if (activeFilters.has(type)) activeFilters.delete(type);
        else activeFilters.add(type);
        chip.classList.toggle('active');
        renderTree();
        renderList();
        saveState();
      });
      $filterBar.appendChild(chip);
    });
  }

  // ── Filtered + searched nodes ─────────────────────────────────
  function getVisibleNodes() {
    let nodes = dataset.nodes;

    // Filter by type
    if (activeFilters.size > 0) {
      nodes = nodes.filter(n => activeFilters.has(n.type));
    }

    // Search
    const q = $searchInput.value.trim().toLowerCase();
    if (q) {
      const qTokens = q.split(/\W+/).filter(Boolean);
      const matchedIds = new Set();
      qTokens.forEach(qt => {
        Object.keys(tokenIndex).forEach(tok => {
          if (tok.includes(qt)) {
            tokenIndex[tok].forEach(id => matchedIds.add(id));
          }
        });
      });
      nodes = nodes.filter(n => matchedIds.has(n.id));
    }

    return nodes;
  }

  // ── Tree View ─────────────────────────────────────────────────
  function renderTree() {
    $treeCtn.innerHTML = '';
    const visible = getVisibleNodes();
    const visibleIds = new Set(visible.map(n => n.id));

    // Build tree: mission → systems → components → orgs → contracts → sources
    // Use edges to determine parent-child
    const roots = visible.filter(n => n.type === 'mission');

    if (roots.length === 0) {
      // Flat fallback when mission is filtered out
      visible.forEach(n => {
        $treeCtn.appendChild(createTreeNode(n, visibleIds, 0));
      });
      return;
    }

    roots.forEach(root => {
      $treeCtn.appendChild(createTreeNode(root, visibleIds, 0));
    });

    // Show orphans that aren't reachable from roots
    const rendered = new Set();
    collectRendered($treeCtn, rendered);
    visible.forEach(n => {
      if (!rendered.has(n.id)) {
        $treeCtn.appendChild(createTreeNode(n, visibleIds, 0));
      }
    });
  }

  function collectRendered(el, set) {
    el.querySelectorAll('.tree-label').forEach(label => {
      const id = label.dataset.nodeId;
      if (id) set.add(id);
    });
  }

  function createTreeNode(node, visibleIds, depth) {
    const children = getOutgoingNodes(node.id).filter(c => visibleIds.has(c.id));
    const hasChildren = children.length > 0;

    const wrap = document.createElement('div');
    wrap.className = 'tree-node fade-in';

    // Label row
    const label = document.createElement('div');
    label.className = 'tree-label' + (selectedId === node.id ? ' selected' : '');
    label.dataset.nodeId = node.id;

    const toggle = document.createElement('span');
    toggle.className = 'tree-toggle' + (hasChildren ? ' open' : '');
    toggle.textContent = hasChildren ? '▶' : '';

    const icon = document.createElement('span');
    icon.className = 'tree-icon';
    icon.textContent = TYPE_ICONS[node.type] || '•';

    const text = document.createElement('span');
    text.className = 'tree-text';
    text.textContent = node.label;

    const badge = document.createElement('span');
    badge.className = 'tree-type-badge';
    badge.textContent = node.type;

    label.append(toggle, icon, text, badge);
    wrap.appendChild(label);

    // Children container
    if (hasChildren) {
      const childCtn = document.createElement('div');
      childCtn.className = 'tree-children';
      children.forEach(child => {
        childCtn.appendChild(createTreeNode(child, visibleIds, depth + 1));
      });
      wrap.appendChild(childCtn);

      // Toggle expand/collapse
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = toggle.classList.toggle('open');
        childCtn.classList.toggle('collapsed', !isOpen);
      });
    }

    // Selection
    label.addEventListener('click', () => selectNode(node.id));

    return wrap;
  }

  function getOutgoingNodes(sourceId) {
    const edges = edgeIndex.from[sourceId] || [];
    return edges
      .map(e => nodeMap[e.target])
      .filter(Boolean)
      .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  }

  // ── List View ─────────────────────────────────────────────────
  function renderList() {
    $listCtn.innerHTML = '';
    const visible = getVisibleNodes();

    visible
      .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.label.localeCompare(b.label))
      .forEach(node => {
        const card = document.createElement('div');
        card.className = 'list-card fade-in' + (selectedId === node.id ? ' selected' : '');

        const header = document.createElement('div');
        header.className = 'list-card-header';

        const icon = document.createElement('span');
        icon.className = 'list-card-icon';
        icon.textContent = TYPE_ICONS[node.type] || '•';

        const title = document.createElement('span');
        title.className = 'list-card-title';
        title.textContent = node.label;

        const badge = document.createElement('span');
        badge.className = 'tree-type-badge';
        badge.textContent = node.type;

        header.append(icon, title, badge);

        const desc = document.createElement('div');
        desc.className = 'list-card-desc';
        desc.textContent = node.description;

        card.append(header, desc);
        card.addEventListener('click', () => selectNode(node.id));
        $listCtn.appendChild(card);
      });
  }

  // ── Node Selection & Drill-Down ───────────────────────────────
  function selectNode(nodeId) {
    selectedId = nodeId;

    // Update breadcrumb trail
    const idx = breadcrumbTrail.indexOf(nodeId);
    if (idx >= 0) {
      breadcrumbTrail = breadcrumbTrail.slice(0, idx + 1);
    } else {
      breadcrumbTrail.push(nodeId);
    }

    renderDetail(nodeId);
    renderBreadcrumb();
    highlightSelected();
    saveState();
  }

  function highlightSelected() {
    // Tree
    $treeCtn.querySelectorAll('.tree-label').forEach(el => {
      el.classList.toggle('selected', el.dataset.nodeId === selectedId);
    });
    // List
    $listCtn.querySelectorAll('.list-card').forEach((card, i) => {
      const visible = getVisibleNodes()
        .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.label.localeCompare(b.label));
      if (visible[i]) {
        card.classList.toggle('selected', visible[i].id === selectedId);
      }
    });
  }

  // ── Breadcrumb ────────────────────────────────────────────────
  function renderBreadcrumb() {
    $breadcrumb.innerHTML = '';
    breadcrumbTrail.forEach((id, i) => {
      const node = nodeMap[id];
      if (!node) return;

      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'sep';
        sep.textContent = '›';
        $breadcrumb.appendChild(sep);
      }

      const crumb = document.createElement('span');
      const isLast = i === breadcrumbTrail.length - 1;
      crumb.className = isLast ? 'crumb-current' : 'crumb';
      crumb.textContent = `${TYPE_ICONS[node.type] || ''} ${node.label}`;

      if (!isLast) {
        crumb.addEventListener('click', () => selectNode(id));
      }

      $breadcrumb.appendChild(crumb);
    });
  }

  // ── Detail Panel ──────────────────────────────────────────────
  function renderDetail(nodeId) {
    const node = nodeMap[nodeId];
    if (!node) return;

    $detailContent.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'detail-card fade-in';

    // ── Header
    const header = document.createElement('div');
    header.className = 'detail-header';

    const icon = document.createElement('span');
    icon.className = 'detail-icon';
    icon.textContent = TYPE_ICONS[node.type] || '•';

    const headerText = document.createElement('div');

    const title = document.createElement('div');
    title.className = 'detail-title';
    title.textContent = node.label;

    const typeBadge = document.createElement('span');
    typeBadge.className = `detail-type ${node.type}`;
    typeBadge.textContent = node.type;

    headerText.append(title, typeBadge);
    header.append(icon, headerText);
    card.appendChild(header);

    // ── Description
    if (node.description) {
      const desc = document.createElement('div');
      desc.className = 'detail-desc';
      desc.textContent = node.description;
      card.appendChild(desc);
    }

    // ── Properties
    if (node.properties && Object.keys(node.properties).length > 0) {
      const section = createSection('Properties');
      const grid = document.createElement('div');
      grid.className = 'prop-grid';
      Object.entries(node.properties).forEach(([k, v]) => {
        const key = document.createElement('span');
        key.className = 'prop-key';
        key.textContent = formatKey(k);
        const val = document.createElement('span');
        val.className = 'prop-val';
        val.textContent = typeof v === 'object' ? JSON.stringify(v) : String(v);
        grid.append(key, val);
      });
      section.appendChild(grid);
      card.appendChild(section);
    }

    // ── Relationships (outgoing)
    const outEdges = edgeIndex.from[nodeId] || [];
    if (outEdges.length > 0) {
      const section = createSection('Relationships →');
      const list = document.createElement('div');
      list.className = 'rel-list';
      outEdges.forEach(edge => {
        const target = nodeMap[edge.target];
        if (!target) return;
        list.appendChild(createRelChip(edge, target, '→'));
      });
      section.appendChild(list);
      card.appendChild(section);
    }

    // ── Relationships (incoming)
    const inEdges = edgeIndex.to[nodeId] || [];
    if (inEdges.length > 0) {
      const section = createSection('← Referenced By');
      const list = document.createElement('div');
      list.className = 'rel-list';
      inEdges.forEach(edge => {
        const src = nodeMap[edge.source];
        if (!src) return;
        list.appendChild(createRelChip(edge, src, '←'));
      });
      section.appendChild(list);
      card.appendChild(section);
    }

    // ── Source Provenance
    if (node.source) {
      const section = createSection('Source Provenance');
      const box = document.createElement('div');
      box.className = 'source-box';

      const sIcon = document.createElement('span');
      sIcon.className = 'source-icon';
      sIcon.textContent = '📎';

      const info = document.createElement('div');
      const nameEl = document.createElement('div');
      nameEl.textContent = node.source.name || '';

      if (node.source.url) {
        const link = document.createElement('a');
        link.className = 'source-link';
        link.href = node.source.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = node.source.url;
        info.appendChild(nameEl);
        info.appendChild(link);
      } else {
        info.appendChild(nameEl);
      }

      if (node.source.retrieved) {
        const ret = document.createElement('div');
        ret.className = 'source-retrieved';
        ret.textContent = `Retrieved: ${node.source.retrieved}`;
        info.appendChild(ret);
      }

      box.append(sIcon, info);
      section.appendChild(box);
      card.appendChild(section);
    }

    $detailContent.appendChild(card);
  }

  function createSection(titleText) {
    const section = document.createElement('div');
    section.className = 'detail-section';
    const title = document.createElement('div');
    title.className = 'detail-section-title';
    title.textContent = titleText;
    section.appendChild(title);
    return section;
  }

  function createRelChip(edge, linkedNode, direction) {
    const chip = document.createElement('div');
    chip.className = 'rel-chip';

    const arrow = document.createElement('span');
    arrow.className = 'rel-arrow';
    arrow.textContent = direction;

    const rType = document.createElement('span');
    rType.className = 'rel-type';
    rType.textContent = edge.relationship;

    const ic = document.createElement('span');
    ic.textContent = TYPE_ICONS[linkedNode.type] || '•';

    const lbl = document.createElement('span');
    lbl.className = 'rel-label';
    lbl.textContent = `${linkedNode.label}`;

    chip.append(arrow, rType, ic, lbl);
    chip.addEventListener('click', () => selectNode(linkedNode.id));
    return chip;
  }

  // ── Helpers ───────────────────────────────────────────────────
  function formatKey(key) {
    return key
      .replace(/_/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }

})();