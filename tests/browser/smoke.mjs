/* Development-only browser smoke test for the built app.
 *
 * Uses Chromium's fake camera so it can run on a headless machine. This does
 * NOT prove dab detection works with a real person — it proves the page boots,
 * the camera permission flow works, the vendored MediaPipe model and WASM
 * load, the detection loop starts and the UI reports status without crashing.
 *
 * Usage:
 *   npm run build
 *   npx vite preview --port 4300 &
 *   node tests/browser/smoke.mjs http://localhost:4300
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:4300";

const browser = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});

const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
const requests = new Map();

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("response", (response) => {
  const pathname = new URL(response.url()).pathname;
  if (pathname.startsWith("/models/") || pathname.startsWith("/wasm/") || pathname.startsWith("/audio/")) {
    requests.set(pathname, response.status());
  }
});

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

await page.goto(url, { waitUntil: "networkidle" });

check(await page.getByRole("heading", { name: "HUSS HUSS" }).isVisible(), "wordmark is visible");
check(await page.getByText("BROWSER DAB MACHINE").isVisible(), "kicker is visible");
check(await page.getByRole("button", { name: /start camera/i }).first().isVisible(), "start button is visible");
check(await page.getByText("SNAP ≥ 3.0").isVisible(), "threshold readout uses defaults");

await page.screenshot({ path: "/tmp/opencode/huss-boot.png", fullPage: true });

await page.getByRole("button", { name: /start camera/i }).first().click();

// Camera becomes live.
await page.locator(".viewport-live-tag").waitFor({ timeout: 15000 });

// The vendored model must be fetched from the app itself, not Google.
await page
  .waitForFunction(
    () => document.body.innerText.includes("TRACKING") || document.body.innerText.includes("NO PERSON"),
    undefined,
    { timeout: 30000 },
  )
  .catch(() => failures.push("tracking status never appeared"));

const bodyText = await page.locator("body").innerText();
check(/TRACKING|NO PERSON|SEARCHING/.test(bodyText), "tracking status text is present");
check(requests.get("/models/pose_landmarker_full.task") === 200, "pose model served with 200");
check(
  (requests.get("/wasm/vision_wasm_internal.wasm") ?? requests.get("/wasm/vision_wasm_internal.js")) === 200,
  "MediaPipe WASM served with 200",
);

await page.screenshot({ path: "/tmp/opencode/huss-live.png", fullPage: true });

// Camera teardown must be clean.
await page.getByRole("button", { name: /stop camera/i }).first().click();
await page.locator(".camera-gate").waitFor({ timeout: 10000 });
const afterStop = await page.locator("body").innerText();
check(!afterStop.includes("LIVE / MIRRORED"), "camera status clears after stop");

// Controls still work while stopped: toggles and sliders.
await page.getByRole("switch", { name: /sound/i }).click();
await page.getByRole("switch", { name: /sound/i }).click();
await page.getByRole("button", { name: /reset/i }).first().click();
await page.getByRole("switch", { name: /debug/i }).click();
await page.waitForTimeout(250);
const afterControls = await page.locator("body").innerText();
check(/SWEEP DIR/.test(afterControls), "debug readout renders");

await page.screenshot({ path: "/tmp/opencode/huss-controls.png", fullPage: true });

console.log("asset requests:", Object.fromEntries(requests));
console.log("console errors:", consoleErrors.length ? consoleErrors : "none");
console.log("page errors:", pageErrors.length ? pageErrors : "none");

const fatalConsole = consoleErrors.filter(
  (text) => !/Failed to load resource: the server responded with a status of 404/.test(text),
);
check(fatalConsole.length === 0, `console errors: ${fatalConsole.join(" | ")}`);
check(pageErrors.length === 0, `page errors: ${pageErrors.join(" | ")}`);

await browser.close();

if (failures.length) {
  console.error("\nSMOKE TEST FAILED");
  for (const failure of failures) console.error(" -", failure);
  process.exit(1);
}

console.log("\nSMOKE TEST PASSED (fake camera; real webcam not exercised)");
