import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";

/**
 * Minimal local-disk object store for development and single-tenant installs.
 * Prod swaps the module out for S3 / Supabase Storage; the interface is the
 * same so call sites don't change.
 */

const ROOT = resolve(process.env.STORAGE_ROOT ?? "./.storage");

export interface StoredFile {
  storageKey: string;
  absolutePath: string;
  size: number;
}

export async function putOrgFile(
  organizationId: string,
  originalName: string,
  data: Uint8Array,
): Promise<StoredFile> {
  const dir = join(ROOT, organizationId);
  await mkdir(dir, { recursive: true });
  const safeName = originalName.replace(/[^\w.\-]+/g, "_").slice(0, 120);
  const key = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeName}`;
  const absolutePath = join(dir, key);
  await writeFile(absolutePath, data);
  return {
    storageKey: `${organizationId}/${key}`,
    absolutePath,
    size: data.length,
  };
}
