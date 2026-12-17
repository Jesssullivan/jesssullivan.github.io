// The build adds exact, signed withdrawals to _routes.json. Check the
// digest as well so a broader route cannot retire a page in the archive.
export async function onRequest({ request, env, next }) {
	const url = new URL(request.url);
	const response = await env.ASSETS.fetch(new URL('/.well-known/withdrawn.json', url.origin));
	if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('application/json')) return next();
	const retired = await response.json();
	const path = url.pathname.replace(/\/$/, '');
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
	const digest = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
	if (!Array.isArray(retired) || !retired.includes(digest)) return next();
	return new Response(request.method === 'HEAD' ? null : 'Gone\n', {
		status: 410,
		headers: {
			'Cache-Control': 'no-store',
			'Content-Type': 'text/plain; charset=utf-8',
			'X-Robots-Tag': 'noindex, nofollow',
		},
	});
}
