/**
 * log-pulse/lib/detector.js
 * Anomaly detection engine with pattern matching and rate-based alerting
 *
 * Detection strategy:
 * 1. Pattern rules: regex-based matching against log lines
 * 2. Rate detection: tracks error frequency over a rolling time window
 *    and triggers when errors/minute exceeds threshold
 * 3. Severity classification: each rule has a severity level
 */

import fs from 'fs';
import path from 'path';
import chalk from 'chalk';

// Built-in detection rules
const BUILTIN_RULES = [
  // ── Error / Critical ──────────────────────────────────────
  {
    id: 'err-fatal',
    pattern: /\b(fatal|panic|crash|segfault|SIGSEGV|SIGABRT)\b/i,
    severity: 'critical',
    description: 'Fatal process errors and crashes',
  },
  {
    id: 'err-exception',
    pattern: /\b(exception|uncaught|unhandled)\b/i,
    severity: 'critical',
    description: 'Uncaught exceptions',
  },
  {
    id: 'err-outofmemory',
    pattern: /\b(out.?of.?memory|OOM|Killed|memory.?exhausted)\b/i,
    severity: 'critical',
    description: 'Out of memory conditions',
  },
  {
    id: 'err-diskfull',
    pattern: /\b(disk.?full|no.?space.?left|ENOSPC)\b/i,
    severity: 'critical',
    description: 'Disk space exhaustion',
  },
  {
    id: 'err-oomkill',
    pattern: /\b(oom.?kill|Out.?of.?memory.?kill|LMK|lowmem)\b/i,
    severity: 'critical',
    description: 'OOM killer events',
  },

  // ── Warning ───────────────────────────────────────────────
  {
    id: 'warn-5xx',
    pattern: /\b(HTTP\/[\d.]+)\s+([45]\d{2})\b/,
    severity: 'warning',
    description: 'HTTP 5xx server errors',
    extract: (match) => `HTTP ${match[2]}`,
  },
  {
    id: 'warn-high-latency',
    pattern: /\b(latency|slow|timeout)\s*[:=]?\s*(\d+)\s*(ms|s|seconds?)\b/i,
    severity: 'warning',
    description: 'High latency / slow responses',
  },
  {
    id: 'warn-connection',
    pattern: /\b(connection.?refused|connection.?reset|connection.?timeout|ETIMEDOUT|ECONNREFUSED)\b/i,
    severity: 'warning',
    description: 'Connection failures',
  },
  {
    id: 'warn-retry',
    pattern: /\b(retry|reconnecting|backoff|exponential)\b/i,
    severity: 'warning',
    description: 'Retries and reconnection attempts',
  },

  // ── Info / Notice ─────────────────────────────────────────
  {
    id: 'info-restart',
    pattern: /\b(starting|started|stopping|stopped|restart|reloading)\b/i,
    severity: 'info',
    description: 'Service lifecycle events',
  },
  {
    id: 'info-auth',
    pattern: /\b(auth|login|logout|token|refresh|jwt|Unauthorized|Forbidden)\b/i,
    severity: 'info',
    description: 'Authentication and authorization events',
  },
  {
    id: 'info-deploy',
    pattern: /\b(deploy|rollback|ci\/|cd|pipeline|build|release)\b/i,
    severity: 'info',
    description: 'Deployment events',
  },
];

/**
 * Sliding window rate tracker
 * Tracks how many events of each type occur within a rolling time window
 */
class RateTracker {
  constructor(windowMs = 60000) {
    this.windowMs = windowMs;
    this._events = []; // Array of { timestamp, ruleId }
  }

  /**
   * Record an event occurrence
   * @param {string} ruleId - The rule that matched
   */
  record(ruleId) {
    this._events.push({ timestamp: Date.now(), ruleId });
    this._prune();
  }

  /**
   * Get the count of events for a specific rule in the current window
   * @param {string} ruleId
   * @returns {number}
   */
  count(ruleId) {
    this._prune();
    return this._events.filter(e => e.ruleId === ruleId).length;
  }

  /**
   * Total events across all rules in the current window
   * @returns {number}
   */
  totalCount() {
    this._prune();
    return this._events.length;
  }

  /**
   * Remove events older than the window
   */
  _prune() {
    const cutoff = Date.now() - this.windowMs;
    this._events = this._events.filter(e => e.timestamp > cutoff);
  }
}

/**
 * Anomaly Detector — matches log lines against detection rules
 * and tracks error rates to detect burst anomalies
 */
