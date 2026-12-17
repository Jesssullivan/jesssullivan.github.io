import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { accessibilityPlugin } from '@tummycrypt/vite-plugin-a11y';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareNotes, parseEntry, placementOf, type ProjectionEntry } from './src/lib/notes';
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
function projectionNotes() {
	const dir = resolve(__dirname, 'src/lib/projection-data');
	if (!existsSync(join(dir, 'projection.json'))) return [];
	const counts = { note: 0, blog: 0, other: 0 };
	const notes: ProjectionEntry[] = [];
	for (const name of readdirSync(join(dir, 'posts')).filter((file) => file.endsWith('.json')).sort()) {
		const entry = parseEntry(JSON.parse(readFileSync(join(dir, 'posts', name), 'utf8')), name);
		const placement = placementOf(entry);
		counts[placement] += 1;
		if (placement === 'note') notes.push(entry);
	}
	console.log(
		`notes: ${counts.note} notes built, ${counts.blog} entries with a /blog path ignored, ${counts.other} other entries ignored`,
	);
	if (process.env.BLOG_NOTES_DISCOVERY_ENABLED !== 'true') return [];
	return notes.sort(compareNotes);
}

const notes = projectionNotes();
const noteLinks = notes.slice(0, 5).map(({ path, title, date, summary }) => ({ path, title, date, summary }));
const views = notes.length ? prepareNoteViews(__dirname, notes) : null;

export default defineConfig({
	define: {
		__BLOG_DEPLOY_TIER__: JSON.stringify(deployTier),
		__BLOG_SOURCE_SHA__: JSON.stringify(sourceSha),
		__BLOG_HAS_NOTES__: JSON.stringify(noteLinks.length > 0),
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
