import {
  buildLegacyBackupBundleIfReadable,
  inspectLegacyLocalStorageSnapshot,
  runStartupMigration,
} from './migrationEngine.ts';
import { StorageRepository } from './StorageRepository.ts';

export * from './types.ts';
export * from './canonicalChecksum.ts';
export * from './validation.ts';
export * from './indexedDbClient.ts';
export * from './StorageRepository.ts';
export * from './migrationEngine.ts';

export function createConfiguredStorageRepository(
  options: ConstructorParameters<typeof StorageRepository>[0] & {
    onMigrationPhaseChange?: (phase: 'initializing' | 'migrating' | 'verifying') => void;
  } = {}
): StorageRepository {
  const { onMigrationPhaseChange, ...repoOptions } = options;
  const repo = new StorageRepository(repoOptions);
  repo.setInitializer((instance) =>
    runStartupMigration(instance, {
      localStorageRef: repoOptions.localStorageRef,
      onPhaseChange: onMigrationPhaseChange,
    })
  );
  return repo;
}

export const storageRepository = createConfiguredStorageRepository();

export { buildLegacyBackupBundleIfReadable, inspectLegacyLocalStorageSnapshot };
