import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflowUrl = new URL('../.github/workflows/cloudflare-pages-production-v2.yml', import.meta.url);
const workflow = await readFile(workflowUrl, 'utf8');
const resolverSource = extractGithubScript('Resolve and verify exact source SHA')
	.replace('20 * 60 * 1_000', '1')
	.replace('15_000', '0');
assert.match(resolverSource, /requireAuthorityJobs/);

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const executeResolver = new AsyncFunction('github', 'context', 'core', 'process', resolverSource);

const repository = 'Jesssullivan/jesssullivan.github.io';
const sourceSha = 'a'.repeat(40);
const otherSha = 'b'.repeat(40);

function authorityJobs(overrides = {}) {
	return [
		{ name: 'build-and-test', conclusion: overrides.build ?? 'success' },
		{ name: 'bazel-remote-gates', conclusion: overrides.bazel ?? 'success' },
	].filter((job) => !overrides.missing?.includes(job.name));
}

function canonicalRun(overrides = {}) {
	return {
		id: 101,
		name: 'CI',
		conclusion: 'success',
		event: 'push',
		head_branch: 'main',
		head_repository: { full_name: repository },
		head_sha: sourceSha,
		html_url: 'https://github.example/ci/101',
		...overrides,
	};
}

async function runFixture({
	eventName,
	run = canonicalRun(),
	runs = [canonicalRun()],
	cvRuns = [canonicalRun({ id: 202, html_url: 'https://github.example/cv/202' })],
	jobs = authorityJobs(),
	mainSha = sourceSha,
	manualSha = sourceSha,
	manualDeploy = 'true',
	productionEnabled = 'false',
	dispatchAction = 'cloudflare-pages-production-v2',
}) {
	const outputs = {};
	const listJobsForWorkflowRun = async () => ({ data: { jobs } });
	const listWorkflowRuns = async (args) => {
		const selected = args.workflow_id === 'private-cv-authority-v2.yml' ? cvRuns : runs;
		return { data: { workflow_runs: selected.map((run) => ({ status: 'completed', ...run })) } };
	};
	const github = {
		rest: {
			actions: { listJobsForWorkflowRun, listWorkflowRuns },
			git: { getRef: async () => ({ data: { object: { sha: mainSha } } }) },
		},
		paginate: async (method, args) => {
			const response = await method(args);
			return response.data.jobs ?? response.data.workflow_runs;
		},
	};
	const summary = {
		addHeading() {
			return this;
		},
		addRaw() {
			return this;
		},
		addLink() {
			return this;
		},
		async write() {},
	};
	const core = {
		setOutput(name, value) {
			outputs[name] = value;
		},
		summary,
	};
	const context = {
		eventName,
		repo: { owner: 'Jesssullivan', repo: 'jesssullivan.github.io' },
		payload: eventName === 'workflow_run' ? { workflow_run: run } : { action: dispatchAction },
	};
	const processFixture = {
		env: {
			REQUEST_SOURCE_SHA: manualSha,
			REQUEST_DEPLOY: manualDeploy,
			PRODUCTION_ENABLED: productionEnabled,
		},
	};

	await executeResolver(github, context, core, processFixture);
	return outputs;
}

async function rejects(label, fixture, pattern) {
	await assert.rejects(() => runFixture(fixture), pattern, label);
}

assert.deepEqual(
	await runFixture({ eventName: 'workflow_run', productionEnabled: 'true' }),
	{
		source_sha: sourceSha,
		ci_url: 'https://github.example/ci/101',
		deploy: 'false',
		projection_manifest: '',
		projection_seq: '',
		projection_base: '',
		projection_contract: '',
	},
	'successful canonical CI run records provenance but never automatically deploys',
);
assert.equal(
	(await runFixture({ eventName: 'workflow_run' })).deploy,
	'false',
	'unset production gate keeps automatic publication build-only',
);

for (const conclusion of ['cancelled', 'skipped', 'failure']) {
	await rejects(
		`${conclusion} Bazel authority job fails closed`,
		{ eventName: 'workflow_run', jobs: authorityJobs({ bazel: conclusion }) },
		/Required CI job bazel-remote-gates was missing or not successful/,
	);
}
await rejects(
	'missing hosted authority job fails closed',
	{ eventName: 'workflow_run', jobs: authorityJobs({ missing: ['build-and-test'] }) },
	/Required CI job build-and-test was missing or not successful/,
);
await rejects(
	'wrong workflow conclusion fails closed',
	{ eventName: 'workflow_run', run: canonicalRun({ conclusion: 'failure' }) },
	/did not satisfy the production provenance contract/,
);
await rejects(
	'wrong workflow branch fails closed',
	{ eventName: 'workflow_run', run: canonicalRun({ head_branch: 'feature' }) },
	/did not satisfy the production provenance contract/,
);
await rejects(
	'wrong workflow repository fails closed',
	{ eventName: 'workflow_run', run: canonicalRun({ head_repository: { full_name: 'fork/blog' } }) },
	/did not satisfy the production provenance contract/,
);
await rejects(
	'older successful automatic run cannot roll production backward',
	{ eventName: 'workflow_run', mainSha: otherSha },
	/is stale; current main is/,
);

