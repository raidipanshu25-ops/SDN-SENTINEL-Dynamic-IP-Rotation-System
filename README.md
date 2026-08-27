# SDN SENTINEL: Dynamic IP Rotation System

> **Software-Defined Network (SDN) Based Moving Target Defense (MTD)** — A sophisticated IP rotation and proxy management system that continuously shuffles virtual IP addresses to confuse and frustrate attackers.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-16+-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.18+-blue.svg)](https://expressjs.com/)
[![Live Demo](https://img.shields.io/badge/Demo-Live-brightgreen.svg)](https://sdn-sentinel-dynamic-ip-rotation-sy.vercel.app)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
- [WebSocket Events](#websocket-events)
- [Configuration](#configuration)
- [How It Works](#how-it-works)
- [Use Cases](#use-cases)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [License](#license)

---

## 🎯 Overview

**SDN SENTINEL** is an advanced cybersecurity solution that implements **Moving Target Defense (MTD)** principles using Software-Defined Networking. By rapidly rotating through dynamic proxy ports and virtual IP addresses, it prevents attackers from establishing stable connections and conducting sustained attacks.

This system is ideal for:
- **Web application protection** against DDoS and reconnaissance attacks
- **Infrastructure security** research and demonstrations
- **Network resilience** testing and validation
- **Zero-trust security** architectures

---

## ✨ Key Features

### 🛡️ Dynamic IP Rotation
- **Automatic periodic shuffling** of active proxy ports (default: every 30 seconds)
- **Configurable rotation strategies**: Random, Round-robin, and Custom
- **Zero-downtime migration**: Seamlessly switches between proxy endpoints

### 📊 Real-time Dashboard
- **Live status monitoring** of all proxy servers and active connections
- **Interactive controls** for manual shuffling, attacks, and configuration updates
- **WebSocket-powered** live updates (real-time data sync)
- **Beautiful UI** with modern responsive design

### 🎮 Flexible Backend Targeting
- **Point to any backend**: Protect any website, REST API, or internal service
- **Multiple server management**: Add/remove servers on the fly
- **Role-based server selection**: Assign roles and weights for intelligent routing

### 🔍 Attack Simulation & Analytics
- **Simulated attack mode** for testing and demonstration
- **Request tracking**: Total proxied requests and connection metrics
- **Event logging**: All rotations, attacks, and config changes are broadcast

### ⚙️ Advanced Configuration
- **Mutation interval**: Control rotation frequency (milliseconds)
- **Active proxy count**: Scale the number of simultaneous proxies (1-20)
- **Port range management**: Define custom proxy port ranges
- **REST API + WebSocket**: Full programmatic control

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Client Dashboard                      │
│              (Browser-based UI + WebSocket)              │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
    ┌───▼──┐    ┌────▼───┐   ┌──▼────┐
    │REST  │    │WebSocket│   │Express│
    │API   │    │Server   │   │Server │
    └──┬───┘    └────┬────┘   └───┬───┘
       │             │            │
       └─────────────┼────────────┘
                     │
         ┌───────────▼───────────┐
         │  SDN Controller       │
         │  (Core Logic)         │
         ├───────────────────────┤
         │ • Shuffle Manager     │
         │ • Proxy Pool          │
         │ • State Management    │
         └───────────┬───────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
    ┌───▼──┐    ┌────▼───┐   ┌──▼────┐
    │Proxy │    │Proxy   │   │Proxy  │
    │4001  │    │4002    │   │4003   │
    └──┬───┘    └────┬───┘   └───┬───┘
       │             │            │
       └─────────────┼────────────┘
                     │
         ┌───────────▼───────────┐
         │ Protected Backend     │
         │ (Port 5000)           │
         │ • Internal API        │
         │ • Web Service         │
         │ • Database Gateway    │
         └───────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** v16 or higher
- **npm** or **yarn** package manager
- **PORT 3000** (dashboard) and **5000** (backend) available

### Installation

```bash
# Clone the repository
git clone https://github.com/raidipanshu25-ops/SDN-SENTINEL-Dynamic-IP-Rotation-System.git
cd SDN-SENTINEL-Dynamic-IP-Rotation-System

# Install dependencies
npm install

# Start the server
npm start
```

### First Run

After starting, you'll see:

```
  ╔══════════════════════════════════════════════════════╗
  ║   SDN Moving Target Defense Controller (ACTIVE)      ║
  ║                                                        ║
  ║   Dashboard:     http://localhost:3000                ║
  ║   Backend:       http://localhost:5000 (hidden)       ║
  ║   Active Ports:  4001, 4002, 4003                     ║
  ║                                                        ║
  ║   MTD is running and shuffling automatically!         ║
  ╚══════════════════════════════════════════════════════╝
```

**Open your browser**: [http://localhost:3000](http://localhost:3000)

---

## 📡 API Reference

### REST Endpoints

#### Get Current State
```http
GET /api/state
```
Returns the complete current state of the SDN controller.

**Response:**
```json
{
  "running": true,
  "config": { ... },
  "servers": [ ... ],
  "proxies": [ ... ],
  "totalProxiedRequests": 1250
}
```

---

#### Trigger Manual Shuffle
```http
POST /api/shuffle
```
Immediately rotates to new proxy ports.

**Response:**
```json
{
  "oldPorts": [4001, 4002, 4003],
  "newPorts": [4005, 4008, 4012],
  "timestamp": 1693478522000
}
```

---

#### Simulate Attack
```http
POST /api/attack
```
Simulates an attack scenario (increments attack counter).

**Response:**
```json
{
  "attackCount": 42,
  "timestamp": 1693478522000
}
```

---

#### Get Active Proxy Ports
```http
GET /api/proxy-ports
```

**Response:**
```json
{
  "activePorts": [4001, 4002, 4003],
  "allPorts": { "4001": "active", "4002": "active", ... },
  "totalProxiedRequests": 1250,
  "backendPort": 5000
}
```

---

#### Add a Server
```http
POST /api/servers
Content-Type: application/json

{
  "name": "API Server 1",
  "realIP": "192.168.1.100",
  "role": "api",
  "weight": 2
}
```

**Response:**
```json
{
  "id": "uuid-string",
  "name": "API Server 1",
  "realIP": "192.168.1.100",
  "role": "api",
  "weight": 2
}
```

---

#### Remove a Server
```http
DELETE /api/servers/{id}
```

**Response:**
```json
{
  "removed": true,
  "id": "uuid-string"
}
```

---

#### Update Configuration
```http
PUT /api/config
Content-Type: application/json

{
  "mutationInterval": 20000,
  "activeProxyCount": 5,
  "strategy": "random"
}
```

---

#### Change Backend Target
```http
PUT /api/target
Content-Type: application/json

{
  "target": "http://example.com:8080"
}
```

Or reset to built-in demo:
```json
{
  "target": null
}
```

---

#### Start/Stop Controller
```http
POST /api/start
POST /api/stop
```

---

## 🔌 WebSocket Events

Connect to `ws://localhost:3000` for real-time updates.

### Incoming Messages (Server → Client)

#### Initial State on Connect
```json
{
  "type": "init",
  "data": { /* full state */ },
  "timestamp": 1693478522000
}
```

#### Shuffle Event
```json
{
  "type": "shuffle",
  "data": {
    "oldPorts": [4001, 4002, 4003],
    "newPorts": [4005, 4008, 4012],
    "timestamp": 1693478522000
  }
}
```

#### Attack Event
```json
{
  "type": "attack",
  "data": {
    "attackCount": 42,
    "timestamp": 1693478522000
  }
}
```

#### Proxy Shuffle
```json
{
  "type": "proxy-shuffle",
  "data": { /* proxy pool update */ }
}
```

#### Server Added/Removed
```json
{
  "type": "server-added",
  "data": { /* server object */ }
}
```

#### Config Updated
```json
{
  "type": "config-updated",
  "data": { /* new config */ }
}
```

### Outgoing Commands (Client → Server)

```json
{
  "action": "shuffle-now"
}
```

```json
{
  "action": "attack-now"
}
```

```json
{
  "action": "start"
}
```

```json
{
  "action": "stop"
}
```

---

## ⚙️ Configuration

### Default Configuration

```javascript
{
  mutationInterval: 30000,      // Shuffle every 30 seconds
  strategy: 'random',           // Rotation strategy
  proxyPortStart: 4001,         // First proxy port
  proxyPortEnd: 4020,           // Last proxy port
  activeProxyCount: 3,          // Number of active proxies
  backendPort: 5000             // Protected backend port
}
```

### Configuration Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `mutationInterval` | Number | 30000 | Time (ms) between automatic rotations |
| `strategy` | String | 'random' | Rotation strategy: 'random', 'round-robin' |
| `proxyPortStart` | Number | 4001 | Start of proxy port range |
| `proxyPortEnd` | Number | 4020 | End of proxy port range |
| `activeProxyCount` | Number | 3 | Number of active proxy ports at once |
| `backendPort` | Number | 5000 | Backend service port |

---

## 🔄 How It Works

### Step-by-Step Flow

1. **Initialization**
   - SDN Controller starts with configured proxy pool
   - Creates initial set of active proxies
   - Launches demo backend website (if enabled)

2. **Request Handling**
   - Client connects to one of the active proxy ports
   - Proxy forwards request to hidden backend (port 5000)
   - Response returned to client

3. **Automatic Shuffling** (every `mutationInterval`)
   - Controller selects new random proxy ports
   - Old proxy connections gracefully close
   - New proxies become active
   - Dashboard updated in real-time via WebSocket

4. **Attack Simulation**
   - Tracks attack attempts
   - Demonstrates confusion caused by constant rotation
   - Shows how MTD frustrates reconnaissance

---

## 💡 Use Cases

### 🔐 Web Application Protection
```
Attacker → Port 4001 ❌ (shuffled away)
        → Port 4002 ❌ (shuffled away)
        → Port 4003 ❌ (shuffled away)
        → Unable to establish persistent connection
```

### 🧪 Security Research
- Test attack resilience
- Measure MTD effectiveness
- Evaluate network hardening

### 📚 Educational Demonstrations
- Teach cybersecurity concepts
- Show real-time defense mechanisms
- Illustrate SDN capabilities

### 🏢 Infrastructure Testing
- Validate failover mechanisms
- Test load balancing strategies
- Benchmark proxy performance

---

## 📁 Project Structure

```
SDN-SENTINEL-Dynamic-IP-Rotation-System/
├── server.js                 # Main Express server & WebSocket handler
├── sdn-controller.js         # Core MTD logic & proxy management
├── demo-website.js           # Built-in protected backend service
├── package.json              # Dependencies & scripts
├── package-lock.json         # Dependency lock file
├── vercel.json               # Vercel deployment config
├── public/                   # Frontend dashboard (HTML/CSS/JS)
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   └── ...
└── README.md                 # This file
```

### Core Files

| File | Purpose |
|------|---------|
| `server.js` | Express server, REST API, WebSocket management |
| `sdn-controller.js` | SDN logic, proxy pool, shuffle algorithm |
| `demo-website.js` | Built-in backend service (HTTP server on port 5000) |
| `public/` | Dashboard UI (React/Vanilla JS) |

---

## 🛠️ Development

### Running in Development Mode
```bash
npm run dev
```

### Available Scripts
```bash
npm start      # Start production server
npm run dev    # Start development server
```

### Key Dependencies
- **express** - Web framework
- **ws** - WebSocket library
- **uuid** - Unique ID generation

---

## 🚀 Deployment

### Vercel Deployment
This project is configured for Vercel. Push to your repository to auto-deploy:

```bash
git push origin main
```

### Environment Variables
- `PORT` - Override default port 3000

---

## 🤝 Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📖 Learning Resources

- [Moving Target Defense (MTD)](https://en.wikipedia.org/wiki/Moving_target_defense)
- [Software-Defined Networking (SDN)](https://en.wikipedia.org/wiki/Software-defined_networking)
- [Express.js Documentation](https://expressjs.com/)
- [WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)

---

## ⚠️ Disclaimer

This project is for **educational and authorized testing purposes only**. Unauthorized access to computer systems is illegal. Always obtain proper authorization before testing security measures on systems you don't own.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## 👨‍💻 Author

**Raidipanshu25-ops**

- GitHub: [@raidipanshu25-ops](https://github.com/raidipanshu25-ops)
- Repository: [SDN-SENTINEL-Dynamic-IP-Rotation-System](https://github.com/raidipanshu25-ops/SDN-SENTINEL-Dynamic-IP-Rotation-System)

---

## 🔗 Links

- **Live Demo**: [https://sdn-sentinel-dynamic-ip-rotation-sy.vercel.app](https://sdn-sentinel-dynamic-ip-rotation-sy.vercel.app)
- **GitHub Repo**: [SDN-SENTINEL-Dynamic-IP-Rotation-System](https://github.com/raidipanshu25-ops/SDN-SENTINEL-Dynamic-IP-Rotation-System)
- **Report Issues**: [GitHub Issues](https://github.com/raidipanshu25-ops/SDN-SENTINEL-Dynamic-IP-Rotation-System/issues)

---

## 🎓 Technical Deep Dive

### Shuffle Algorithm
The controller employs a **weighted random selection** algorithm:
1. Generate random port numbers from the proxy range
2. Ensure no duplicates in active set
3. Validate port availability
4. Atomically switch proxy pool
5. Broadcast update to all WebSocket clients

### Proxy Forwarding
Each proxy listens on its assigned port and:
- Intercepts incoming HTTP/HTTPS requests
- Establishes connection to backend service
- Forwards request/response with headers intact
- Maintains connection pooling for efficiency

### Event Broadcasting
All state changes are broadcast via WebSocket:
- **Zero latency**: Real-time dashboard updates
- **Reliability**: Automatic reconnection on disconnect
- **Scalability**: Handles multiple concurrent clients

---

**Made with ❤️ for cybersecurity enthusiasts and researchers**
