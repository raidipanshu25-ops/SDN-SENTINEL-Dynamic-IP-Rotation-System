/* ══════════════════════════════════════════════════════════════
   SDN Moving Target Defense — Universal Controller & Simulator
   Dual Mode: Live Node.js Proxy + Autonomous Cloud Simulator (Vercel)
   ══════════════════════════════════════════════════════════════ */

// ── State ─────────────────────────────────────────────────────
let state = {
  servers: [],
  flowTable: [],
  shuffleHistory: [],
  attackLog: [],
  config: {
    mutationInterval: 30000,
    strategy: 'random',
    proxyPortStart: 4001,
    proxyPortEnd: 4020,
    activeProxyCount: 3,
    backendHost: 'localhost',
    backendPort: 5000,
    vipPoolStart: '10.200.0.1',
    vipPoolSize: 254,
  },
  stats: {
    totalShuffles: 0,
    activeServers: 6,
    totalFlowRules: 6,
    vipPoolUsed: 6,
    vipPoolTotal: 254,
    isRunning: true,
    totalProxiedRequests: 0,
    attacksBlocked: 0,
  },
  proxy: {
    activePorts: [],
    allPorts: [],
    backendPort: 5000,
    backendHost: 'localhost',
    backendTarget: null,
    totalRequests: 0,
  },
};

let ws = null;
let isRunning = true;
let isCloudMode = false;
let wsAttemptCount = 0;
let localTimer = null;
let localAttackTimer = null;
let changedVIPs = new Set();
let usedVIPs = new Set();
let vipPool = [];

// ── VIP Pool Generator (Client Engine) ────────────────────────
function generateVIPPool() {
  const pool = [];
  const base = [10, 200, 0, 1];
  for (let i = 0; i < 254; i++) {
    const octet4 = (base[3] + i) % 256;
    const octet3 = base[2] + Math.floor((base[3] + i) / 256);
    pool.push(`${base[0]}.${base[1]}.${octet3}.${octet4}`);
  }
  return pool;
}
vipPool = generateVIPPool();

function pickRandomVIP() {
  const available = vipPool.filter(ip => !usedVIPs.has(ip));
  if (available.length === 0) {
    usedVIPs.clear();
    state.servers.forEach(s => usedVIPs.add(s.virtualIP));
    const retry = vipPool.filter(ip => !usedVIPs.has(ip));
    return retry[Math.floor(Math.random() * retry.length)] || '10.200.0.1';
  }
  return available[Math.floor(Math.random() * available.length)];
}

// ── Default Demo Initializer ──────────────────────────────────
function initLocalSimulationState() {
  const defaultServers = [
    { id: 'web-srv',  name: 'Web Server',      realIP: '192.168.1.10', role: 'web',      weight: 3, virtualIP: '10.200.0.14', packets: 4820, status: 'active', shuffleCount: 0 },
    { id: 'api-gw',   name: 'API Gateway',     realIP: '192.168.1.20', role: 'api',      weight: 5, virtualIP: '10.200.0.52', packets: 9340, status: 'active', shuffleCount: 0 },
    { id: 'db-srv',   name: 'Database Master', realIP: '192.168.1.30', role: 'database', weight: 2, virtualIP: '10.200.0.88', packets: 2110, status: 'active', shuffleCount: 0 },
    { id: 'auth-srv', name: 'Auth Service',    realIP: '192.168.1.40', role: 'auth',     weight: 4, virtualIP: '10.200.0.103',packets: 6240, status: 'active', shuffleCount: 0 },
    { id: 'fs-srv',   name: 'File Storage',    realIP: '192.168.1.50', role: 'storage',  weight: 1, virtualIP: '10.200.0.147',packets: 1450, status: 'active', shuffleCount: 0 },
    { id: 'cache-srv',name: 'Cache Server',    realIP: '192.168.1.60', role: 'cache',    weight: 2, virtualIP: '10.200.0.199',packets: 7890, status: 'active', shuffleCount: 0 },
  ];

  usedVIPs.clear();
  defaultServers.forEach(s => usedVIPs.add(s.virtualIP));
  state.servers = defaultServers;

  // Pick initial random active proxy ports
  const allP = [];
  for (let p = 4001; p <= 4020; p++) allP.push(p);
  const shuffledP = [...allP].sort(() => Math.random() - 0.5);
  const activeNums = shuffledP.slice(0, 3);

  state.proxy.activePorts = activeNums.map(p => ({
    port: p,
    url: `http://localhost:${p}`,
    traffic: { requests: 0, bytes: 0 },
    active: true,
  }));

  state.stats.activeServers = state.servers.length;
  state.stats.totalFlowRules = state.servers.length;
  state.stats.vipPoolUsed = usedVIPs.size;
  state.stats.isRunning = true;
  isRunning = true;
}

