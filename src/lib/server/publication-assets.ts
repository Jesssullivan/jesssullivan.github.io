import { error, type RequestHandler } from '@sveltejs/kit';
import { attachmentHeaders, type Note } from '$lib/notes';
import { findNoteAttachment, readNoteAttachment } from './notes';

/** Prerender only paths named by this collection. Each handler reads the same verified bytes. */
export function publicationAssets(posts: readonly Note[]) {
	const assets = posts.flatMap((post) =>
		post.attachments.map((attachment) => ({
			slug: post.slug,
			file: attachment.path.slice(post.path.length + 1),
		})),
	);
	return { prerender: assets.length > 0, entries: () => assets };
}

export const getPublicationAsset: RequestHandler = async ({ url }) => {
	const attachment = findNoteAttachment(url.pathname);
	if (!attachment) error(404, 'Not found');
	return new Response(await readNoteAttachment(attachment), { headers: attachmentHeaders(attachment) });
};
