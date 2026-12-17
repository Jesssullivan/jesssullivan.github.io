/**
 * Test-only extension of the released blog example. A fresh key signs the
 * canonical manifest in memory. The ordinary verifier still checks every
 * approval, signature, rendered page and attachment from the loopback hub.
 */
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadProjectionModule } from './step.mjs';
import { fixturesRoot, VALID_BLOG, VALID_FIRM } from './testing.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const text = 'text/plain; charset=utf-8';

export async function publicationFixture(root) {
	const canonical = await loadProjectionModule(process.env, 'canonical');
	const source = join(fixturesRoot(), 'valid/projection/v3');
	const tree = join(root, 'valid/projection/v3');
	const read = async (site, sha) => JSON.parse(await readFile(join(source, site, 'manifests', sha + '.json'), 'utf8'));
	const manifest = await read('blog', VALID_BLOG.manifest);
	const firm = await read('firm', VALID_FIRM.manifest);
	const pdf = firm.collections.article.flatMap((entry) => entry.attachments).find((ref) => ref.kind === 'pdf');
	await cp(join(source, 'blobs'), join(tree, 'blobs'), { recursive: true, dereference: true });
	const store = async (content) => {
		const bytes = Buffer.from(content);
		const sha256 = hash(bytes);
		await writeFile(join(tree, 'blobs/sha256', sha256), bytes);
		return { sha256, bytes: bytes.length };
	};

	async function add(kind, id, title, body, files, html) {
		const path = '/blog/' + id;
		const summary = 'Field notes from the lake.';
		const fields = { kind, id, title, summary, date: '2026-10-10', tags: ['water'] };
		const doc = {
			meta: { ...fields, byline: 'owner', channels: ['site', 'feed'] },
			body,
			attachments: files.map(({ mediaType, ...row }) => row),
		};
		const components = await canonical.componentHashes({ ...doc, variants: [] });
		manifest.collections[kind].push({
			...fields, slug: id, path, updated: null,
			placement: { category: null, featured: null, legacyUrl: null, tier: null },
			approval: { components, rule: manifest.hashRule, sha256: await canonical.combineHashes(components) },
			document: await store(canonical.canonicalJson(doc)),
			html: await store(html),
			attachments: files.map(({ sourceOf, ...ref }) => ({ ...ref, path: path + '/' + ref.path })),
		});
	}

	await add('formal', 'shoreline', 'Shoreline measurements', [{ pdf: 'paper', title: 'Read the paper' }], [
		{ id: 'paper', kind: 'pdf', path: 'paper.pdf', sourceOf: 'source', alt: '', bytes: pdf.bytes, sha256: pdf.sha256, mediaType: pdf.mediaType },
		{ id: 'source', kind: 'tex', path: 'source.tex', alt: '', mediaType: text, ...await store('\\section{Shoreline measurements}\n') },
	], '<p class="embed-pdf"><a href="/blog/shoreline/paper.pdf" type="application/pdf">Read the paper</a> <a href="/blog/shoreline/source.tex" type="text/plain">Download TeX source</a></p>');

	const calendar = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:walk@example.org\r\nDTSTART:20261217T140000Z\r\nSUMMARY:Lake walk\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
	const file = 'calendar-' + hash(calendar).slice(0, 24) + '.txt';
	await add('announcement', 'walk', 'Lake walk', [{ event: 'walk' }], [
		{ id: 'calendar', kind: 'data', path: file, alt: '', mediaType: text, ...await store(calendar) },
	], `<div class="embed-event"><p>December 17 at the pier</p><p><a download="event.ics" href="/blog/walk/${file}">Download calendar file</a></p></div>`);
	manifest.generatedFrom.push('pub-blog-0005', 'pub-blog-0006');
	manifest.tombstones.push({
		id: 'withdrawn', formerPaths: ['/blog/withdrawn'], replacedBy: null,
		retired: '2026-11-20', reason: 'The field visit was cancelled.',
	});

	const bytes = Buffer.from(canonical.canonicalJsonWithNull(manifest));
	const digest = hash(bytes);
	const dir = join(tree, 'blog/manifests');
	await mkdir(dir, { recursive: true });
	await writeFile(join(tree, 'blog/head.json'), canonical.canonicalJson({
		contract: manifest.contract, target: 'blog', seq: manifest.seq, manifest: digest,
		signature: '/projection/v3/blog/manifests/' + digest + '.sig',
	}));
	const pair = generateKeyPairSync('ed25519');
	const rawPublic = pair.publicKey.export({ format: 'jwk' }).x;
	await writeFile(join(dir, digest + '.json'), bytes);
	await writeFile(join(dir, digest + '.sig'), sign(null, bytes, pair.privateKey).toString('base64'));
	return { manifest: digest, publicKey: Buffer.from(rawPublic, 'base64url').toString('base64') };
}