// ── WebSocket & Backend Connection ───────────────────────────
function connect() {
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';

  try {
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => {
      console.log('[SDN Controller] Connected to live Node.js backend');
      isCloudMode = false;
      updateModeBadge('live');
      updateConnectionStatus(true);
      if (localTimer) clearInterval(localTimer);
      if (localAttackTimer) clearTimeout(localAttackTimer);
    };

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        handleMessage(msg);
      } catch (err) {
        console.error('Error parsing WS message', err);
      }
    };

    ws.onclose = () => {
      wsAttemptCount++;
      updateConnectionStatus(false);

      // If on Vercel or if Node backend not found after first attempt, engage cloud simulation mode
      if (!isLocalHost || wsAttemptCount >= 1) {
        if (!isCloudMode) {
          enableCloudSimulationMode();
        }
      }
      if (isLocalHost) {
        setTimeout(connect, 3000);
      }
    };

    ws.onerror = () => {
      if (!isCloudMode && (!isLocalHost || wsAttemptCount >= 1)) {
        enableCloudSimulationMode();
      }
    };
  } catch (e) {
    enableCloudSimulationMode();
  }
}

function enableCloudSimulationMode() {
  isCloudMode = true;
  console.log('[SDN Controller] Switched to Cloud Simulation Mode (Vercel Ready)');
  updateModeBadge('cloud');
  updateConnectionStatus(true, 'Cloud Simulator');
  
  if (state.servers.length === 0) {
    initLocalSimulationState();
  }
  startClientSimulationEngine();
  renderAll();
}

function updateModeBadge(mode) {
  const badge = document.getElementById('modeBadge');
  if (!badge) return;
  if (mode === 'live') {
    badge.textContent = '● Live Node Controller';
    badge.className = 'mode-badge';
  } else {
    badge.textContent = '● Cloud Simulator (Vercel)';
    badge.className = 'mode-badge cloud';
  }
}

function updateConnectionStatus(connected, customText) {
  const el = document.getElementById('connectionStatus');
  if (!el) return;
  if (connected) {
    el.classList.add('connected');
    el.querySelector('.conn-text').textContent = customText || 'Connected';
  } else {
    el.classList.remove('connected');
    el.querySelector('.conn-text').textContent = 'Connecting…';
  }
}

function send(action) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ action }));
  } else {
    // Client-side simulation fallback
    switch (action) {
      case 'start':
        startClientSimulationEngine();
        break;
      case 'stop':
        stopClientSimulationEngine();
        break;
      case 'shuffle-now':
        clientSideShuffle();
        break;
      case 'attack-now':
        clientSideAttack();
        break;
    }
  }
}

// ── Client-Side Simulation Engine ─────────────────────────────
function startClientSimulationEngine() {
  isRunning = true;
  state.stats.isRunning = true;
  renderControls();

  if (localTimer) clearInterval(localTimer);
  const interval = state.config.mutationInterval || 30000;
  localTimer = setInterval(() => {
    if (isRunning) clientSideShuffle();
  }, interval);

  const scheduleNextAttack = () => {
    if (!isRunning) return;
    clientSideAttack();
    localAttackTimer = setTimeout(scheduleNextAttack, 12000 + Math.random() * 18000);
  };
  if (localAttackTimer) clearTimeout(localAttackTimer);
  localAttackTimer = setTimeout(scheduleNextAttack, 6000);
}

