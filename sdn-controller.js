const { v4: uuidv4 } = require('uuid');
const EventEmitter = require('events');
const http = require('http');
const https = require('https');

// ─────────────────────────────────────────────
// SDN Moving Target Defense Controller
// With REAL proxy port management
// ─────────────────────────────────────────────

class SDNController extends EventEmitter {
  constructor(config = {}) {
    super();
    this.config = {
      mutationInterval: config.mutationInterval || 30000,
      vipPoolStart: config.vipPoolStart || '10.200.0.1',
      vipPoolSize: config.vipPoolSize || 254,
      strategy: config.strategy || 'random',
      // Proxy config
      proxyPortStart: config.proxyPortStart || 4001,
      proxyPortEnd: config.proxyPortEnd || 4020,
      activeProxyCount: config.activeProxyCount || 3,   // How many ports active at a time
      backendHost: config.backendHost || 'localhost',
      backendPort: config.backendPort || 5000,
      backendIsHttps: config.backendIsHttps || false,
      ...config,
    };

    // Core data structures
    this.servers = new Map();
    this.flowTable = new Map();
    this.shuffleHistory = [];
    this.attackLog = [];
    this.vipPool = this._generateVIPPool();
    this.usedVIPs = new Set();
    this.shuffleCount = 0;
    this.shuffleTimer = null;
    this.attackTimer = null;
    this.isRunning = false;

    // ── Real proxy management ──
    this.allProxyPorts = [];
    for (let p = this.config.proxyPortStart; p <= this.config.proxyPortEnd; p++) {
      this.allProxyPorts.push(p);
    }
    this.activeProxies = new Map();   // port → http.Server
    this.activeProxyPorts = [];       // currently active port numbers
    this.proxyTraffic = new Map();    // port → { requests, bytes }
    this.proxyConnections = new Map(); // port → Set of sockets
    this.totalProxiedRequests = 0;
    this.isShuffling = false;         // lock to prevent concurrent shuffles

    // Pre-populate demo servers
    this._initDemoServers();
  }

  // ── VIP Pool ──────────────────────────────

  _generateVIPPool() {
    const pool = [];
    const base = this.config.vipPoolStart.split('.').map(Number);
    for (let i = 0; i < this.config.vipPoolSize; i++) {
      const octet4 = (base[3] + i) % 256;
      const octet3 = base[2] + Math.floor((base[3] + i) / 256);
      pool.push(`${base[0]}.${base[1]}.${octet3}.${octet4}`);
    }
    return pool;
  }

  _pickRandomVIP() {
    const available = this.vipPool.filter(ip => !this.usedVIPs.has(ip));
    if (available.length === 0) {
      this.usedVIPs.clear();
      for (const [, server] of this.servers) {
        this.usedVIPs.add(server.virtualIP);
      }
      const retry = this.vipPool.filter(ip => !this.usedVIPs.has(ip));
      return retry[Math.floor(Math.random() * retry.length)];
    }
    return available[Math.floor(Math.random() * available.length)];
  }

  // ── Demo Servers ──────────────────────────

  _initDemoServers() {
    const demoServers = [
      { name: 'Web Server',      realIP: '192.168.1.10', role: 'web',      weight: 3 },
      { name: 'API Gateway',     realIP: '192.168.1.20', role: 'api',      weight: 5 },
      { name: 'Database Master', realIP: '192.168.1.30', role: 'database', weight: 2 },
      { name: 'Auth Service',    realIP: '192.168.1.40', role: 'auth',     weight: 4 },
      { name: 'File Storage',    realIP: '192.168.1.50', role: 'storage',  weight: 1 },
      { name: 'Cache Server',    realIP: '192.168.1.60', role: 'cache',    weight: 2 },
    ];
    demoServers.forEach(s => this.addServer(s));
  }

  // ── Server Management ─────────────────────

