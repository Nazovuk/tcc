import { defineConfig, devices } from "@playwright/test";

// Keep browser QA isolated from any other local Next.js workspace.
const port = 3417;
const syntheticSupabaseUrl = "https://synthetic.supabase.test";
const syntheticSupabaseAnonKey = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInN1YiI6InN5bnRoZXRpYyJ9.";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "line" : "list",
  timeout: 30_000,
  expect: {
    timeout: 7_000,
    toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.01 }
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    colorScheme: "dark",
    // Route fixtures must see private-image requests instead of a registered worker.
    serviceWorkers: "block",
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
    video: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    },
    {
      name: "webkit-core",
      testMatch: ["**/tcc-webkit-core.spec.ts", "**/treadmill-restoration.spec.ts"],
      use: { ...devices["Desktop Safari"] }
    }
  ],
  webServer: {
    command: `npm run build && npm run start -- -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      TCC_OWNER_USER_ID: "11111111-1111-4111-8111-111111111111",
      NEXT_PUBLIC_SUPABASE_URL: syntheticSupabaseUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: syntheticSupabaseAnonKey
    }
  }
});