function stopClientSimulationEngine() {
  isRunning = false;
  state.stats.isRunning = false;
  if (localTimer) clearInterval(localTimer);
  if (localAttackTimer) clearTimeout(localAttackTimer);
  renderControls();
}

function clientSideShuffle() {
  state.stats.totalShuffles++;
  const timestamp = Date.now();
  const changes = [];

  state.servers.forEach(srv => {
    const oldVIP = srv.virtualIP;
    usedVIPs.delete(oldVIP);
    const newVIP = pickRandomVIP();
    srv.virtualIP = newVIP;
    srv.shuffleCount = (srv.shuffleCount || 0) + 1;
    srv.packets = (srv.packets || 1000) + Math.floor(Math.random() * 800 + 100);
    usedVIPs.add(newVIP);
    changedVIPs.add(srv.id);

    changes.push({
      serverId: srv.id,
      serverName: srv.name,
      realIP: srv.realIP,
      oldVIP,
      newVIP,
      role: srv.role,
    });
  });

  // Pick new active proxy ports
  const oldPorts = (state.proxy.activePorts || []).map(p => p.port || p);
  const allP = [];
  for (let p = 4001; p <= 4020; p++) allP.push(p);
  const available = allP.filter(p => !oldPorts.includes(p));
  const newPortNums = [...available].sort(() => Math.random() - 0.5).slice(0, 3);

  state.proxy.activePorts = newPortNums.map(p => ({
    port: p,
    url: `http://localhost:${p}`,
    traffic: { requests: 0, bytes: 0 },
    active: true,
  }));

  const shuffleEvent = {
    id: `shf-${state.stats.totalShuffles}`,
    timestamp,
    strategy: state.config.strategy,
    changes,
    totalServers: state.servers.length,
    proxyPorts: {
      newPorts: newPortNums,
      oldPorts,
      totalProxiedRequests: state.stats.totalProxiedRequests,
    },
  };

  state.shuffleHistory.unshift(shuffleEvent);
  if (state.shuffleHistory.length > 20) state.shuffleHistory.pop();

  renderAll();
  setTimeout(() => { changedVIPs.clear(); }, 800);
}

function clientSideAttack() {
  const commonPorts = [22, 80, 443, 3306, 5432, 8080, 8443, 6379];
  const scanResults = [];
  const discovered = [];
  const activePortNums = (state.proxy.activePorts || []).map(p => p.port || p);

  for (let i = 0; i < 12; i++) {
    const targetPort = 4001 + Math.floor(Math.random() * 20);
    const isUp = activePortNums.includes(targetPort);
    const ports = [];
    if (isUp) {
      ports.push({ port: targetPort, state: 'open', service: 'http-proxy' });
      discovered.push(targetPort);
    }
    scanResults.push({
      targetIP: `10.200.0.${targetPort - 4000}`,
      targetPort,
      status: isUp ? 'host-up' : 'host-down',
      ports,
      responseTime: isUp ? Math.floor(Math.random() * 30 + 5) : null,
    });
  }

  const attackEvent = {
    id: `atk-${Math.random().toString(36).substring(2, 7)}`,
    timestamp: Date.now(),
    type: 'port-scan',
    scannedIPs: scanResults.length,
    discoveredHosts: discovered.length,
    discoveredPorts: discovered,
    results: scanResults,
    effectiveness: activePortNums.length > 0
      ? Math.round((discovered.length / activePortNums.length) * 100)
      : 0,
  };

  state.attackLog.unshift(attackEvent);
  if (state.attackLog.length > 10) state.attackLog.pop();
  state.stats.attacksBlocked = (state.stats.attacksBlocked || 0) + 1;

  renderAttackLog();
  renderStats();
}

