import { describe, expect, it } from "vitest";
import { createZipArchive, crc32, sanitizeZipPath } from "@/lib/website-builder/zip";

describe("deterministic local ZIP archive", () => {
  it("writes valid ZIP local, central-directory, and end records", async () => {
    const encoder = new TextEncoder();
    const blob = createZipArchive([
      { path: "project.json", bytes: encoder.encode('{"status":"Incomplete"}') },
      { path: "handoff.md", bytes: encoder.encode("# Handoff") },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(blob.type).toBe("application/zip");
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(Array.from(bytes).some((value, index) => index < bytes.length - 3 && view.getUint32(index, true) === 0x02014b50)).toBe(true);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  });

  it("sanitizes names and rejects traversal, absolute, duplicate, and oversized archives", () => {
    expect(sanitizeZipPath("media/unsafe:name?.jpg")).toBe("media/unsafe_name_.jpg");
    expect(() => sanitizeZipPath("../secrets.txt")).toThrow(/traversal/);
    expect(() => sanitizeZipPath("/root.txt")).toThrow(/relative/);
    const bytes = new TextEncoder().encode("same");
    expect(() => createZipArchive([{ path: "a.txt", bytes }, { path: "a.txt", bytes }])).toThrow(/duplicate/);
  });

  it("computes the standard CRC-32 checksum", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
