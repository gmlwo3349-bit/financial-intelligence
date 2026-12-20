import fs from 'node:fs';
import { defineConfig, chromium } from '@playwright/test';

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return undefined;
  } catch {
    // Fall through to system browser lookup
  }
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

const executablePath = resolveChromiumExecutable();
const port = Number(process.env.FI_TEST_PORT || 4173);

export default defineConfig({
  testDir: './tests',
  timeout: 40_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node tests/static-server.mjs',
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1440, height: 900 },
        launchOptions: executablePath ? { executablePath } : {},
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        launchOptions: executablePath ? { executablePath } : {},
      },
    },
    {
      name: 'desktop-webkit',
      testMatch: /.*(browser-smoke|ui-ux-v59|data-integrity-recovery-v60|search-and-palette-v601|perf-v61|advanced-analysis-v62|design-ux-v621|terminal-v622|hotfix-v6221-pwa-drawer|operational-assurance-v623|valuation-v63|model-validation-v64|research-v65|research-assurance-v651|audit-intelligence-v66|audit-assurance-v661|ma-valuation-v67|reporting-v68|reporting-assurance-v681|industry-v69|industry-terminal-v691|sec-edgar-v70|accounting-normalization-v701|sec-production-readiness-v702|sec-search-ui-v7022|sec-coherent-period-v7023|global-research-v71|global-valuation-v711|global-industry-v712|global-report-v713|fi-pi-bridge-v72|final-assurance-v721|ai-disclosure-v73|ai-disclosure-server-unit-v73|ink-ledger-v741|valuation-workspace-v743|audit-fdd-v744|statements-v745|peer-industry-v746|report-v747)\.spec\.js/,
      use: {
        browserName: 'webkit',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-webkit',
      testMatch: /.*(browser-smoke|ui-ux-v59|data-integrity-recovery-v60|search-and-palette-v601|perf-v61|advanced-analysis-v62|design-ux-v621|terminal-v622|hotfix-v6221-pwa-drawer|operational-assurance-v623|valuation-v63|model-validation-v64|research-v65|research-assurance-v651|audit-intelligence-v66|audit-assurance-v661|ma-valuation-v67|reporting-v68|reporting-assurance-v681|industry-v69|industry-terminal-v691|sec-edgar-v70|accounting-normalization-v701|sec-production-readiness-v702|sec-search-ui-v7022|sec-coherent-period-v7023|global-research-v71|global-valuation-v711|global-industry-v712|global-report-v713|fi-pi-bridge-v72|final-assurance-v721|ai-disclosure-v73|ai-disclosure-server-unit-v73|ink-ledger-v741|valuation-workspace-v743|audit-fdd-v744|statements-v745|peer-industry-v746|report-v747)\.spec\.js/,
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