// ── Message Handler ───────────────────────────────────────────
function handleMessage(msg) {
  switch (msg.type) {
    case 'init':
      state = msg.data;
      isRunning = state.stats.isRunning;
      renderAll();
      break;
    case 'shuffle':
      state.shuffleHistory.unshift(msg.data);
      if (state.shuffleHistory.length > 20) state.shuffleHistory.pop();
      msg.data.changes.forEach(c => {
        const srv = state.servers.find(s => s.id === c.serverId);
        if (srv) {
          srv.virtualIP = c.newVIP;
          srv.shuffleCount = (srv.shuffleCount || 0) + 1;
        }
        changedVIPs.add(c.serverId);
      });
      state.stats.totalShuffles = (state.stats.totalShuffles || 0) + 1;
      if (msg.data.proxyPorts) {
        state.proxy.activePorts = msg.data.proxyPorts.newPorts
          ? msg.data.proxyPorts.newPorts.map(p => ({ port: p, active: true, traffic: { requests: 0, bytes: 0 } }))
          : [];
        state.stats.totalProxiedRequests = msg.data.proxyPorts.totalProxiedRequests || 0;
      }
      renderAll();
      setTimeout(() => { changedVIPs.clear(); }, 800);
      break;
    case 'attack':
      state.attackLog.unshift(msg.data);
      if (state.attackLog.length > 10) state.attackLog.pop();
      state.stats.attacksBlocked = (state.stats.attacksBlocked || 0) + 1;
      renderAttackLog();
      renderStats();
      break;
    case 'proxy-shuffle':
      if (msg.data) {
        state.proxy.activePorts = msg.data.newPorts
          ? msg.data.newPorts.map(p => ({ port: p, active: true, traffic: { requests: 0, bytes: 0 } }))
          : [];
        state.stats.totalProxiedRequests = msg.data.totalProxiedRequests || 0;
      }
      renderProxyPorts();
      break;
    case 'target-changed':
      if (msg.data) {
        state.proxy.backendTarget = msg.data.target;
      }
      renderTargetInfo();
      break;
    case 'server-added':
      state.servers.push(msg.data);
      renderAll();
      break;
    case 'server-removed':
      state.servers = state.servers.filter(s => s.id !== msg.data.id);
      renderAll();
      break;
    case 'config-updated':
      state.config = msg.data;
      renderControls();
      break;
    case 'started':
      isRunning = true;
      state.stats.isRunning = true;
      if (msg.data && msg.data.activeProxyPorts) {
        state.proxy.activePorts = msg.data.activeProxyPorts.map(p => ({
          port: p, active: true, traffic: { requests: 0, bytes: 0 }
        }));
      }
      renderControls();
      renderProxyPorts();
      break;
    case 'stopped':
      isRunning = false;
      state.stats.isRunning = false;
      state.proxy.activePorts = [];
      renderControls();
      renderProxyPorts();
      break;
  }
}

// ── Render All ────────────────────────────────────────────────
function renderAll() {
  renderStats();
  renderFlowTable();
  renderTopology();
  renderShuffleHistory();
  renderAttackLog();
  renderControls();
  renderProxyPorts();
  renderTargetInfo();
}

// ── Stats ─────────────────────────────────────────────────────
function renderStats() {
  const s = state.stats || {};
  setText('statServers', s.activeServers ?? state.servers.length);
  setText('statFlows', s.totalFlowRules ?? state.servers.length);
  setText('statPool', `${s.vipPoolUsed ?? state.servers.length}/${s.vipPoolTotal ?? 254}`);
  setText('statAttacks', s.attacksBlocked ?? state.attackLog.length);
  setText('shuffleCountHeader', s.totalShuffles ?? 0);
  setText('intervalHeader', `${(state.config.mutationInterval || 30000) / 1000}s`);
  setText('proxyReqCount', s.totalProxiedRequests ?? 0);
}

// ── Controls ──────────────────────────────────────────────────
function renderControls() {
  const btn = document.getElementById('btnToggle');
  const chip = document.getElementById('statusChip');
  if (isRunning) {
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="4" height="12" rx="1"/><rect x="9" y="2" width="4" height="12" rx="1"/></svg> Pause`;
    chip.classList.add('active');
    chip.querySelector('.label').textContent = 'Running';
  } else {
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><polygon points="4,2 14,8 4,14"/></svg> Start`;
    chip.classList.remove('active');
    chip.querySelector('.label').textContent = 'Paused';
  }

  const stratSel = document.getElementById('strategySelect');
  if (state.config.strategy && stratSel.value !== state.config.strategy) {
    stratSel.value = state.config.strategy;
  }
  document.getElementById('shuffleStrategyBadge').textContent = state.config.strategy || 'random';
}

