#!/usr/bin/env node
/**
 * log-pulse - CLI entry point
 * Real-time log anomaly detection and alerting
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { loadConfig } from '../lib/config.js';
import { Tailer } from '../lib/tailer.js';
import { Detector } from '../lib/detector.js';
import { Notifier } from '../lib/notifier.js';
import { setupLogging, log } from '../lib/logger.js';

const program = new Command();

// ASCII art banner
const BANNER = `
${chalk.cyan('██████╗ ██╗   ██╗███╗   ██╗████████╗███████╗██████╗ ███████╗')}
${chalk.cyan('██╔══██╗██║   ██║████╗  ██║╚══██╔══╝██╔════╝██╔══██╗██╔════╝')}
${chalk.cyan('██║  ██║██║   ██║██╔██╗ ██║   ██║   █████╗  ██████╔╝███████╗')}
${chalk.cyan('██║  ██║██║   ██║██║╚██╗██║   ██║   ██╔══╝  ██╔══██╗╚════██║')}
${chalk.cyan('██████╔╝╚██████╔╝██║ ╚████║   ██║   ███████╗██║  ██║███████║')}
${chalk.cyan('╚═════╝  ╚═════╝ ╚═╝  ╚═══╝   ╚═╝   ╚══════╝╚═╝  ╚═╝╚══════╝')}

${chalk.gray('─'.repeat(63))}
${chalk.bold('Real-time Log Anomaly Detection & Alerting')}
${chalk.gray('─'.repeat(63))}
`;

program
  .name('log-pulse')
  .description('Real-time log anomaly detection and alerting CLI tool')
  .version('1.0.0');

/**
 * Main command: watch a log file and detect anomalies in real-time
 */
