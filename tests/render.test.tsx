/**
 * Render smoke test: the whole page must render server-side without touching
 * browser-only APIs. This catches wiring mistakes that type checking misses.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import App from "../src/App";

describe("App render", () => {
  it("renders the masthead, HUD, stage and controls", () => {
    const html = renderToString(<App />);

    expect(html).toContain("HUSS");
    expect(html).toContain("FULL DABS");
    expect(html).toContain("HALF DABS");
    expect(html).toContain("BEST SNAP");
    expect(html).toContain("START CAMERA");
    expect(html).toContain("FULL DAB SNAP");
    expect(html).toContain("HALF DAB SWEEP");
    expect(html).toContain("SOUND ON");
    expect(html).toContain("RESET COUNTERS");
    expect(html).toContain("DEBUG READOUT");
  });
});
