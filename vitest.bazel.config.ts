import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [sveltekit()],
	test: {
		include: [
			'src/**/*.test.ts',
			'scripts/gf-reapi-bazel-credential-helper.test.mts',
			'scripts/serve-static-build.test.mts',
			'scripts/wayback-utils.test.mts',
			'scripts/lib/frontmatter.test.mts',
			'scripts/lib/note-routes.test.mts',
			'scripts/lib/note-views.test.mts',
			'packages/pulse-core/test/**/*.test.ts',
			'packages/pulse-client/test/**/*.test.ts',
		],
		environment: 'node',
		globals: true,
		reporters: ['verbose'],
		watch: false,
	},
});
