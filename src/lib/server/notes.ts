/**
 * Reads the verified projection that projection/step.mjs left in
 * src/lib/projection-data. It runs at build time only: $lib/server never
 * reaches the client bundle, and the canonical pages, the feeds and the sitemap
 * are prerendered from it.
 *
 * The directory is absent when no projection was accepted. The globs then
 * match nothing, and every export here is empty.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	attachmentHeaderRules,
	headingNotes,
	publicationsFromEntries,
	noteView,
	parseEntry,
	type AttachmentRef,
	type HeadingNote,
	type Note,
} from '$lib/notes';

const entryFiles = import.meta.glob<unknown>('/src/lib/projection-data/posts/*.json', {
	eager: true,
	import: 'default',
});

const receiptFiles = import.meta.glob<string>('/src/lib/projection-data/projection.json', {
	eager: true,
	query: '?raw',
	import: 'default',
});

/** The receipt bytes exactly as the module wrote them, or null when no projection was accepted. */
export const RECEIPT: string | null = receiptFiles['/src/lib/projection-data/projection.json'] ?? null;
if (!RECEIPT && Object.keys(entryFiles).length) throw new Error('Projected posts require a verified receipt');

// Each file is checked as an xoxd-projection/v3 post file. A file of another
// shape fails the build here.
const entries = Object.keys(entryFiles)
	.sort()
	.map((file) => parseEntry(entryFiles[file], file));
// The dispatch worker checks the signed HTML digest at the canonical URL.
// Hash before pageHtml adds search hints or transforms the media controls.
const htmlHashes = new Map(entries.map((entry) => [entry.path, createHash('sha256').update(entry.html).digest('hex')]));

/** All canonical pages are built even while discovery stays off. */
export const PUBLICATIONS: readonly Note[] = Object.freeze(publicationsFromEntries(entries));
export const NOTES = PUBLICATIONS.filter((entry) => entry.kind === 'note');
export const BLOG_PUBLICATIONS = PUBLICATIONS.filter((entry) => entry.path.startsWith('/blog/'));
export const ANNOUNCEMENTS = PUBLICATIONS.filter((entry) => entry.path.startsWith('/announcements/'));

/** Direct links work before the first follower sees a note. Discovery waits for that proof. */
export const LISTED_PUBLICATIONS = typeof __BLOG_HAS_PUBLICATIONS__ !== 'undefined' && __BLOG_HAS_PUBLICATIONS__ ? PUBLICATIONS : [];
export const LISTED_NOTES = LISTED_PUBLICATIONS.filter((entry) => entry.kind === 'note');

export function projectionHtmlHash(note: Note): string {
	const hash = htmlHashes.get(note.path);
	if (!hash) throw new Error(`No projection HTML digest for ${note.path}`);
	return hash;
}

export function publicationPage(path: string) {
	const post = PUBLICATIONS.find((entry) => entry.path === path);
	if (!post) return null;
	const list = post.kind === 'note' ? LISTED_NOTES : LISTED_PUBLICATIONS.filter((entry) => entry.kind !== 'note');
	const index = list.indexOf(post);
	const neighbor = (other?: Note) => other ? { path: other.path, title: other.title } : null;
	return {
		note: noteView(post),
		projectionHtml: projectionHtmlHash(post),
		newer: index > 0 ? neighbor(list[index - 1]) : null,
		older: index >= 0 ? neighbor(list[index + 1]) : null,
	};
}

/**
 * The requested placements on a New York calendar day, newest first.
 * The home stream also checks expiry when the reader opens it.
 */
export function notesInHeading(day: string): HeadingNote[] {
	return headingNotes(LISTED_PUBLICATIONS, day);
}

/** The note attachment served at a site path, or undefined. */
export function findNoteAttachment(path: string): AttachmentRef | undefined {
	for (const note of PUBLICATIONS) {
		const attachment = note.attachments.find((candidate) => candidate.path === path);
		if (attachment) return attachment;
	}
	return undefined;
}

/**
 * The _headers file that gives each note attachment its response headers on
 * Cloudflare Pages, or null when no note has an attachment. A build with no
 * such file is the build of today.
 */
export const ATTACHMENT_HEADER_RULES: string | null = PUBLICATIONS.some((note) => note.attachments.length > 0)
	? attachmentHeaderRules(PUBLICATIONS)
	: null;

/**
 * The bytes of a note attachment. The prerender runs in the project root, so
 * the blob is read from the file the ref names in the directory the step
 * wrote. Its sha256 and size are checked again, so a file changed after the
 * step never reaches the build output.
 */
export async function readNoteAttachment(attachment: AttachmentRef): Promise<ArrayBuffer> {
	const bytes = await readFile(join(process.cwd(), 'src', 'lib', 'projection-data', ...attachment.file.split('/')));
	if (bytes.byteLength !== attachment.bytes || createHash('sha256').update(bytes).digest('hex') !== attachment.sha256) {
		throw new Error(`attachment ${attachment.path} does not match its sha256 and size`);
	}
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
