import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildStream, type HubInput, type StreamSources, type StreamImage } from '../../src/lib/home/stream';
import { placementOf, type ProjectionEntry } from '../../src/lib/notes';
import { embedPosts, type PostSource } from '../../src/lib/reader/projection/embed';
import {
	layoutConstellation,
	serializeLayout,
	silhouetteOf,
	type LayoutSource,
} from '../../src/lib/reader/projection/layout';
import type { Post } from '../../src/lib/types';
import { readSources, serializeStream } from './home-stream-sources.mjs';
import { PROJECTION_OUTPUT, readPublishedPosts } from './posts-projection-sources.mjs';

/** The same note can share a slug with a local article. The sky and the stream use distinct keys. */
function asPost(note: ProjectionEntry): Post {
	if (placementOf(note) !== 'note' || note.kind !== 'note') throw new Error(`Unexpected note at ${note.path}`);
	return {
		slug: 'note:' + note.slug,
		title: note.title,
		description: note.summary,
		date: note.date,
		tags: note.tags,
		published: true,
	};
}

/** A cover needs dimensions and a verified attachment at this exact note address. */
function asItem(note: ProjectionEntry): HubInput {
	const image = note.cover?.image;
	const media: StreamImage[] = [];
	if (
		image &&
		image.width &&
		image.height &&
		image.path.startsWith(note.path + '/') &&
		note.attachments.some((ref) => ref.path === image.path && ref.sha256 === image.sha256 && ref.kind === 'image')
	) {
		media.push({
			type: 'image',
			src: image.path,
			width: image.width,
			height: image.height,
			alt: note.cover?.decorative ? '' : note.cover?.alt || image.alt,
		});
	}
	return {
		id: 'note:' + note.slug,
		kind: 'note',
		title: note.title,
		summary: note.summary,
		url: note.path,
		date: note.date,
		tags: note.tags,
		media,
		...(note.heading && media.length ? { heading: true, headingUntil: note.heading.until } : {}),
	};
}

/**
 * Refit from the committed archive each time. A retired note is absent from
 * the next verified collection, so neither its star nor its summary survives.
 * Only the fit sees the original HTML. The browser receives public summaries.
 */
export function buildNoteViews(
	entries: readonly ProjectionEntry[],
	archive: Array<PostSource & LayoutSource>,
	previous: unknown,
	sources: StreamSources,
) {
	const posts = entries.map(asPost);
	const corpus = [
		...archive,
		...posts.map((post, index) => ({
			...post,
			category: 'notes',
			body: entries[index].html,
		})),
	];
	const projection = embedPosts(corpus, previous);
	const layout = layoutConstellation(projection, corpus);
	const stream = buildStream({ ...sources, hub: entries.map(asItem) });
	return { posts, layout, silhouette: silhouetteOf(layout), stream };
}

/** Keep the checked-in archive and the signed input directory read-only. */
export function prepareNoteViews(root: string, entries: readonly ProjectionEntry[]) {
	const previous = JSON.parse(readFileSync(join(root, PROJECTION_OUTPUT), 'utf8'));
	const views = buildNoteViews(entries, readPublishedPosts(join(root, 'src/posts')), previous, readSources(root));
	const dir = join(root, '.svelte-kit/note-home');
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'constellation.v1.json'), serializeLayout(views.layout));
	writeFileSync(join(dir, 'constellation-silhouette.v1.json'), serializeLayout(views.silhouette));
	writeFileSync(join(dir, 'home-stream.v1.json'), serializeStream(views.stream));
	return { dir, posts: views.posts };
}
