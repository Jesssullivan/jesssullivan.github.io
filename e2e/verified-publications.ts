import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type APIRequestContext } from '@playwright/test';

type Entry = {
	path: string;
	html: { sha256: string };
	attachments: Array<{ path: string; bytes: number; mediaType: string; sha256: string }>;
};

/** The fixture passes the package's signature check before either browser build. */
export async function checkPublications(request: APIRequestContext, listed: boolean) {
	const bytes = readFileSync('src/lib/projection-data/manifest.json');
	const manifest = JSON.parse(bytes.toString('utf8'));
	const receipt = await request.get('/.well-known/projection.json');
	expect(receipt.headers()['content-type']).toContain('application/json');
	expect(await receipt.json()).toEqual({
		contract: manifest.contract,
		target: 'blog',
		seq: manifest.seq,
		manifest: createHash('sha256').update(bytes).digest('hex'),
	});
	const headers = readFileSync('build/_headers', 'utf8').split('\n\n');
	const routes = JSON.parse(readFileSync('build/_routes.json', 'utf8'));
	const withdrawn = JSON.parse(readFileSync('build/.well-known/withdrawn.json', 'utf8'));
	expect(routes.include).toEqual(expect.arrayContaining(['/blog/withdrawn', '/blog/withdrawn/']));
	expect(routes.include).not.toContain('/blog/shoreline');
	expect(withdrawn).toEqual([createHash('sha256').update('/blog/withdrawn').digest('hex')]);
	expect(readFileSync('build/_redirects', 'utf8')).toContain('/blog/old-hello /notes/first-light 301');
	const feed = await (await request.get('/feed.json')).json();
	const rss = await (await request.get('/feed.xml')).text();
	const sitemap = await (await request.get('/sitemap.xml')).text();
	expect((await request.get('/data/publications/withdrawn.json')).status()).toBe(404);
	for (const entry of Object.values(manifest.collections).flat() as Entry[]) {
		const canonical = manifest.target.origin + entry.path;
		if (entry.path.startsWith('/blog/')) {
			const data = await request.get('/data/publications/' + entry.path.slice('/blog/'.length) + '.json');
			expect(data.status()).toBe(200);
			const publication = await data.json();
			expect(publication.note.path).toBe(entry.path);
			expect(publication.projectionHtml).toBe(entry.html.sha256);
			if (!listed) expect([publication.newer, publication.older]).toEqual([null, null]);
		}
		for (const path of [entry.path, entry.path + '/']) {
			const response = await request.get(path);
			expect(response.status(), path).toBe(200);
			expect(response.headers()['content-type']).toContain('text/html');
			const html = await response.text();
			expect(html).toContain('data-projection-html="' + entry.html.sha256 + '"');
			expect(html).toContain('rel="canonical" href="' + canonical + '"');
			expect(html.includes('name="robots" content="noindex"')).toBe(!listed);
		}
		expect(feed.items.filter((item: { id: string }) => item.id === canonical)).toHaveLength(listed ? 1 : 0);
		expect(rss.includes('<guid isPermaLink="true">' + canonical + '</guid>')).toBe(listed);
		expect(sitemap.includes('<loc>' + canonical + '</loc>')).toBe(listed);
		for (const ref of entry.attachments) {
			const response = await request.get(ref.path);
			expect(response.status(), ref.path).toBe(200);
			expect(response.headers()['content-type']).toBe(ref.mediaType);
			expect(response.headers()['x-content-type-options']).toBe('nosniff');
			const body = await response.body();
			expect(body.length).toBe(ref.bytes);
			expect(createHash('sha256').update(body).digest('hex')).toBe(ref.sha256);
			const rule = headers.find((block) => block.startsWith(ref.path + '\n'));
			expect(rule).toContain('  Content-Type: ' + ref.mediaType);
			expect(rule).toContain('  X-Content-Type-Options: nosniff');
			expect(rule).toContain("  Content-Security-Policy: default-src 'none'; sandbox");
			if (ref.mediaType.startsWith('text/plain')) expect(rule).toContain('  Content-Disposition: attachment');
		}
	}
}
