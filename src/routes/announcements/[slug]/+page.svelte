<script lang="ts">
	import type { PageData } from './$types';
	import NoteArticle from '$lib/components/NoteArticle.svelte';
	let { data }: { data: PageData } = $props();
</script>

{#key data.note.path}
	<NoteArticle note={data.note} projectionHtml={data.projectionHtml} newer={data.newer} older={data.older} />
{/key}
