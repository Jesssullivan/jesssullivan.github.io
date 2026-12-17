import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { test, expect, type Page } from '@playwright/test';
import { checkPublications } from './verified-publications';

// TIN-8654: runs only in //:playwright_notes_e2e, which builds the site from
// a signed extension of the released xoxd-projection/v3 blog example.
// The projection step verifies it before the build starts.

const NOTE_URL = 'https://transscendsurvival.org/notes/first-light';
const NOTE_TEXT = 'The hub signed this note and the blog built it from the manifest.';

test('the navigation links to Notes and /notes shows the note whole, with no card around it', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('nav a[href="/notes"]').first()).toBeVisible();
	await page.goto('/notes');
	await expect(page.getByRole('heading', { level: 1, name: 'Notes' })).toBeVisible();
	await expect(page.getByText('1 note', { exact: true })).toBeVisible();
	const list = page.getByTestId('notes-list');
	await expect(list.locator('h2 a[href="/notes/first-light"]')).toHaveText('First light');
	await expect(list.locator('.note-body > p')).toHaveText(NOTE_TEXT);
	const item = list.getByTestId('notes-list-item');
	await expect(item).not.toHaveClass(/card|glass/);
	expect(await boxStyle(item)).toEqual(NO_BOX);
});

test('/notes/first-light renders the verified HTML inside the article chrome', async ({ page }) => {
	const response = await page.goto('/notes/first-light');
	expect(response?.status()).toBe(200);
	const article = page.getByTestId('note-article');
	await expect(article.locator('[data-document-root]')).toHaveAttribute('data-projection-html', 'ccc63d2a75d6308eb92d2613756d7745439e51aca89fed240584a66a3fa6194d');
	await expect(article.getByRole('heading', { level: 1 })).toHaveText('First light');
	await expect(article.locator('[data-document-root] .note-body > p')).toHaveText(NOTE_TEXT);
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', NOTE_URL);
	await expect(article.locator('nav[aria-label="Breadcrumb"] a[href="/notes"]')).toBeVisible();
});

test('home and Pulse link to the canonical note when discovery is on', async ({ page }) => {
	for (const path of ['/', '/pulse', '/?flags=constellation']) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		const list = page.getByTestId('projected-pulse');
		await expect(list.locator('a[href="/notes/first-light"]')).toHaveText('First light');
		await expect(list).toContainText('The hub published its first note to the blog.');
	}
});

test('the same signed note appears in the home stream, sky and accessible list', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/?flags=home&focus=note%3Afirst-light');
	const stream = page.getByTestId('home-stream');
	await expect(stream.locator('a[href="/notes/first-light"]').first()).toHaveText('First light', { timeout: 20_000 });
	for (const path of ['/blog/marsh-dawn', '/blog/shoreline', '/blog/walk', '/announcements/office-hours']) {
		await expect(page.locator('[data-star][href="' + path + '"]')).toBeAttached({ timeout: 20_000 });
	}
	const star = page.locator('[data-star][data-slug="note:first-light"]');
	await expect(star).toHaveAttribute('href', '/notes/first-light', { timeout: 20_000 });
	await expect(page.getByTestId('constellation-open')).toHaveAttribute('href', '/notes/first-light');
	await page.getByRole('button', { name: 'Show as a list' }).first().click();
	const link = page.getByTestId('constellation-list').locator('li > a[href="/notes/first-light"]');
	await expect(link).toHaveText('First light');
	await link.click();
	await expect(page.getByTestId('note-article').locator('h1')).toHaveText('First light');
});

test('the heading uses a verified cover even when the manifest omitted its size', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-17T17:00:00Z'));
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/?flags=home');
	await expect(page.getByTestId('home-stream')).toBeAttached({ timeout: 20_000 });
	await page.getByTestId('stage-next').click();
	await expect(page.getByTestId('home-stage')).toHaveAttribute('data-scene', 'heron');
	await page.getByTestId('stage-next').click();
	const scene = page.getByTestId('scene-placed');
	await expect(scene.locator('a[href="/blog/marsh-dawn"]')).toHaveText('Dawn at the marsh', { timeout: 20_000 });
	await expect(scene.locator('img')).toHaveAttribute('src', '/blog/marsh-dawn/cover.png');
});

