/**
 * Node.js-kjører som henter fersk driftsstatus og skriver resultatet til public/status.json.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAllSources } from './checker.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = resolve(__dirname, '../public/status.json');

async function main() {
  const result = await checkAllSources();

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

  const counts = result.sources.reduce((acc, s) => {
    acc[s.status] = (acc[s.status] || 0) + 1;
    return acc;
  }, {});

  console.log(
    `[driftsstatus] Oppdatert ${OUTPUT_PATH} (${result.updatedAt}) – `
    + `${result.sources.length} kilder: `
    + `${counts.ok || 0} OK, ${counts.degraded || 0} redusert, `
    + `${counts.outage || 0} avbrudd, ${counts.maintenance || 0} vedlikehold, `
    + `${counts.unknown || 0} ukjent`
  );
}

main().catch((err) => {
  console.error('[driftsstatus] Feil ved oppdatering av status:', err);
  process.exitCode = 1;
});
