const http = require('http');
const path = require('path');
const fs = require('fs');

// ─────────────────────────────────────────────
// Demo Website — The "protected" backend server
// This simulates a real company website that
// the SDN controller protects via Moving Target Defense.
// ─────────────────────────────────────────────

const DEMO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SecureCorp — Protected by SDN MTD</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Inter', system-ui, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    /* ── Header ── */
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 32px;
      background: rgba(15, 23, 42, 0.95);
      border-bottom: 1px solid rgba(255,255,255,0.06);
      backdrop-filter: blur(12px);
    }
    .logo {
      display: flex; align-items: center; gap: 10px;
      font-weight: 800; font-size: 1.2rem; color: #fff;
    }
    .logo-icon {
      width: 36px; height: 36px;
      background: linear-gradient(135deg, #3b82f6, #7c3aed);
      border-radius: 10px;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.1rem; color: #fff;
    }
    .nav { display: flex; gap: 24px; }
    .nav a {
      color: #94a3b8; text-decoration: none; font-size: 0.88rem;
      font-weight: 500; transition: color 0.2s;
    }
    .nav a:hover { color: #fff; }

    /* ── Hero ── */
    .hero {
      flex: 1;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center;
      padding: 60px 24px;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(59,130,246,0.12) 0%, transparent 60%),
        radial-gradient(ellipse at 80% 80%, rgba(124,58,237,0.08) 0%, transparent 50%);
    }
    .hero h1 {
      font-size: 2.8rem; font-weight: 800;
      background: linear-gradient(135deg, #fff 30%, #93c5fd 70%, #c4b5fd);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      line-height: 1.2; margin-bottom: 16px;
    }
    .hero p {
      font-size: 1.05rem; color: #94a3b8;
      max-width: 560px; line-height: 1.7; margin-bottom: 32px;
    }

    /* ── MTD Status Banner ── */
    .mtd-banner {
      display: inline-flex; align-items: center; gap: 10px;
      padding: 12px 24px;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.25);
      border-radius: 12px;
      margin-bottom: 40px;
    }
    .mtd-dot {
      width: 10px; height: 10px; border-radius: 50%;
      background: #10b981;
      animation: pulse 2s infinite;
    }
    @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }
    .mtd-banner span {
      font-size: 0.85rem; font-weight: 600; color: #10b981;
      letter-spacing: 0.3px;
    }

    /* ── Connection Info ── */
    .conn-info {
      display: flex; gap: 20px; flex-wrap: wrap;
      justify-content: center;
      margin-bottom: 40px;
    }
    .conn-card {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 10px;
      padding: 16px 24px;
      text-align: center;
      min-width: 160px;
    }
    .conn-card .label {
      font-size: 0.68rem; color: #64748b;
      text-transform: uppercase; letter-spacing: 0.8px;
      margin-bottom: 6px;
    }
    .conn-card .value {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 1rem; font-weight: 600; color: #e2e8f0;
    }
    .conn-card .value.highlight {
      color: #3b82f6;
    }

    /* ── Features Grid ── */
    .features {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 20px; padding: 0 40px 60px;
      max-width: 960px; margin: 0 auto; width: 100%;
    }
    .feature-card {
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 12px;
      padding: 24px;
      transition: border-color 0.2s, transform 0.2s;
    }
    .feature-card:hover {
      border-color: rgba(59,130,246,0.3);
      transform: translateY(-2px);
    }
    .feature-card h3 {
      font-size: 0.95rem; font-weight: 700; color: #f1f5f9;
      margin-bottom: 8px;
    }
    .feature-card p {
      font-size: 0.82rem; color: #64748b; line-height: 1.6;
    }

    /* ── Footer ── */
    .footer {
      text-align: center; padding: 20px;
      border-top: 1px solid rgba(255,255,255,0.06);
      font-size: 0.72rem; color: #475569;
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="logo">
      <div class="logo-icon">🛡</div>
      SecureCorp
    </div>
    <nav class="nav">
      <a href="#">Home</a>
      <a href="#">Products</a>
      <a href="#">Solutions</a>
      <a href="#">Contact</a>
    </nav>
  </header>

  <main class="hero">
    <div class="mtd-banner">
      <div class="mtd-dot"></div>
      <span>SDN MOVING TARGET DEFENSE — ACTIVE</span>
    </div>

    <h1>This Website is Protected<br>by SDN-MTD</h1>
    <p>
      You are accessing this website through the SDN controller's dynamic proxy.
      The Virtual IP (port) you used to reach this page will change on the next shuffle.
    </p>

    <div class="conn-info">
      <div class="conn-card">
        <div class="label">You Connected Via</div>
        <div class="value highlight" id="proxyPort">—</div>
      </div>
      <div class="conn-card">
        <div class="label">Backend Real Address</div>
        <div class="value">localhost:5000 (hidden)</div>
      </div>
      <div class="conn-card">
        <div class="label">Request Served At</div>
        <div class="value" id="servedAt">—</div>
      </div>
      <div class="conn-card">
        <div class="label">Total Requests Proxied</div>
        <div class="value" id="reqCount">—</div>
      </div>
    </div>

    <div class="features">
      <div class="feature-card">
        <h3>🔄 IP Mutation</h3>
        <p>Virtual IPs (proxy ports) are shuffled every 10–60 seconds. Attackers who discover this address now will find it dead soon.</p>
      </div>
      <div class="feature-card">
        <h3>🛡️ Attack Resistance</h3>
        <p>Port scans become useless — by the time an attacker maps active ports, they've already changed.</p>
      </div>
      <div class="feature-card">
        <h3>📊 Real-Time Monitoring</h3>
        <p>The SDN dashboard at <strong>localhost:3000</strong> shows all traffic, shuffles, and attack simulations in real-time.</p>
      </div>
    </div>
  </main>

  <footer class="footer">
    SecureCorp Demo — Protected by SDN Moving Target Defense Controller v1.0
  </footer>

  <script>
    // Fill in connection details from headers injected by the proxy
    const params = new URLSearchParams(window.location.search);
    document.getElementById('proxyPort').textContent = 'Port ' + (window.location.port || '—');
    document.getElementById('servedAt').textContent = new Date().toLocaleTimeString();

    // Fetch request count from backend
    fetch('/api/stats')
      .then(r => r.json())
      .then(d => {
        document.getElementById('reqCount').textContent = d.totalRequests || '0';
      })
      .catch(() => {
        document.getElementById('reqCount').textContent = '—';
      });
  </script>
</body>
</html>`;

class DemoWebsite {
  constructor(port = 5000) {
    this.port = port;
    this.totalRequests = 0;
    this.server = null;
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.totalRequests++;

        // Stats API
        if (req.url === '/api/stats') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            totalRequests: this.totalRequests,
            uptime: process.uptime(),
            timestamp: Date.now(),
          }));
          return;
        }

        // Serve the demo page
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(DEMO_HTML);
      });

      this.server.listen(this.port, () => {
        console.log(`  [Demo Website] Running on http://localhost:${this.port} (hidden backend)`);
        resolve();
      });

      this.server.on('error', reject);
    });
  }

  stop() {
    if (this.server) this.server.close();
  }

  getStats() {
    return { totalRequests: this.totalRequests, port: this.port };
  }
}

module.exports = DemoWebsite;
