import { getPublicationAsset, publicationAssets } from '$lib/server/publication-assets';
import { ANNOUNCEMENTS } from '$lib/server/notes';

const assets = publicationAssets(ANNOUNCEMENTS);
export const prerender = assets.prerender;
export const entries = assets.entries;
export const GET = getPublicationAsset;
