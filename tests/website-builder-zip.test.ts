import { describe, expect, it } from "vitest";
import { createProject } from "@/lib/website-builder/model";
import { registerSessionAsset } from "@/lib/website-builder/advanced";
import { createWebsiteDesignZip } from "@/lib/website-builder/zip";

describe("website design ZIP handoff", () => {
  it("packages JSON, Markdown, manifest, and only explicitly selected available media", async () => {
    let project = createProject({ name: "North Studio", purpose: "A studio website", businessType: "Studio" });
    const asset = { id: "asset-zip-1", fileName: "hero.jpg", mimeType: "image/jpeg", size: 3, width: 1, height: 1, altText: "", createdAtSessionOrder: 1 };
    const registered = registerSessionAsset(project, asset);
    if (!registered.ok) throw new Error(registered.error);
    project = registered.value;
    const file = new Blob([new Uint8Array([1,2,3])], { type: "image/jpeg" }) as File;
    const archive = await createWebsiteDesignZip(project, [asset.id], { [asset.id]: file });
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const decoded = new TextDecoder().decode(bytes);
    expect(archive.type).toBe("application/zip");
    expect(decoded).toContain("project.json");
    expect(decoded).toContain("handoff.md");
    expect(decoded).toContain("manifest.json");
    expect(decoded).toContain("assets/asset-zip-1-hero.jpg");
    expect(decoded).toContain("CRC-32:");
  });

  it("lists selected-but-unavailable media as missing rather than silently omitting it", async () => {
    let project = createProject({ name: "North Studio", purpose: "A studio website", businessType: "Studio" });
    const asset = { id: "asset-missing-1", fileName: "missing.webp", mimeType: "image/webp", size: 300, width: 20, height: 20, altText: "", createdAtSessionOrder: 1 };
    const registered = registerSessionAsset(project, asset);
    if (!registered.ok) throw new Error(registered.error);
    project = registered.value;
    const archive = await createWebsiteDesignZip(project, [asset.id], {});
    const decoded = new TextDecoder().decode(new Uint8Array(await archive.arrayBuffer()));
    expect(decoded).toContain('"availability": "missing"');
    expect(decoded).toContain("missing.webp");
  });
});
