<script lang="ts">
	import type { PublicPulseSnapshotAny } from '$lib/pulse/snapshot';
	import PulseNoteCard from './PulseNoteCard.svelte';
	import PulseBirdCard from './PulseBirdCard.svelte';

	let { snapshot }: { snapshot: PublicPulseSnapshotAny } = $props();
	const notes = __BLOG_NOTE_LINKS__;
</script>

{#if notes.length}
	<ol class="space-y-4 mb-6" data-testid="projected-pulse">
		{#each notes as note (note.path)}
			<li>
				<time datetime={note.date} class="text-sm text-surface-500">{note.date}</time>
				<h3 class="text-xl font-semibold"><a href={note.path} class="hover:underline">{note.title}</a></h3>
				{#if note.summary !== note.title}<p>{note.summary}</p>{/if}
			</li>
		{/each}
	</ol>
	{#if __BLOG_HAS_NOTES__}<a class="text-primary-500 hover:underline" href="/notes">All notes</a>{/if}
{/if}

{#if !snapshot.items.length && !notes.length}
	<p class="text-surface-600-400">No public events yet.</p>
{:else if snapshot.items.length}
	<ol class="space-y-4">
		{#each snapshot.items as item (item.id)}
			<li>
				{#if item.kind === 'note'}
					<PulseNoteCard {item} />
				{:else if item.kind === 'bird_sighting'}
					<PulseBirdCard {item} />
				{/if}
			</li>
		{/each}
	</ol>
{/if}

{#if snapshot.items.length || !notes.length}
	<footer class="mt-6 text-xs text-surface-600-400 space-y-1">
		<p>
			Schema {snapshot.manifest.schemaVersion} · policy {snapshot.manifest.policyVersion} ·
			{snapshot.manifest.itemCount} items
		</p>
		<p>Generated {snapshot.manifest.generatedAt}</p>
	</footer>
{/if}