// ── Target Info ───────────────────────────────────────────────
function renderTargetInfo() {
  const proxy = state.proxy || {};
  const target = proxy.backendTarget || `http://localhost:${proxy.backendPort || 5000}`;
  const isDefault = !proxy.backendTarget || target.includes('localhost:5000');
  const label = isDefault ? `${target} (Built-in Demo)` : target;
  setText('currentTargetUrl', label);
}

// ── Proxy Ports ───────────────────────────────────────────────
function renderProxyPorts() {
  const proxy = state.proxy || {};
  const activePorts = proxy.activePorts || [];
  const activePortNumbers = activePorts.map(p => p.port || p);

  const grid = document.getElementById('proxyPortGrid');
  if (grid) {
    const startPort = state.config.proxyPortStart || 4001;
    const endPort = state.config.proxyPortEnd || 4020;
    let html = '';
    for (let p = startPort; p <= endPort; p++) {
      const isActive = activePortNumbers.includes(p);
      const cls = isActive ? 'proxy-port active' : 'proxy-port inactive';
      html += `<div class="${cls}" data-port="${p}" data-active="${isActive}" title="Port ${p}${isActive ? ' — ACTIVE (Click to test)' : ' — CLOSED (Click to test)'}">
        <span class="pp-number">${p}</span>
        <span class="pp-status">${isActive ? '● OPEN' : '○ CLOSED'}</span>
      </div>`;
    }
    grid.innerHTML = html;

    // Attach click listeners to all port tiles (both active and closed for interactive demo!)
    grid.querySelectorAll('.proxy-port').forEach(el => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        const port = parseInt(el.getAttribute('data-port'));
        const isActive = el.getAttribute('data-active') === 'true';
        openPortSimulator(port, isActive);
      });
    });
  }

  // Try-it section
  const tryLinks = document.getElementById('proxyTryLinks');
  if (tryLinks) {
    if (activePortNumbers.length > 0) {
      tryLinks.innerHTML = activePortNumbers.map(p =>
        `<button class="proxy-link" style="border:none; cursor:pointer;" onclick="openPortSimulator(${p}, true)">
          <span class="pl-port">localhost:${p}</span>
          <span class="pl-arrow">⚡ Test</span>
        </button>`
      ).join('');
    } else {
      tryLinks.innerHTML = '<span class="empty-state">Start the controller to open proxy ports</span>';
    }
  }
}

