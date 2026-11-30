// Illustrated icon set for Sand Jam (Stage D). 128x128 SVG sources rendered
// by gen-sprites.mjs. Style: 2-3 tones + a highlight + a ~7px dark same-hue
// outline, readable at 64 design px. Icons that sit on coloured buttons are
// authored white (with subtle shading); everything else is full colour.
const W = '#FFFFFF';
const GOLD = '#F5B92E', GOLD_D = '#C98A0F', GOLD_L = '#FFE08A';
const RED = '#E53935', RED_D = '#8C1F1B';
const GREEN = '#43A047', GREEN_D = '#20501F';
const BLUE = '#1E88E5', BLUE_D = '#0F4472';
const WOOD = '#A3743F', WOOD_D = '#5F4020';
const BROWN = '#4A3320';
const STEEL = '#DDE4EA', STEEL_D = '#7C8A96', STEEL_XD = '#54606B';
const OFFW = '#F2F4F6', GREYEDGE = '#B9C0C6';

const open = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">';

export const ICONS = {
    // ---- full colour ----
    icon_coin: `${open}
        <circle cx="64" cy="68" r="54" fill="${GOLD_D}"/>
        <circle cx="64" cy="62" r="54" fill="${GOLD}" stroke="#8A5B08" stroke-width="7"/>
        <circle cx="64" cy="62" r="38" fill="${GOLD_L}" stroke="${GOLD_D}" stroke-width="5"/>
        <path d="M30 40 A44 44 0 0 1 76 21" stroke="#FFF3C4" stroke-width="9" fill="none" stroke-linecap="round" opacity="0.9"/>
        <g fill="${GOLD}">
          <circle cx="52" cy="54" r="6"/><circle cx="66" cy="50" r="5"/><circle cx="76" cy="62" r="6"/>
          <circle cx="58" cy="68" r="5"/><circle cx="70" cy="74" r="5.5"/><circle cx="50" cy="76" r="4"/>
        </g>
        <g fill="${GOLD_D}" opacity="0.6">
          <circle cx="55" cy="57" r="2.6"/><circle cx="73" cy="65" r="2.6"/><circle cx="60" cy="71" r="2.2"/>
        </g></svg>`,
    icon_heart: `${open}
        <path fill="${RED_D}" d="M64 120 C28 90 10 66 10 44 C10 22 28 8 48 8 C58 8 64 16 64 22 C64 16 70 8 80 8 C100 8 118 22 118 44 C118 66 100 90 64 120 Z"/>
        <path fill="${RED}" d="M64 112 C34 86 20 64 20 44 C20 28 32 17 47 17 C58 17 64 26 64 32 C64 26 70 17 81 17 C96 17 108 28 108 44 C108 64 94 86 64 112 Z"/>
        <ellipse cx="43" cy="34" rx="15" ry="9" fill="#FFFFFF" opacity="0.45" transform="rotate(-24 43 34)"/></svg>`,
    icon_heart_off: `${open}
        <path fill="#33261A" opacity="0.85" d="M64 120 C28 90 10 66 10 44 C10 22 28 8 48 8 C58 8 64 16 64 22 C64 16 70 8 80 8 C100 8 118 22 118 44 C118 66 100 90 64 120 Z"/>
        <path fill="#1F150E" d="M64 110 C36 86 22 65 22 45 C22 29 34 19 48 19 C58 19 64 27 64 33 C64 27 70 19 80 19 C94 19 106 29 106 45 C106 65 92 86 64 110 Z"/></svg>`,
    icon_gift: `${open}
        <rect x="22" y="56" width="84" height="58" rx="10" fill="${RED}" stroke="${RED_D}" stroke-width="7"/>
        <rect x="17" y="42" width="94" height="26" rx="10" fill="${RED}" stroke="${RED_D}" stroke-width="7"/>
        <rect x="58" y="42" width="14" height="72" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="4"/>
        <path d="M64 42 C52 42 42 34 42 24 C42 15 49 10 55 10 C63 10 64 20 64 30 C64 20 65 10 73 10 C79 10 86 15 86 24 C86 34 76 42 64 42 Z"
              fill="${GOLD_L}" stroke="${GOLD_D}" stroke-width="5" stroke-linejoin="round"/>
        <ellipse cx="40" cy="52" rx="16" ry="7" fill="#FFFFFF" opacity="0.3" transform="rotate(-14 40 52)"/></svg>`,
    icon_star: `${open}
        <rect x="20" y="26" width="88" height="84" rx="14" fill="#FFF7E6" stroke="${BROWN}" stroke-width="7"/>
        <rect x="20" y="26" width="88" height="24" rx="12" fill="${RED}" stroke="${RED_D}" stroke-width="6"/>
        <rect x="38" y="14" width="10" height="24" rx="5" fill="${STEEL_XD}"/>
        <rect x="80" y="14" width="10" height="24" rx="5" fill="${STEEL_XD}"/>
        <path fill="${GOLD_D}" d="M64 52 L72 72 L94 73 L77 87 L83 108 L64 96 L45 108 L51 87 L34 73 L56 72 Z"/>
        <path fill="${GOLD}" d="M64 57 L70 73 L88 74 L74 85 L79 102 L64 92 L49 102 L54 85 L40 74 L58 73 Z"/>
        <circle cx="60" cy="72" r="5" fill="${GOLD_L}"/></svg>`,
    icon_gallery: `${open}
        <rect x="14" y="24" width="100" height="82" rx="12" fill="${WOOD}" stroke="${WOOD_D}" stroke-width="8"/>
        <rect x="28" y="38" width="72" height="54" rx="6" fill="#F4F1EA"/>
        <rect x="28" y="38" width="36" height="27" fill="#E53935"/>
        <rect x="64" y="38" width="36" height="27" fill="#1E88E5"/>
        <rect x="28" y="65" width="36" height="27" fill="#FDD835"/>
        <rect x="64" y="65" width="36" height="27" fill="#43A047"/>
        <rect x="28" y="38" width="72" height="54" rx="6" fill="none" stroke="${WOOD_D}" stroke-width="5"/>
        <path d="M20 30 L108 30" stroke="#D9B380" stroke-width="4" opacity="0.8"/></svg>`,
    icon_levels: `${open}
        <rect x="58" y="30" width="12" height="88" rx="6" fill="${WOOD}" stroke="${WOOD_D}" stroke-width="5"/>
        <path d="M64 34 L114 34 L122 48 L114 62 L64 62 Z" fill="${RED}" stroke="${RED_D}" stroke-width="6" stroke-linejoin="round"/>
        <path d="M64 68 L14 68 L6 82 L14 96 L64 96 Z" fill="${BLUE}" stroke="${BLUE_D}" stroke-width="6" stroke-linejoin="round"/>
        <circle cx="64" cy="30" r="10" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="5"/>
        <rect x="42" y="112" width="44" height="10" rx="5" fill="${WOOD_D}"/></svg>`,
    icon_lock: `${open}
        <rect x="30" y="56" width="68" height="54" rx="14" fill="${GOLD}" stroke="#8A5B08" stroke-width="7"/>
        <path d="M42 56 L42 42 a22 22 0 0 1 44 0 L86 42 L86 56 L74 56 L74 42 a10 10 0 0 0 -20 0 L54 42 L54 56 Z"
              fill="${STEEL}" stroke="${STEEL_D}" stroke-width="5" stroke-linejoin="round"/>
        <circle cx="64" cy="78" r="10" fill="#8A5B08"/>
        <rect x="60" y="78" width="8" height="16" rx="4" fill="#8A5B08"/>
        <ellipse cx="48" cy="66" rx="14" ry="7" fill="#FFFFFF" opacity="0.35" transform="rotate(-18 48 66)"/></svg>`,
    icon_check: `${open}
        <circle cx="64" cy="68" r="52" fill="${GREEN_D}"/>
        <circle cx="64" cy="62" r="52" fill="${GREEN}" stroke="${GREEN_D}" stroke-width="7"/>
        <ellipse cx="46" cy="38" rx="24" ry="14" fill="#FFFFFF" opacity="0.35" transform="rotate(-16 46 38)"/>
        <path stroke="${W}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round" fill="none"
          d="M34 62 L56 84 L96 42"/></svg>`,

    // ---- white (sit on coloured buttons) ----
    icon_gear: `${open}
        <g fill="${STEEL}" stroke="${STEEL_D}" stroke-width="5" stroke-linejoin="round">
          <path d="M64 22 a42 42 0 1 0 0.001 0 Z M64 46 a18 18 0 1 1 -0.001 0 Z" fill-rule="evenodd"/>
          ${[0, 45, 90, 135, 180, 225, 270, 315].map(a =>
            `<rect x="57" y="8" width="14" height="24" rx="7" transform="rotate(${a} 64 64)"/>`).join('')}
        </g>
        <circle cx="64" cy="64" r="15" fill="${STEEL_XD}"/>
        <ellipse cx="48" cy="42" rx="18" ry="10" fill="#FFFFFF" opacity="0.5" transform="rotate(-20 48 42)"/></svg>`,
    icon_pause: `${open}
        <rect x="36" y="26" width="22" height="76" rx="11" fill="${W}" stroke="${GREYEDGE}" stroke-width="4"/>
        <rect x="70" y="26" width="22" height="76" rx="11" fill="${W}" stroke="${GREYEDGE}" stroke-width="4"/>
        <rect x="40" y="30" width="8" height="40" rx="4" fill="${OFFW}"/></svg>`,
    icon_home: `${open}
        <path fill="${W}" stroke="${GREYEDGE}" stroke-width="5" stroke-linejoin="round"
          d="M64 16 L116 60 L104 60 L104 106 Q104 112 98 112 L78 112 L78 88 L50 88 L50 112 L30 112 Q24 112 24 106 L24 60 L12 60 Z"/>
        <rect x="20" y="56" width="88" height="8" rx="4" fill="${OFFW}"/></svg>`,
    icon_close: `${open}
        <path stroke="${W}" stroke-width="19" stroke-linecap="round" fill="none"
          d="M36 36 L92 92 M92 36 L36 92"/></svg>`,
    icon_chev_left: `${open}
        <path stroke="${W}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" fill="none"
          d="M78 30 L40 64 L78 98"/></svg>`,
    icon_chev_right: `${open}
        <path stroke="${W}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" fill="none"
          d="M50 30 L88 64 L50 98"/></svg>`,
    icon_sound_on: `${open}
        <path fill="${W}" stroke="${GREYEDGE}" stroke-width="4" stroke-linejoin="round"
          d="M16 50 L38 50 L64 28 L64 100 L38 78 L16 78 Z"/>
        <path stroke="${W}" stroke-width="10" stroke-linecap="round" fill="none"
          d="M76 44 a28 28 0 0 1 0 40 M88 32 a46 46 0 0 1 0 64"/></svg>`,
    icon_sound_off: `${open}
        <path fill="${W}" stroke="${GREYEDGE}" stroke-width="4" stroke-linejoin="round"
          d="M16 50 L38 50 L64 28 L64 100 L38 78 L16 78 Z"/>
        <path stroke="${W}" stroke-width="11" stroke-linecap="round" fill="none"
          d="M82 52 L108 78 M108 52 L82 78"/></svg>`,
    icon_retry: `${open}
        <path stroke="${W}" stroke-width="14" stroke-linecap="round" fill="none"
          d="M100 64 a36 36 0 1 1 -10 -26"/>
        <path fill="${W}" d="M102 18 L102 44 L78 34 Z"/></svg>`,

    // ---- boosters (full colour) ----
    boost_spot: `${open}
        <rect x="16" y="16" width="96" height="96" rx="18" fill="${BLUE}" stroke="${BLUE_D}" stroke-width="8"/>
        <rect x="26" y="26" width="76" height="76" rx="12" fill="none" stroke="#FFFFFF" stroke-width="6" opacity="0.85"/>
        <path d="M42 88 L42 46 L68 46 a16 16 0 0 1 0 32 L42 78" fill="none" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        <path stroke="#FDD835" stroke-width="11" stroke-linecap="round" fill="none" d="M90 74 L90 100 M77 87 L103 87"/></svg>`,
    boost_shuffle: `${open}
        <g stroke="${GOLD_D}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round" fill="none">
          <path d="M20 44 C50 44 62 84 92 84"/>
          <path d="M20 84 C50 84 62 44 92 44"/>
        </g>
        <g stroke="${GOLD}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" fill="none">
          <path d="M20 44 C50 44 62 84 92 84"/>
          <path d="M20 84 C50 84 62 44 92 44"/>
        </g>
        <path fill="${GOLD}" stroke="${GOLD_D}" stroke-width="5" stroke-linejoin="round" d="M90 30 L116 44 L90 58 Z"/>
        <path fill="${GOLD}" stroke="${GOLD_D}" stroke-width="5" stroke-linejoin="round" d="M90 70 L116 84 L90 98 Z"/></svg>`,
    boost_lift: `${open}
        <path d="M64 14 C40 14 20 34 20 58 C20 82 42 100 64 100 C86 100 108 82 108 58 C108 34 88 14 64 14 Z" fill="${RED_D}"/>
        <path d="M64 10 C41 10 22 30 22 55 C22 80 43 96 64 96 C85 96 106 80 106 55 C106 30 87 10 64 10 Z" fill="${RED}"/>
        <ellipse cx="47" cy="36" rx="14" ry="9" fill="#FFFFFF" opacity="0.45" transform="rotate(-28 47 36)"/>
        <path d="M55 94 L64 106 L73 94 Z" fill="${RED_D}"/>
        <path d="M64 106 C72 112 56 116 64 122 C66 124 68 125 70 125" stroke="${BROWN}" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`,
    boost_swap: `${open}
        <path fill="none" stroke="${RED_D}" stroke-width="19" stroke-linecap="round"
          d="M30 52 a34 34 0 0 1 58 -22"/>
        <path fill="none" stroke="${RED}" stroke-width="13" stroke-linecap="round"
          d="M30 52 a34 34 0 0 1 58 -22"/>
        <path fill="${RED}" stroke="${RED_D}" stroke-width="5" stroke-linejoin="round" d="M96 12 L100 40 L74 30 Z"/>
        <path fill="none" stroke="${BLUE_D}" stroke-width="19" stroke-linecap="round"
          d="M98 76 a34 34 0 0 1 -58 22"/>
        <path fill="none" stroke="${BLUE}" stroke-width="13" stroke-linecap="round"
          d="M98 76 a34 34 0 0 1 -58 22"/>
        <path fill="${BLUE}" stroke="${BLUE_D}" stroke-width="5" stroke-linejoin="round" d="M32 116 L28 88 L54 98 Z"/></svg>`,
};

export const ICON_NAMES = Object.keys(ICONS);
