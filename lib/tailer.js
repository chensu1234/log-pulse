/**
 * log-pulse/lib/tailer.js
 * Real-time log file tailer using filesystem watch + polling fallback
 *
 * Works by:
 * 1. Opening the file and seeking to the end (last known position)
 * 2. Setting up a file watcher (FSEvents on macOS, inotify on Linux)
 * 3. On file change events, reading only the new bytes since last position
 * 4. Falling back to polling if filesystem events are unavailable
 */

import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

const POLL_INTERVAL_MS = 500;  // Fallback polling interval

/**
 * Tailer — watches a file and emits 'line' events for each new line
 * Extends EventEmitter to support .on('line', ...) and .on('error', ...)
 */
export class Tailer extends EventEmitter {
  /**
   * @param {string} filePath - Path to the log file to tail
   * @param {object} options
   * @param {number} options.pollInterval - Polling interval in ms (fallback mode)
   */
  constructor(filePath, options = {}) {
    super();
    this.filePath = path.resolve(filePath);
    this.pollInterval = options.pollInterval || POLL_INTERVAL_MS;
    this._position = 0;        // Current read position in the file
    this._watcher = null;      // Filesystem watcher
    this._poller = null;       // Polling interval (fallback)
    this._running = false;
    this._destroyed = false;
    this._lastSize = 0;        // Last known file size
  }

  /**
   * Start watching the file
   * @returns {Promise<void>}
   */
  async start() {
    if (this._running) return;
    this._running = true;

    // Verify file exists and is readable
    try {
      const stats = fs.statSync(this.filePath);
      // Seek to end of file — don't replay old lines
      this._position = stats.size;
      this._lastSize = stats.size;
    } catch (err) {
      // File doesn't exist yet — wait for it to be created
      if (err.code === 'ENOENT') {
        await this._waitForFile();
        const stats = fs.statSync(this.filePath);
        this._position = stats.size;
        this._lastSize = stats.size;
      } else {
        throw err;
      }
    }

    // Try native filesystem watching first (FSEvents/inotify/kqueue)
    const useNativeWatcher = await this._tryNativeWatcher();

    if (!useNativeWatcher) {
      // Fallback: polling
      this._startPolling();
    }
  }

  /**
   * Stop watching and clean up resources
   * @returns {Promise<void>}
   */
  async stop() {
    if (!this._running) return;
    this._running = false;

    if (this._watcher) {
      this._watcher.close();
      this._watcher = null;
    }

    if (this._poller) {
      clearInterval(this._poller);
      this._poller = null;
    }

    this._destroyed = true;
  }

  /**
   * Attempt to use the native fs.watch API
   * @returns {Promise<boolean>} true if native watching succeeded
   */
  async _tryNativeWatcher() {
    try {
      // Use fs.watch which maps to FSEvents (macOS), inotify (Linux), or ReadDirectoryChangesW (Windows)
      this._watcher = fs.watch(this.filePath, { persistent: false }, (eventType) => {
        if (eventType === 'rename') {
          // File might have been rotated — re-check
          this._handleFileRotation();
        } else {
          this._readNewData();
        }
      });

      // Watch is async in some environments — give it a moment
      await new Promise(resolve => setTimeout(resolve, 50));
      return true;
    } catch (err) {
      console.warn(`Native watcher unavailable (${err.code || err.message}), falling back to polling`);
      return false;
    }
  }

  /**
   * Fallback: poll the file periodically for changes
   */
  _startPolling() {
    this._poller = setInterval(() => {
      this._readNewData();
    }, this.pollInterval);
  }

  /**
   * Read new data appended to the file since last position
   */
  _readNewData() {
    if (!this._running || this._destroyed) return;

    try {
      const stats = fs.statSync(this.filePath);

      // Handle log rotation: file was truncated or replaced
      if (stats.size < this._lastSize) {
        this._position = 0;
      }
      this._lastSize = stats.size;

      if (stats.size <= this._position) {
        return; // No new data
      }

      // Open, seek, and read only the new bytes
      const fd = fs.openSync(this.filePath, 'r');
      const bytesToRead = stats.size - this._position;
      const buffer = Buffer.alloc(bytesToRead);
      fs.readSync(fd, buffer, 0, bytesToRead, this._position);
      fs.closeSync(fd);

      this._position = stats.size;

      // Split buffer into lines and emit
      const text = buffer.toString('utf8');
      const lines = text.split('\n');

      // Don't emit empty string from trailing newline
      for (let i = 0; i < lines.length; i++) {
        const isLastLine = (i === lines.length - 1);
        if (lines[i].length > 0 || !isLastLine) {
          this.emit('line', lines[i]);
        }
      }
    } catch (err) {
      if (!this._destroyed) {
        this.emit('error', err);
      }
    }
  }

  /**
   * Handle file rotation (logrotate, etc.) — the file was replaced
   */
  _handleFileRotation() {
    try {
      const stats = fs.statSync(this.filePath);
      if (stats.size < this._position) {
        // File was truncated/replaced — reset position to read from start
        this._position = 0;
      }
      this._lastSize = stats.size;
      this._readNewData();
    } catch (err) {
      if (err.code === 'ENOENT') {
        // File was deleted — wait for it to reappear
        this._waitForFile().catch(() => {});
      }
    }
  }

  /**
   * Wait for a non-existent file to appear
   * @returns {Promise<void>}
   */
  _waitForFile() {
    return new Promise((resolve, reject) => {
      const interval = setInterval(() => {
        try {
          fs.statSync(this.filePath);
          clearInterval(interval);
          resolve();
        } catch {
          // Still doesn't exist
        }
      }, 200);

      // Timeout after 60 seconds
      setTimeout(() => {
        clearInterval(interval);
        reject(new Error(`File ${this.filePath} did not appear within 60 seconds`));
      }, 60000);
    });
  }
}
