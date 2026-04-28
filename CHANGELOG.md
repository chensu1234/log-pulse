# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] — 2026-04-28

### Added
- `watch` command for real-time log monitoring with anomaly detection
- `scan` command for one-shot backfill analysis of existing log files
- `rules` command to list all loaded detection rules
- `--dry-run` flag to validate rules without processing any log data
- 22 built-in detection rules across critical, warning, and info severity levels
- Rate-based anomaly detection with configurable threshold and time window
- Sliding-window rate tracker for burst/error-spike detection
- Real-time file tailing with native filesystem watch (FSEvents/inotify) + polling fallback
- Log file rotation detection and recovery
- Webhook notifications (generic POST + Slack-formatted)
- Email/SMTP alerting via nodemailer
- Config file loading with layered precedence: defaults < file < environment
- Append-only NDJSON audit logger for log-pulse's own operations
- Color-coded terminal output with severity icons
- JSON output mode for scripting and log pipelines
- Configurable analysis window and error-rate threshold
- Comprehensive inline code documentation

### Built-in Detection Rules

**Critical**
- `err-fatal` — Fatal errors, panics, crashes, segfaults
- `err-exception` — Uncaught/unhandled exceptions
- `err-outofmemory` — OOM conditions
- `err-diskfull` — Disk space exhaustion
- `err-oomkill` — OOM killer events

**Warning**
- `warn-5xx` — HTTP 5xx server errors
- `warn-high-latency` — Slow responses and timeouts
- `warn-connection` — Connection failures
- `warn-retry` — Retries and reconnection attempts

**Info**
- `info-restart` — Service lifecycle events
- `info-auth` — Authentication and authorization events
- `info-deploy` — Deployment events
