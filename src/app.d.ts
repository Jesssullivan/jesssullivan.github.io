// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	const __BLOG_DEPLOY_TIER__: 'production' | 'shadow';
	const __BLOG_SOURCE_SHA__: string;
	/** True when note discovery is on and the verified projection has notes. */
	const __BLOG_HAS_NOTES__: boolean;
	const __BLOG_HAS_PUBLICATIONS__: boolean;
	const __BLOG_RESERVED_PATHS__: readonly string[];
	const __BLOG_NOTE_LINKS__: ReadonlyArray<{ path: string; title: string; date: string; summary: string }>;
	const __BLOG_SKY_NOTES__: ReadonlyArray<import('./lib/types').Post>;
	const __BLOG_HOME_STAGE__: boolean;

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