// ── Interactive Port Simulator Modal ──────────────────────────
function openPortSimulator(port, isActive) {
  const modal = document.getElementById('testModal');
  const modalPortLabel = document.getElementById('modalPortLabel');
  const modalBody = document.getElementById('modalBody');

  modalPortLabel.textContent = `Port ${port}`;

  if (isActive) {
    state.stats.totalProxiedRequests = (state.stats.totalProxiedRequests || 0) + 1;
    renderStats();

    const targetUrl = state.proxy.backendTarget || `http://localhost:${state.proxy.backendPort || 5000}`;
    const assignedServer = state.servers[port % state.servers.length] || state.servers[0];

    modalBody.innerHTML = `
      <div class="modal-status-card success">
        <div>
          <strong style="font-size:1.05rem;">✅ Connection Established — 200 OK</strong>
          <div style="font-size:0.8rem; margin-top:2px; opacity:0.9;">Traffic safely proxied through dynamic MTD port ${port}</div>
        </div>
        <span class="badge badge-live">● ROUTED</span>
      </div>

      <div class="modal-details-grid">
        <div class="modal-kv">
          <div class="k">Inbound Virtual Port</div>
          <div class="v" style="color:var(--green); font-weight:700;">:${port}</div>
        </div>
        <div class="modal-kv">
          <div class="k">Backend Real Target</div>
          <div class="v">${assignedServer ? assignedServer.realIP : '192.168.1.10'} (${targetUrl})</div>
        </div>
        <div class="modal-kv">
          <div class="k">SDN NAT Translation</div>
          <div class="v">${assignedServer ? assignedServer.virtualIP : '10.200.0.1'} → Real IP</div>
        </div>
        <div class="modal-kv">
          <div class="k">Latency / Overhead</div>
          <div class="v">${Math.floor(Math.random() * 4 + 2)}ms (Transparent)</div>
        </div>
      </div>

      <div class="modal-footer-msg">
        🛡️ <strong>Moving Target Defense Active:</strong> Legitimate clients reaching port <strong>${port}</strong> are dynamically decrypted and routed to the hidden backend server. On the next shuffle (in ${(state.config.mutationInterval || 30000) / 1000}s), this port will close and rotate.
      </div>
    `;
  } else {
    modalBody.innerHTML = `
      <div class="modal-status-card rejected">
        <div>
          <strong style="font-size:1.05rem;">⛔ Connection Refused — ERR_CONNECTION_REFUSED</strong>
          <div style="font-size:0.8rem; margin-top:2px; opacity:0.9;">Port ${port} is currently closed / rotated away by SDN Controller</div>
        </div>
        <span class="badge badge-red">● DROPPED</span>
      </div>

      <div class="modal-details-grid">
        <div class="modal-kv">
          <div class="k">Target Port</div>
          <div class="v" style="color:var(--red); font-weight:700;">:${port} (INACTIVE)</div>
        </div>
        <div class="modal-kv">
          <div class="k">SDN Action</div>
          <div class="v">DROP / TCP RST</div>
        </div>
        <div class="modal-kv">
          <div class="k">Attacker Status</div>
          <div class="v">Reconnaissance Outdated</div>
        </div>
        <div class="modal-kv">
          <div class="k">Real Backend Status</div>
          <div class="v" style="color:var(--green);">100% Safe (Hidden)</div>
        </div>
      </div>

      <div class="modal-footer-msg">
        🎯 <strong>Why this happens:</strong> An adversary who previously discovered port <strong>${port}</strong> now finds it completely dead. The SDN controller has already migrated valid services to other unpredictable ports.
      </div>
    `;
  }

  modal.style.display = 'flex';
}

function closeTestModal() {
  const modal = document.getElementById('testModal');
  if (modal) modal.style.display = 'none';
}

// ── Flow Table ────────────────────────────────────────────────
function renderFlowTable() {
  const tbody = document.getElementById('flowTableBody');
  tbody.innerHTML = state.servers.map(srv => {
    const isChanged = changedVIPs.has(srv.id);
    const roleClass = `role-${srv.role || 'generic'}`;
    return `<tr>
      <td><span class="role-badge ${roleClass}">${srv.role || 'generic'}</span> ${escHtml(srv.name)}</td>
      <td><span class="ip-cell ip-real">${srv.realIP}</span></td>
      <td class="arrow">→</td>
      <td><span class="ip-cell ip-virtual ${isChanged ? 'changing' : ''}">${srv.virtualIP}</span></td>
      <td>${(srv.weight || 1) * 100}</td>
      <td>${formatNum(srv.packets || 1200)}</td>
    </tr>`;
  }).join('');
}

// ── Shuffle History ───────────────────────────────────────────
function renderShuffleHistory() {
  const el = document.getElementById('shuffleHistoryList');
  if (!state.shuffleHistory || state.shuffleHistory.length === 0) {
    el.innerHTML = '<div class="empty-state">Waiting for first shuffle…</div>';
    return;
  }
  el.innerHTML = state.shuffleHistory.slice(0, 15).map(ev => {
    const time = new Date(ev.timestamp).toLocaleTimeString();
    const changesHtml = ev.changes.slice(0, 4).map(c =>
      `<div class="se-change">${escHtml(c.serverName)}: <span class="old">${c.oldVIP}</span> → <span class="new">${c.newVIP}</span></div>`
    ).join('');
    const more = ev.changes.length > 4 ? `<div class="se-change">…and ${ev.changes.length - 4} more</div>` : '';
    const portInfo = ev.proxyPorts
      ? `<div class="se-ports">Active Proxy Ports: ${ev.proxyPorts.newPorts ? ev.proxyPorts.newPorts.join(', ') : '—'}</div>`
      : '';
    return `<div class="shuffle-event">
      <div class="se-header">
        <span class="se-id">${ev.id}</span>
        <span class="se-time">${time}</span>
      </div>
      <div class="se-changes">${changesHtml}${more}</div>
      ${portInfo}
    </div>`;
  }).join('');
}

