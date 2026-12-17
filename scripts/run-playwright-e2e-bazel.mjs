#!/usr/bin/env node
import {
	accessSync,
	constants,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { configureChromiumFontconfig } from './chromium-fontconfig.mjs';

const workspaceRoot = process.cwd();
const artifactMode = process.argv[2] === '--production-artifact';
const artifactRoot = artifactMode ? process.argv[3] : null;
const browserArgs = artifactMode ? process.argv.slice(4) : process.argv.slice(2);
const runtimeRoot = mkdtempSync(join(tmpdir(), 'ghio-playwright-e2e-'));
const buildRoot = join(runtimeRoot, 'workspace');
const chromiumExecutable = findChromiumExecutable();

if (!chromiumExecutable) {
	console.error(
		'No Chromium executable found. Set GF_RBE_CHROMIUM_EXECUTABLE, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, or CHROME_BIN.',
	);
	process.exit(1);
}

mkdirSync(buildRoot, { recursive: true });
ensureWritableEnvDir('HOME', join(runtimeRoot, 'home'));
ensureWritableEnvDir('XDG_CONFIG_HOME', join(runtimeRoot, 'xdg-config'));
ensureWritableEnvDir('XDG_CACHE_HOME', join(runtimeRoot, 'xdg-cache'));
configureChromiumFontconfig(runtimeRoot);
process.env.CI = 'true';
process.env.NODE_ENV = 'production';
process.env.MERMAID_PRERENDER = process.env.MERMAID_PRERENDER ?? 'optional';
process.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = '1';
process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = chromiumExecutable;
process.env.PLAYWRIGHT_E2E_PORT = process.env.PLAYWRIGHT_E2E_PORT ?? String(await findOpenLoopbackPort());

try {
	copyInputsToBuildRoot();
	linkNodeModules();
	if (process.env.E2E_NOTES_FIXTURE === '1') seedNotesFixture();

	if (artifactMode) {
		if (!artifactRoot || !artifactRoot.startsWith('/') || !existsSync(join(artifactRoot, 'artifact.json'))) throw new Error('Exact production artifact required');
		const manifest = JSON.parse(readFileSync(join(artifactRoot, 'artifact.json'), 'utf8'));
		if (!/^[0-9a-f]{40}$/.test(manifest.sourceSha ?? '') || manifest.sanitizer !== '3.4.16') throw new Error('Invalid production artifact identity');
		copyPath(join(artifactRoot, 'build'), join(buildRoot, 'build'));
	} else for (const command of [
		['tsx', 'scripts/ingest-tinyland-posts.mts', '--check'],
		['tsx', 'scripts/generate-search-index.mts'],
		['tsx', 'scripts/optimize-images.mts'],
		['tsx', 'scripts/render-mermaid.mts'],
		['tsx', 'scripts/generate-blog-stats.mts'],
		['tsx', 'scripts/generate-tag-graph.mts'],
		['tsx', 'scripts/generate-photo-gallery.mts'],
		['tsx', 'scripts/validate-pulse-snapshot.mts'],
		['tsx', 'scripts/generate-home-stream.mts'],
		['svelte-kit', 'sync'],
	]) {
		run(command[0], command.slice(1));
	}

	// Only fixture builds exercise both states. A production artifact must be
	// tested byte for byte as it was supplied.
	const states = process.env.E2E_NOTES_FIXTURE === '1' ? ['false', 'true'] : ['false'];
	for (const discovery of states) {
		process.env.BLOG_NOTES_DISCOVERY_ENABLED = discovery;
		if (!artifactMode) {
			run('vite', ['build']);
			run('tsx', ['scripts/generate-redirects.mts']);
			run('pagefind', ['--site', 'build']);
			run('tsx', ['scripts/generate-directory-index-aliases.mts']);
			run('tsx', ['scripts/validate-directory-index-aliases.mts']);
		}
		run('playwright', ['test', '--config', 'playwright.bazel.config.ts', ...shardArgs(), ...browserArgs]);
	}

	console.log(`Playwright Chromium e2e passed with ${chromiumExecutable}`);
} finally {
	if (process.env.GF_KEEP_BAZEL_BROWSER_TMP !== '1') {
		rmSync(runtimeRoot, { recursive: true, force: true });
	}
}

// The notes e2e target (TIN-8654) builds the site from the contract's valid
// blog fixture. The projection step verifies it in full with the fixture key
// and writes src/lib/projection-data in the build root, as a real build does.
function seedNotesFixture() {
	if (artifactMode) throw new Error('The notes fixture applies to a source build, never to a production artifact');
	const result = spawnSync(
		process.execPath,
		[resolve(workspaceRoot, 'projection', 'seed-fixture.mjs'), join(buildRoot, 'src', 'lib', 'projection-data')],
		{ cwd: workspaceRoot, env: process.env, stdio: 'inherit' },
	);
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(`projection fixture seed failed with exit code ${result.status}`);
}

function copyInputsToBuildRoot() {
	for (const dir of ['e2e', 'packages', 'scripts', 'src', 'static']) {
		copyPath(resolve(workspaceRoot, dir), resolve(buildRoot, dir));
	}

	for (const file of [
		'.npmrc',
		'package-lock.json',
		'package.json',
		'playwright.bazel.config.ts',
		'pnpm-lock.yaml',
		'svelte.config.js',
		'tsconfig.json',
		'vite.config.ts',
	]) {
		copyPath(resolve(workspaceRoot, file), resolve(buildRoot, file));
	}
}

function copyPath(source, destination) {
	if (!existsSync(source)) {
		throw new Error(`Missing declared e2e input: ${source}`);
	}

	mkdirSync(dirname(destination), { recursive: true });
	cpSync(source, destination, {
		dereference: true,
		errorOnExist: false,
		force: true,
		preserveTimestamps: false,
		recursive: true,
	});
}

function linkNodeModules() {
	const sourceNodeModules = resolve(workspaceRoot, 'node_modules');
	const buildNodeModules = resolve(buildRoot, 'node_modules');
	if (!existsSync(sourceNodeModules)) {
		throw new Error(`Missing Bazel node_modules tree: ${sourceNodeModules}`);
	}

	mkdirSync(buildNodeModules, { recursive: true });
	for (const entry of readdirSync(sourceNodeModules, { withFileTypes: true })) {
		if (entry.name === '@blog') {
			continue;
		}

		const sourcePath = resolve(sourceNodeModules, entry.name);
		const destinationPath = resolve(buildNodeModules, entry.name);
		if (entry.name.startsWith('@') && entry.isDirectory()) {
			mkdirSync(destinationPath, { recursive: true });
			for (const scopedEntry of readdirSync(sourcePath, { withFileTypes: true })) {
				symlinkSync(resolve(sourcePath, scopedEntry.name), resolve(destinationPath, scopedEntry.name), 'dir');
			}
		} else {
			symlinkSync(sourcePath, destinationPath, entry.isDirectory() ? 'dir' : 'file');
		}
	}

	const blogScope = resolve(buildNodeModules, '@blog');
	mkdirSync(blogScope, { recursive: true });
	for (const [name, packageDir] of [
		['pulse-client', 'pulse-client'],
		['pulse-core', 'pulse-core'],
	]) {
		symlinkSync(resolve(buildRoot, 'packages', packageDir), resolve(blogScope, name), 'dir');
	}

	linkWorkspacePackageDependencies(buildNodeModules);
	overrideHermeticTinyvectors(buildNodeModules);
}

function overrideHermeticTinyvectors(buildNodeModules) {
	// The pnpm-lock resolution for @tummycrypt/tinyvectors is the pinned GitHub
	// source archive, which ships no dist/ (the npm rail compiles it via the
	// root prepare hook, scripts/build-tinyvectors.mjs). Bazel lanes that build
	// or typecheck the site consume the bazel-registry module's hermetically
	// built package instead; the test target passes its runfiles path via
	// TINYVECTORS_HERMETIC_PKG (see MODULE.bazel and BUILD.bazel).
	const hermeticPkg = process.env.TINYVECTORS_HERMETIC_PKG;
	if (!hermeticPkg) {
		throw new Error(
			'TINYVECTORS_HERMETIC_PKG is not set; pass $(rootpath @tummycrypt_tinyvectors//:pkg) in the test env',
		);
	}
	const source = resolve(workspaceRoot, hermeticPkg);
	if (!existsSync(join(source, 'package.json')) || !existsSync(join(source, 'dist', 'index.js'))) {
		throw new Error(`Hermetic tinyvectors package is incomplete at: ${source}`);
	}
	const destination = resolve(buildNodeModules, '@tummycrypt', 'tinyvectors');
	mkdirSync(dirname(destination), { recursive: true });
	rmSync(destination, { recursive: true, force: true });
	symlinkSync(source, destination, 'dir');
}

function linkWorkspacePackageDependencies(buildNodeModules) {
	for (const packageDir of ['pulse-client', 'pulse-core']) {
		const packageJsonPath = resolve(buildRoot, 'packages', packageDir, 'package.json');
		const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
		for (const dependencyName of Object.keys(packageJson.dependencies ?? {})) {
			if (dependencyName.startsWith('@blog/')) {
				continue;
			}
			linkRootPackageIfMissing(buildNodeModules, dependencyName);
		}
	}
}

function linkRootPackageIfMissing(buildNodeModules, packageName) {
	const destination = resolvePackagePath(buildNodeModules, packageName);
	if (existsSync(destination)) {
		return;
	}

	const source = findAspectPackage(buildNodeModules, packageName);
	if (!source) {
		throw new Error(`Missing workspace dependency ${packageName} in Bazel npm store`);
	}

	mkdirSync(dirname(destination), { recursive: true });
	symlinkSync(source, destination, 'dir');
}

function resolvePackagePath(nodeModules, packageName, ...segments) {
	return resolve(nodeModules, ...packageName.split('/'), ...segments);
}

function findAspectPackage(buildNodeModules, packageName) {
	const aspectStore = resolve(buildNodeModules, '.aspect_rules_js');
	const packagePath = packageName.split('/');
	if (!existsSync(aspectStore)) {
		return '';
	}

	for (const entry of readdirSync(aspectStore, { withFileTypes: true })) {
		if (!entry.isDirectory()) {
			continue;
		}
		const candidate = resolve(aspectStore, entry.name, 'node_modules', ...packagePath);
		if (existsSync(candidate)) {
			return candidate;
		}
	}

	return '';
}

function run(binaryName, args) {
	const binary = resolveBinEntrypoint(binaryName);
	const result = spawnSync(binary, args, {
		cwd: buildRoot,
		env: {
			...process.env,
			PATH: `${resolve(buildRoot, 'node_modules', '.bin')}:${process.env.PATH ?? ''}`,
		},
		stdio: 'inherit',
	});

	if (result.error) {
		throw result.error;
	}
	if (result.status !== 0) {
		throw new Error(`${binaryName} ${args.join(' ')} failed with exit code ${result.status}`);
	}
}

function resolveBinEntrypoint(name) {
	const packageName = {
		pagefind: 'pagefind',
		playwright: '@playwright/test',
		'svelte-kit': '@sveltejs/kit',
		tsx: 'tsx',
		vite: 'vite',
	}[name];
	if (!packageName) {
		throw new Error(`Unknown npm binary ${name}`);
	}

	const packageJsonPath = resolvePackagePath(resolve(buildRoot, 'node_modules'), packageName, 'package.json');
	const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
	const bin = typeof packageJson.bin === 'string' ? packageJson.bin : packageJson.bin?.[name];
	if (!bin) {
		throw new Error(`Package ${packageName} does not declare bin ${name}`);
	}
	return resolve(dirname(packageJsonPath), bin);
}

/**
 * Bazel's test sharding (shard_count in BUILD.bazel) maps onto Playwright's --shard, so each shard runs
 * its own part of the suite under its own test timeout. Touching the status file tells Bazel this
 * runner knows how to shard.
 */
function shardArgs() {
	const total = Number(process.env.TEST_TOTAL_SHARDS ?? '');
	const index = Number(process.env.TEST_SHARD_INDEX ?? '');
	if (!Number.isInteger(total) || total < 2) return [];
	if (!Number.isInteger(index) || index < 0 || index >= total) throw new Error(`Invalid TEST_SHARD_INDEX ${process.env.TEST_SHARD_INDEX} of ${total}`);
	if (process.env.TEST_SHARD_STATUS_FILE) writeFileSync(process.env.TEST_SHARD_STATUS_FILE, '');
	return [`--shard=${index + 1}/${total}`];
}

function findChromiumExecutable() {
	const candidates = [
		process.env.GF_RBE_CHROMIUM_EXECUTABLE,
		process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
		process.env.CHROME_BIN,
		'/bin/chromium',
		'/usr/bin/chromium',
		'/usr/bin/chromium-browser',
		'/usr/bin/google-chrome',
		'/usr/bin/google-chrome-stable',
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/Applications/Chromium.app/Contents/MacOS/Chromium',
	].filter(Boolean);

	for (const candidate of candidates) {
		if (existsSync(candidate)) {
			return candidate;
		}
	}

	return '';
}

function ensureWritableEnvDir(name, fallback) {
	const current = process.env[name];
	if (current && isWritableDirectory(current)) {
		return current;
	}

	mkdirSync(fallback, { recursive: true });
	process.env[name] = fallback;
	return fallback;
}

function isWritableDirectory(path) {
	try {
		if (!existsSync(path) || !statSync(path).isDirectory()) {
			return false;
		}
		accessSync(path, constants.W_OK);
		return true;
	} catch {
		return false;
	}
}

function findOpenLoopbackPort() {
	return new Promise((resolvePort, reject) => {
		const server = createServer();
		server.unref();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			server.close((error) => {
				if (error) {
					reject(error);
					return;
				}
				if (!port) {
					reject(new Error('Unable to allocate a loopback port for Playwright e2e'));
					return;
				}
				resolvePort(port);
			});
		});
	});
}