test('all signed articles, media and announcements resolve at their own addresses', async ({ request }) => {
	await checkPublications(request, true);
	expect((await request.get('/notes/drawing-orbits')).status()).toBe(404);
	expect((await request.get('/notes/marsh-dawn')).status()).toBe(404);
});

test('the note joins the feeds and the sitemap under its canonical URL', async ({ request }) => {
	const feed = await (await request.get('/feed.json')).json();
	const items = feed.items.filter((item: { id: string }) => item.id === NOTE_URL);
	expect(items).toHaveLength(1);
	expect(items[0].content_html).toBe(`<p>${NOTE_TEXT}</p>`);
	expect(items[0].date_published).toBe('2026-11-20T00:00:00.000Z');
	const rss = await (await request.get('/feed.xml')).text();
	expect(rss).toContain(`<guid isPermaLink="true">${NOTE_URL}</guid>`);
	const sitemap = await (await request.get('/sitemap.xml')).text();
	expect(sitemap).toContain(`<loc>${NOTE_URL}</loc>`);
	expect(sitemap).toContain('<loc>https://transscendsurvival.org/notes</loc>');
});

test('/.well-known/projection.json serves the v3 receipt and webfinger is unchanged', async ({ request }) => {
	const receipt = await request.get('/.well-known/projection.json');
	expect(receipt.status()).toBe(200);
	expect(await receipt.json()).toEqual({
		contract: 'xoxd-projection/v3',
		target: 'blog',
		seq: 1,
		manifest: '690e4fb71dbb4dc6ee35dc533761a3762da5166002f948e1837987c550937af9',
	});
	const webfinger = await request.get('/.well-known/webfinger');
	expect((await webfinger.json()).subject).toBe('acct:jess@transscendsurvival.org');
});

test('the blog lists the article and the announcement at their canonical addresses', async ({ page }) => {
	await page.goto('/blog');
	const list = page.getByTestId('published-articles');
	for (const path of ['/blog/drawing-orbits', '/blog/marsh-dawn', '/announcements/office-hours', '/blog/shoreline', '/blog/walk']) {
		await expect(list.locator('a[href="' + path + '"]')).toHaveCount(1);
	}
	await list.locator('a[href="/announcements/office-hours"]').click();
	await expect(page.getByTestId('note-article').locator('h1')).toHaveText('Office hours');
});

test('a reader opens a formal paper, downloads inert TeX and saves an event calendar', async ({ page }) => {
	await page.goto('/blog/shoreline');
	const paper = page.getByRole('link', { name: 'Read the paper' });
	await expect(paper).toHaveAttribute('href', '/blog/shoreline/paper.pdf');
	const source = page.getByRole('link', { name: 'Download TeX source' });
	await expect(source).toHaveAttribute('href', '/blog/shoreline/source.tex');
	const [tex] = await Promise.all([page.waitForEvent('download'), source.click()]);
	expect(tex.suggestedFilename()).toBe('source.tex');
	await page.goto('/blog/walk');
	const calendar = page.getByRole('link', { name: 'Download calendar file' });
	await expect(calendar).toHaveAttribute('download', 'event.ics');
	await expect(calendar).toHaveAttribute('href', /^\/blog\/walk\/calendar-[0-9a-f]{24}\.txt$/);
	const [ics] = await Promise.all([page.waitForEvent('download'), calendar.click()]);
	expect(ics.suggestedFilename()).toBe('event.ics');
});

test('the built search index holds the note page by its words, and not the list', () => {
	// The page policy lets no WebAssembly run in this test browser, so the
	// test reads the index the build wrote, as the search reads it.
	const dir = join(process.cwd(), 'build', 'pagefind', 'fragment');
	const fragments = readdirSync(dir).map((name) => {
		const bytes = readFileSync(join(dir, name));
		const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8');
		return JSON.parse(text.slice(text.indexOf('{'))) as { url: string; content: string };
	});
	const notes = fragments.filter((fragment) => /^\/notes(\/|\.html|$)/.test(fragment.url));
	expect(notes.map((fragment) => fragment.url.replace(/(\.html|\/)$/, ''))).toEqual(['/notes/first-light']);
	expect(notes[0].content).toContain(NOTE_TEXT);
});

