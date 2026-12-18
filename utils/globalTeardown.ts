import fs from 'node:fs/promises';
import { sites } from '../sites.config';
import { getStorageStatePath } from './storagePath';

/**
 * Global teardown function that runs once after all tests complete.
 * Cleans up test artifacts like browser storage state files.
 */
export default async function globalTeardown() {
  const paths = [getStorageStatePath(), ...sites.map((site) => getStorageStatePath(site.name))];
  await Promise.all(paths.map((storageStatePath) => fs.rm(storageStatePath, { force: true })));
}
