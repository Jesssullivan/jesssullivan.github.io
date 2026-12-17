import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { accessibilityPlugin } from '@tummycrypt/vite-plugin-a11y';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareNotes, parseEntry, validatePublications, type ProjectionEntry } from './src/lib/notes';
import { prepareNoteViews } from './scripts/lib/note-views.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const deployTier = process.env.PUBLIC_DEPLOY_TIER || 'production';
const sourceSha = process.env.PUBLIC_SOURCE_SHA || '';

if (deployTier !== 'production' && deployTier !== 'shadow') {
	throw new Error(`Unsupported PUBLIC_DEPLOY_TIER: ${deployTier}`);
}
if (deployTier === 'shadow' && !/^[0-9a-f]{40}$/.test(sourceSha)) {
	throw new Error('Shadow builds require PUBLIC_SOURCE_SHA as an exact 40-character lowercase SHA.');
}

/**
 * Only approved public summaries go into the Pulse section. The canonical
 * note route is available before the first follower proof (TIN-8654).
 */
function projectionNotes(): { listed: ProjectionEntry[]; reserved: string[] } {
	const dir = resolve(__dirname, 'src/lib/projection-data');
	if (!existsSync(join(dir, 'projection.json'))) return { listed: [], reserved: [] };
	const notes: ProjectionEntry[] = [];
	for (const name of readdirSync(join(dir, 'posts')).filter((file) => file.endsWith('.json')).sort()) {
		const entry = parseEntry(JSON.parse(readFileSync(join(dir, 'posts', name), 'utf8')), name);
		notes.push(entry);
	}
	const read = (file: string) => JSON.parse(readFileSync(join(__dirname, 'static', file), 'utf8'));
	const reserved = new Set<string>([
		...read('search-index.json').map(({ slug }: { slug: string }) => '/blog/' + slug),
		...read('blog-publication-holds.json').map((slug: string) => '/blog/' + slug),
		...Object.keys(read('redirect-map.json')).map((path) => path.replace(/\/$/, '')),
	]);
	validatePublications(notes, reserved);
	console.log(`Publishing ${notes.length} signed pages alongside the archive`);
	// The older broker may still list an address that was withdrawn, moved
	// or made canonical-only. Do not put unlisted addresses in client data.
	const retired: { formerPaths: string[] }[] = JSON.parse(readFileSync(join(dir, 'tombstones.json'), 'utf8'));
	const moved: { from: string }[] = JSON.parse(readFileSync(join(dir, 'redirects.json'), 'utf8'));
	const paths = new Set([
		...notes.map((post) => post.path),
		...retired.flatMap((item) => item.formerPaths),
		...moved.map(({ from }) => from),
	]);
	return {
		listed: process.env.BLOG_NOTES_DISCOVERY_ENABLED === 'true' ? notes.sort(compareNotes) : [],
		reserved: [...paths].filter((path) => path.startsWith('/blog/'))
			.map((path) => createHash('sha256').update(path).digest('hex')).sort(),
	};
}

const { listed: notes, reserved } = projectionNotes();
const noteLinks = notes.slice(0, 5).map(({ path, title, date, summary }) => ({ path, title, date, summary }));
const views = notes.length ? prepareNoteViews(__dirname, notes) : null;

export default defineConfig({
	define: {
		__BLOG_DEPLOY_TIER__: JSON.stringify(deployTier),
		__BLOG_SOURCE_SHA__: JSON.stringify(sourceSha),
		__BLOG_HAS_NOTES__: JSON.stringify(notes.some((post) => post.kind === 'note')),
		__BLOG_HAS_PUBLICATIONS__: JSON.stringify(notes.length > 0),
		__BLOG_RESERVED_PATHS__: JSON.stringify(reserved),
		__BLOG_NOTE_LINKS__: JSON.stringify(noteLinks),
		__BLOG_SKY_NOTES__: JSON.stringify(views?.posts ?? []),
		// TIN-8657: on only in a preview build, which prerenders the new home page. Production leaves it off.
		__BLOG_HOME_STAGE__: JSON.stringify(process.env.BLOG_HOME_STAGE === 'on'),
	},
	plugins: [
		tailwindcss(),
		accessibilityPlugin({
			wcagLevel: 'AA',
			failOnError: false,
		}),
		sveltekit(),
		...(process.env.BUILD_ANALYZE ? [
			visualizer({
				emitFile: true,
				filename: 'stats.html',
				template: 'treemap',
				gzipSize: true,
				brotliSize: true,
			}),
		] : []),
	],
	build: {
		reportCompressedSize: true,
		chunkSizeWarningLimit: 250,
		cssCodeSplit: true,
		rolldownOptions: {
			checks: {
				pluginTimings: false,
			},
		},
	},
	server: {
		fs: {
			allow: [__dirname, resolve(__dirname, 'packages')],
		},
	},
});
