// Checks folio.config.yaml and the images it names, without building the page.
// In GitHub Actions, problems also appear as notes on the right lines of the file, so an owner
// who edits on GitHub sees what broke next to their commit, not deep in a build log.
// Details left over from the sample are warnings: the check still passes.
import { readFileSync } from 'node:fs';
import { FolioConfigError, githubAnnotations } from '../src/config/errors.ts';
import { leftoverAnnotations, renderLeftovers, sampleLeftovers } from '../src/config/leftovers.ts';
import { CONFIG_FILE, loadConfig } from '../src/config/load.ts';

try {
  loadConfig({ quiet: true });
  const leftovers = sampleLeftovers(
    readFileSync(process.env['FOLIO_CONFIG'] ?? CONFIG_FILE, 'utf8'),
  );
  if (leftovers.length) {
    console.warn(`! ${renderLeftovers(leftovers)}`);
    if (process.env['GITHUB_ACTIONS'] === 'true') console.log(leftoverAnnotations(leftovers));
  } else {
    console.log(`✓ ${CONFIG_FILE} looks good.`);
  }
} catch (error) {
  if (!(error instanceof FolioConfigError)) throw error;
  console.error(`✗ ${error.message}`);
  if (process.env['GITHUB_ACTIONS'] === 'true') {
    console.log(githubAnnotations(error.problems, CONFIG_FILE));
  }
  process.exit(1);
}
