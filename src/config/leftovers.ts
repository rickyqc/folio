// Details from the sample config that are still there after an owner starts editing. They're
// valid, so the build passes, but visitors would see a link to example.com or the sample video.
// Reported as warnings, never errors: the page still builds.
import { LineCounter, parseDocument } from 'yaml';
import { PLATFORMS, isPlatform } from '../lib/socials.ts';
import { SAMPLE_NAME } from '../lib/links.ts';
import { lineOf, type Problem } from './errors.ts';

/** Players in the sample config. */
const SAMPLE_MEDIA: Record<string, string> = {
  'aqz-KE-bpKQ': 'the sample video',
  '37i9dQZF1DXcBWIGoYBM5M': 'the sample playlist',
};

const SAMPLE_REPO = /github\.com\/rickyqc\/folio\/?$/i;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isExampleHost = (host: string) => /(^|\.)example\.(com|org|net)$/i.test(host);

function urlOf(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/**
 * Sample details still in the config, each with its line and fix. Empty while the page still
 * has the sample name, since the setup note on the page already says to edit everything.
 */
export function sampleLeftovers(source: string): Problem[] {
  const counter = new LineCounter();
  const doc = parseDocument(source, { lineCounter: counter });
  if (doc.errors.length) return [];
  const raw: unknown = doc.toJS();
  if (!isRecord(raw) || !isRecord(raw['profile'])) return [];
  if (String(raw['profile']['name'] ?? '').trim() === SAMPLE_NAME) return [];

  const at = (path: PropertyKey[]) => lineOf(doc, counter, path);
  const found: Problem[] = [];

  for (const [id, value] of Object.entries(isRecord(raw['socials']) ? raw['socials'] : {})) {
    if (typeof value !== 'string') continue;
    const path = ['socials', id];
    const url = urlOf(value);
    if (id === 'email' && isExampleHost(value.split('@')[1] ?? '')) {
      found.push({
        line: at(path),
        message: `${value} is the sample address from the template.`,
        fix: 'Write your own email address, or delete the line.',
      });
    } else if (url && SAMPLE_REPO.test(value)) {
      found.push({
        line: at(path),
        message: `socials → ${id} goes to Folio’s own GitHub repo, from the sample.`,
        fix: `Write your username instead (${id}: your-username), or delete the line.`,
      });
    } else if (
      url &&
      id !== 'website' &&
      isPlatform(id) &&
      url.pathname.replace(/\/$/, '') === ''
    ) {
      const label = PLATFORMS[id].label;
      const handle = 'fromHandle' in PLATFORMS[id];
      found.push({
        line: at(path),
        message: `socials → ${id} goes to ${label}’s home page, not your profile.`,
        fix: handle
          ? `Write your username instead (${id}: your-username), or delete the line.`
          : `Paste the full link to your profile, or delete the line.`,
      });
    }
  }

  const blocks = Array.isArray(raw['blocks']) ? raw['blocks'] : [];
  blocks.forEach((block, i) => {
    if (!isRecord(block) || block['hidden'] === true) return;
    const value = typeof block['url'] === 'string' ? block['url'] : '';
    const path = ['blocks', i, 'url'];
    const media = Object.keys(SAMPLE_MEDIA).find((id) => value.includes(id));
    if (media) {
      found.push({
        line: at(path),
        message: `This is ${SAMPLE_MEDIA[media]} from the template.`,
        fix: 'Paste a link to your own, or delete the block.',
      });
      return;
    }
    const host = urlOf(value)?.hostname ?? value.split('/')[0] ?? '';
    if (isExampleHost(host)) {
      const title = typeof block['title'] === 'string' ? `“${block['title']}”` : 'This link';
      found.push({
        line: at(path),
        message: `${title} still goes to example.com, from the sample.`,
        fix: 'Change it to your own link, or delete the block.',
      });
    }
  });

  return found;
}

/** Leftovers as GitHub Actions warnings: shown on the right line, without failing the check. */
export function leftoverAnnotations(problems: Problem[], fileName = 'folio.config.yaml'): string {
  const escape = (s: string) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return problems
    .map((p) => {
      const where = p.line ? `,line=${p.line}` : '';
      const body = p.fix ? `${p.message}\nFix: ${p.fix}` : p.message;
      return `::warning file=${fileName}${where},title=Still from the sample::${escape(body)}`;
    })
    .join('\n');
}

/** Leftovers for the terminal or a host's build log. */
export function renderLeftovers(problems: Problem[], fileName = 'folio.config.yaml'): string {
  const lines = [`${fileName} still has details from the sample, which visitors will see:`, ''];
  for (const p of problems) {
    lines.push(`  • ${p.line ? `Line ${p.line}: ` : ''}${p.message}`);
    if (p.fix) lines.push(`    Fix: ${p.fix}`);
  }
  return lines.join('\n');
}
