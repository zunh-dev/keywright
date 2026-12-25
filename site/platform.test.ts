import { expect, test } from "bun:test";

import { demoLabel } from "./src/platform.ts";

test("the hero offers the Mac download or a demo for the visitor's desktop", () => {
  expect(demoLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBeNull();
  expect(demoLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10)).toBe("Try demo on Windows");
  expect(demoLabel("Mozilla/5.0 (X11; Linux x86_64)", 0)).toBe("Try demo on Linux");
});

test("mobile devices and unknown browsers get the generic demo", () => {
  for (const agent of [
    "Macintosh; Intel Mac OS X 10_15_7",
    "iPhone; CPU iPhone OS 17_0 like Mac OS X",
    "Linux; Android 15",
    "X11; CrOS x86_64",
    "",
  ]) {
    expect(demoLabel(agent, 5)).toBe("Try the demo");
  }
});
