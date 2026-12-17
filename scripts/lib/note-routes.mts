import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Redirect = { from: string; to: string };
type Tombstone = { formerPaths: string[]; redirectTo: string | null };
type Entry = { slug: string; path: string; html: { sha256: string } };

// The projection module has verified these paths as site addresses. Pages
// also understands wildcards and parameters, so accept only literal rules.
const literalPath = /^(\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+$/;

/** Keep the current archive and every withheld post outside the notes rollout. */
export function noteRedirects(
	redirects: Redirect[],
	tombstones: Tombstone[],
	notes: ReadonlySet<string>,
	isOccupied: (path: string) => boolean,
): string {
	const destinations = new Map<string, string | null>();
	function reserve(from: string, to: string | null) {
		if (
			!literalPath.test(from) ||
			/^\/(?:_|pagefind(?:\/|$))/.test(from) ||
			from === '/notes' ||
			from === '/blog' ||
			notes.has(from) ||
			isOccupied(from)
		) {
			throw new Error(`Projection cannot retire or redirect ${from}`);
		}
		if (to !== null && (!literalPath.test(to) || !notes.has(to))) throw new Error(`Missing replacement note at ${to}`);
		if (destinations.has(from) && destinations.get(from) !== to) throw new Error(`Conflicting redirects at ${from}`);
		destinations.set(from, to);
	}
	for (const { from, to } of redirects) {
		if (from.startsWith('/notes/') || to.startsWith('/notes/')) reserve(from, to);
	}
	for (const { formerPaths, redirectTo } of tombstones) {
		for (const from of formerPaths) {
			if (from.startsWith('/notes/') || redirectTo?.startsWith('/notes/')) reserve(from, redirectTo);
		}
	}
	// A tombstone with no successor has no file and no redirect, so the static
	// host serves its 404 page. Each replacement covers both slash variants.
	const rules: string[] = [];
	for (const from of [...destinations.keys()].sort()) {
		const to = destinations.get(from);
		if (to) rules.push(`${from} ${to} 301`, `${from}/ ${to} 301`);
	}
	if (rules.length > 2000 || rules.some((rule) => rule.length > 1000))
		throw new Error('Note redirects exceed the Pages limits');
	return rules.length ? rules.join('\n') + '\n' : '';
}

/** Verify the output against the signed manifest before writing any Pages rules. */
export function emitNoteRoutes(root: string) {
	const data = join(root, 'src/lib/projection-data');
	const build = join(root, 'build');
	const receiptFile = join(data, 'projection.json');
	const liveReceipt = join(build, '.well-known/projection.json');
	const pages = join(build, 'notes');
	if (!existsSync(receiptFile)) {
		if (existsSync(liveReceipt) || existsSync(pages)) throw new Error('Built notes require a verified receipt');
		return;
	}
	const receipt = readFileSync(receiptFile, 'utf8');
	const accepted = JSON.parse(receipt);
	const bytes = readFileSync(join(data, 'manifest.json'));
	const manifest = JSON.parse(bytes.toString('utf8'));
	if (
		readFileSync(liveReceipt, 'utf8') !== receipt ||
		createHash('sha256').update(bytes).digest('hex') !== accepted.manifest ||
		accepted.contract !== 'xoxd-projection/v3' ||
		accepted.contract !== manifest.contract ||
		accepted.target !== 'blog' ||
		accepted.target !== manifest.target.id ||
		accepted.seq !== manifest.seq
	) {
		throw new Error('The built projection receipt differs from its verified manifest');
	}
	const notes = new Set<string>();
	for (const entry of manifest.collections.note as Entry[]) {
		// /notes/index.html belongs to the directory alias of /notes.
		if (
			!literalPath.test(entry.path) ||
			entry.path !== `/notes/${entry.slug}` ||
			entry.slug.includes('/') ||
			entry.slug === 'index'
		) {
			throw new Error(`Unexpected note path ${entry.path}`);
		}
		const html = readFileSync(join(build, entry.path + '.html'), 'utf8');
		if (!html.includes(`data-projection-html="${entry.html.sha256}"`)) {
			throw new Error(`Missing signed HTML digest at ${entry.path}`);
		}
		notes.add(entry.path);
	}
	if (existsSync(pages)) {
		for (const file of readdirSync(pages)) {
			if (file.endsWith('.html') && file !== 'index.html' && !notes.has('/notes/' + file.slice(0, -5))) {
				throw new Error(`Note page missing from the verified manifest: ${file}`);
			}
		}
	}
	const held = new Set<string>(JSON.parse(readFileSync(join(root, 'static/blog-publication-holds.json'), 'utf8')));
	const rules = noteRedirects(
		JSON.parse(readFileSync(join(data, 'redirects.json'), 'utf8')),
		JSON.parse(readFileSync(join(data, 'tombstones.json'), 'utf8')),
		notes,
		(path) =>
			(path.startsWith('/blog/') && held.has(path.split('/')[2].replace(/\.html$/, ''))) ||
			existsSync(join(build, path)) ||
			existsSync(join(build, path + '.html')),
	);
	const file = join(build, '_redirects');
	if (existsSync(file)) {
		if (readFileSync(file, 'utf8') !== rules) throw new Error('Unexpected existing Pages redirects');
	} else if (rules) writeFileSync(file, rules, { flag: 'wx' });
}
