# 🌊 log-pulse

> **Real-time log anomaly detection and alerting** — a production-grade CLI tool for DevOps and SRE teams that watches your logs as they grow, detects error patterns and rate spikes, and fires alerts before things spiral.

[![npm version](https://img.shields.io/npm/v/log-pulse?style=flat-square)](https://www.npmjs.com/package/log-pulse)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen?style=flat-square)](https://nodejs.org/)
[![Build Status](https://img.shields.io/badge/build-passing-brightgreen?style=flat-square)]()

---

## ✨ Features

- **⚡ Real-Time Tail** — Watches log files as they grow using native filesystem events (FSEvents/inotify) with polling fallback
- **🔍 Pattern Detection** — 22 built-in regex rules for errors, crashes, 5xx errors, connection failures, latency spikes, and more
- **📈 Rate-Based Alerts** — Sliding-window rate tracker detects error bursts and error-spike anomalies
- **🔔 Multi-Channel Alerts** — Webhook (generic + Slack), email/SMTP, and console output
- **📋 Custom Rules** — Load your own detection rules via JSON; easily extend the built-in set
- **🔄 Log Rotation Safe** — Detects and recovers from log rotation (logrotate, etc.) automatically
- **📊 Backfill Scan** — Analyze existing log files in one shot without watching
- **🎨 Human-Readable Output** — Color-coded severity icons and structured terminal output
- **📝 Audit Logging** — Append-only NDJSON log of all log-pulse operations
- **🛡️ Secrets-Safe** — Config via environment variables / `.env`, never hardcodes credentials
- **⚙️ Zero Core Dependencies** — Uses only Node.js built-in modules; optional deps for email/Slack

---

## 🏃 Quick Start

### Installation

```bash
# Clone and install
git clone https://github.com/cage/log-pulse.git
cd log-pulse
npm install

# Link for global CLI access
npm link
```

### Watch a Log File

```bash
# Watch a live log file (syslog, app log, nginx error log, etc.)
log-pulse watch --file /var/log/myapp/app.log

# Or install globally
npm install -g log-pulse
log-pulse watch --file /var/log/syslog
```

### Scan an Existing Log (Backfill)

```bash
# One-shot analysis — great for post-mortems
log-pulse scan /var/log/nginx/error.log
```

### Generate Sample Traffic & Watch

```bash
# Generate fake error log to test
yes '[2026-04-28 10:00:00] ERROR: connection timeout to database' | head -100 > /tmp/test.log &
log-pulse watch --file /tmp/test.log
```

### Configuration File

Create `log-pulse.config.json` in your project root:

```json
{
  "logFile": "/var/log/myapp/app.log",
  "threshold": 10,
  "window": 60,
  "logOutputFile": "./log/audit.log",
  "webhookUrl": "https://hooks.slack.com/services/YOUR/WEBHOOK/URL"
}
```

Then simply run:

```bash
log-pulse watch
```

---

## ⚙️ Configuration

### Config File (`log-pulse.config.json`)

Searched in order: explicit `--config` path → `./log-pulse.config.json` → `./config/log-pulse.config.json` → `~/.config/log-pulse/config.json`

```json
{
  "logFile": "/var/log/myapp/app.log",
  "rulesFile": "./rules/custom.json",
  "threshold": 10,
  "window": 60,
  "outputJson": false,
  "logOutputFile": "./log/audit.log",
  "webhookUrl": "https://hooks.slack.com/services/...",
  "emailTo": "ops@example.com",
  "smtpHost": "smtp.example.com",
  "smtpPort": 587,
  "smtpUser": "alerts@example.com",
  "smtpPass": "your-smtp-password"
}
```

### Environment Variables (`.env`)

For secrets, use a `.env` file or export directly:

```bash
export LOG_PULSE_LOG_FILE=/var/log/myapp/app.log
export LOG_PULSE_WEBHOOK_URL=https://hooks.slack.com/services/xxx
export LOG_PULSE_EMAIL_TO=ops@example.com
export LOG_PULSE_THRESHOLD=10
export LOG_PULSE_WINDOW=60
log-pulse watch
```

### Custom Detection Rules

Create a JSON rules file and pass it with `--rules`:

```json
[
  {
    "id": "custom-payment-failure",
    "pattern": "\\b(payment|stripe).*(failed|declined|error)\\b",
    "severity": "critical",
    "description": "Payment processing failures"
  },
  {
    "id": "custom-rate-limit",
    "pattern": "\\brate.?limit\\b.*(exceeded|reached)",
    "severity": "warning",
    "description": "Rate limiting events"
  }
]
```

---

## 📋 Command Reference

### `log-pulse watch`

Watch a log file and detect anomalies in real-time.

| Option | Short | Description | Default |
|--------|-------|-------------|---------|
| `--file <path>` | `-f` | Path to the log file to watch | (required unless in config) |
| `--config <path>` | `-c` | Path to config file | Auto-search |
| `--rules <path>` | `-r` | Path to custom rules JSON file | (built-in only) |
| `--threshold <n>` | `-t` | Error rate threshold (errors/minute) | `10` |
| `--window <sec>` | `-w` | Analysis window in seconds | `60` |
| `--no-color` | | Disable colored output | `false` |
| `--json` | | Output results as JSON | `false` |
| `--dry-run` | | Validate rules without watching | `false` |

### `log-pulse scan <file>`

Analyze an existing log file in backfill mode.

| Option | Short | Description | Default |
|--------|-------|-------------|---------|
| `<file>` | | Path to the log file to scan | (required) |
| `--rules <path>` | `-r` | Path to custom rules JSON file | (built-in only) |
| `--threshold <n>` | `-t` | Error rate threshold | `10` |
| `--window <sec>` | `-w` | Analysis window in seconds | `60` |
| `--json` | | Output results as JSON | `false` |
| `--no-color` | | Disable colored output | `false` |

### `log-pulse rules`

List all loaded detection rules.

---

## 📁 Project Structure

```
log-pulse/
├── README.md              # This file
├── LICENSE                # MIT License
├── CHANGELOG.md           # Version history
├── package.json           # npm package manifest
├── .gitignore             # Git ignore patterns
│
├── bin/
│   └── log-pulse.js       # CLI entry point
│
├── lib/
│   ├── config.js          # Config loader (file + env + defaults)
│   ├── tailer.js          # Real-time log file tailer
│   ├── detector.js        # Anomaly detection engine + rate tracker
│   ├── notifier.js        # Alert delivery (webhook/email/Slack)
│   └── logger.js          # Append-only NDJSON audit logger
│
├── config/
│   └── config.example.json # Example configuration
│
└── rules/
    └── rules.example.json  # Example custom rules
```

---

## 🧩 How It Works

### Real-Time Tailing

`log-pulse` opens the log file and seeks to the end — it only processes **new** lines that arrive after startup. It uses:

1. **Native filesystem watch** (FSEvents on macOS, inotify on Linux, ReadDirectoryChangesW on Windows) for instant notification of new content
2. **Polling fallback** (500ms interval) when native watching is unavailable

### Log Rotation Recovery

When a log file is rotated (e.g., by `logrotate`), the file is replaced with a new one. `log-pulse` detects this via a size decrease and seamlessly resumes tailing the new file from the beginning — no restart needed.

### Anomaly Detection

Each incoming line is matched against all detection rules (built-in + custom). Rules have:
- **Severity**: `critical` | `warning` | `info`
- **Pattern**: a JavaScript `RegExp`
- **Description**: human-readable explanation

When a match is found, an anomaly event fires. A **sliding-window rate tracker** also monitors how many anomalies of each type (and total) occur within the analysis window — if the rate exceeds `threshold` errors/minute, a burst alert fires.

---

## 📊 Output Format

### Console Output (default)

```
██████╗ ██╗   ██╗███╗   ██╗████████╗███████╗██████╗ ███████╗
██╔══██╗██║   ██║████╗  ██║╚══██╔══╝██╔════╝██╔══██╗██╔════╝
██║  ██║██║   ██║██╔██╗ ██║   ██║   █████╗  ██████╔╝███████╗
██║  ██║██║   ██║██║╚██╗██║   ██║   ██╔══╝  ██╔══██╗╚════██║
██████╔╝╚██████╔╝██║ ╚████║   ██║   ███████╗██║  ██║███████║
╚═════╝  ╚═════╝ ╚═╝  ╚═══╝   ╚═╝   ╚══════╝╚═╝  ╚═╝╚══════╝

───────────────────────────────────────────────────────────────
Real-time Log Anomaly Detection & Alerting
───────────────────────────────────────────────────────────────

🚀 Starting log monitoring...

  Log file : /var/log/myapp/app.log
  Threshold: 10 errors/min
  Window   : 60s

───────────────────────────────────────────────────────────────
⚠  ANOMALY DETECTED  2026-04-28T10:12:00.000Z
  ● Rule: err-fatal
  ● Match: fatal
  ● Severity: critical
  ● Context: [2026-04-28 10:12:00] FATAL: unhandled exception in worker...
```

### JSON Output

```bash
log-pulse watch --file /var/log/myapp/app.log --json
```

```json
{
  "timestamp": "2026-04-28T10:12:00.000Z",
  "rule": "err-fatal",
  "description": "Fatal process errors and crashes",
  "match": "FATAL",
  "severity": "critical",
  "lineNum": 4821,
  "context": "[2026-04-28 10:12:00] FATAL: unhandled exception in worker...",
  "count": 1,
  "rate": 3,
  "hostname": "my-server"
}
```

---

## 🔔 Notifications

### Webhook Payload

When an anomaly is detected, a POST request is sent to your `webhookUrl`:

```json
{
  "timestamp": "2026-04-28T10:12:00.000Z",
  "hostname": "my-server",
  "anomaly": {
    "rule": "err-fatal",
    "severity": "critical",
    "match": "FATAL",
    "context": "[2026-04-28 10:12:00] FATAL: ...",
    "rate": 5
  }
}
```

### Slack Integration

For Slack webhooks (hooks.slack.com), messages are automatically formatted as Slack Block Kit:

```
⚠ *Log Anomaly Detected*
*Rule:* err-fatal
*Severity:* CRITICAL
*Match:* `FATAL`
*Host:* my-server
```

### Email Alerts

Requires `nodemailer` (`npm install nodemailer`). Configure SMTP in your config or `.env`.

---

## 🛡️ Security Notes

- **Secrets**: Never commit `.env` or `*.config.json` with credentials. Use environment variables or a secrets manager.
- **File Access**: Run with a service account that has read access to the target log files only.
- **Rate Limiting**: Notifications are cooldown-limited to prevent alert storms (60s between repeat alerts).
- **Audit Logs**: The NDJSON audit log is append-only — old entries are never modified or deleted.

---

## 📝 CHANGELOG

See [CHANGELOG.md](./CHANGELOG.md) for detailed version history.

---

## 📄 License

MIT License — see [LICENSE](./LICENSE) for details.

---

<p align="center">
  Made with 🌊 by <a href="https://github.com/cage">cage</a>
</p>
