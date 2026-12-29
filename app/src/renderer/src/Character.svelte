<script lang="ts">
  import type { Pose } from '../../shared/types.ts'
  import Emoji from './Emoji.svelte'
  import { looks } from './looks.ts'
  import Worn from './Worn.svelte'

  interface Props {
    look: number
    width: number
    height: number
    wears?: number
    pose?: Pose
    /** in seconds. Friends who do the same don't do it at the same moment */
    late?: number
    /** the light on the hair, for the big ones on the sofa */
    shine?: boolean
  }
  let { look, width, height, wears = 0, pose = 'sit', late = 0, shine = false }: Props = $props()
  const l = $derived(looks[look] ?? looks[0])

  const KERNEL = 'M0 6 a5 5 0 0 1 5 -7 a5 5 0 0 1 8 0 a5 5 0 0 1 4 8 a5 5 0 0 1 -7 4 a5 5 0 0 1 -10 -5 Z'
  const hearts = [[104, 2, 0.72], [-18, 6, 0.56], [120, -28, 0.5], [-32, -22, 0.4]]
  const tears = [[-8, 40, 1], [114, 40, 1], [-28, 52, 0.8], [136, 52, 0.8]]
  const flying = [[128, -2, 0], [150, -20, 30], [168, 4, -20], [112, -28, 15], [142, 14, 60]]
  const zeds = [[112, 22, 11], [128, 0, 15], [149, -26, 19]]
</script>

