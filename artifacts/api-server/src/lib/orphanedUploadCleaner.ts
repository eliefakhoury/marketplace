/**
 * Background job: deletes uploaded objects under listings/{id}/uploads/{uuid}
 * that were never attached to a listing (orphaned by an abandoned edit or
 * a page reload mid-upload).
 *
 * Only touches files older than ORPHAN_MAX_AGE_MS to avoid racing with
 * an in-progress upload that hasn't been saved yet.
 */
import { objectStorageClient } from './objectStorage';
import { db, listingsTable } from '@workspace/db';
import { logger } from './logger';

const ORPHAN_MAX_AGE_MS  = 24 * 60 * 60 * 1000; // 24 h — safe buffer for slow uploads
const CHECK_INTERVAL_MS  = 6  * 60 * 60 * 1000;  // run every 6 h
const STARTUP_DELAY_MS   = 5  * 60 * 1000;       // wait 5 min after boot before first run

async function runOrphanCleanup(): Promise<void> {
  try {
    const privateDir = process.env.PRIVATE_OBJECT_DIR ?? '';
    if (!privateDir) {
      logger.warn('PRIVATE_OBJECT_DIR not set — skipping orphaned upload cleanup');
      return;
    }

    // PRIVATE_OBJECT_DIR format: /bucket-name[/optional/prefix]
    const trimmed   = privateDir.replace(/^\//, '');
    const slashIdx  = trimmed.indexOf('/');
    const bucketName = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx);
    const dirPrefix  = slashIdx === -1 ? ''       : trimmed.slice(slashIdx + 1);

    // We only care about the scoped upload path: listings/{id}/uploads/{uuid}
    const uploadPrefix = dirPrefix
      ? `${dirPrefix}/listings/`
      : 'listings/';

    const [files] = await objectStorageClient.bucket(bucketName).getFiles({
      prefix: uploadPrefix,
    });

    // Keep only files that match listings/{id}/uploads/{uuid} — ignore top-level
    // listing images stored directly under the listing dir.
    const uploadFiles = files.filter(f => {
      const rel = dirPrefix ? f.name.slice(dirPrefix.length + 1) : f.name;
      return /^listings\/\d+\/uploads\/[^/]+$/.test(rel);
    });

    if (uploadFiles.length === 0) return;

    // Build the set of relative paths that are referenced by at least one listing.
    // Image URLs stored in the DB look like:
    //   /api/storage/objects/listings/{id}/uploads/{uuid}
    // The relative path we care about is the part after "/objects/".
    const allListings = await db
      .select({ images: listingsTable.images })
      .from(listingsTable);

    const referencedPaths = new Set<string>();
    for (const listing of allListings) {
      for (const imgUrl of (listing.images ?? [])) {
        const match = imgUrl.match(/\/objects\/(.+)$/);
        if (match) referencedPaths.add(match[1]);
      }
    }

    const cutoff = Date.now() - ORPHAN_MAX_AGE_MS;
    let deleted = 0;

    for (const file of uploadFiles) {
      const relPath = dirPrefix ? file.name.slice(dirPrefix.length + 1) : file.name;

      // Skip if this path is actively used by a listing
      if (referencedPaths.has(relPath)) continue;

      // Only delete files that are old enough (avoids racing with live uploads)
      const [metadata] = await file.getMetadata();
      const created = metadata.timeCreated
        ? new Date(metadata.timeCreated as string).getTime()
        : 0;
      if (created > cutoff) continue;

      await file.delete({ ignoreNotFound: true });
      deleted++;
      logger.info({ relPath }, 'Deleted orphaned upload object');
    }

    if (deleted > 0) {
      logger.info({ deleted }, 'Orphaned upload cleanup complete');
    }
  } catch (err) {
    logger.error({ err }, 'Orphaned upload cleanup failed');
  }
}

export function startOrphanCleaner(): void {
  setTimeout(runOrphanCleanup, STARTUP_DELAY_MS);
  setInterval(runOrphanCleanup, CHECK_INTERVAL_MS);
  logger.info('Orphaned upload cleaner started (first run in 5 min, then every 6 h)');
}
