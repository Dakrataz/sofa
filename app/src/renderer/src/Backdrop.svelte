<script lang="ts">
  let { dark }: { dark: boolean } = $props()
</script>

<div class="floor" aria-hidden="true"></div>
<svg class="lamp" aria-hidden="true" viewBox="0 0 300 560">
  <circle cx="150" cy="130" r="150" fill="#FFA873" /><circle cx="150" cy="130" r="98" fill="#FFC48F" />
  <path d="M144 170 H156 V530 H144 Z" fill="#4A1E3D" /><path d="M98 530 C98 516 202 516 202 530 V540 H98 Z" fill="#4A1E3D" />
  <path d="M104 56 H196 L226 172 H74 Z" fill="#FFD23F" /><path d="M160 56 H196 L226 172 H176 Z" fill="#F2B01E" />
</svg>
<svg class="plant" aria-hidden="true" viewBox="0 0 260 460">
  <path d="M124 350 C96 260 30 240 6 170 C70 180 122 232 130 330 Z" fill="#1E6B4F" /><path d="M128 350 C110 220 90 130 128 40 C176 130 160 240 138 350 Z" fill="#28875F" /><path d="M128 40 C176 130 160 240 138 350 L130 350 C140 230 146 130 128 40 Z" fill="#1E6B4F" />
  <path d="M134 350 C150 270 190 216 250 200 C238 280 190 326 142 356 Z" fill="#28875F" /><path d="M250 200 C238 280 190 326 142 356 C170 310 206 250 250 200 Z" fill="#1E6B4F" />
  <path d="M82 336 H184 L170 446 H96 Z" fill="#4A1E3D" /><path d="M146 336 H184 L170 446 H140 Z" fill="#371230" /><path d="M74 322 H192 V346 H74 Z" fill="#5F2B50" />
</svg>
<div class={['night', { dark }]} aria-hidden="true"></div>

<style>
  .floor {
    position: absolute;
    inset: auto 0 0;
    height: 74px;
    background: #d85e28;
  }
  .lamp {
    position: absolute;
    right: -14px;
    bottom: 30px;
    width: 316px;
    height: 590px;
    overflow: visible;
  }
  .plant {
    position: absolute;
    left: -6px;
    bottom: 32px;
    width: 266px;
    height: 470px;
  }
  .night {
    position: absolute;
    inset: 0;
    background: var(--night);
    opacity: 0;
    transition: opacity 0.9s;
    pointer-events: none;
  }
  .night.dark {
    opacity: 0.72;
  }
</style>
