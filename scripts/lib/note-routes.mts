import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { noteFromEntry, noteView, parseEntry, publicationKind } from '../../src/lib/notes';

type Redirect = { from: string; to: string };
type Tombstone = { formerPaths: string[]; redirectTo: string | null };
type Entry = {
	id: string;
	slug: string;
	path: string;
	kind: string;
	placement: { legacyUrl: string | null };
	html: { sha256: string };
	attachments: Array<{ path: string; mediaType: string; bytes: number; sha256: string }>;
};
type SignedTombstone = { id: string; formerPaths: string[]; replacedBy: string | null };

// The projection module has verified these paths as site addresses. Pages
// also understands wildcards and parameters, so accept only literal rules.
const literalPath = /^(\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+$/;
const htmlMarker = /<(?:div|article|section)\b[^<>]*?\sdata-projection-html=["']?([a-f0-9]{64})["']?(?=\s|>)/;

/** A reused output directory must not put a retired signed page back online. */
function checkForUnlistedPages(build: string, live: ReadonlySet<string>) {
	const data = join(build, 'data/publications');
	if (existsSync(data)) {
		for (const file of readdirSync(data)) {
			const slug = /^([a-z0-9-]+)\.json(?:\.(?:br|gz))?$/.exec(file)?.[1];
			if (!slug || !live.has('/blog/' + slug)) throw new Error(`Unlisted publication data: ${file}`);
		}
	}
	for (const section of ['notes', 'blog', 'announcements']) {
		const dir = join(build, section);
		if (!existsSync(dir)) continue;
		for (const file of readdirSync(dir)) {
			if (!file.endsWith('.html') || file === 'index.html') continue;
			const path = '/' + section + '/' + file.slice(0, -5);
			if (!live.has(path) && (section !== 'blog' || htmlMarker.test(readFileSync(join(dir, file), 'utf8')))) {
				throw new Error(`Publication missing from the verified manifest: ${path}`);
			}
		}
	}
}

/** Keep the current archive and every withheld post outside the notes rollout. */
export function noteRedirects(
	redirects: Redirect[],
	tombstones: Tombstone[],
	notes: ReadonlySet<string>,
	isOccupied: (path: string) => boolean,
	gone: Set<string> = new Set(),
): string {
	const destinations = new Map<string, string | null>();
	function reserve(from: string, to: string | null) {
		if (
			!literalPath.test(from) ||
			/^\/(?:_|pagefind(?:\/|$))/.test(from) ||
			from === '/notes' ||
			from === '/blog' ||
			from === '/announcements' ||
			notes.has(from) ||
			isOccupied(from)
		) {
			throw new Error(`Projection cannot retire or redirect ${from}`);
		}
		if (to !== null && (!literalPath.test(to) || !notes.has(to))) throw new Error(`Missing replacement at ${to}`);
		if (destinations.has(from) && destinations.get(from) !== to) throw new Error(`Conflicting redirects at ${from}`);
		destinations.set(from, to);
	}
	for (const { from, to } of redirects) {
		reserve(from, to);
	}
	for (const { formerPaths, redirectTo } of tombstones) {
		for (const from of formerPaths) {
			reserve(from, redirectTo);
		}
	}
	// Pages routes an address without a successor to the 410 handler.
	const rules: string[] = [];
	for (const from of [...destinations.keys()].sort()) {
		const to = destinations.get(from);
		if (to) rules.push(`${from} ${to} 301`, `${from}/ ${to} 301`);
		else gone.add(from);
	}
	if (rules.length > 2000 || rules.some((rule) => rule.length > 1000))
		throw new Error('Note redirects exceed the Pages limits');
	return rules.length ? rules.join('\n') + '\n' : '';
}

/** Route only the withdrawn paths to Pages. No wildcard may intercept the archive. */
export function withdrawalRoutes(routes: { include: string[]; exclude: string[] }, gone: ReadonlySet<string>) {
	const retired = [...gone].sort();
	const added = retired.flatMap((path) => [path, path + '/']);
	const include = [...routes.include, ...added];
	if (
		include.length + routes.exclude.length > 100 ||
		added.some((path) => path.length > 100 || routes.exclude.includes(path)) ||
		new Set(include).size !== include.length
	) throw new Error('Withdrawals exceed or conflict with Pages routes');
	return {
		routes: { ...routes, include },
		digests: retired.map((path) => createHash('sha256').update(path).digest('hex')),
	};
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
		checkForUnlistedPages(build, new Set());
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
		manifest.target.origin !== 'https://transscendsurvival.org' ||
		accepted.seq !== manifest.seq
	) {
		throw new Error('The built projection receipt differs from its verified manifest');
	}
	const notes = new Set<string>();
	const held = new Set<string>(JSON.parse(readFileSync(join(root, 'static/blog-publication-holds.json'), 'utf8')));
	const archive = join(root, 'static/search-index.json');
	if (existsSync(archive)) {
		for (const { slug } of JSON.parse(readFileSync(archive, 'utf8'))) held.add(slug);
	}
	const headers = existsSync(join(build, '_headers')) ? readFileSync(join(build, '_headers'), 'utf8') : '';
	const entries = Object.values(manifest.collections).flat() as Entry[];
	for (const entry of entries) {
		publicationKind(entry);
		if (notes.has(entry.path) || (entry.path.startsWith('/blog/') && held.has(entry.slug))) {
			throw new Error(`Publication address already reserved: ${entry.path}`);
		}
		const html = readFileSync(join(build, entry.path + '.html'), 'utf8');
		const digest = htmlMarker.exec(html)?.[1];
		if (digest !== entry.html.sha256) {
			throw new Error(`Missing signed HTML digest at ${entry.path}`);
		}
		if (entry.path.startsWith('/blog/')) {
			const source = join(data, 'posts', entry.id + '.json');
			const post = parseEntry(JSON.parse(readFileSync(source, 'utf8')), source);
			const payload = JSON.parse(readFileSync(join(build, 'data/publications', entry.slug + '.json'), 'utf8'));
			if (
				post.path !== entry.path ||
				createHash('sha256').update(post.html).digest('hex') !== digest ||
				payload.projectionHtml !== digest ||
				!isDeepStrictEqual(payload.note, noteView(noteFromEntry(post)))
			) throw new Error(`Unexpected publication data at ${entry.path}`);
		}
		for (const ref of entry.attachments) {
			if (!literalPath.test(ref.path) || !ref.path.startsWith(entry.path + '/'))
				throw new Error(`Attachment outside its publication at ${ref.path}`);
			const asset = readFileSync(join(build, ref.path));
			const rule = headers.split('\n\n').find((block) => block.startsWith(ref.path + '\n'));
			if (
				asset.length !== ref.bytes ||
				createHash('sha256').update(asset).digest('hex') !== ref.sha256 ||
				!rule?.split('\n').includes('  Content-Type: ' + ref.mediaType)
			) throw new Error(`Attachment does not match its manifest at ${ref.path}`);
		}
		notes.add(entry.path);
	}
	checkForUnlistedPages(build, notes);
	const gone = new Set<string>();
	const redirects: Redirect[] = JSON.parse(readFileSync(join(data, 'redirects.json'), 'utf8'));
	const tombstones: Tombstone[] = JSON.parse(readFileSync(join(data, 'tombstones.json'), 'utf8'));
	const rules = noteRedirects(
		redirects,
		tombstones,
		notes,
		(path) =>
			(path.startsWith('/blog/') && held.has(path.split('/')[2].replace(/\.html$/, ''))) ||
			existsSync(join(build, path)) ||
			existsSync(join(build, path + '.html')),
		gone,
	);
	// Check the package's routing outputs against the same immutable manifest
	// as the HTML. A stale side file must never withdraw a different address.
	const paths = new Map(entries.map((entry) => [entry.id, entry.path]));
	const signed = (manifest.tombstones as SignedTombstone[]).map((item) => ({
		...item, redirectTo: item.replacedBy ? paths.get(item.replacedBy) ?? null : null,
	}));
	if (!isDeepStrictEqual(tombstones, signed)) throw new Error('Withdrawal differs from the signed manifest');
	for (const { from, to } of redirects) {
		if (signed.some((item) => item.redirectTo === to && item.formerPaths.includes(from))) continue;
		const legacy = entries.find((entry) => entry.path === to)?.placement.legacyUrl;
		const url = legacy && new URL(legacy, manifest.target.origin);
		if (!url || url.origin !== manifest.target.origin || url.pathname.replace(/\/$/, '') !== from)
			throw new Error(`Redirect differs from the signed manifest at ${from}`);
	}
	if (gone.size) {
		const base = JSON.parse(readFileSync(join(root, 'static/_routes.json'), 'utf8'));
		const { routes, digests } = withdrawalRoutes(base, gone);
		writeFileSync(join(build, '_routes.json'), JSON.stringify(routes) + '\n');
		writeFileSync(join(build, '.well-known/withdrawn.json'), JSON.stringify(digests) + '\n');
	}
	const file = join(build, '_redirects');
	if (existsSync(file)) {
		if (readFileSync(file, 'utf8') !== rules) throw new Error('Unexpected existing Pages redirects');
	} else if (rules) writeFileSync(file, rules, { flag: 'wx' });
}
