import { buildLegacyBackupBundleIfReadable, inspectLegacyLocalStorageSnapshot, runStartupMigration, } from './migrationEngine.js';
import { StorageRepository } from './StorageRepository.js';
export * from './types.js';
export * from './canonicalChecksum.js';
export * from './validation.js';
export * from './indexedDbClient.js';
export * from './StorageRepository.js';
export * from './migrationEngine.js';
export function createConfiguredStorageRepository(options = {}) {
    const { onMigrationPhaseChange, ...repoOptions } = options;
    const repo = new StorageRepository(repoOptions);
    repo.setInitializer((instance) => runStartupMigration(instance, {
        localStorageRef: repoOptions.localStorageRef,
        onPhaseChange: onMigrationPhaseChange,
    }));
    return repo;
}
export const storageRepository = createConfiguredStorageRepository();
export { buildLegacyBackupBundleIfReadable, inspectLegacyLocalStorageSnapshot };
