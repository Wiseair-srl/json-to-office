/**
 * How large a Word file `jto_docx_import` agrees to read.
 *
 * The importer's own ceiling is 100 MiB, sized for a library call. A server an
 * agent drives is held to the playground's figure instead: 25 MiB of `.docx`
 * is already a report of photographs, and the JSON it becomes is larger still.
 */

/** Env var that overrides the cap, in bytes. */
export const MAX_IMPORT_BYTES_ENV = 'JTO_MCP_MAX_IMPORT_BYTES';

/** The playground's `MAX_IMPORT_FILE_SIZE` default. */
export const DEFAULT_MAX_IMPORT_BYTES = 25 * 1024 * 1024;

/** The cap `env` asks for; the default when it names none, or nonsense. */
export function maxImportBytesFrom(
  env: NodeJS.ProcessEnv = process.env
): number {
  const raw = env[MAX_IMPORT_BYTES_ENV]?.trim();
  if (!raw) return DEFAULT_MAX_IMPORT_BYTES;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_IMPORT_BYTES;
}
