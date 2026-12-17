import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emitNoteRoutes, noteRedirects, withdrawalRoutes } from './note-routes.mjs';

const path = '/notes/first-light';
const notes = new Set([path]);
const free = () => false;
const replacement = { from: '/blog/old-hello', to: path };
const redirectFile = '/blog/old-hello /notes/first-light 301\n/blog/old-hello/ /notes/first-light 301\n';

describe('permanent note redirects', () => {
	it('writes each successor once and records the exact withdrawals separately', () => {
		const gone = new Set<string>();
		expect(
			noteRedirects(
				[replacement, { from: '/blog/old-post', to: '/blog/current' }],
				[
					{ formerPaths: [replacement.from], redirectTo: path },
					{ formerPaths: ['/notes/gone'], redirectTo: null },
				],
				new Set([path, '/blog/current']),
				free,
				gone,
			),
		).toBe(redirectFile + '/blog/old-post /blog/current 301\n/blog/old-post/ /blog/current 301\n');
		expect([...gone]).toEqual(['/notes/gone']);
		const { routes, digests } = withdrawalRoutes({ include: ['/held'], exclude: [] }, gone);
		expect(routes.include).toEqual(['/held', '/notes/gone', '/notes/gone/']);
		expect(digests).toEqual([createHash('sha256').update('/notes/gone').digest('hex')]);
	});

	it('refuses withdrawals that the host cannot route exactly', () => {
		const routes = { include: ['/held'], exclude: [] };
		expect(() => withdrawalRoutes(routes, new Set(['/held']))).toThrow(/Pages routes/);
		expect(() => withdrawalRoutes(routes, new Set(['/blog/' + 'x'.repeat(100)]))).toThrow(/Pages routes/);
		expect(() => withdrawalRoutes(routes, new Set(Array.from({ length: 50 }, (_, i) => '/blog/' + i)))).toThrow(/Pages routes/);
	});

	it.each([
		'/notes',
		'/blog',
		path,
		'/_redirects',
		'/pagefind/index.js',
		'/notes/../x',
		'/notes/*',
		'/notes/:path',
		'//host',
		'/notes/a%2fb',
		'/x\n/a /b 301',
	])('refuses unsafe or live sources like %s', (from) => {
		expect(() => noteRedirects([{ from, to: path }], [], notes, free)).toThrow(/cannot retire/);
	});

	it('refuses a missing replacement, a conflict and a tombstone that still resolves', () => {
		expect(() => noteRedirects([{ from: '/notes/old', to: '/notes/missing' }], [], notes, free)).toThrow(
			/Missing replacement/,
		);
		expect(() =>
			noteRedirects(
				[{ from: '/notes/old', to: path }],
				[{ formerPaths: ['/notes/old'], redirectTo: null }],
				notes,
				free,
			),
		).toThrow(/Conflicting/);
		expect(() => noteRedirects([], [{ formerPaths: ['/notes/old'], redirectTo: null }], notes, () => true)).toThrow(
			/cannot retire/,
		);
	});

	it('refuses a redirect file the host would truncate', () => {
		const rules = Array.from({ length: 1001 }, (_, i) => ({ from: '/notes/old-' + i, to: path }));
		expect(() => noteRedirects(rules, [], notes, free)).toThrow(/Pages limits/);
		expect(() => noteRedirects([{ from: '/' + 'a'.repeat(1000), to: path }], [], notes, free)).toThrow(/Pages limits/);
	});
});

