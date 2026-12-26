<script lang="ts">
  import { words } from './words.svelte.ts'

  const t = $derived(words.texts.settings)
  let result = $state<'saved' | 'failed' | null>(null)

  async function save(): Promise<void> {
    result = null
    result = (await window.sofa.saveReport().catch(() => false)) ? 'saved' : 'failed'
  }
</script>

<button type="button" class="link" aria-describedby="report-hint" onclick={save}>{t.report}</button>
<span id="report-hint" class="hint" role="status">
  {result === 'saved' ? t.reportSaved : result === 'failed' ? t.reportFailed : t.reportHint}
</span>

<style>
  button {
    padding: 0;
    font-weight: 800;
  }
  .hint {
    font-weight: 700;
    color: var(--soft);
  }
</style>
