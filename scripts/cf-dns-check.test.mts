import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildChecks } from './cf-dns-check.mjs';

const zone: Parameters<typeof buildChecks>[0] = JSON.parse(readFileSync('infra/cloudflare/zone.json', 'utf8'));
const social = {
	id: 'social-record',
	type: 'CNAME',
	name: 'social.transscendsurvival.org',
	content: 'da3ffda2-68ee-46d1-aa55-ec8dae2bd471.cfargotunnel.com',
	proxied: true,
	ttl: 1,
};
const pages = ['transscendsurvival.org', 'www.transscendsurvival.org'].map((name) => ({
	id: name,
	type: 'CNAME',
	name,
	content: 'transscendsurvival-org.pages.dev',
	proxied: true,
	ttl: 1,
}));

const failures = (live: typeof pages) => buildChecks(zone, live, 'active').filter((check) => !check.ok);

describe('the blog and the personal hub tunnel', () => {
	it('accepts the two Pages hosts and the proxied tunnel declared by the infrastructure stack', () => {
		expect(failures([...pages, social])).toEqual([]);
	});

	it('reports a missing or changed social record, including proxy and TTL drift', () => {
		expect(failures(pages)).not.toEqual([]);
		for (const change of [{ type: 'A' }, { proxied: false }, { ttl: 300 }, { content: 'other.cfargotunnel.com' }]) {
			expect(failures([...pages, { ...social, ...change }]), JSON.stringify(change)).not.toEqual([]);
		}
	});

	it('keeps the apex, www and unrelated host checks in force', () => {
		for (const page of pages) {
			expect(failures([social, { ...page, proxied: false }, ...pages.filter((other) => other !== page)])).not.toEqual([]);
		}
		expect(failures([...pages, social, { ...social, name: 'unrelated.transscendsurvival.org' }])).not.toEqual([]);
	});
});
