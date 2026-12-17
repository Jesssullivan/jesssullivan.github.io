import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Jess's fediverse account in every page head (TIN-8594). The hub serves the
// actor jess@transscendsurvival.org from social.transscendsurvival.org with
// url https://transscendsurvival.org and attributionDomains
// ["transscendsurvival.org"].

const appHtml = readFileSync(new URL('../app.html', import.meta.url), 'utf8');

describe('app.html fediverse head', () => {
	it('names the personal actor as the creator of every page', () => {
		expect(appHtml).toContain('<meta name="fediverse:creator" content="@jess@transscendsurvival.org" />');
	});

	it("links rel=me to the actor's url, the bare origin Mastodon compares byte for byte", () => {
		const links = [...appHtml.matchAll(/<link\s+rel="me"\s+href="([^"]*)"/g)].map((match) => match[1]);
		expect(links).toEqual(['https://transscendsurvival.org']);
	});
});
