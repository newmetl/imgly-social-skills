import { describe, expect, it } from "vitest";
import { withEngine } from "../../src/server/engine";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("engine wrapper", () => {
  itIfLicensed("acquires the engine, runs work, releases lock", async () => {
    const result = await withEngine(license!, async (engine) => {
      await engine.scene.create();
      const blocks = engine.block.findAll();
      return blocks.length;
    });
    expect(typeof result).toBe("number");
  });

  itIfLicensed("serializes concurrent work via mutex (no overlapping engine state)", async () => {
    const order: string[] = [];
    await Promise.all([
      withEngine(license!, async () => {
        order.push("a-start");
        await new Promise((r) => setTimeout(r, 50));
        order.push("a-end");
      }),
      withEngine(license!, async () => {
        order.push("b-start");
        order.push("b-end");
      }),
    ]);
    const aIdx = order.indexOf("a-end");
    const bStartIdx = order.indexOf("b-start");
    expect(
      aIdx === -1 ||
        bStartIdx === -1 ||
        aIdx < bStartIdx ||
        order.indexOf("b-end") < order.indexOf("a-start"),
    ).toBe(true);
  });
});
