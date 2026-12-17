import { getPublicationAsset, publicationAssets } from '$lib/server/publication-assets';
import { NOTES } from '$lib/server/notes';

const assets = publicationAssets(NOTES);
export const prerender = assets.prerender;
export const entries = assets.entries;
export const GET = getPublicationAsset;
