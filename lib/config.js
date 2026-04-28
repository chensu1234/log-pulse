/**
 * log-pulse/lib/config.js
 * Configuration loader — supports JSON config files, .env, and defaults
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Try to load dotenv without failing if .env doesn't exist
let dotenv;
try {
  dotenv = require('dotenv');
} catch {
  dotenv = null;
}

// Default configuration
const DEFAULTS = {
  logFile: null,
  rulesFile: null,
  threshold: 10,         // errors per minute to trigger alert
  window: 60,            // analysis window in seconds
  outputJson: false,
  logOutputFile: null,
  webhookUrl: null,
  emailTo: null,
  smtpHost: null,
  smtpPort: 587,
};

/**
 * Find config file by searching standard locations
 */
function findConfigFile(explicitPath) {
  const searchPaths = [
    explicitPath,
    path.join(process.cwd(), 'log-pulse.config.json'),
    path.join(process.cwd(), 'config', 'log-pulse.config.json'),
    path.join(process.env.HOME || '', '.config', 'log-pulse', 'config.json'),
    path.join(__dirname, '..', 'config', 'config.json'),
  ].filter(Boolean);

  for (const p of searchPaths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Load and merge configuration from file + environment + defaults
 * @param {string|null} explicitPath - Explicit config file path
 * @returns {Promise<object>} Merged configuration
 */
export async function loadConfig(explicitPath = null) {
  // Load .env if present
  if (dotenv) {
    const envPath = path.join(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }

  const configFile = findConfigFile(explicitPath);
  let fileConfig = {};

  if (configFile) {
    try {
      const content = fs.readFileSync(configFile, 'utf8');
      fileConfig = JSON.parse(content);
      fileConfig._configFile = configFile;
    } catch (err) {
      console.error(`Warning: failed to load config from ${configFile}: ${err.message}`);
    }
  }

  // Merge: defaults < file config < environment variables
  const merged = {
    ...DEFAULTS,
    ...fileConfig,
    // Environment variables override file config
    logFile: process.env.LOG_PULSE_LOG_FILE || fileConfig.logFile || DEFAULTS.logFile,
    rulesFile: process.env.LOG_PULSE_RULES_FILE || fileConfig.rulesFile || DEFAULTS.rulesFile,
    threshold: parseInt(process.env.LOG_PULSE_THRESHOLD) || fileConfig.threshold || DEFAULTS.threshold,
    window: parseInt(process.env.LOG_PULSE_WINDOW) || fileConfig.window || DEFAULTS.window,
    outputJson: process.env.LOG_PULSE_OUTPUT_JSON === 'true' || fileConfig.outputJson || DEFAULTS.outputJson,
    logOutputFile: process.env.LOG_PULSE_LOG_FILE || fileConfig.logOutputFile || DEFAULTS.logOutputFile,
    webhookUrl: process.env.LOG_PULSE_WEBHOOK_URL || fileConfig.webhookUrl || DEFAULTS.webhookUrl,
    emailTo: process.env.LOG_PULSE_EMAIL_TO || fileConfig.emailTo || DEFAULTS.emailTo,
    smtpHost: process.env.LOG_PULSE_SMTP_HOST || fileConfig.smtpHost || DEFAULTS.smtpHost,
    smtpPort: parseInt(process.env.LOG_PULSE_SMTP_PORT) || fileConfig.smtpPort || DEFAULTS.smtpPort,
    smtpUser: process.env.LOG_PULSE_SMTP_USER || fileConfig.smtpUser,
    smtpPass: process.env.LOG_PULSE_SMTP_PASS || fileConfig.smtpPass,
  };

  return merged;
}

export { findConfigFile, DEFAULTS };