program
  .command('watch')
  .description('Watch a log file and detect anomalies in real-time')
  .option('-f, --file <path>', 'Path to the log file to watch')
  .option('-c, --config <path>', 'Path to config file')
  .option('-r, --rules <path>', 'Path to detection rules file')
  .option('-t, --threshold <n>', 'Error rate threshold (errors/minute) to trigger alert', parseInt)
  .option('-w, --window <sec>', 'Analysis window in seconds', parseInt)
  .option('--no-color', 'Disable colored output')
  .option('--json', 'Output results as JSON')
  .option('--dry-run', 'Parse rules and show what would be matched, without actually watching')
  .action(async (opts) => {
    if (opts.color === false) chalk.level = 0;

    console.log(BANNER);

    // Load configuration
    const config = await loadConfig(opts.config);
    const configFile = opts.config || config._configFile;

    // Merge CLI options with config
    const options = {
      logFile: opts.file || config.logFile,
      rulesFile: opts.rules || config.rulesFile,
      threshold: opts.threshold ?? config.threshold,
      window: opts.window ?? config.window,
      outputJson: opts.json || config.outputJson,
    };

    // Validate required options
    if (!options.logFile && !opts.dryRun) {
      console.error(chalk.red('✖  Error: log file path is required (--file) or set in config'));
      console.error(chalk.gray('    Run: log-pulse watch --help'));
      process.exit(1);
    }

    // Initialize components
    const notifier = new Notifier(config);
    const detector = new Detector(options.rulesFile, options.threshold, options.window);

    // Load and display rules
    await detector.loadRules();
    const rules = detector.getRules();
    console.log(chalk.dim(`\n📋 Loaded ${rules.length} detection rule(s)\n`));

    if (opts.dryRun) {
      // Dry-run: show rules and exit
      console.log(chalk.bold('\n🔍 Dry-run mode — rule analysis:\n'));
      detector.printRules();
      console.log(chalk.green('\n✓ Dry-run complete. No errors detected.\n'));
      process.exit(0);
    }

    // Setup logging
    setupLogging(config.logOutputFile);

    // Start the tailer
    const tailer = new Tailer(options.logFile);
    let alertCount = 0;

    // Stats for summary
    const stats = {
      linesProcessed: 0,
      anomaliesDetected: 0,
      startTime: new Date(),
    };

    // Anomaly handler
    const onAnomaly = (anomaly) => {
      alertCount++;
      stats.anomaliesDetected++;

      const timestamp = new Date().toISOString();
      const severityIcon = anomaly.severity === 'critical' ? '🔴' : anomaly.severity === 'warning' ? '🟡' : '🔵';

      if (options.outputJson) {
        console.log(JSON.stringify({ timestamp, ...anomaly }));
      } else {
        console.log(`\n${chalk.gray('─'.repeat(63))}`);
        console.log(`${chalk.bold.red('⚠  ANOMALY DETECTED')} ${chalk.dim(timestamp)}`);
        console.log(`  ${severityIcon} ${chalk.bold('Rule:')} ${anomaly.rule}`);
        console.log(`  ${chalk.bold('Match:')} ${chalk.cyan(anomaly.match)}`);
        console.log(`  ${chalk.bold('Severity:')} ${anomaly.severity}`);
        if (anomaly.context) console.log(`  ${chalk.bold('Context:')} ${chalk.dim(anomaly.context)}`);
        if (anomaly.count > 1) console.log(`  ${chalk.bold('Count:')} ${anomaly.count} occurrences`);
      }

      // Send notification
      notifier.notify(anomaly);
      log('warn', `Anomaly: ${anomaly.rule} — ${anomaly.match}`);
    };

    // Line handler
    const onLine = (line, lineNum) => {
      stats.linesProcessed++;
      detector.processLine(line, lineNum, onAnomaly);
    };

    // Error handler
    const onError = (err) => {
      console.error(chalk.red(`\n✖  Error reading log: ${err.message}`));
      log('error', `Tailer error: ${err.message}`);
    };

    console.log(chalk.bold('🚀 Starting log monitoring...\n'));
    console.log(chalk.dim(`  Log file : ${options.logFile}`));
    console.log(chalk.dim(`  Threshold: ${options.threshold} errors/min`));
    console.log(chalk.dim(`  Window   : ${options.window}s\n`));
    log('info', `log-pulse started watching ${options.logFile}`);

    tailer.on('line', onLine);
    tailer.on('error', onError);

    await tailer.start();

    // Graceful shutdown
    const shutdown = async () => {
      console.log(chalk.dim('\n\n📊 Shutting down...\n'));
      await tailer.stop();
      const duration = ((new Date() - stats.startTime) / 1000).toFixed(1);
      console.log(chalk.bold('📈 Summary:'));
      console.log(`  Lines processed  : ${stats.linesProcessed}`);
      console.log(`  Anomalies detected: ${stats.anomaliesDetected}`);
      console.log(`  Duration          : ${duration}s`);
      log('info', `log-pulse stopped. Processed ${stats.linesProcessed} lines, ${stats.anomaliesDetected} anomalies.`);
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

/**
 * Backfill command: analyze an existing log file
 */
program
  .command('scan <file>')
  .description('Analyze an existing log file (backfill mode)')
  .option('-r, --rules <path>', 'Path to detection rules file')
  .option('-t, --threshold <n>', 'Error rate threshold')
  .option('-w, --window <sec>', 'Analysis window in seconds', parseInt)
  .option('--json', 'Output results as JSON')
  .option('--no-color', 'Disable colored output')
  .action(async (file, opts) => {
    if (opts.color === false) chalk.level = 0;

    console.log(BANNER);

    const config = await loadConfig(opts.config);
    const options = {
      rulesFile: opts.rules || config.rulesFile,
      threshold: opts.threshold ?? config.threshold,
      window: opts.window ?? config.window,
      outputJson: opts.json,
    };

    if (!file) {
      console.error(chalk.red('✖  Error: log file path is required'));
      process.exit(1);
    }

    const detector = new Detector(options.rulesFile, options.threshold, options.window);
    await detector.loadRules();

    const results = [];
    const onAnomaly = (a) => results.push(a);

    const fs = await import('fs');
    const rl = await import('readline');

    let lineNum = 0;
    const startTime = Date.now();

    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const readline = rl.createInterface({ input: stream, crlfDelay: Infinity });

    for await (const line of readline) {
      lineNum++;
      detector.processLine(line, lineNum, onAnomaly);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    if (options.outputJson) {
      console.log(JSON.stringify({ file, lines: lineNum, anomalies: results, duration }, null, 2));
    } else {
      console.log(chalk.bold(`\n📊 Scan Results for ${file}\n`));
      console.log(chalk.dim(`  Lines scanned: ${lineNum}`));
      console.log(chalk.dim(`  Duration     : ${duration}s\n`));

      if (results.length === 0) {
        console.log(chalk.green('✓ No anomalies detected.\n'));
      } else {
        console.log(chalk.bold.red(`⚠  ${results.length} anomaly(ies) detected:\n`));
        for (const r of results) {
          console.log(`  [${r.severity.toUpperCase()}] ${r.rule}`);
          console.log(`    Match: ${chalk.cyan(r.match)}`);
          if (r.count > 1) console.log(`    Count: ${r.count}`);
          console.log(chalk.gray('    ─'.repeat(40) + '\n'));
        }
      }
    }
  });

/**
 * Rules command: list available detection rules
 */
program
  .command('rules')
  .description('List available detection rules')
  .option('-c, --config <path>', 'Path to config file')
  .action(async (opts) => {
    const config = await loadConfig(opts.config);
    const detector = new Detector(config.rulesFile, config.threshold, config.window);
    await detector.loadRules();
    detector.printRules();
  });

program.parse();
