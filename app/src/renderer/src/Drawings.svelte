<!-- Shapes from the design, used elsewhere with <use href="#scene"> and <use href="#crane"> -->
<svg width="0" height="0" aria-hidden="true">
  <defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27408F" /><stop offset="1" stop-color="#F58CA0" /></linearGradient>
  <linearGradient id="beam"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".6" /><stop offset="1" stop-color="#FFE9A8" stop-opacity="0" /></linearGradient>
  <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9718F" /><stop offset="1" stop-color="#232A6B" /></linearGradient>
  </defs>
  <symbol id="scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
  <rect width="1600" height="1000" fill="url(#sky)" />
  <circle cx="1010" cy="430" r="190" fill="#FFE3C2" />
  <path d="M0 330 C180 280 300 330 430 316 C560 300 640 340 760 338 C600 372 380 372 220 366 C130 364 60 372 0 380 Z" fill="#8B6BB3" opacity=".55" />
  <path d="M1600 210 C1460 190 1350 230 1230 222 C1330 262 1480 262 1600 270 Z" fill="#6B62B0" opacity=".6" />
  <path d="M0 560 C120 500 230 470 340 500 C450 440 560 470 660 540 C760 560 840 590 900 620 L0 640 Z" fill="#7E5FA6" />
  <path d="M1600 480 C1500 450 1420 500 1340 540 C1260 560 1180 590 1120 620 L1600 640 Z" fill="#7E5FA6" />
  <rect y="612" width="1600" height="388" fill="url(#sea)" />
  <path d="M850 640 H1170 M890 672 H1130 M830 706 H1190 M910 742 H1110 M870 782 H1150 M940 826 H1080" stroke="#FFE3C2" stroke-width="10" stroke-linecap="round" fill="none" />
  <path d="M0 640 C140 596 260 606 380 660 C470 700 560 728 640 790 C500 850 200 880 0 870 Z" fill="#37265F" />
  <path d="M0 640 C140 596 260 606 380 660 C300 654 150 660 0 700 Z" fill="#53397F" />
  <path d="M236 640 L256 352 H324 L344 640 Z" fill="#FBEFF2" />
  <path d="M290 352 H324 L344 640 H300 Z" fill="#D9B3CC" />
  <path d="M248 470 H332 L337 540 H243 Z" fill="#E8476A" />
  <path d="M246 352 H334 V336 H246 Z M262 336 V290 H318 V336 Z" fill="#37265F" />
  <rect x="272" y="298" width="36" height="32" fill="#FFD23F" />
  <path d="M254 290 L290 250 L326 290 Z" fill="#E8476A" />
  <path d="M318 298 L1240 150 V372 L318 328 Z" fill="url(#beam)" />
  <path d="M400 690 h96 v-52 l-48 -36 l-48 36 Z M506 742 h84 v-46 l-42 -32 l-42 32 Z" fill="#241743" />
  <path d="M424 650 h20 v22 h-20 Z M456 650 h20 v22 h-20 Z M534 706 h22 v20 h-22 Z" fill="#FFD23F" />
  <path d="M1180 760 C1230 800 1370 800 1420 756 L1400 830 H1206 Z" fill="#241743" />
  <path d="M1296 772 V590 L1396 744 Z" fill="#FBEFF2" /><path d="M1284 772 V622 L1216 746 Z" fill="#E9BFD2" />
  </symbol>
  <symbol id="crane" viewBox="0 0 200 130">
  <path d="M100 78 L20 6 L84 92 Z" fill="#FFFFFF" /><path d="M100 78 L150 0 L118 96 Z" fill="#F7D3DE" /><path d="M70 82 L132 82 L104 122 Z" fill="#FFFFFF" /><path d="M124 86 L176 52 L198 66 L178 64 L128 104 Z" fill="#FFFFFF" /><path d="M76 86 L8 104 L90 108 Z" fill="#E9BFD2" />
  </symbol>
</svg>

<style>
  svg {
    position: absolute;
  }
</style>