// ── Attack Log ────────────────────────────────────────────────
function renderAttackLog() {
  const el = document.getElementById('attackLogList');
  if (!state.attackLog || state.attackLog.length === 0) {
    el.innerHTML = '<div class="empty-state">No scans yet…</div>';
    return;
  }
  el.innerHTML = state.attackLog.slice(0, 10).map(ev => {
    const time = new Date(ev.timestamp).toLocaleTimeString();
    const effClass = ev.effectiveness < 30 ? 'eff-low' : ev.effectiveness < 60 ? 'eff-med' : 'eff-high';
    const resultsHtml = ev.results.slice(0, 5).map(r => {
      const statusClass = r.status === 'host-up' ? 'host-up' : r.status === 'filtered' ? 'filtered' : 'host-down';
      const ports = r.ports && r.ports.length > 0
        ? r.ports.map(p => `${p.port}/${p.state}`).join(', ')
        : 'none';
      const portLabel = r.targetPort ? `:${r.targetPort}` : '';
      return `<div class="ae-result"><span class="${statusClass}">[${r.status}]</span> ${r.targetIP}${portLabel} → ${ports}</div>`;
    }).join('');
    const more = ev.results.length > 5 ? `<div class="ae-result">…${ev.results.length - 5} more probe targets</div>` : '';

    return `<div class="attack-event">
      <div class="ae-header">
        <span class="ae-id">${ev.id} — ${ev.type}</span>
        <span class="ae-time">${time}</span>
      </div>
      <div class="ae-stats">
        <span class="ae-stat">Scanned: <strong>${ev.scannedIPs}</strong></span>
        <span class="ae-stat">Discovered: <strong>${ev.discoveredHosts}</strong></span>
        <span class="ae-effectiveness ${effClass}">Defense Success: ${100 - ev.effectiveness}%</span>
      </div>
      <div class="ae-results">${resultsHtml}${more}</div>
    </div>`;
  }).join('');
}

// ── Topology Canvas ───────────────────────────────────────────
const ROLE_COLORS = {
  web: '#3b82f6', api: '#7c3aed', database: '#f59e0b',
  auth: '#ef4444', storage: '#10b981', cache: '#0891b2', generic: '#64748b',
};

function renderTopology() {
  const canvas = document.getElementById('topologyCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  canvas.style.width = rect.width + 'px';
  canvas.style.height = rect.height + 'px';
  ctx.scale(dpr, dpr);

  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H / 2;

  const servers = state.servers || [];
  const n = servers.length;
  if (n === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No servers configured', cx, cy);
    return;
  }

  const rx = Math.min(W * 0.38, 260);
  const ry = Math.min(H * 0.36, 140);
  const positions = servers.map((srv, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry, server: srv };
  });

  const time = Date.now();
  positions.forEach(pos => {
    const isChanged = changedVIPs.has(pos.server.id);
    const color = ROLE_COLORS[pos.server.role] || ROLE_COLORS.generic;

    ctx.save();
    ctx.strokeStyle = isChanged ? '#f59e0b' : '#cbd5e1';
    ctx.lineWidth = isChanged ? 2 : 1;
    ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = -(time / 60) % 20;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.restore();

    const progress = ((time / 2000) % 1);
    const dotX = cx + (pos.x - cx) * progress;
    const dotY = cy + (pos.y - cy) * progress;
    ctx.save();
    ctx.fillStyle = isChanged ? '#f59e0b' : color;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Center SDN Controller node
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3b82f6';
  ctx.font = 'bold 9px IBM Plex Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SDN', cx, cy - 4);
  ctx.font = '7px IBM Plex Mono, monospace';
  ctx.fillStyle = '#64748b';
  ctx.fillText('MTD', cx, cy + 6);
  ctx.restore();

  // Server nodes
  positions.forEach(pos => {
    const srv = pos.server;
    const isChanged = changedVIPs.has(srv.id);
    const color = ROLE_COLORS[srv.role] || ROLE_COLORS.generic;
    const nodeR = 18;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = isChanged ? '#f59e0b' : color;
    ctx.lineWidth = isChanged ? 2.5 : 1.5;
    ctx.shadowColor = 'rgba(0,0,0,.08)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, nodeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = isChanged ? '#f59e0b' : color;
    ctx.font = 'bold 11px IBM Plex Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(srv.role ? srv.role[0].toUpperCase() : 'S', pos.x, pos.y);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.font = '500 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(srv.name, pos.x, pos.y + nodeR + 14);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = isChanged ? '#f59e0b' : '#64748b';
    ctx.font = '9px IBM Plex Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(srv.virtualIP, pos.x, pos.y + nodeR + 26);
    ctx.restore();
  });
}

function animateTopology() {
  renderTopology();
  requestAnimationFrame(animateTopology);
}

// ── UI Actions ────────────────────────────────────────────────
function toggleController() {
  send(isRunning ? 'stop' : 'start');
}

function manualShuffle() {
  send('shuffle-now');
}

function simulateAttack() {
  send('attack-now');
}

function updateStrategy() {
  const strategy = document.getElementById('strategySelect').value;
  state.config.strategy = strategy;
  document.getElementById('shuffleStrategyBadge').textContent = strategy;
  if (!isCloudMode && ws && ws.readyState === WebSocket.OPEN) {
    fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy }),
    }).catch(() => {});
  }
}