it('binds the generated pages and redirects to the receipt, holding back archive and unpublished posts', () => {
	const root = mkdtempSync(join(tmpdir(), 'note-routes-'));
	try {
		const data = join(root, 'src/lib/projection-data');
		const build = join(root, 'build');
		for (const dir of [
			data,
			join(root, 'static'),
			join(build, '.well-known'),
			join(build, 'notes'),
			join(build, 'blog'),
		]) {
			mkdirSync(dir, { recursive: true });
		}
		const sha256 = 'a'.repeat(64);
		const contract = 'xoxd-projection/v3';
		const manifest = JSON.stringify({
			contract,
			target: { id: 'blog', origin: 'https://transscendsurvival.org' },
			seq: 1,
			collections: { note: [{ id: 'first-light', kind: 'note', slug: 'first-light', path, html: { sha256 }, attachments: [],
				placement: { legacyUrl: '/blog/old-hello' } }] },
			tombstones: [{ id: 'retired', formerPaths: ['/blog/withdrawn'], replacedBy: null }],
		});
		const receipt = JSON.stringify({
			contract,
			target: 'blog',
			seq: 1,
			manifest: createHash('sha256').update(manifest).digest('hex'),
		});
		writeFileSync(join(root, 'static/blog-publication-holds.json'), '["held"]');
		writeFileSync(join(root, 'static/_routes.json'), '{"version":1,"include":["/held"],"exclude":[]}');
		writeFileSync(join(data, 'manifest.json'), manifest);
		writeFileSync(join(data, 'projection.json'), receipt);
		writeFileSync(join(data, 'tombstones.json'), '[]');
		writeFileSync(join(build, '.well-known/projection.json'), '{}');
		writeFileSync(join(build, 'notes/first-light.html'), '<article></article>');
		writeFileSync(join(build, 'blog/published.html'), 'archive');
		expect(() => emitNoteRoutes(root)).toThrow(/receipt differs/);
		writeFileSync(join(build, '.well-known/projection.json'), receipt);
		expect(() => emitNoteRoutes(root)).toThrow(/Missing signed HTML digest/);
		writeFileSync(join(build, 'notes/first-light.html'), '<div data-projection-html="' + sha256 + '"></div>');
		for (const from of ['/blog/held', '/blog/held.html', '/blog/held/photo.png', '/blog/published']) {
			writeFileSync(join(data, 'redirects.json'), JSON.stringify([{ from, to: path }]));
			expect(() => emitNoteRoutes(root)).toThrow(/cannot retire/);
		}
		writeFileSync(join(data, 'redirects.json'), JSON.stringify([replacement]));
		expect(() => emitNoteRoutes(root)).toThrow(/Withdrawal differs/);
		writeFileSync(join(data, 'tombstones.json'), JSON.stringify([{ id: 'retired', formerPaths: ['/blog/withdrawn'], replacedBy: null, redirectTo: null }]));
		writeFileSync(join(data, 'redirects.json'), JSON.stringify([{ from: '/other', to: path }]));
		expect(() => emitNoteRoutes(root)).toThrow(/Redirect differs/);
		writeFileSync(join(data, 'redirects.json'), JSON.stringify([replacement]));
		emitNoteRoutes(root);
		expect(readFileSync(join(build, '_redirects'), 'utf8')).toBe(redirectFile);
		expect(JSON.parse(readFileSync(join(build, '_routes.json'), 'utf8')).include).toEqual(['/held', '/blog/withdrawn', '/blog/withdrawn/']);
		expect(JSON.parse(readFileSync(join(build, '.well-known/withdrawn.json'), 'utf8'))).toEqual([
			createHash('sha256').update('/blog/withdrawn').digest('hex'),
		]);
		emitNoteRoutes(root);
		const unlisted = join(build, 'data/publications');
		mkdirSync(unlisted, { recursive: true });
		writeFileSync(join(unlisted, 'withdrawn.json.gz'), 'stale');
		expect(() => emitNoteRoutes(root)).toThrow(/Unlisted publication data/);
		rmSync(unlisted, { recursive: true });
		writeFileSync(join(build, '_redirects'), '/notes/* /wrong 301\n');
		expect(() => emitNoteRoutes(root)).toThrow(/Unexpected existing/);
		writeFileSync(join(build, 'notes/withdrawn.html'), 'stale');
		expect(() => emitNoteRoutes(root)).toThrow(/missing from the verified manifest/);
		rmSync(join(data, 'projection.json'));
		expect(() => emitNoteRoutes(root)).toThrow(/require a verified receipt/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
