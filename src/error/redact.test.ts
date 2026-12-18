import { describe, expect, it } from "vitest";
import { redactAddress } from "./redact";

describe("redactAddress (404 waybill readout)", () => {
  it("prints an ordinary path unchanged", () => {
    expect(redactAddress("/a/b/c")).toBe("/a/b/c");
  });

  it("masks the personal name in any case, including percent-encoded letters", () => {
    expect(redactAddress("/JorGe/BUCIO-cv")).toBe("/·····/·····-cv");
    expect(redactAddress("/%4A%6F%72%67%65-resume")).toBe("/·····-resume");
  });

  it("keeps the raw text when the escape sequence is malformed", () => {
    expect(redactAddress("/100%-legit")).toBe("/100%-legit");
  });

  it("strips control, bidi-override and zero-width characters", () => {
    expect(redactAddress("/a\u202Eb\u200Bc\u0007d\uFEFF")).toBe("/abcd");
  });

  it("strips soft hyphens, Arabic letter marks and tag characters, so they cannot split the name", () => {
    expect(redactAddress("/j%C2%ADorge")).toBe("/·····");
    expect(redactAddress("/b\u061Cucio")).toBe("/·····");
    expect(redactAddress("/x\u{E0041}y")).toBe("/xy");
  });

  it("truncates long paths to 70 + ellipsis + 40 characters", () => {
    const head = "/" + "h".repeat(99);
    const tail = "t".repeat(100);
    const result = redactAddress(head + tail);
    expect(result).toBe(head.slice(0, 70) + "…" + tail.slice(-40));
    expect(Array.from(result)).toHaveLength(111);
  });

  it("never splits a surrogate pair when truncating", () => {
    const result = redactAddress("/" + "\u{1F682}".repeat(130));
    expect(result).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    expect(Array.from(result)).toHaveLength(111);
  });

  it("falls back to a slash for an empty path", () => {
    expect(redactAddress("")).toBe("/");
  });
});
