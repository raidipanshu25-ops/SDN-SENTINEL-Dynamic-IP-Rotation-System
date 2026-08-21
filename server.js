const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const SDNController = require('./sdn-controller');
const DemoWebsite = require('./demo-website');

// ─────────────────────────────────────────────
// Server Setup
// ─────────────────────────────────────────────
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─────────────────────────────────────────────
// Demo Website (the "protected" backend)
// ─────────────────────────────────────────────
const demoSite = new DemoWebsite(5000);

// ─────────────────────────────────────────────
// SDN Controller Instance
// ─────────────────────────────────────────────
const sdn = new SDNController({
  mutationInterval: 30000,
  strategy: 'random',
  proxyPortStart: 4001,
  proxyPortEnd: 4020,
  activeProxyCount: 3,
  backendPort: 5000,
});

// ── Broadcast helper ────────────────────────
function broadcast(type, data) {
  const msg = JSON.stringify({ type, data, timestamp: Date.now() });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// ── SDN event forwarding ────────────────────
sdn.on('shuffle', (event) => broadcast('shuffle', event));
sdn.on('attack', (event) => broadcast('attack', event));
sdn.on('server-added', (server) => broadcast('server-added', server));
sdn.on('server-removed', (data) => broadcast('server-removed', data));
sdn.on('config-updated', (config) => broadcast('config-updated', config));
sdn.on('started', (info) => broadcast('started', info));
sdn.on('stopped', () => broadcast('stopped', null));
sdn.on('proxy-shuffle', (event) => broadcast('proxy-shuffle', event));

// ── WebSocket connection ────────────────────
wss.on('connection', (ws) => {
  // Send full state on connect
  ws.send(JSON.stringify({
    type: 'init',
    data: sdn.getState(),
    timestamp: Date.now(),
  }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      switch (msg.action) {
        case 'shuffle-now':
          sdn.shuffle();
          break;
        case 'attack-now':
          sdn.simulateAttack();
          break;
        case 'start':
          sdn.start();
          break;
        case 'stop':
          sdn.stop();
          break;
      }
    } catch (e) { /* ignore bad messages */ }
  });
});

// ─────────────────────────────────────────────
// REST API
// ─────────────────────────────────────────────

// Get full state
app.get('/api/state', (req, res) => res.json(sdn.getState()));

// Trigger manual shuffle
app.post('/api/shuffle', async (req, res) => res.json(await sdn.shuffle()));

// Trigger simulated attack
app.post('/api/attack', (req, res) => res.json(sdn.simulateAttack()));

// Get active proxy ports
app.get('/api/proxy-ports', (req, res) => {
  res.json({
    activePorts: sdn.getActiveProxyPorts(),
    allPorts: sdn.getAllProxyPortsStatus(),
    totalProxiedRequests: sdn.totalProxiedRequests,
    backendPort: sdn.config.backendPort,
  });
});

// Add a server
app.post('/api/servers', (req, res) => {
  const { name, realIP, role, weight } = req.body;
  if (!name || !realIP) return res.status(400).json({ error: 'name and realIP are required' });
  const server = sdn.addServer({ name, realIP, role: role || 'generic', weight: weight || 1 });
  res.json(server);
});

// Remove a server
app.delete('/api/servers/:id', (req, res) => {
  const removed = sdn.removeServer(req.params.id);
  if (!removed) return res.status(404).json({ error: 'Server not found' });
  res.json({ removed: true, id: req.params.id });
});

// Update config
app.put('/api/config', (req, res) => {
  const config = sdn.updateConfig(req.body);
  res.json(config);
});

// Change backend target (protect any website/server)
app.put('/api/target', async (req, res) => {
  const { target } = req.body;
  try {
    if (!target) {
      // Reset to demo website
      sdn.setBackendTarget('localhost', 5000);
      broadcast('target-changed', { target: null, label: 'http://localhost:5000 (Built-in Demo)' });
      return res.json({ target: 'http://localhost:5000', label: 'Built-in Demo' });
    }
    // Parse the URL
    let url;
    try {
      url = new URL(target.startsWith('http') ? target : `http://${target}`);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid URL. Use format: http://example.com or http://192.168.1.100:8080' });
    }
    const host = url.hostname;
    const port = parseInt(url.port) || (url.protocol === 'https:' ? 443 : 80);
    sdn.setBackendTarget(host, port, url.protocol === 'https:');
    broadcast('target-changed', { target: url.href, host, port });
    res.json({ target: url.href, host, port });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start / Stop controller
app.post('/api/start', async (req, res) => { await sdn.start(); res.json({ running: true }); });
app.post('/api/stop', async (req, res) => { await sdn.stop(); res.json({ running: false }); });

// ─────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 3000;

async function boot() {
  // 1. Start the demo website (hidden backend)
  await demoSite.start();

  // 2. Auto-start the SDN controller so ports are immediately live
  await sdn.start();

  // 3. Start the dashboard server
  server.listen(PORT, () => {
    const activePorts = sdn.activeProxyPorts.join(', ');
    console.log(`\n  ╔══════════════════════════════════════════════════════╗`);
    console.log(`  ║   SDN Moving Target Defense Controller (ACTIVE)      ║`);
    console.log(`  ║                                                        ║`);
    console.log(`  ║   Dashboard:     http://localhost:${PORT}                  ║`);
    console.log(`  ║   Backend:       http://localhost:5000 (hidden)         ║`);
    console.log(`  ║   Active Ports:  ${activePorts.padEnd(20)}                  ║`);
    console.log(`  ║                                                        ║`);
    console.log(`  ║   MTD is running and shuffling automatically!          ║`);
    console.log(`  ╚══════════════════════════════════════════════════════╝\n`);
  });
}

boot().catch(err => {
  console.error('Failed to start:', err);
  process.exit(1);
});
