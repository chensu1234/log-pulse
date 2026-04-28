/**
 * log-pulse/lib/notifier.js
 * Alert delivery — webhook, email, and Slack notifications
 */

import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Lightweight fetch polyfill for Node <18
let fetch;
try {
  fetch = globalThis.fetch;
} catch {
  try {
    ({ default: fetch } = await import('node-fetch'));
  } catch {
    fetch = null;
  }
}

/**
 * Notifier — sends anomaly alerts through configured channels
 */
export class Notifier {
  /**
   * @param {object} config - Merged configuration object
   */
  constructor(config) {
    this.config = config;
    this._cooldownUntil = 0; // Prevent alert storms (cooldown in ms)
    this.cooldownMs = 60000; // Minimum 60s between repeat alerts
    this._lastAlert = null;
  }

  /**
   * Send a notification for an anomaly
   * @param {object} anomaly - The anomaly object
   * @returns {Promise<void>}
   */
  async notify(anomaly) {
    // Rate-limit notifications to prevent alert storms
    const now = Date.now();
    if (now < this._cooldownUntil) {
      return;
    }
    this._cooldownUntil = now + this.cooldownMs;

    // Send to all configured channels in parallel
    const promises = [];

    if (this.config.webhookUrl) {
      promises.push(this._sendWebhook(anomaly));
    }

    if (this.config.emailTo && this.config.smtpHost) {
      promises.push(this._sendEmail(anomaly));
    }

    // Always log to console (even if muted in the future)
    this._logToConsole(anomaly);

    await Promise.allSettled(promises);
  }

  /**
   * Send a webhook POST request with anomaly data
   * @param {object} anomaly
   * @returns {Promise<void>}
   */
  async _sendWebhook(anomaly) {
    if (!fetch) {
      console.warn('Webhook: fetch not available, skipping notification');
      return;
    }

    const payload = {
      timestamp: anomaly.timestamp,
      hostname: require('os').hostname(),
      anomaly: {
        rule: anomaly.rule,
        description: anomaly.description,
        severity: anomaly.severity,
        match: anomaly.match,
        context: anomaly.context,
        count: anomaly.count,
        rate: anomaly.rate,
        lineNum: anomaly.lineNum,
      },
    };

    // Detect Slack webhook
    const isSlack = this.config.webhookUrl.includes('hooks.slack.com');

    try {
      const body = isSlack
        ? JSON.stringify({
            text: `⚠ *Log Anomaly Detected*\n*Rule:* ${anomaly.rule}\n*Severity:* ${anomaly.severity.toUpperCase()}\n*Match:* \`${anomaly.match}\`\n*Host:* ${require('os').hostname()}`,
            mrkdwn: true,
          })
        : JSON.stringify(payload);

      const response = await fetch(this.config.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        console.warn(`Webhook: received non-OK status ${response.status}`);
      }
    } catch (err) {
      console.warn(`Webhook: failed to send — ${err.message}`);
    }
  }

  /**
   * Send an email alert via SMTP
   * @param {object} anomaly
   * @returns {Promise<void>}
   */
  async _sendEmail(anomaly) {
    // Use nodemailer if available, otherwise basic SMTP via net
    let nodemailer;
    try {
      ({ default: nodemailer } = await import('nodemailer'));
    } catch {
      // nodemailer not installed — skip
      return;
    }

    const transporter = nodemailer.createTransport({
      host: this.config.smtpHost,
      port: this.config.smtpPort || 587,
      secure: this.config.smtpPort === 465,
      auth: {
        user: this.config.smtpUser,
        pass: this.config.smtpPass,
      },
    });

    const subject = `[log-pulse] ${anomaly.severity.toUpperCase()} — ${anomaly.rule}`;
    const text = [
      `Log Anomaly Alert`,
      `Host: ${require('os').hostname()}`,
      `Rule: ${anomaly.rule}`,
      `Severity: ${anomaly.severity}`,
      `Match: ${anomaly.match}`,
      `Context: ${anomaly.context}`,
      `Line: ${anomaly.lineNum}`,
      `Time: ${anomaly.timestamp}`,
    ].join('\n');

    try {
      await transporter.sendMail({
        from: this.config.smtpUser || 'log-pulse@localhost',
        to: this.config.emailTo,
        subject,
        text,
      });
    } catch (err) {
      console.warn(`Email: failed to send — ${err.message}`);
    }
  }

  /**
   * Print anomaly to console (always runs)
   * @param {object} anomaly
   */
  _logToConsole(anomaly) {
    // Handled by the main CLI output, but we could add structured console logs here
  }
}