assert.equal(
	(
		await runFixture({
			eventName: 'repository_dispatch',
			manualDeploy: 'true',
			productionEnabled: 'true',
		})
	).deploy,
	'true',
	'exact current-main manual SHA with canonical CI and both gates can deploy',
);
await rejects(
	'repository-dispatch deploy request fails when operator gate is unset',
	{ eventName: 'repository_dispatch', manualDeploy: 'true' },
	/CLOUDFLARE_PAGES_PRODUCTION_ENABLED must be true/,
);
await rejects(
	'repository dispatch cannot masquerade as parity',
	{ eventName: 'repository_dispatch', manualDeploy: 'false', productionEnabled: 'true' },
	/client_payload\.deploy must be the string true/,
);
await rejects(
	'repository dispatch must use the exact v2 type',
	{ eventName: 'repository_dispatch', dispatchAction: 'arbitrary' },
	/Unsupported repository_dispatch action/,
);
await rejects(
	'repository-dispatch SHA must equal current main',
	{ eventName: 'repository_dispatch', mainSha: otherSha },
	/is not the current main SHA/,
);
await rejects(
	'repository-dispatch SHA must have a successful exact-SHA CI run',
	{ eventName: 'repository_dispatch', runs: [canonicalRun({ head_sha: otherSha })] },
	/No successful canonical CI push run found for exact SHA/,
);
await rejects(
	'repository-dispatch CI with skipped remote authority fails closed',
	{ eventName: 'repository_dispatch', jobs: authorityJobs({ bazel: 'skipped' }) },
	/Required CI job bazel-remote-gates was missing or not successful/,
);
await rejects(
	'missing exact-SHA private CV authority fails closed',
	{ eventName: 'repository_dispatch', cvRuns: [canonicalRun({ head_sha: otherSha })] },
	/No successful private CV authority run completed for exact SHA/,
);
// The hub's dispatch carrier (TIN-8654). Its run name carries the four
// xoxd-projection/v3 dispatch inputs, already checked by the carrier. The
// contract is the last field, and only xoxd-projection/v3 is read.
const manifest = 'f'.repeat(64);
function hubRun(overrides = {}) {
	return {
		id: 303,
		name: 'Hub projection v2',
		path: '.github/workflows/hub-projection-v2.yml',
		conclusion: 'success',
		event: 'workflow_dispatch',
		head_branch: 'main',
		head_repository: { full_name: repository },
		head_sha: sourceSha,
		html_url: 'https://github.example/hub/303',
		display_title: `projection blog ${manifest} 7 https://hub.example xoxd-projection/v3`,
		...overrides,
	};
}
assert.deepEqual(
	await runFixture({ eventName: 'workflow_run', run: hubRun(), productionEnabled: 'true' }),
	{
		source_sha: sourceSha,
		ci_url: 'https://github.example/ci/101',
		deploy: 'true',
		projection_manifest: manifest,
		projection_seq: '7',
		projection_base: 'https://hub.example',
		projection_contract: 'xoxd-projection/v3',
	},
	'a hub dispatch on current main with canonical CI, private CV and the gate publishes its projection',
);
await rejects(
	'a hub dispatch fails when the operator gate is unset',
	{ eventName: 'workflow_run', run: hubRun() },
	/CLOUDFLARE_PAGES_PRODUCTION_ENABLED must be true for a hub projection publish/,
);
for (const [label, overrides] of [
	['a failed carrier run', { conclusion: 'failure' }],
	['a carrier run on another branch', { head_branch: 'feature' }],
	['a carrier run from a fork', { head_repository: { full_name: 'fork/blog' } }],
	['a carrier run with another trigger', { event: 'push' }],
	['a run of another workflow file with the carrier name', { path: '.github/workflows/other.yml' }],
]) {
	await rejects(
		`a hub dispatch refuses ${label}`,
		{ eventName: 'workflow_run', run: hubRun(overrides), productionEnabled: 'true' },
		/Hub projection v2 workflow_run did not satisfy the production provenance contract/,
	);
}
await rejects(
	'a hub dispatch of a stale main SHA fails closed',
	{ eventName: 'workflow_run', run: hubRun(), productionEnabled: 'true', mainSha: otherSha },
	/Hub projection SHA .* is stale/,
);
await rejects(
	'a hub dispatch needs a successful exact-SHA CI run',
	{ eventName: 'workflow_run', run: hubRun(), productionEnabled: 'true', runs: [canonicalRun({ head_sha: otherSha })] },
	/No successful canonical CI push run found for exact SHA/,
);
await rejects(
	'a hub dispatch needs the exact-SHA private CV authority',
	{ eventName: 'workflow_run', run: hubRun(), productionEnabled: 'true', cvRuns: [canonicalRun({ head_sha: otherSha })] },
	/No successful private CV authority run completed for exact SHA/,
);
for (const title of [
	`projection blog ${manifest.toUpperCase()} 7 https://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 07 https://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 0 https://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 7 http://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 7 https://hub.example/ xoxd-projection/v3`,
	`projection blog ${manifest} 7 https://hub.example/x xoxd-projection/v3`,
	`projection blog ${manifest} 7 https://u@hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 7 https://hub.example $(id) xoxd-projection/v3`,
	`projection firm ${manifest} 7 https://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 99999999999999999 https://hub.example xoxd-projection/v3`,
	`projection blog ${manifest} 7 xoxd-projection/v3`,
	// A run with no contract, as the v2 carrier named it, or under any other contract.
	`projection blog ${manifest} 7 https://hub.example`,
	`projection blog ${manifest} 7 https://hub.example xoxd-projection/v2`,
	`projection blog ${manifest} 7 https://hub.example xoxd-projection/v4`,
	`projection blog ${manifest} 7 https://hub.example xoxd-projection/v3 `,
	`projection blog ${manifest} 7 https://hub.example xoxd-projection/v3 xoxd-projection/v2`,
	`projection blog ${manifest} 7 https://hub.example v3`,
	'',
]) {
	await rejects(
		`a hub dispatch refuses the run title ${JSON.stringify(title)}`,
		{ eventName: 'workflow_run', run: hubRun({ display_title: title }), productionEnabled: 'true' },
		/did not carry a well-formed manifest, seq, projection_base and contract xoxd-projection\/v3/,
	);
}

