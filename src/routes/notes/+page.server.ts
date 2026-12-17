import { error } from '@sveltejs/kit';
import { noteView } from '$lib/notes';
import { LISTED_NOTES as NOTES } from '$lib/server/notes';
import type { PageServerLoad } from './$types';

// Until discovery opens the static host serves its normal 404 at /notes.
export const prerender = NOTES.length > 0;

export const load: PageServerLoad = () => {
	if (NOTES.length === 0) error(404, 'Not found');
	// The list shows each note whole, so each one carries its body.
	return { notes: NOTES.map(noteView) };
};
