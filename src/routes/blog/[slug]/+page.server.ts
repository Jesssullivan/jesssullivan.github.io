import { BLOG_PUBLICATIONS, publicationPage } from '$lib/server/notes';
import searchIndex from '../../../../static/search-index.json';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () => [
	...searchIndex.filter((post) => post.published !== false).map(({ slug }) => ({ slug })),
	...BLOG_PUBLICATIONS.map(({ slug }) => ({ slug })),
];

export const load: PageServerLoad = ({ params }) => ({ publication: publicationPage('/blog/' + params.slug) });
