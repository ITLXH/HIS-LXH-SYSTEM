import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';

function resolveBuildId() {
  const cloudflareCommit = String(process.env.CF_PAGES_COMMIT_SHA || '').trim();
  if (cloudflareCommit) return cloudflareCommit.slice(0, 12);

  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return `local-${Date.now()}`;
  }
}

const buildId = resolveBuildId();

export default defineConfig({
  define: {
    __HIS_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [{
    name: 'his-build-version',
    generateBundle() {
      // Pack public templates only. Keep deferred modules on their existing URLs.
      const templates = {};
      for (const folder of ['', 'views/', 'modals/']) {
        const base = 'public/partials/' + folder;
        for (const name of readdirSync(base)) {
          if (!name.endsWith('.html') || /^(ipd_|opd_observation)/.test(name)) continue;
          templates['/partials/' + folder + name] = readFileSync(base + name, 'utf8');
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: `assets/his-ui-${buildId}.json`,
        source: JSON.stringify({ version: buildId, templates }),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ version: buildId })}\n`,
      });
    },
  }],
});
