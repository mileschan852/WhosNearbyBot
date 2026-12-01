import { rm } from 'node:fs/promises';

// Chromium keeps writing into its profile directory for a moment after the
// process exits, so a single unlink can hit ENOTEMPTY (seen in CI as
// "directory not empty, rmdir .../chromium-profile/Default"). node:fs's own
// retry loop handles exactly this, so one shared helper covers every suite that
// tears a browser profile down instead of each test inventing its own.
export async function removeTempDir(directory) {
  await rm(directory, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