  addServer({ name, realIP, role, weight }) {
    const id = uuidv4().slice(0, 8);
    const virtualIP = this._pickRandomVIP();
    this.usedVIPs.add(virtualIP);

    const server = {
      id,
      name,
      realIP,
      virtualIP,
      role,
      weight: weight || 1,
      status: 'active',
      lastShuffle: Date.now(),
      shuffleCount: 0,
      previousVIPs: [],
    };
    this.servers.set(id, server);
    this._installFlowRule(server);
    this.emit('server-added', server);
    return server;
  }

  removeServer(serverId) {
    const server = this.servers.get(serverId);
    if (!server) return null;
    this.usedVIPs.delete(server.virtualIP);
    this.flowTable.delete(server.virtualIP);
    this.servers.delete(serverId);
    this.emit('server-removed', { id: serverId });
    return server;
  }

  // ── Flow Rules ────────────────────────────

  _installFlowRule(server) {
    const rule = {
      id: `flow-${uuidv4().slice(0, 6)}`,
      match: { dstIP: server.virtualIP },
      action: { setDst: server.realIP, output: `port-${server.id}` },
      priority: server.weight * 100,
      serverId: server.id,
      serverName: server.name,
      installed: Date.now(),
      packets: Math.floor(Math.random() * 10000),
      bytes: Math.floor(Math.random() * 5000000),
    };
    this.flowTable.set(server.virtualIP, rule);
    return rule;
  }

  // ═══════════════════════════════════════════
  // REAL PROXY PORT MANAGEMENT
  // ═══════════════════════════════════════════

  setBackendTarget(host, port, isHttps = false) {
    this.config.backendHost = host;
    this.config.backendPort = port;
    this.config.backendIsHttps = isHttps;
    console.log(`  [SDN] Backend target changed to ${isHttps ? 'https' : 'http'}://${host}:${port}`);
  }

