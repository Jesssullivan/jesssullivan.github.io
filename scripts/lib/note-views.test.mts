import { describe, expect, it } from 'vitest';
import { buildScenes } from '../../src/lib/home/scenes';
import type { StreamSources } from '../../src/lib/home/stream';
import type { AttachmentRef, ProjectionEntry } from '../../src/lib/notes';
import { embedPosts } from '../../src/lib/reader/projection/embed';
import { buildSky } from '../../src/lib/reader/projection/scene';
import { buildNoteViews } from './note-views.mjs';

const archive = ['first-light', 'egret', 'rainfall', 'waterline'].map((slug) => ({
	slug,
	date: '2026-10-21',
	title: 'Archive ' + slug,
	description: 'A walk along the waterfront.',
	published: true,
	tags: ['ecology', slug],
	body: 'A field guide to ' + slug,
	minutes: 1,
}));
const anchor = embedPosts(archive);
const sources: StreamSources = { posts: archive, pulse: [], gallery: [], tracks: [], videos: [], image: () => null };
const render = (notes: ProjectionEntry[]) => buildNoteViews(notes, archive, anchor, sources);

function note(slug: string): ProjectionEntry {
	return {
		id: 'from-hub-' + slug,
		kind: 'note',
		slug,
		path: '/notes/' + slug,
		date: '2026-12-03',
		updated: null,
		title: 'Note ' + slug,
		summary: 'A winter sighting.',
		tags: ['photography', slug],
		cover: null,
		heading: null,
		attachments: [],
		blocks: [],
		html: '<p>Full field notes from ' + slug + '</p>',
	};
}

describe('notes from the verified collection', () => {
	it('keeps both addresses for one slug and includes every star beyond the five Pulse links', () => {
		const notes = ['first-light', 'moss', 'lichen', 'fern', 'ivy', 'cedar'].map(note);
		const views = render(notes);
		expect(render(notes)).toEqual(views);
		expect(JSON.stringify(views)).not.toContain('Full field notes');
		for (const tall of [false, true]) {
			const sky = buildSky(views.layout, [...archive, ...views.posts], tall);
			const addresses = sky?.stars.map((star) => star.href);
			expect(addresses).toHaveLength(archive.length + notes.length);
			expect(addresses).toContain('/blog/first-light');
			for (const entry of notes) expect(addresses).toContain(entry.path);
		}
		expect(views.stream.items.filter((item) => item.source === 'hub')).toHaveLength(notes.length);
		expect(views.stream.items).toContainEqual(expect.objectContaining({ id: 'note:first-light', url: '/notes/first-light' }));
	});

	it('refits edited notes and drops withdrawn notes without changing the archive', () => {
		const original = note('first-light');
		const before = render([]);
		const after = render([original]);
		const revision = render([{ ...original, html: '<p>Snow fell over the lake.</p>', summary: 'Fresh snow.' }]);
		expect(revision.layout.corpus_sha256).not.toBe(after.layout.corpus_sha256);
		expect(revision.stream.items[0].summary).toBe('Fresh snow.');
		const withdrawn = render([]);
		expect(withdrawn).toEqual(before);
		expect(withdrawn.stream.items.some((item) => item.source === 'hub')).toBe(false);
		expect(withdrawn.layout.stars.some(([slug]) => slug.startsWith('note:'))).toBe(false);
	});

	it('places a verified cover through the last requested day only', () => {
		const entry = note('heron');
		const image: AttachmentRef = {
			id: 'heron-picture', kind: 'image', mediaType: 'image/jpeg', path: entry.path + '/heron.jpg',
			file: 'attachments/' + 'a'.repeat(64), sha256: 'a'.repeat(64), bytes: 200,
			alt: 'Heron', width: 800, height: 600,
		};
		entry.cover = { image, alt: 'Heron at the pier', decorative: false };
		entry.heading = { until: '2026-12-04' };
		expect(render([entry]).stream.heading).toEqual([]);
		entry.attachments = [{ ...image, sha256: 'b'.repeat(64) }];
		expect(render([entry]).stream.heading).toEqual([]);
		entry.attachments = [image];
		const { stream } = render([entry]);
		expect(buildScenes(stream, '2026-12-04').at(-1)).toMatchObject({
			type: 'placed', item: { url: entry.path }, image: { src: image.path, alt: entry.cover.alt },
		});
		expect(buildScenes(stream, '2026-12-05').map((scene) => scene.type)).toEqual(['sky', 'heron']);
		image.width = null;
		image.height = null;
		const measured = buildNoteViews([entry], archive, anchor, sources, () => ({ width: 100, height: 125 }));
		expect(buildScenes(measured.stream, '2026-12-04').at(-1)).toMatchObject({
			type: 'placed', image: { width: 100, height: 125 },
		});
	});

	it('links each collection to the address the hub signed and keeps all four in the stream', () => {
		const entries = [
			note('sky'),
			{ ...note('paper'), kind: 'formal', path: '/blog/paper' },
			{ ...note('news'), kind: 'announcement', path: '/announcements/news' },
			{ ...note('field'), kind: 'article', path: '/blog/field' },
		];
		const views = render(entries);
		const stars = buildSky(views.layout, [...archive, ...views.posts])?.stars;
		for (const entry of entries) {
			expect(stars?.some((star) => star.href === entry.path)).toBe(true);
			expect(views.stream.items.find((item) => item.url === entry.path)).toMatchObject({
				source: 'hub', kind: entry.kind === 'formal' ? 'article' : entry.kind,
			});
		}
	});

	it('rejects an entry outside the notes collection', () => {
		expect(() => render([{ ...note('heron'), path: '/blog/heron' }])).toThrow('Unexpected publication path');
		expect(() => render([{ ...note('heron'), kind: 'article' }])).toThrow('Unexpected publication path');
	});
});
