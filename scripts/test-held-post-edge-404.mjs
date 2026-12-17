import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

import { onRequest } from '../functions/blog/ssh-macos-kvm-hid-accessory-approval.js';
import { onRequest as withdrawal } from '../functions/[[retired]].js';

const retainedAssetSlug = 'ssh-macos-kvm-hid-accessory-approval';
const heldPath = `/blog/${retainedAssetSlug}`;
const response = await onRequest();

assert.equal(response.status, 404);
assert.equal(response.headers.get('cache-control'), 'no-store');
assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
assert.equal(await response.text(), 'Not Found\n');

const routesUrl = new URL('../static/_routes.json', import.meta.url);
const routes = JSON.parse(await readFile(routesUrl, 'utf8'));
const publicationHoldsUrl = new URL('../static/blog-publication-holds.json', import.meta.url);
const publicationHolds = JSON.parse(await readFile(publicationHoldsUrl, 'utf8'));
const functionsUrl = new URL('../functions/', import.meta.url);

async function listFunctionFiles(directoryUrl, prefix = '') {
	const entries = await readdir(directoryUrl, { withFileTypes: true });
	const files = [];

	for (const entry of entries) {
		const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			files.push(...(await listFunctionFiles(new URL(`${entry.name}/`, directoryUrl), relativePath)));
		} else if (entry.isFile()) {
			files.push(relativePath);
		}
	}

	return files.sort();
}

function relativeFunctionPath(rootpath) {
	const normalized = rootpath.replaceAll('\\', '/');
	if (normalized.startsWith('functions/')) return normalized.slice('functions/'.length);

	const marker = '/functions/';
	const markerIndex = normalized.lastIndexOf(marker);
	assert.notEqual(markerIndex, -1, `Bazel function rootpath is outside functions/: ${rootpath}`);
	return normalized.slice(markerIndex + marker.length);
}

const bazelFunctionRootpaths = process.env.PAGES_FUNCTION_ROOTPATHS?.trim();
const functionFiles = bazelFunctionRootpaths
	? bazelFunctionRootpaths.split(/\s+/).map(relativeFunctionPath).sort()
	: await listFunctionFiles(functionsUrl);
assert.deepEqual(functionFiles, ['[[retired]].js', `blog/${retainedAssetSlug}.js`]);
const guardedSlugs = functionFiles.filter((file) => file.startsWith('blog/')).map((filename) =>
	filename.slice('blog/'.length, -'.js'.length)
);

assert.deepEqual(guardedSlugs, [retainedAssetSlug]);
assert.ok(publicationHolds.includes(retainedAssetSlug));
assert.equal(routes.version, 1);
assert.deepEqual(routes.include, guardedSlugs.flatMap((slug) => [`/blog/${slug}`, `/blog/${slug}/`]));
assert.deepEqual(routes.exclude, []);

const workflowUrl = new URL('../.github/workflows/cloudflare-pages-production-v2.yml', import.meta.url);
const workflow = await readFile(workflowUrl, 'utf8');
assert.match(workflow, /command: pages deploy build --project-name=/);

console.log('Held-post edge 404 contract passed');

const gone = ['/notes/sunset', '/blog/a-formal-post', '/announcements/retired'];
const digests = gone.map((path) => createHash('sha256').update(path).digest('hex'));
const env = {
	ASSETS: {
		fetch(url) {
			assert.equal(url.href, 'https://transscendsurvival.org/.well-known/withdrawn.json');
			return Response.json(digests);
		},
	},
};
const requestAt = (path, method = 'GET') => withdrawal({
	request: new Request('https://transscendsurvival.org' + path, { method }),
	env,
	next: () => new Response('Archive'),
});
for (const path of gone) {
	for (const suffix of ['', '/', '?ref=reader']) {
		const result = await requestAt(path + suffix);
		assert.equal(result.status, 410);
		assert.equal(result.headers.get('cache-control'), 'no-store');
		assert.equal(result.headers.get('x-robots-tag'), 'noindex, nofollow');
		assert.equal(await result.text(), 'Gone\n');
	}
	assert.equal((await requestAt(path, 'HEAD')).body, null);
}
assert.equal(await (await requestAt('/blog/another-post')).text(), 'Archive');
console.log('Signed withdrawal route contract passed');
