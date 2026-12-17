import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PERSONAL_ACTOR_ID } from './fediverse-actor';

// Jess's fediverse account in every page head, the home page included
// (TIN-8594). The hub serves the actor jess@transscendsurvival.org from
// social.transscendsurvival.org with url https://transscendsurvival.org and
// attributionDomains ["transscendsurvival.org"].

const appHtml = readFileSync(new URL('../app.html', import.meta.url), 'utf8');

describe('app.html fediverse head', () => {
	it('names the personal actor as the creator of every page', () => {
		expect(appHtml).toContain('<meta name="fediverse:creator" content="@jess@transscendsurvival.org" />');
	});

	it('links rel=me to the actor id, the url Mastodon stores for the account', () => {
		const links = [...appHtml.matchAll(/<link\s+rel="me"\s+href="([^"]*)"/g)].map((match) => match[1]);
		expect(links).toEqual([PERSONAL_ACTOR_ID]);
		// Mastodon drops an actor url on another host and keeps the id, so
		// the site origin can never verify.
		expect(links).not.toContain('https://transscendsurvival.org');
		expect(new URL(PERSONAL_ACTOR_ID).host).toBe('social.transscendsurvival.org');
	});
});
