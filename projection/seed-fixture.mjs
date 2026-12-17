#!/usr/bin/env node
/**
 * Test support: writes the verified valid blog fixture of the
 * xoxd-projection/v3 contract into a directory, through the same step and
 * the same full verification a real build runs, with the contract's
 * published fixture key. The extended case uses a fresh in-memory key.
 * The fixture tree is served from a loopback server
 * and fetched over HTTP. The notes e2e build uses it. Nothing here runs in a
 * production build, and it never reads the pinned key.
 *
 * Usage: node projection/seed-fixture.mjs <out-dir> [--extended]
 * Needs XOXD_PROJECTION_PKG and XOXD_PROJECTION_FIXTURES, as the Bazel
 * targets set them.
 */
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { loadProjectionModule, runProjectionStep } from './step.mjs';
import {
	FIXTURE_CONTRACT,
	VALID_BLOG,
	fixtureConfig,
	fixturePublicKey,
	fixturesRoot,
	noRedirectFetch,
	startFixtureHub,
} from './testing.mjs';

const outDir = process.argv[2];
if (!outDir) {
	process.stderr.write('usage: node projection/seed-fixture.mjs <out-dir>\n');
	process.exit(2);
}
const scratch = process.argv[3] === '--extended' ? await mkdtemp(resolve(tmpdir(), 'blog-publications-')) : null;
const extended = scratch ? await (await import('./publication-fixture.mjs')).publicationFixture(scratch) : null;
const hub = await startFixtureHub(scratch ?? fixturesRoot());
let status = 1;
try {
	const result = await runProjectionStep({
		config: fixtureConfig(hub.base),
		key: { placeholder: false, key: extended?.publicKey ?? fixturePublicKey() },
		inputs: { contract: FIXTURE_CONTRACT, base: hub.base, seq: VALID_BLOG.seq, manifest: extended?.manifest ?? VALID_BLOG.manifest },
		outDir: resolve(outDir),
		projection: await loadProjectionModule(),
		fetch: noRedirectFetch,
		allowLoopbackHttpForTests: true,
	});
	if (result.status === 'verified') status = 0;
} finally {
	await hub.close();
	if (scratch) await rm(scratch, { recursive: true, force: true });
}
process.exit(status);
