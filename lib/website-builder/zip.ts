import { buildBlueprintPayload, renderMarkdownHandoff } from "./advanced";
import type { Project } from "./model";

export type ZipEntry = { path: string; bytes: Uint8Array };
export const ZIP_MAX_TOTAL_BYTES = 50 * 1024 * 1024;

export function sanitizeZipPath(path: string): string {
  const normalized = path.replaceAll(String.fromCharCode(92), "/");
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized) || normalized.includes(String.fromCharCode(0))) {
    throw new Error("ZIP paths must be relative and cannot contain drive or null-byte prefixes.");
  }
  const segments = normalized.split("/").filter(Boolean);
  if (!segments.length || segments.some(segment => segment === "." || segment === "..")) {
    throw new Error("ZIP paths cannot contain empty, current, or parent traversal paths.");
  }
  const safe = segments.map(segment => segment.replace(/[<>:"|?*]/g, "_").replace(/[. ]+$/g, "").trim());
  if (safe.some(segment => !segment)) throw new Error("A ZIP path contains an invalid filename.");
  return safe.join("/");
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function write16(view: DataView, offset: number, value: number) { view.setUint16(offset, value, true); }
function write32(view: DataView, offset: number, value: number) { view.setUint32(offset, value >>> 0, true); }

export function createZipArchive(entries: ZipEntry[]): Blob {
  if (!entries.length) throw new Error("A ZIP package must contain at least one file.");
  if (entries.length > 65535) throw new Error("The ZIP package contains too many files.");
  const encoder = new TextEncoder();
  const names = new Set<string>();
  let totalBytes = 0;
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const path = sanitizeZipPath(entry.path);
    if (names.has(path)) throw new Error("The ZIP package contains a duplicate path: " + path);
    names.add(path);
    if (!(entry.bytes instanceof Uint8Array)) throw new Error("ZIP entry content must be bytes.");
    if (entry.bytes.byteLength > 0xffffffff) throw new Error("A ZIP entry exceeds the supported file size.");
    totalBytes += entry.bytes.byteLength;
    if (totalBytes > ZIP_MAX_TOTAL_BYTES) throw new Error("The ZIP package exceeds the 50 MB session limit.");
    const nameBytes = encoder.encode(path);
    if (nameBytes.byteLength > 65535) throw new Error("A ZIP filename is too long.");
    const checksum = crc32(entry.bytes);
    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write16(localView, 10, 0);
    write16(localView, 12, 0x0021);
    write32(localView, 14, checksum);
    write32(localView, 18, entry.bytes.byteLength);
    write32(localView, 22, entry.bytes.byteLength);
    write16(localView, 26, nameBytes.length);
    write16(localView, 28, 0);
    local.set(nameBytes, 30);
    localParts.push(local, entry.bytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50);
    write16(centralView, 4, 20);
    write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800);
    write16(centralView, 10, 0);
    write16(centralView, 12, 0);
    write16(centralView, 14, 0x0021);
    write32(centralView, 16, checksum);
    write32(centralView, 20, entry.bytes.byteLength);
    write32(centralView, 24, entry.bytes.byteLength);
    write16(centralView, 28, nameBytes.length);
    write16(centralView, 30, 0);
    write16(centralView, 32, 0);
    write16(centralView, 34, 0);
    write16(centralView, 36, 0);
    write32(centralView, 38, 0);
    write32(centralView, 42, localOffset);
    central.set(nameBytes, 46);
    centralParts.push(central);
    localOffset += local.byteLength + entry.bytes.byteLength;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.byteLength, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 4, 0);
  write16(endView, 6, 0);
  write16(endView, 8, entries.length);
  write16(endView, 10, entries.length);
  write32(endView, 12, centralSize);
  write32(endView, 16, localOffset);
  write16(endView, 20, 0);
  const parts: ArrayBuffer[] = [...localParts, ...centralParts, end].map(bytes => {
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    return buffer;
  });
  return new Blob(parts, { type: "application/zip" });
}

export async function createWebsiteDesignZip(
  project: Project,
  selectedAssetIds: string[],
  sessionFiles: Record<string, File>,
): Promise<Blob> {
  const selected = new Set(selectedAssetIds);
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [];
  const assetPaths: Record<string, string> = {};
  const manifestAssets: Array<Record<string, unknown>> = [];
  const missingAssetIds: string[] = [];
  const projectAssets = [...(project.assets ?? [])].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  for (const asset of projectAssets) {
    if (!selected.has(asset.id)) {
      manifestAssets.push({ assetId: asset.id, originalFileName: asset.fileName, mediaType: asset.mimeType,
        byteSize: asset.size, dimensions: { width: asset.width, height: asset.height }, availability: "notIncluded" });
      continue;
    }
    const file = sessionFiles[asset.id];
    if (!file) {
      missingAssetIds.push(asset.id);
      manifestAssets.push({ assetId: asset.id, originalFileName: asset.fileName, mediaType: asset.mimeType,
        byteSize: asset.size, dimensions: { width: asset.width, height: asset.height }, availability: "missing" });
      continue;
    }
    const packagedPath = "assets/" + asset.id.replace(/[^a-zA-Z0-9_-]/g, "_") + "-" + sanitizeZipPath(asset.fileName).split("/").pop();
    const bytes = new Uint8Array(await file.arrayBuffer());
    entries.push({ path: packagedPath, bytes });
    assetPaths[asset.id] = packagedPath;
    manifestAssets.push({ assetId: asset.id, originalFileName: asset.fileName, mediaType: asset.mimeType,
      byteSize: bytes.byteLength, dimensions: { width: asset.width, height: asset.height }, availability: "available",
      packagedPath, checksum: "CRC-32:" + crc32(bytes).toString(16).padStart(8, "0") });
  }

  const payload = buildBlueprintPayload(project, assetPaths, missingAssetIds);
  const projectBytes = encoder.encode(JSON.stringify(payload, null, 2));
  const handoffBytes = encoder.encode(renderMarkdownHandoff(project));
  const status = payload.status;
  const manifest = {
    schemaId: "https://gaget.dev/schemas/website-design-package",
    schemaVersion: "1.0.0",
    exportStatus: status,
    files: [
      { path: "project.json", size: projectBytes.byteLength, checksum: "CRC-32:" + crc32(projectBytes).toString(16).padStart(8, "0") },
      { path: "handoff.md", size: handoffBytes.byteLength, checksum: "CRC-32:" + crc32(handoffBytes).toString(16).padStart(8, "0") },
      ...manifestAssets.filter(asset => asset.availability === "available").map(asset => ({
        path: asset.packagedPath, size: asset.byteSize, checksum: asset.checksum,
      })),
    ],
    assets: manifestAssets,
    limitations: ["Session-only media is included only when explicitly selected and available.", "The package is a design handoff, not a published website."],
  };
  const manifestBytes = encoder.encode(JSON.stringify(manifest, null, 2));
  entries.unshift(
    { path: "project.json", bytes: projectBytes },
    { path: "handoff.md", bytes: handoffBytes },
  );
  entries.push({ path: "manifest.json", bytes: manifestBytes });
  return createZipArchive(entries);
}