function updateInterval() {
  const mutationInterval = parseInt(document.getElementById('intervalSelect').value);
  state.config.mutationInterval = mutationInterval;
  renderStats();
  if (isCloudMode) {
    startClientSimulationEngine();
  } else if (ws && ws.readyState === WebSocket.OPEN) {
    fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mutationInterval }),
    }).catch(() => {});
  }
}

function addServer(e) {
  e.preventDefault();
  const name = document.getElementById('newName').value.trim();
  const realIP = document.getElementById('newIP').value.trim();
  const role = document.getElementById('newRole').value;

  if (!name || !realIP) return;

  if (!isCloudMode && ws && ws.readyState === WebSocket.OPEN) {
    fetch('/api/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, realIP, role }),
    }).then(() => {
      document.getElementById('newName').value = '';
      document.getElementById('newIP').value = '';
    }).catch(() => {});
  } else {
    // Client-side addition
    const virtualIP = pickRandomVIP();
    usedVIPs.add(virtualIP);
    const newServer = {
      id: `srv-${Math.random().toString(36).substring(2, 6)}`,
      name,
      realIP,
      virtualIP,
      role,
      weight: 1,
      packets: 100,
      status: 'active',
      shuffleCount: 0,
    };
    state.servers.push(newServer);
    state.stats.activeServers = state.servers.length;
    state.stats.totalFlowRules = state.servers.length;
    state.stats.vipPoolUsed = usedVIPs.size;
    renderAll();
    document.getElementById('newName').value = '';
    document.getElementById('newIP').value = '';
  }
}

function changeTarget(e) {
  e.preventDefault();
  const target = document.getElementById('targetInput').value.trim();
  if (!target) return;

  state.proxy.backendTarget = target;
  renderTargetInfo();
  document.getElementById('targetInput').value = '';

  if (!isCloudMode && ws && ws.readyState === WebSocket.OPEN) {
    fetch('/api/target', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    }).catch(() => {});
  }
}

function resetTarget() {
  state.proxy.backendTarget = null;
  renderTargetInfo();
  document.getElementById('targetInput').value = '';

  if (!isCloudMode && ws && ws.readyState === WebSocket.OPEN) {
    fetch('/api/target', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: null }),
    }).catch(() => {});
  }
}

// ── Sidebar Active Item Switcher ──────────────────────────────
document.querySelectorAll('.sidebar-nav .nav-item').forEach(link => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(n => n.classList.remove('active'));
    link.classList.add('active');
  });
});

// ── Helpers ───────────────────────────────────────────────────
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function formatNum(n) {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ── Window Resize ─────────────────────────────────────────────
window.addEventListener('resize', () => renderTopology());

// ── Bootstrap ─────────────────────────────────────────────────
initLocalSimulationState();
renderAll();
connect();
animateTopology();
