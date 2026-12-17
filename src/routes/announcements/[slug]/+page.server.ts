import { error } from '@sveltejs/kit';
import { ANNOUNCEMENTS, publicationPage } from '$lib/server/notes';
import type { EntryGenerator, PageServerLoad } from './$types';

export const prerender = ANNOUNCEMENTS.length > 0;
export const entries: EntryGenerator = () => ANNOUNCEMENTS.map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) =>
	publicationPage('/announcements/' + params.slug) ?? error(404, 'Not found');
