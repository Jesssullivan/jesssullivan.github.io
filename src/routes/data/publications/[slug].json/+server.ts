import { error, json } from '@sveltejs/kit';
import { BLOG_PUBLICATIONS, publicationPage } from '$lib/server/notes';
import type { EntryGenerator, RequestHandler } from './$types';

// A server load on /blog/[slug] makes the static fallback fetch __data.json
// for every broker-only slug. Only signed articles need prerendered page data.
export const prerender = BLOG_PUBLICATIONS.length > 0;
export const entries: EntryGenerator = () => BLOG_PUBLICATIONS.map(({ slug }) => ({ slug }));

export const GET: RequestHandler = ({ params }) => {
	const publication = publicationPage('/blog/' + params.slug);
	if (!publication) error(404, 'Post not found');
	return json(publication);
};
