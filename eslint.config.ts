import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default ts.config(
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs['flat/recommended'],
	prettier,
	...svelte.configs['flat/prettier'],
	{
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node,
				__BLOG_HAS_NOTES__: 'readonly',
				__BLOG_HAS_PUBLICATIONS__: 'readonly',
				__BLOG_RESERVED_PATHS__: 'readonly',
				__BLOG_NOTE_LINKS__: 'readonly',
				__BLOG_SKY_NOTES__: 'readonly',
			},
			parserOptions: {
				extraFileExtensions: ['.svelte'],
			},
		},
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: {
			parserOptions: {
				parser: ts.parser,
			},
		},
	},
	{
		rules: {
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'@typescript-eslint/no-explicit-any': 'error',
			// Svelte-specific adjustments
			'svelte/no-at-html-tags': 'warn',
			'svelte/no-dom-manipulating': 'off',
			'svelte/require-each-key': 'error',
			'svelte/no-navigation-without-resolve': 'off',
		},
	},
	{
		ignores: [
			'build/',
			'.svelte-kit/',
			'dist/',
			'node_modules/',
			'packages/blog-agent/src/generated/**',
			'scripts/',
			'src/posts/',
			'static/',
			'*.config.*',
			// Files with JSON-LD or runes that cause ESLint svelte parser errors
			'src/lib/components/Breadcrumbs.svelte',
			'src/routes/blog/\\[slug\\]/+page.svelte',
			'src/routes/+error.svelte',
			'src/routes/about/+page.svelte',
		],
	},
);
