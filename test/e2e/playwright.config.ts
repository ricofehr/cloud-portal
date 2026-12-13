import { defineConfig, devices } from '@playwright/test';

/** The identity provider's name in the cluster, which is also the issuer of its tokens. */
const issuerHost = process.env.E2E_ISSUER_HOST ?? 'idp.e2e.svc.cluster.local';
const keycloakPort = process.env.E2E_KEYCLOAK_PORT ?? '18443';

export default defineConfig({
  testDir: './specs',
  // One installation, one platform state: the specs run one after the other.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.E2E_PORTAL_URL ?? 'http://localhost:18080',
    // The identity provider's certificate comes from the run's own authority, which the browser
    // does not know. The portal does verify it, through its CA bundle.
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          // The browser reaches the identity provider under its in-cluster name, through the
          // port-forward: the issuer is the same for the browser, the portal and the platform.
          args: [`--host-resolver-rules=MAP ${issuerHost} 127.0.0.1:${keycloakPort}`],
        },
      },
    },
  ],
});
