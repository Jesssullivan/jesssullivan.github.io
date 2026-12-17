import { checkPublications } from './verified-publications';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

// TIN-8654. A reader with the canonical link can see the first signed note
// while the public indexes and feeds wait for the follower proof.
const path = '/notes/first-light';
const canonical = 'https://transscendsurvival.org' + path;
const digest = 'ccc63d2a75d6308eb92d2613756d7745439e51aca89fed240584a66a3fa6194d';

test('the canonical page and its directory alias carry the signed HTML digest', async ({ request, page }) => {
	const receipt = await request.get('/.well-known/projection.json');
	expect(await receipt.json()).toEqual({
		contract: 'xoxd-projection/v3',
		target: 'blog',
		seq: 1,
		manifest: '690e4fb71dbb4dc6ee35dc533761a3762da5166002f948e1837987c550937af9',
	});
	for (const url of [path, path + '/']) {
		const response = await request.get(url);
		expect(response.status()).toBe(200);
		expect(await response.text()).toContain('data-projection-html="' + digest + '"');
	}
	await page.goto(path);
	await expect(page.getByTestId('note-article').locator('[data-document-root]')).toHaveAttribute(
		'data-projection-html',
		digest,
	);
	await expect(page.locator('.note-body > p')).toHaveText(
		'The hub signed this note and the blog built it from the manifest.',
	);
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	await expect(page.locator('a[href="/notes"]')).toHaveCount(0);
});

test('home, Pulse and the constellation preview cannot enable discovery', async ({ request, page }) => {
	expect((await request.get('/notes')).status()).toBe(404);
	for (const url of ['/', '/pulse', '/?flags=constellation']) {
		await page.goto(url);
		await page.waitForLoadState('networkidle');
		await expect(page.locator('a[href="/notes"], a[href^="/notes/"], a[href="/blog/shoreline"], a[href="/blog/walk"]')).toHaveCount(0);
		await expect(page.getByTestId('projected-pulse')).toHaveCount(0);
	}
});

test('the blog serves every signed entry and attachment before listing them', async ({ request, page }) => {
	await checkPublications(request, false);
	await page.goto('/blog');
	await expect(page.getByTestId('published-articles')).toHaveCount(0);
	await expect(page.locator('a[href="/blog/marsh-dawn"], a[href="/announcements/office-hours"]')).toHaveCount(0);
});

test('feeds, sitemap and search do not list the first note', async ({ request }) => {
	for (const url of ['/feed.json', '/feed.xml', '/sitemap.xml']) {
		const response = await request.get(url);
		expect(response.status()).toBe(200);
		expect(await response.text()).not.toContain(canonical);
	}
	const dir = join(process.cwd(), 'build', 'pagefind', 'fragment');
	for (const name of readdirSync(dir)) {
		const bytes = readFileSync(join(dir, name));
		const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8');
		for (const address of [path, '/blog/shoreline', '/blog/walk', '/blog/marsh-dawn', '/announcements/office-hours']) {
			expect(text).not.toContain(address);
		}
	}
});

test('the home preview cannot reveal a note in the stream or sky before discovery', async ({ page }) => {
	await page.goto('/?flags=home&focus=note%3Afirst-light');
	await expect(page.getByTestId('home-stream')).toBeAttached({ timeout: 20_000 });
	await expect(page.locator('[data-star]').first()).toBeAttached({ timeout: 20_000 });
	await expect(page.locator('[data-slug="note:first-light"], a[href="/notes/first-light"]')).toHaveCount(0);
});

test('the retired address redirects to the canonical note on Pages', () => {
	expect(readFileSync('build/_redirects', 'utf8')).toBe(
		'/blog/old-hello /notes/first-light 301\n/blog/old-hello/ /notes/first-light 301\n',
	);
});
