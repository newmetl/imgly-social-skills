import { describe, expect, it } from "vitest";
import { newTemplateId } from "../../src/shared/id";

describe("newTemplateId", () => {
  it("starts with tpl_", () => {
    expect(newTemplateId()).toMatch(/^tpl_/);
  });

  it("has 6 chars after the prefix", () => {
    expect(newTemplateId().slice(4)).toHaveLength(6);
  });

  it("only uses lower-case base32 alphabet (a-z, 2-7)", () => {
    expect(newTemplateId()).toMatch(/^tpl_[a-z2-7]{6}$/);
  });

  it("is unique across many calls", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newTemplateId()));
    expect(ids.size).toBe(1000);
  });
});