{#snippet body()}
  <path d="M10 130 C10 104 34 96 60 96 C86 96 110 104 110 130 Z" fill={l.shirt} />
{/snippet}

{#snippet head()}
  <path
    d="M48 80 H72 V104 H48 Z M14 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0 M90 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0"
    fill={l.skin}
  />
  <path d={l.hair} fill={l.hairColor} />
  {#if l.cap}
    <path d="M22 54 C20 22 42 7 60 7 C78 7 100 22 98 54 C80 47 40 47 22 54 Z" fill={l.cap} />
  {/if}
  {#if shine}
    <path d="M82 22 C92 32 96 44 95 58" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".3" />
  {/if}
  <Worn {look} {wears} />
{/snippet}

<!-- on the right, up in the air -->
{#snippet arm(waving = false)}
  <g class={{ waving }} stroke={l.skin} stroke-linecap="round" fill="none">
    <path d="M122 86 L126 52" stroke-width="15" />
    <path d="M121 38 L117 23 M127 36 V19 M133 38 L138 24 M121 48 L109 41" stroke-width="7" />
    <circle cx="127" cy="44" r="11.5" fill={l.skin} stroke="none" />
  </g>
  <path d="M98 134 C112 122 120 108 122 90" stroke={l.shirt} stroke-width="23" stroke-linecap="round" fill="none" />
{/snippet}

{#snippet bucket()}
  <g transform="translate(134 37) scale(1.2)"><Emoji kind={5} /></g>
{/snippet}

{#snippet emoji(kind: number, x: number, y: number)}
  <g transform="translate({x} {y}) scale(.95)"><Emoji {kind} /></g>
{/snippet}

<svg aria-hidden="true" viewBox="0 -18 120 148" {width} {height} data-pose={pose} style:--late="{-late}s">
  {#if pose === 'wave'}
    <g class="hop">{@render arm(true)}{@render body()}{@render head()}</g>
  {:else if pose === 'eat'}
    <g class="reach">
      <path d="M126 116 V74" stroke={l.skin} stroke-width="15" stroke-linecap="round" />
      <path d="M126 118 V96" stroke={l.shirt} stroke-width="22" stroke-linecap="round" />
      <circle cx="126" cy="64" r="11" fill={l.skin} />
      <g transform="translate(117 44)"><path class="bite" d={KERNEL} fill="#FFF1C2" /></g>
    </g>
    {@render bucket()}{@render body()}
    <g class="chew">{@render head()}</g>
  {:else if pose === 'sleep'}
    {@render body()}
    <g class="doze">{@render head()}</g>
    {#each zeds as [x, y, s = 0], i (i)}
      <g transform="translate({x} {y})">
        <path class="zed" style:--n={i} d="M0 0 H{s} L0 {s} H{s}" stroke-width={s / 3.6} stroke-linecap="round" stroke-linejoin="round" fill="none" />
      </g>
    {/each}
  {:else if pose === 'poke'}
    <path d="M-2 92 L-16 85 M-5 110 L-21 110 M122 92 L136 85 M125 110 L141 110" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" />
    <g class="wobble">{@render body()}{@render head()}</g>
  {:else if pose === 'heart'}
    {@render body()}
    <g class="sway">{@render head()}</g>
    {#each hearts as [x, y, s], i (i)}
      <g transform="translate({x} {y}) scale({s})"><g class="rise" style:--n={i}><Emoji kind={1} /></g></g>
    {/each}
  {:else if pose === 'laugh'}
    <g class="shake">{@render body()}{@render head()}</g>
    {@render emoji(2, 108, -14)}
  {:else if pose === 'wow'}
    <path d="M-12 2 L-26 -10 M-18 28 L-36 24 M132 -12 L144 -26" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" />
    <g class="leap">
      {@render arm()}<g transform="translate(120 0) scale(-1 1)">{@render arm()}</g>{@render body()}{@render head()}
    </g>
    {@render emoji(3, 138, -20)}
  {:else if pose === 'cry'}
    {#each tears as [x, y, s], i (i)}
      <g transform="translate({x} {y}) scale({s})">
        <path class="tear" style:--n={i} d="M7 0 C12 8 14 11 14 15 a7 7 0 0 1 -14 0 C0 11 2 8 7 0 Z" fill="#3F7BFF" />
      </g>
    {/each}
    {@render body()}
    <g class="sob">{@render head()}</g>
    {@render emoji(4, 112, -20)}
  {:else if pose === 'corn'}
    {#each flying as [x, y, turn], i (i)}
      <g transform="translate({x} {y}) rotate({turn})"><path class="toss" style:--n={i} d={KERNEL} fill="#FFF1C2" /></g>
    {/each}
    {@render arm()}{@render bucket()}{@render body()}
    <g class="cheer">{@render head()}</g>
  {:else}
    {@render body()}{@render head()}
  {/if}
</svg>

<style>
  svg {
    display: block;
    max-width: 100%;
    overflow: visible;
  }
  .hop {
    animation: hop 2.4s ease-in-out infinite;
  }
  .waving {
    transform-origin: 122px 92px;
    animation: wave 0.6s ease-in-out infinite;
  }
  /* Without movement the hand rests in the popcorn, and a sleeping head still hangs to the side */
  .reach {
    transform: rotate(36deg);
    transform-origin: 126px 114px;
    animation: eat 3.2s ease-in-out var(--late) infinite;
  }
  .bite {
    animation: bite 3.2s ease-in-out var(--late) infinite;
  }
  .chew {
    animation: chew 3.2s ease-in-out var(--late) infinite;
  }
  .doze {
    transform: rotate(15deg);
    transform-origin: 60px 104px;
    animation: doze 3.6s ease-in-out var(--late) infinite;
  }
  .zed {
    stroke: var(--plum);
    transition: stroke 0.9s;
    transform-box: fill-box;
    transform-origin: center;
    animation: zed 3.6s ease-in-out calc(var(--n) * -1.2s) infinite;
  }
  :global(.room.dark) .zed {
    stroke: #fff;
  }
  .sway {
    transform-origin: 60px 104px;
    animation: sway 1.2s ease-in-out infinite;
  }
  .rise {
    transform-origin: 24px 24px;
    animation: rise 2s ease-out calc(var(--n) * -0.55s) infinite;
  }
  .shake,
  .cheer {
    transform-origin: 60px 130px;
    animation: shake 0.28s ease-in-out infinite;
  }
  .cheer {
    animation-duration: 0.7s;
  }
  /* Without movement they still lean to the side */
  .wobble {
    transform: rotate(8deg);
    transform-origin: 60px 130px;
    animation: wobble 1.3s ease-in-out infinite;
  }
  .leap {
    animation: leap 1.6s ease-in-out infinite;
  }
  .sob {
    transform: translateY(7px);
    transform-origin: 60px 104px;
    animation: sob 0.7s ease-in-out infinite;
  }
  .tear {
    animation: toss 1.1s linear calc(var(--n) * -0.27s) infinite;
  }
  .toss {
    animation: toss 1.5s ease-in-out calc(var(--n) * -0.3s) infinite;
  }
  @keyframes hop {
    0%, 40%, 100% { transform: translateY(0); }
    20% { transform: translateY(-16px); }
  }
  @keyframes wave {
    0%, 100% { transform: rotate(-16deg); }
    50% { transform: rotate(20deg); }
  }
  @keyframes eat {
    0%, 18%, 84%, 100% { transform: rotate(36deg); }
    42%, 58% { transform: rotate(-38deg); }
  }
  @keyframes bite {
    0%, 16%, 52%, 100% { opacity: 0; }
    20%, 48% { opacity: 1; }
  }
  @keyframes chew {
    0%, 46%, 65%, 83%, 100% { transform: translateY(0); }
    56%, 74% { transform: translateY(2.5px); }
  }
  @keyframes doze {
    0%, 100% { transform: rotate(15deg); }
    50% { transform: rotate(19deg) translateY(2px); }
  }
  @keyframes zed {
    0% { transform: translate(-4px, 7px) scale(0.5); opacity: 0; }
    30%, 70% { opacity: 1; }
    100% { transform: translate(5px, -9px) scale(1.1); opacity: 0; }
  }
  @keyframes sway {
    0%, 100% { transform: rotate(-7deg); }
    50% { transform: rotate(7deg); }
  }
  @keyframes rise {
    0% { transform: translateY(26px) scale(0.4); opacity: 0; }
    30%, 75% { opacity: 1; }
    100% { transform: translateY(-22px); opacity: 0; }
  }
  @keyframes shake {
    0%, 100% { transform: rotate(-3deg); }
    50% { transform: translateY(-6px) rotate(3deg); }
  }
  @keyframes wobble {
    0%, 100% { transform: rotate(0); }
    14% { transform: rotate(13deg); }
    34% { transform: rotate(-10deg); }
    54% { transform: rotate(7deg); }
    74% { transform: rotate(-4deg); }
  }
  @keyframes leap {
    0%, 60%, 100% { transform: translateY(-4px); }
    22% { transform: translateY(-34px); }
  }
  @keyframes sob {
    0%, 100% { transform: translateY(7px) rotate(-3deg); }
    50% { transform: translateY(11px) rotate(3deg); }
  }
  @keyframes toss {
    0%, 100% { transform: translateY(34px); opacity: 0; }
    15%, 80% { opacity: 1; }
    50% { transform: translateY(-10px); }
  }
</style>