await rejects(
	'PR events cannot enter the production resolver',
	{ eventName: 'pull_request' },
	/Unsupported event pull_request/,
);

const revalidationSource = extractGithubScript(
	'Revalidate production kill switch and current main immediately before publish',
);
const executeRevalidation = new AsyncFunction('github', 'context', 'process', 'getOctokit', revalidationSource);
const revalidationContext = { repo: { owner: 'Jesssullivan', repo: 'jesssullivan.github.io' } };
const revalidationProcess = { env: { EXPECTED_SHA: sourceSha, VARIABLES_READ_TOKEN: 'variables-reader' } };
function githubForRevalidation({ mainSha = sourceSha, gateValue = 'true', discovery } = {}) {
	const variablesClient = {
		rest: { actions: { getRepoVariable: async ({ name }) => {
			if (name === 'CLOUDFLARE_PAGES_PRODUCTION_ENABLED') return { data: { value: gateValue } };
			assert.equal(name, 'BLOG_NOTES_DISCOVERY_ENABLED');
			if (discovery === undefined) throw Object.assign(new Error('No discovery variable'), { status: 404 });
			return { data: { value: discovery } };
		} } },
	};
	return {
		variablesClient,
		rest: { git: { getRef: async () => ({ data: { object: { sha: mainSha } } }) } },
	};
}
function getVariablesReader(variablesClient) {
	return (token) => {
		assert.equal(token, 'variables-reader', 'only the dedicated Variables-read token reaches the variable API');
		return variablesClient;
	};
}
const githubAtMain = githubForRevalidation();
const runRevalidation = (github, process = revalidationProcess) => executeRevalidation(github, revalidationContext, process, getVariablesReader(github.variablesClient));
await runRevalidation(githubAtMain);
const discoveryBuild = { env: { ...revalidationProcess.env, BLOG_NOTES_DISCOVERY_ENABLED: 'true' } };
await runRevalidation(githubForRevalidation({ discovery: 'true' }), discoveryBuild);
await assert.rejects(() => runRevalidation(githubAtMain, discoveryBuild), /Note discovery changed/);
await assert.rejects(() => runRevalidation(githubForRevalidation({ discovery: 'true' })), /Note discovery changed/);
await assert.rejects(
	() =>
		runRevalidation(githubForRevalidation({ mainSha: otherSha })),
	/Refusing stale production publish/,
	'pre-publish revalidation rejects a SHA made stale during the build',
);
await assert.rejects(
	() =>
		runRevalidation(githubForRevalidation({ gateValue: 'false' })),
	/not true at publish time/,
	'production kill switch changing during the build fails immediately before publish',
);
await assert.rejects(
	() =>
		runRevalidation(githubForRevalidation(), { env: { EXPECTED_SHA: sourceSha } }),
	/VARIABLES_READ_TOKEN is required/,
	'production publish fails closed when the dedicated Variables-read credential is unavailable',
);

console.log('Cloudflare production resolver fixtures passed');

function extractGithubScript(stepName) {
	const marker = `      - name: ${stepName}`;
	const markerIndex = workflow.indexOf(marker);
	assert.notEqual(markerIndex, -1, `${stepName} step exists`);

	const lines = workflow.slice(markerIndex).split('\n');
	const scriptStart = lines.findIndex((line) => line === '          script: |');
	assert.notEqual(scriptStart, -1, `${stepName} has an inline script`);

	const scriptLines = [];
	for (const line of lines.slice(scriptStart + 1)) {
		if (line === '') {
			scriptLines.push('');
			continue;
		}
		if (!line.startsWith('            ')) break;
		scriptLines.push(line.slice(12));
	}
	return scriptLines.join('\n');
}
