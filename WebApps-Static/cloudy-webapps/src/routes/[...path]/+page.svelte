<script lang="ts">
  import { SuperAppShell, Tiles } from '@cloudy/ui';
  let { data } = $props();
  const v = $derived(data.view);
</script>

<svelte:head><title>{v.title}</title></svelte:head>

<SuperAppShell shell={data.shell} section={v.section} sectionLabel={v.sectionLabel} backHref={v.backHref}
  tabs={v.tabs} tabSelected={v.tabSelected} subtabs={v.subtabs} subSelected={v.subSelected} tabHrefs={v.tabHrefs}>
  <div class="body" data-testid="page-body"><Tiles groups={v.body.groups ?? []} /></div>
</SuperAppShell>

<style>
  .body { min-height: 100%; }
  :global(.tile-page) :global(.group-title:empty) { display: none; }
</style>
