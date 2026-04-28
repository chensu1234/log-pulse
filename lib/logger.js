/**
 * log-pulse/lib/logger.js
 * Append-only NDJSON audit logger for log-pulse itself
 */

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

/** @type {string|null} */
let logFilePath = null;

/**
 * Setup the audit logger with an output file path
 * @param {string|null} filePath
 */
export function setupLogging(filePath) {
  logFilePath = filePath || null;
}

/**
 * Write an audit log entry (append-only NDJSON)
 * @param {string} level - info | warn | error
 * @param {string} message
 */
export function log(level, message) {
  if (!logFilePath) return;

  const entry = {
    timestamp: new Date().toISOString(),
    hostname: require('os').hostname(),
    level,
    message,
    pid: process.pid,
  };

  try {
    const dir = path.dirname(logFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.appendFileSync(logFilePath, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.error(`[log-pulse] Logger: failed to write — ${err.message}`);
  }
}