export class Detector {
  /**
   * @param {string|null} rulesFile - Optional custom rules JSON file
   * @param {number} threshold - Errors per minute to trigger rate-based alerts
   * @param {number} windowSec - Rate analysis window in seconds
   */
  constructor(rulesFile = null, threshold = 10, windowSec = 60) {
    this.rulesFile = rulesFile;
    this.threshold = threshold;
    this.rateTracker = new RateTracker(windowSec * 1000);
    this.rules = [];
    this._stats = { linesMatched: 0, anomaliesTriggered: 0 };
  }

  /**
   * Load detection rules from file (if provided) + built-in rules
   * @returns {Promise<void>}
   */
  async loadRules() {
    // Start with built-in rules
    this.rules = BUILTIN_RULES.map(r => ({
      ...r,
      pattern: r.pattern instanceof RegExp ? r.pattern : new RegExp(r.pattern),
    }));

    // Load custom rules from file if specified
    if (this.rulesFile) {
      try {
        const content = fs.readFileSync(this.rulesFile, 'utf8');
        const customRules = JSON.parse(content);

        if (Array.isArray(customRules)) {
          for (const rule of customRules) {
            if (!rule.id || !rule.pattern || !rule.severity) {
              console.warn(`Warning: skipping invalid rule (missing id/pattern/severity): ${JSON.stringify(rule)}`);
              continue;
            }
            try {
              const regex = rule.pattern instanceof RegExp ? rule.pattern : new RegExp(rule.pattern);
              this.rules.push({
                id: rule.id,
                pattern: regex,
                severity: rule.severity,
                description: rule.description || rule.id,
                extract: rule.extract ? Function('match', `return ${rule.extract}`) : null,
              });
            } catch (e) {
              console.warn(`Warning: skipping invalid regex in rule ${rule.id}: ${e.message}`);
            }
          }
        }
      } catch (err) {
        if (err.code !== 'ENOENT') {
          console.warn(`Warning: failed to load rules from ${this.rulesFile}: ${err.message}`);
        }
      }
    }
  }

  /**
   * Get the list of loaded rules
   * @returns {Array}
   */
  getRules() {
    return this.rules;
  }

  /**
   * Process a single log line against all detection rules
   * @param {string} line - The raw log line
   * @param {number} lineNum - Line number (for context)
   * @param {function} onAnomaly - Callback when anomaly is detected
   */
  processLine(line, lineNum, onAnomaly) {
    if (!line || line.trim().length === 0) return;

    for (const rule of this.rules) {
      const match = rule.pattern.exec(line);
      if (match) {
        this._stats.linesMatched++;

        // Extract matched text for display
        const matchText = rule.extract ? rule.extract(match) : (match[0] || match[1] || match[0]);
        const context = line.length > 120 ? line.substring(0, 120) + '…' : line;

        // Record in rate tracker
        this.rateTracker.record(rule.id);

        // Build the anomaly object
        const anomaly = {
          rule: rule.id,
          description: rule.description,
          match: matchText,
          severity: rule.severity,
          lineNum,
          context,
          count: 1,
          rate: this.rateTracker.count(rule.id),
          timestamp: new Date().toISOString(),
        };

        this._stats.anomaliesTriggered++;
        onAnomaly(anomaly);

        // Reset regex lastIndex for global patterns
        rule.pattern.lastIndex = 0;
      }
    }
  }

  /**
   * Check if the current error rate exceeds the threshold
   * @returns {boolean}
   */
  isRateExceeded() {
    const errorsPerMinute = this.rateTracker.totalCount();
    return errorsPerMinute >= this.threshold;
  }

  /**
   * Get current error rate (errors per minute)
   * @returns {number}
   */
  getCurrentRate() {
    return this.rateTracker.totalCount();
  }

  /**
   * Print loaded rules to console
   */
  printRules() {
    const severityColors = {
      critical: chalk.red,
      warning: chalk.yellow,
      info: chalk.blue,
    };

    console.log(chalk.bold('\n📋 Detection Rules\n'));

    const grouped = {};
    for (const rule of this.rules) {
      if (!grouped[rule.severity]) grouped[rule.severity] = [];
      grouped[rule.severity].push(rule);
    }

    for (const severity of ['critical', 'warning', 'info']) {
      const rules = grouped[severity];
      if (!rules || rules.length === 0) continue;

      const color = severityColors[severity];
      console.log(chalk.bold(`  ${severity.toUpperCase()}`));
      for (const rule of rules) {
        console.log(`    ${color('●')} ${chalk.bold(rule.id)} — ${rule.description}`);
        console.log(`       ${chalk.gray('pattern:')} ${chalk.cyan(rule.pattern.toString())}`);
      }
      console.log();
    }

    console.log(chalk.dim(`  Total: ${this.rules.length} rule(s)\n`));
  }

  /**
   * Get detection statistics
   * @returns {object}
   */
  getStats() {
    return { ...this._stats };
  }
}
