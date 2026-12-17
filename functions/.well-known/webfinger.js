// TIN-8619. The apex zone redirect runs first. Pages also answers on www
// and preview hosts. Only the hub checks the resource and signs actor data.
const resolver = 'https://social.transscendsurvival.org/.well-known/webfinger';

export function onRequest({ request }) {
	const headers = {
		'Access-Control-Allow-Origin': '*',
		'Cache-Control': 'no-store',
		'X-Content-Type-Options': 'nosniff',
	};
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
	}
	return new Response(null, {
		status: 302,
		headers: { ...headers, Location: resolver + new URL(request.url).search },
	});
}
