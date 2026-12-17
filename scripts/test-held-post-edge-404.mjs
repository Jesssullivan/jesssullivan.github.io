import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

import { onRequest } from '../functions/blog/ssh-macos-kvm-hid-accessory-approval.js';
import { onRequest as webfinger } from '../functions/.well-known/webfinger.js';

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
assert.deepEqual(functionFiles, ['.well-known/webfinger.js', `blog/${retainedAssetSlug}.js`]);
const guardedSlugs = functionFiles.filter((filename) => filename.startsWith('blog/')).map((filename) =>
	filename.slice('blog/'.length, -'.js'.length)
);

assert.deepEqual(guardedSlugs, [retainedAssetSlug]);
assert.ok(publicationHolds.includes(retainedAssetSlug));
assert.equal(routes.version, 1);
assert.deepEqual(routes.include, ['/.well-known/webfinger', ...guardedSlugs.flatMap((slug) => [`/blog/${slug}`, `/blog/${slug}/`])]);
assert.deepEqual(routes.exclude, []);

const workflowUrl = new URL('../.github/workflows/cloudflare-pages-production-v2.yml', import.meta.url);
const workflow = await readFile(workflowUrl, 'utf8');
assert.match(workflow, /command: pages deploy build --project-name=/);

console.log('Held-post edge 404 contract passed');

// A static file would give every resource the same actor. All lookups go
// to the resolver, even a missing or unknown resource, with no change of host.
const resolver = 'https://social.transscendsurvival.org/.well-known/webfinger';
const actor = 'https://social.transscendsurvival.org/ap/actors/FoIOFN6QbhyrlKqpkT6nsQ';
for (const host of ['transscendsurvival.org', 'www.transscendsurvival.org', 'transscendsurvival-org.pages.dev']) {
	const endpoint = `https://${host}/.well-known/webfinger`;
	for (const method of ['GET', 'HEAD']) {
		for (const query of [
			'?resource=acct:jess@transscendsurvival.org',
			'?resource=acct%3Ajess%40transscendsurvival.org&rel=self&rel=other',
			'?resource=' + encodeURIComponent(actor),
			'?resource=acct:unknown@transscendsurvival.org',
			'?resource=https://other.example&next=//other.example',
			'',
		]) {
			const result = await webfinger({ request: new Request(endpoint + query, { method }) });
			assert.equal(result.status, 302);
			assert.equal(result.headers.get('location'), resolver + query);
			assert.equal(result.headers.get('cache-control'), 'no-store');
			assert.equal(result.headers.get('access-control-allow-origin'), '*');
			assert.equal(result.body, null);
		}
	}
	const refused = await webfinger({ request: new Request(endpoint, { method: 'POST' }) });
	assert.equal(refused.status, 405);
	assert.equal(refused.headers.get('allow'), 'GET, HEAD');
	assert.equal(refused.headers.has('location'), false);
}
console.log('WebFinger redirect contract passed');
