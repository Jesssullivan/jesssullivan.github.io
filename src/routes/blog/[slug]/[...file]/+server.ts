import { getPublicationAsset, publicationAssets } from '$lib/server/publication-assets';
import { BLOG_PUBLICATIONS } from '$lib/server/notes';

const assets = publicationAssets(BLOG_PUBLICATIONS);
export const prerender = assets.prerender;
export const entries = assets.entries;
export const GET = getPublicationAsset;