// Media tests load the built article and files directly. Only external video requests are intercepted.
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const NO_BOX = { border: '0px', shadow: 'none', background: 'rgba(0, 0, 0, 0)', radius: '0px' };

/** The box a rule could have added around an element. */
async function boxStyle(locator: ReturnType<Page['locator']>) {
	return locator.first().evaluate((element) => {
		const style = getComputedStyle(element);
		return {
			border: style.borderTopWidth,
			shadow: style.boxShadow,
			background: style.backgroundColor,
			radius: style.borderTopLeftRadius,
		};
	});
}

async function watchExternalPlayers(page: Page) {
	const playerHosts: string[] = [];
	// The player frame is answered here, so the test never reaches the video host.
	const PLAYER_HOST = /(^|\.)(youtube(-nocookie)?\.com|ytimg\.com|googlevideo\.com)$/;
	await page.route(
		(url) => PLAYER_HOST.test(url.hostname),
		(route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>player</title>' }),
	);
	page.on('request', (request) => {
		const { hostname } = new URL(request.url());
		if (PLAYER_HOST.test(hostname)) playerHosts.push(hostname);
	});
	return { playerHosts };
}

/**
 * The fixture clip is a 24 byte file that no browser can play. So the test
 * stands in for the video element's play and pause, counts the calls and
 * sends the events a playing video sends. It also holds back the error the
 * browser raises for the real file, since the stand-in plays in its place.
 * The page script under test is unchanged. A sound is left alone.
 */
async function standInForVideoPlayback(page: Page) {
	await page.addInitScript(() => {
		const playing = new WeakSet<HTMLVideoElement>();
		const calls = { plays: 0, pauses: 0 };
		Object.assign(window, { __clipCalls: calls });
		window.addEventListener(
			'error',
			(event) => {
				if (event.target instanceof HTMLSourceElement) event.stopImmediatePropagation();
			},
			true,
		);
		Object.defineProperty(HTMLVideoElement.prototype, 'paused', {
			configurable: true,
			get(this: HTMLVideoElement) {
				return !playing.has(this);
			},
		});
		HTMLVideoElement.prototype.play = function play(this: HTMLVideoElement) {
			calls.plays += 1;
			playing.add(this);
			this.dispatchEvent(new Event('play'));
			return Promise.resolve();
		};
		HTMLVideoElement.prototype.pause = function pause(this: HTMLVideoElement) {
			if (!playing.has(this)) return;
			calls.pauses += 1;
			playing.delete(this);
			this.dispatchEvent(new Event('pause'));
		};
	});
}

const clipCalls = (page: Page) => page.evaluate(() => (window as unknown as { __clipCalls: { plays: number; pauses: number } }).__clipCalls);

async function openMediaArticle(page: Page) {
	await page.goto('/blog');
	await page.getByTestId('published-articles').locator('h2 a[href="/blog/marsh-dawn"]').click();
	await expect(page.getByTestId('note-article').getByRole('heading', { level: 1 })).toHaveText('Dawn at the marsh');
	return page.getByTestId('note-article').locator('.note-body');
}

test.describe('the media blocks on a phone', () => {
	test.use(PHONE);

	test('a figure, a photo set and a decorative cover show as plain images with their alt text', async ({ page }) => {
		await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const figure = body.locator('figure#fig-reeds');
		await expect(figure.locator('img')).toHaveAttribute('alt', 'A single dot for the reeds');
		await expect(figure.locator('figcaption')).toHaveText('Figure 1. The reeds, drawn small.');
		await expect(body.locator('a.figure-ref')).toHaveAttribute('href', '#fig-reeds');
		const photos = body.locator('figure.embed-photos figure.embed-photo');
		await expect(photos).toHaveCount(2);
		await expect(photos.nth(0).locator('img')).toHaveAttribute('alt', 'A single dot for a heron');
		await expect(photos.nth(1).locator('figcaption')).toHaveText('The egret came second.');
		const cover = page.getByTestId('note-article').locator('.note-cover img');
		await expect(cover).toHaveAttribute('alt', '');
		await expect(page.getByTestId('note-article').locator('figure.note-cover')).toHaveCount(0);
		// Every image loaded from its verified bytes under the attachment headers.
		for (const image of await body.locator('img').all()) {
			await image.scrollIntoViewIfNeeded();
			await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
		}
		for (const block of ['figure.embed-figure', 'figure.embed-photos', 'figure.embed-recording', 'figure.embed-youtube', 'figure.embed-clip']) {
			expect(await boxStyle(body.locator(block)), block).toEqual(NO_BOX);
		}
		// Nothing is wider than the phone.
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});

	test('a recording is an inline player with controls that asks for the sound and fits the phone', async ({ page }) => {
		// The fixture sound is one MP3 frame, which this browser's reader does
		// not open. So the test checks the player, its controls, its place on
		// the screen and the request for the file with its headers. It cannot
		// check that the sound plays.
		const sound = page.waitForResponse((response) => new URL(response.url()).pathname === '/blog/marsh-dawn/dawn.mp3');
		await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const audio = body.locator('figure.embed-recording audio');
		await audio.scrollIntoViewIfNeeded();
		await expect(audio).toBeVisible();
		await expect(audio).toHaveAttribute('controls', '');
		await expect(audio).toHaveAttribute('title', 'Dawn chorus');
		await expect(body.locator('figure.embed-recording figcaption')).toHaveText('Dawn chorus');
		await expect(body.locator('figure.embed-recording .embed-description')).toHaveText('Invented birdsong over still water.');
		expect(await audio.evaluate((element: HTMLAudioElement) => new URL(element.currentSrc).pathname)).toBe('/blog/marsh-dawn/dawn.mp3');
		const response = await sound;
		expect(response.status()).toBe(200);
		expect(response.headers()).toMatchObject({
			'content-type': 'audio/mpeg',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
		});
		const box = await audio.boundingBox();
		expect(box?.width).toBeGreaterThan(250);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
		expect(box?.height).toBeGreaterThanOrEqual(40);
	});

	test('a video by reference shows its poster and loads the no-cookie player only after a press', async ({ page }) => {
		const { playerHosts } = await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const figure = body.locator('figure.embed-youtube');
		await figure.scrollIntoViewIfNeeded();
		await expect(figure.locator('a.embed-play img')).toHaveAttribute('alt', 'A single dot for the boardwalk');
		await expect(figure.locator('.embed-play-label')).toHaveText('Play video');
		await expect(figure.locator('iframe')).toHaveCount(0);
		await page.waitForLoadState('networkidle');
		expect(playerHosts, 'the video host is asked for nothing before the press').toEqual([]);

		await figure.locator('a.embed-play').tap();
		const frame = figure.locator('iframe.embed-player');
		await expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1');
		await expect(frame).toHaveAttribute('title', 'A walk along the boardwalk');
		await expect(figure.locator('a.embed-play')).toHaveCount(0);
		await expect(page).toHaveURL(/\/blog\/marsh-dawn$/);
		await expect.poll(() => [...new Set(playerHosts)]).toEqual(['www.youtube-nocookie.com']);
		const box = await frame.boundingBox();
		expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(16 / 9, 1);
	});

	test('a clip starts muted, looping and inline, and its button pauses and plays it', async ({ page }) => {
		await standInForVideoPlayback(page);
		await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const video = body.locator('figure.embed-clip video');
		const button = body.locator('figure.embed-clip button.clip-toggle');
		await button.scrollIntoViewIfNeeded();
		expect(
			await video.evaluate((element: HTMLVideoElement) => ({
				muted: element.muted,
				loop: element.loop,
				inline: element.playsInline,
				controls: element.controls,
				autoplay: element.hasAttribute('autoplay'),
				label: element.getAttribute('aria-label'),
				poster: element.getAttribute('poster'),
			})),
		).toEqual({
			muted: true,
			loop: true,
			inline: true,
			controls: false,
			autoplay: false,
			label: 'Ripples spread across the water',
			poster: '/blog/marsh-dawn/walk.png',
		});
		// It started without a press, and the button says what a press does.
		await expect(button).toBeVisible();
		await expect(button).toHaveText('Pause the clip');
		expect(await clipCalls(page)).toEqual({ plays: 1, pauses: 0 });
		expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);

		await button.tap();
		await expect(button).toHaveText('Play the clip');
		expect(await clipCalls(page)).toEqual({ plays: 1, pauses: 1 });
		await button.tap();
		await expect(button).toHaveText('Pause the clip');
		expect(await clipCalls(page)).toEqual({ plays: 2, pauses: 1 });

		// A reader who switches reduced motion on while it plays: it stops.
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(button).toHaveText('Play the clip');
		expect(await clipCalls(page)).toEqual({ plays: 2, pauses: 2 });
		await expect(body.locator('figure.embed-clip figcaption')).toHaveText('A loop of the water.');
	});

	test('a reader who asks for reduced motion sees the poster and a play control, and nothing moves until a press', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await standInForVideoPlayback(page);
		await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const video = body.locator('figure.embed-clip video');
		const button = body.locator('figure.embed-clip button.clip-toggle');
		await button.scrollIntoViewIfNeeded();
		await expect(button).toBeVisible();
		await expect(button).toHaveText('Play the clip');
		await expect(video).toHaveAttribute('poster', '/blog/marsh-dawn/walk.png');
		expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
		expect(await clipCalls(page)).toEqual({ plays: 0, pauses: 0 });

		await button.tap();
		await expect(button).toHaveText('Pause the clip');
		expect(await clipCalls(page)).toEqual({ plays: 1, pauses: 0 });
	});

	test('the real clip file stands still on its poster when the browser cannot play it', async ({ page }) => {
		// No stand-in here. The browser refuses the 24 byte file, the page puts
		// the video back to rest, and the button then says Play. The test
		// counts the errors the browser raises for the file, so it knows when
		// each try has ended.
		await page.addInitScript(() => {
			const seen = { errors: 0 };
			Object.assign(window, { __sourceErrors: seen });
			window.addEventListener(
				'error',
				(event) => {
					if (event.target instanceof HTMLSourceElement) seen.errors += 1;
				},
				true,
			);
		});
		const sourceErrors = () => page.evaluate(() => (window as unknown as { __sourceErrors: { errors: number } }).__sourceErrors.errors);
		await watchExternalPlayers(page);
		const body = await openMediaArticle(page);
		const video = body.locator('figure.embed-clip video');
		const button = body.locator('figure.embed-clip button.clip-toggle');
		await button.scrollIntoViewIfNeeded();
		await expect(button).toBeVisible();
		await expect.poll(sourceErrors).toBe(1);
		await expect(button).toHaveText('Play the clip');
		expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
		// A press tries again, fails again, and the button says Play again.
		await button.tap();
		await expect.poll(sourceErrors).toBe(2);
		await expect(button).toHaveText('Play the clip');
		expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
	});

	test('a direct article link opens the recording, pictures and clip on a phone', async ({ page }) => {
		await watchExternalPlayers(page);
		await page.goto('/blog/marsh-dawn');
		const body = page.getByTestId('note-article').locator('.note-body');
		await expect(body.locator('figure.embed-recording audio')).toHaveAttribute('controls', '');
		await expect(body.locator('figure.embed-photos img')).toHaveCount(2);
		await expect(body.locator('figure.embed-youtube iframe')).toHaveCount(0);
		await expect(body.locator('figure.embed-clip button.clip-toggle')).toHaveCount(1);
		await page.locator('nav[aria-label="Breadcrumb"] a[href="/blog"]').click();
		await expect(page.getByTestId('published-articles').locator('a[href="/blog/marsh-dawn"]')).toHaveText('Dawn at the marsh');
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});
});
