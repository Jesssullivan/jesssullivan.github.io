import { error } from '@sveltejs/kit';
import { NOTES, publicationPage } from '$lib/server/notes';
import type { EntryGenerator, PageServerLoad } from './$types';

export const prerender = NOTES.length > 0;

export const entries: EntryGenerator = () => NOTES.map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) => {
	return publicationPage('/notes/' + params.slug) ?? error(404, 'Not found');
};