  _pickRandomPorts(count, excludePorts = []) {
    const available = this.allProxyPorts.filter(p => !this.activeProxyPorts.includes(p) && !excludePorts.includes(p));
    const pool = available.length >= count ? available : this.allProxyPorts.filter(p => !this.activeProxyPorts.includes(p));
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, Math.min(count, shuffled.length));
  }

  _createProxyServer(port) {
    return new Promise((resolve, reject) => {
      const proxy = http.createServer((req, res) => {
        this.totalProxiedRequests++;
        const traffic = this.proxyTraffic.get(port) || { requests: 0, bytes: 0 };
        traffic.requests++;
        this.proxyTraffic.set(port, traffic);

        // Choose http or https based on backend config
        const transport = this.config.backendIsHttps ? https : http;
        const isExternal = this.config.backendHost !== 'localhost' && this.config.backendHost !== '127.0.0.1';

        // Build headers — rewrite Host for external sites
        const fwdHeaders = { ...req.headers };
        if (isExternal) {
          fwdHeaders['host'] = this.config.backendHost;
          delete fwdHeaders['referer'];
        }
        fwdHeaders['x-forwarded-port'] = String(port);
        fwdHeaders['x-sdn-proxy'] = 'true';

        const options = {
          hostname: this.config.backendHost,
          port: this.config.backendPort,
          path: req.url,
          method: req.method,
          headers: fwdHeaders,
          servername: isExternal ? this.config.backendHost : undefined,
          rejectUnauthorized: false, // Allow self-signed certs
        };

        const proxyReq = transport.request(options, (proxyRes) => {
          if (proxyRes.headers['content-length']) {
            traffic.bytes += parseInt(proxyRes.headers['content-length'] || 0);
          }
          proxyRes.on('data', (chunk) => {
            if (!proxyRes.headers['content-length']) {
              traffic.bytes += chunk.length;
            }
          });
          this.proxyTraffic.set(port, traffic);

          // Remove security headers that would block iframe/proxy
          const headers = { ...proxyRes.headers };
          delete headers['x-frame-options'];
          delete headers['content-security-policy'];
          res.writeHead(proxyRes.statusCode, headers);
          proxyRes.pipe(res);
        });

        proxyReq.on('error', (err) => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'text/html' });
            res.end(`<h2>SDN Proxy Error</h2><p>Could not reach backend: ${this.config.backendHost}:${this.config.backendPort}</p><p>${err.message}</p>`);
          }
        });

        req.on('error', () => {
          proxyReq.destroy();
        });

        req.pipe(proxyReq);
      });

      proxy.listen(port, () => {
        this.activeProxies.set(port, proxy);
        if (!this.proxyTraffic.has(port)) {
          this.proxyTraffic.set(port, { requests: 0, bytes: 0 });
        }
        // Track connections for this port so we can force-close them
        const conns = new Set();
        this.proxyConnections.set(port, conns);
        proxy.on('connection', (socket) => {
          conns.add(socket);
          socket.on('close', () => conns.delete(socket));
        });
        resolve(port);
      });

      proxy.on('error', (err) => {
        this.activeProxies.delete(port);
        console.log(`  [Proxy] Failed to open port ${port}: ${err.message}`);
        reject(err);
      });
    });
  }

  _closeProxyServer(port) {
    return new Promise((resolve) => {
      const proxy = this.activeProxies.get(port);
      if (proxy) {
        // Force-destroy all active connections for this port
        const conns = this.proxyConnections.get(port);
        if (conns) {
          for (const socket of conns) {
            socket.destroy();
          }
          conns.clear();
          this.proxyConnections.delete(port);
        }
        proxy.close(() => {
          this.activeProxies.delete(port);
          resolve(port);
        });
        // Force resolve after 400ms if not done
        setTimeout(() => {
          if (this.activeProxies.has(port)) {
            this.activeProxies.delete(port);
            resolve(port);
          }
        }, 400);
      } else {
        resolve(port);
      }
    });
  }

  async _shuffleProxyPorts() {
    if (this.isShuffling) return null;
    this.isShuffling = true;
    try {
      const oldPorts = [...this.activeProxyPorts];

      // Close all existing proxy ports
      await Promise.all(oldPorts.map(p => this._closeProxyServer(p)));
      this.activeProxyPorts = [];

      // Short delay for OS port release
      await new Promise(r => setTimeout(r, 60));

      // Pick new random ports, avoiding immediately closed ports if possible
      const newPorts = this._pickRandomPorts(this.config.activeProxyCount, oldPorts);

      // Open new proxy ports
      const opened = [];
      for (const port of newPorts) {
        try {
          await this._createProxyServer(port);
          opened.push(port);
        } catch (e) {
          // Skip ports that fail to open
        }
      }

      this.activeProxyPorts = opened;

      const proxyEvent = {
        timestamp: Date.now(),
        oldPorts,
        newPorts: opened,
        totalProxiedRequests: this.totalProxiedRequests,
        trafficStats: Object.fromEntries(this.proxyTraffic),
      };

      this.emit('proxy-shuffle', proxyEvent);
      return proxyEvent;
    } finally {
      this.isShuffling = false;
    }
  }

  getActiveProxyPorts() {
    return this.activeProxyPorts.map(port => ({
      port,
      url: `http://localhost:${port}`,
      traffic: this.proxyTraffic.get(port) || { requests: 0, bytes: 0 },
      active: true,
    }));
  }

  getAllProxyPortsStatus() {
    return this.allProxyPorts.map(port => ({
      port,
      active: this.activeProxyPorts.includes(port),
      traffic: this.proxyTraffic.get(port) || { requests: 0, bytes: 0 },
    }));
  }

  // ── IP Mutation Engine ────────────────────

  async shuffle() {
    this.shuffleCount++;
    const timestamp = Date.now();
    const changes = [];

    for (const [id, server] of this.servers) {
      if (server.status !== 'active') continue;

      const oldVIP = server.virtualIP;
      this.usedVIPs.delete(oldVIP);
      this.flowTable.delete(oldVIP);

      let newVIP;
      switch (this.config.strategy) {
        case 'round-robin':
          newVIP = this._roundRobinPick(server);
          break;
        case 'weighted':
          newVIP = this._weightedPick(server);
          break;
        default:
          newVIP = this._pickRandomVIP();
      }

      server.previousVIPs.push(oldVIP);
      if (server.previousVIPs.length > 20) server.previousVIPs.shift();

      server.virtualIP = newVIP;
      server.lastShuffle = timestamp;
      server.shuffleCount++;
      this.usedVIPs.add(newVIP);
      this._installFlowRule(server);

      changes.push({
        serverId: id,
        serverName: server.name,
        realIP: server.realIP,
        oldVIP,
        newVIP,
        role: server.role,
      });
    }

    const event = {
      id: `shf-${this.shuffleCount}`,
      timestamp,
      strategy: this.config.strategy,
      changes,
      totalServers: this.servers.size,
    };

    this.shuffleHistory.unshift(event);
    if (this.shuffleHistory.length > 50) this.shuffleHistory.pop();

    // ── REAL: Shuffle the proxy ports too ──
    const proxyEvent = await this._shuffleProxyPorts();
    event.proxyPorts = proxyEvent;

    this.emit('shuffle', event);
    return event;
  }

  _roundRobinPick(server) {
    const idx = (server.shuffleCount) % this.vipPool.length;
    let vip = this.vipPool[idx];
    let tries = 0;
    while (this.usedVIPs.has(vip) && tries < this.vipPool.length) {
      vip = this.vipPool[(idx + tries + 1) % this.vipPool.length];
      tries++;
    }
    return vip;
  }

  _weightedPick(server) {
    const offset = (server.weight * 37) % this.vipPool.length;
    const subset = [...this.vipPool.slice(offset), ...this.vipPool.slice(0, offset)];
    for (const vip of subset) {
      if (!this.usedVIPs.has(vip)) return vip;
    }
    return this._pickRandomVIP();
  }

  // ── Attack Simulator ─────────────────────

  simulateAttack() {
    const scanResults = [];
    const scanTimestamp = Date.now();
    const discoveredPorts = [];

    // Attacker scans random ports from the proxy range
    const scanCount = 10 + Math.floor(Math.random() * 11);
    for (let i = 0; i < scanCount; i++) {
      const targetPort = this.allProxyPorts[Math.floor(Math.random() * this.allProxyPorts.length)];
      const isActive = this.activeProxyPorts.includes(targetPort);
      const targetIP = `10.200.0.${targetPort - this.config.proxyPortStart + 1}`;
      const ports = this._simulatePortScan();

      scanResults.push({
        targetIP,
        targetPort,
        status: isActive ? 'host-up' : 'host-down',
        ports: isActive ? ports : [],
        responseTime: isActive ? Math.floor(Math.random() * 50 + 5) : null,
        isDecoy: false,
      });

      if (isActive) discoveredPorts.push(targetPort);
    }

    // Add some decoy noise
    for (let i = 0; i < 3; i++) {
      scanResults.push({
        targetIP: this._randomDecoyIP(),
        targetPort: 3000 + Math.floor(Math.random() * 2000),
        status: Math.random() > 0.5 ? 'host-up' : 'filtered',
        ports: this._simulatePortScan(),
        responseTime: Math.floor(Math.random() * 200 + 50),
        isDecoy: true,
      });
    }

    const attackEvent = {
      id: `atk-${uuidv4().slice(0, 6)}`,
      timestamp: scanTimestamp,
      type: 'port-scan',
      scannedIPs: scanResults.length,
      discoveredHosts: discoveredPorts.length,
      discoveredPorts,
      results: scanResults,
      effectiveness: this.activeProxyPorts.length > 0
        ? Math.round((discoveredPorts.length / this.activeProxyPorts.length) * 100)
        : 0,
    };

    this.attackLog.unshift(attackEvent);
    if (this.attackLog.length > 30) this.attackLog.pop();

    this.emit('attack', attackEvent);
    return attackEvent;
  }

  _simulatePortScan() {
    const commonPorts = [22, 80, 443, 3306, 5432, 8080, 8443, 6379, 27017, 9200];
    const openCount = Math.floor(Math.random() * 3) + 1;
    const ports = [];
    for (let i = 0; i < openCount; i++) {
      ports.push({
        port: commonPorts[Math.floor(Math.random() * commonPorts.length)],
        state: Math.random() > 0.3 ? 'open' : 'filtered',
        service: this._guessService(commonPorts[Math.floor(Math.random() * commonPorts.length)]),
      });
    }
    return ports;
  }

  _guessService(port) {
    const services = { 22: 'ssh', 80: 'http', 443: 'https', 3306: 'mysql',
      5432: 'postgresql', 8080: 'http-alt', 8443: 'https-alt',
      6379: 'redis', 27017: 'mongodb', 9200: 'elasticsearch' };
    return services[port] || 'unknown';
  }

  _randomDecoyIP() {
    return `10.200.${Math.floor(Math.random() * 5)}.${Math.floor(Math.random() * 254) + 1}`;
  }

  // ── Lifecycle ─────────────────────────────

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;

    // Open initial proxy ports
    await this._shuffleProxyPorts();

    this.shuffleTimer = setInterval(async () => {
      await this.shuffle();
    }, this.config.mutationInterval);

    // Simulate periodic attacker scans every 15-45s
    const attackInterval = () => {
      if (!this.isRunning) return;
      this.simulateAttack();
      this.attackTimer = setTimeout(attackInterval, 15000 + Math.random() * 30000);
    };
    this.attackTimer = setTimeout(attackInterval, 5000);

    this.emit('started', {
      interval: this.config.mutationInterval,
      strategy: this.config.strategy,
      activeProxyPorts: this.activeProxyPorts,
    });
  }

  async stop() {
    this.isRunning = false;
    if (this.shuffleTimer) clearInterval(this.shuffleTimer);
    if (this.attackTimer) clearTimeout(this.attackTimer);

    // Close all proxy ports
    await Promise.all(this.activeProxyPorts.map(p => this._closeProxyServer(p)));
    this.activeProxyPorts = [];

    this.emit('stopped');
  }

  // ── State Snapshot ────────────────────────

  getState() {
    return {
      servers: Array.from(this.servers.values()),
      flowTable: Array.from(this.flowTable.values()),
      shuffleHistory: this.shuffleHistory.slice(0, 20),
      attackLog: this.attackLog.slice(0, 10),
      config: this.config,
      stats: {
        totalShuffles: this.shuffleCount,
        activeServers: [...this.servers.values()].filter(s => s.status === 'active').length,
        totalFlowRules: this.flowTable.size,
        vipPoolUsed: this.usedVIPs.size,
        vipPoolTotal: this.vipPool.length,
        isRunning: this.isRunning,
        totalProxiedRequests: this.totalProxiedRequests,
      },
      proxy: {
        activePorts: this.getActiveProxyPorts(),
        allPorts: this.getAllProxyPortsStatus(),
        backendPort: this.config.backendPort,
        backendHost: this.config.backendHost,
        backendIsHttps: this.config.backendIsHttps,
        backendTarget: this.config.backendHost === 'localhost' || this.config.backendHost === '127.0.0.1'
          ? null
          : `${this.config.backendIsHttps ? 'https' : 'http'}://${this.config.backendHost}:${this.config.backendPort}`,
        totalRequests: this.totalProxiedRequests,
      },
    };
  }

  updateConfig(newConfig) {
    const restart = this.isRunning &&
      (newConfig.mutationInterval !== this.config.mutationInterval ||
       newConfig.strategy !== this.config.strategy);

    Object.assign(this.config, newConfig);

    if (restart) {
      this.stop();
      this.start();
    }
    this.emit('config-updated', this.config);
    return this.config;
  }
}

module.exports = SDNController;
