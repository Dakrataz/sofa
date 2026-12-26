<script lang="ts"></script>

{#snippet curtain(side: 'left' | 'right')}
  <div class="rod {side}"></div>
  <svg class="curtain {side}" viewBox="-20 92 216 652" preserveAspectRatio="none">
    <path d="M-20 92 H196 C190 300 178 470 150 520 C176 560 186 640 190 744 H-20 Z" fill="#C2263F" />
    <path d="M18 96 C24 300 8 520 20 740 H36 C26 520 42 300 34 96 Z" fill="#9E1B33" />
    <path d="M62 96 C68 300 52 520 64 740 H80 C70 520 86 300 78 96 Z" fill="#DA4660" />
    <path d="M104 96 C110 300 94 520 106 740 H122 C112 520 128 300 120 96 Z" fill="#9E1B33" />
    <path d="M146 96 C152 300 136 520 148 740 H164 C154 520 170 300 162 96 Z" fill="#DA4660" />
    <path d="M-20 506 C50 536 110 534 156 512 L158 530 C110 556 50 556 -20 528 Z" fill="#F2B01E" />
  </svg>
{/snippet}

<div class="stripes"></div>
<div class="rail"></div>
<svg class="floor">
  <pattern id="carpet" width="58" height="74" patternUnits="userSpaceOnUse"><path d="M14 37 l14 -12 l14 12 l-14 12 Z" fill="#7A3A6D" /></pattern>
  <rect width="100%" height="74" fill="url(#carpet)" />
</svg>
{@render curtain('left')}
{@render curtain('right')}
<svg class="machine" viewBox="-8 18 172 260">
  <path d="M10 176 V262 M146 176 V262" stroke="#D99A00" stroke-width="8" />
  <circle cx="40" cy="254" r="24" fill="#371230" />
  <circle cx="40" cy="254" r="9" fill="#FFD23F" />
  <circle cx="118" cy="254" r="24" fill="#371230" />
  <circle cx="118" cy="254" r="9" fill="#FFD23F" />
  <rect x="0" y="170" width="156" height="56" rx="8" fill="#D42F4B" />
  <rect x="0" y="182" width="156" height="8" fill="#FFD23F" />
  <rect x="10" y="46" width="136" height="126" fill="#E9E2FA" />
  <path d="M10 172 V128 a14 14 0 0 1 22 -12 a16 16 0 0 1 28 -6 a16 16 0 0 1 30 2 a16 16 0 0 1 28 4 a14 14 0 0 1 28 12 V172 Z" fill="#FFF1C2" />
  <path d="M66 46 H90 L86 78 H70 Z" fill="#8A7A86" />
  <path d="M-8 18 H164 L156 50 H0 Z" fill="#FFFFFF" />
  <path d="M-8 18 H21 L25 50 H0 Z M50 18 H79 L78 50 H52 Z M107 18 H136 L130 50 H104 Z" fill="#D42F4B" />
</svg>
<svg class="rope" viewBox="-6 -18 156 200">
  <path d="M18 0 V168 M126 0 V168" stroke="#D99A00" stroke-width="9" />
  <path d="M0 170 H36 M108 170 H144" stroke="#D99A00" stroke-width="12" stroke-linecap="round" />
  <circle cx="18" cy="-4" r="12" fill="#FFD23F" />
  <circle cx="126" cy="-4" r="12" fill="#FFD23F" />
  <path d="M18 22 C40 84 104 84 126 22" stroke="#7A1230" stroke-width="13" fill="none" />
</svg>

<style>
  .floor {
    position: absolute;
    inset: auto 0 0;
    height: 74px;
    background: #5a2350;
    width: 100%;
  }
  .stripes {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(90deg, #ae97e3 0 80px, #a28adb 80px 160px);
  }
  .rail {
    position: absolute;
    inset: auto 0 74px;
    height: 80px;
    border-top: 8px solid #f2b01e;
    background: #8468c4;
  }
  .rod {
    position: absolute;
    top: calc(var(--top) + 2px);
    width: 226px;
    height: 12px;
    background: linear-gradient(90deg, #d99a00 212px, transparent 0);
  }
  .rod::after {
    content: '';
    position: absolute;
    left: 202px;
    top: -6px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #ffd23f;
  }
  .rod.left {
    left: 0;
  }
  .curtain {
    position: absolute;
    top: calc(var(--top) + 14px);
    width: 216px;
    height: calc(100% - var(--top) - 70px);
  }
  .curtain.left {
    left: -20px;
  }
  .right {
    transform: scaleX(-1);
  }
  .rod.right {
    right: 0;
  }
  .curtain.right {
    right: -20px;
  }
  .machine {
    position: absolute;
    right: 8px;
    bottom: 52px;
    width: 172px;
    height: 260px;
  }
  .rope {
    position: absolute;
    left: 28px;
    bottom: 58px;
    width: 156px;
    height: 200px;
  }
</style>
