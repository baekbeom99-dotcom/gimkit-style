// Cosmic Arcade vector SVG thumbnails (7 games, 160x120) & crisp 24x24 UI icons.
// Exported API (createIcon, gameIconName, iconNames) stays 100% compatible with existing callers and tests.

let uidSeq = 0;
const nextUid = (prefix) => `${prefix}_${++uidSeq}`;

const polar = (cx, cy, r, deg) => {
  const rad = (deg * Math.PI) / 180;
  return [+(cx + r * Math.cos(rad)).toFixed(2), +(cy + r * Math.sin(rad)).toFixed(2)];
};

function starPath(cx, cy, rOuter, rInner, points = 4) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const deg = -90 + (i * 180) / points;
    pts.push(polar(cx, cy, r, deg).join(','));
  }
  return `M${pts[0]} L${pts.slice(1).join(' L')} Z`;
}

function isoSlab(cx, cy, hw, hd, h, cTop, cLeft, cRight) {
  const top = `${cx},${cy - hd} ${cx + hw},${cy} ${cx},${cy + hd} ${cx - hw},${cy}`;
  const left = `${cx - hw},${cy} ${cx},${cy + hd} ${cx},${cy + hd + h} ${cx - hw},${cy + h}`;
  const right = `${cx + hw},${cy} ${cx},${cy + hd} ${cx},${cy + hd + h} ${cx + hw},${cy + h}`;
  return `
    <polygon points="${left}" fill="${cLeft}" stroke="#070c1c" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="${right}" fill="${cRight}" stroke="#070c1c" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="${top}" fill="${cTop}" stroke="#070c1c" stroke-width="1.6" stroke-linejoin="round"/>
    <polyline points="${cx - hw + 2},${cy} ${cx},${cy - hd + 1.5} ${cx + hw - 2},${cy}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.2" stroke-linecap="round"/>`;
}

function starsLayer(coords) {
  return coords.map(([x, y, r, color = '#ffffff']) => (
    r >= 3
      ? `<path d="${starPath(x, y, r, r * 0.38, 4)}" fill="${color}"/>`
      : `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity="0.9"/>`
  )).join('');
}

const THUMB_BUILDERS = {
  // 1. 점프맵: 코스믹 스카이, 에메랄드 발판, 스프링, 점프 히어로
  jump(id) {
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f2557"/>
          <stop offset="52%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#38bdf8"/>
        </linearGradient>
        <linearGradient id="${id}plat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#4ade80"/>
          <stop offset="100%" stop-color="#16a34a"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      ${starsLayer([[20, 16, 1.5], [136, 18, 4.5, '#facc15'], [72, 14, 1.3], [116, 30, 1.4]])}
      <g opacity="0.22" fill="#e0f2fe">
        <ellipse cx="32" cy="36" rx="18" ry="8"/><ellipse cx="44" cy="34" rx="12" ry="7"/>
        <ellipse cx="128" cy="48" rx="18" ry="7"/><ellipse cx="116" cy="46" rx="11" ry="6"/>
      </g>
      <!-- platforms -->
      <g stroke="#070c1c" stroke-width="2.2">
        <rect x="8" y="76" width="54" height="15" rx="6" fill="#7c4a21"/>
        <rect x="8" y="74" width="54" height="7" rx="4" fill="url(#${id}plat)"/>
        <rect x="96" y="58" width="56" height="15" rx="6" fill="#7c4a21"/>
        <rect x="96" y="56" width="56" height="7" rx="4" fill="url(#${id}plat)"/>
        <rect x="0" y="106" width="160" height="16" fill="#7c4a21"/>
        <rect x="0" y="104" width="160" height="7" fill="url(#${id}plat)"/>
      </g>
      <!-- spring -->
      <g stroke="#070c1c" stroke-width="2" stroke-linecap="round">
        <path d="M26 73 L40 69 L27 65 L40 61" fill="none" stroke="#e2e8f0" stroke-width="2.6"/>
        <rect x="21" y="57" width="24" height="6" rx="3" fill="#f43f5e"/>
      </g>
      <!-- jump trail -->
      <path d="M40 55 Q66 18 92 34" fill="none" stroke="#facc15" stroke-width="2.4" stroke-dasharray="4 4" stroke-linecap="round" opacity="0.85"/>
      <!-- orange hero -->
      <g transform="translate(94 34)" stroke="#070c1c" stroke-width="2.2">
        <line x1="-11" y1="0" x2="-19" y2="-9" stroke="#fb923c" stroke-width="4" stroke-linecap="round"/>
        <line x1="11" y1="0" x2="19" y2="-9" stroke="#fb923c" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="0" cy="0" rx="14" ry="13" fill="#fb923c"/>
        <ellipse cx="-5" cy="-6" rx="4.5" ry="2.5" fill="#fed7aa" stroke="none"/>
        <circle cx="-4.5" cy="-1.5" r="3.2" fill="#ffffff" stroke-width="1.4"/>
        <circle cx="4.5" cy="-1.5" r="3.2" fill="#ffffff" stroke-width="1.4"/>
        <circle cx="-3.8" cy="-1.5" r="1.4" fill="#070c1c" stroke="none"/>
        <circle cx="5.2" cy="-1.5" r="1.4" fill="#070c1c" stroke="none"/>
        <path d="M-3 5 Q0 8 3 5" fill="none" stroke="#7c2d12" stroke-width="1.8" stroke-linecap="round"/>
      </g>`;
  },

  // 2. 무한의 계단: 야경 타워 창문 + 비비드 지그재그 계단 + 등반가
  stairs(id) {
    const steps = [
      [14, 96, '#f43f5e'],
      [88, 80, '#fb923c'],
      [22, 64, '#facc15'],
      [94, 48, '#22c55e'],
      [28, 32, '#38bdf8'],
    ];
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0b1229"/>
          <stop offset="55%" stop-color="#1e295e"/>
          <stop offset="100%" stop-color="#312e81"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      <!-- skyscraper grid windows -->
      <g opacity="0.28">
        ${[18, 48, 78, 108, 134].map((x, i) => [14, 34, 54, 74, 94].map((y, j) => (
          `<rect x="${x}" y="${y}" width="12" height="12" rx="2" fill="${(i + j) % 3 === 0 ? '#facc15' : '#38bdf8'}"/>`
        )).join('')).join('')}
      </g>
      <!-- speed arrows -->
      <path d="M80 94 L80 22" stroke="#22d3ee" stroke-width="2" stroke-dasharray="5 5" opacity="0.5"/>
      <!-- steps -->
      <g stroke="#070c1c" stroke-width="2.2">
        ${steps.map(([x, y, c]) => `
          <rect x="${x}" y="${y}" width="46" height="11" rx="4" fill="${c}"/>
          <line x1="${x + 4}" y1="${y + 3}" x2="${x + 42}" y2="${y + 3}" stroke="rgba(255,255,255,0.45)" stroke-width="2" stroke-linecap="round"/>
        `).join('')}
      </g>
      <!-- climber on 4th step -->
      <g transform="translate(116 32)" stroke="#070c1c" stroke-width="2">
        <rect x="-7" y="4" width="14" height="12" rx="4" fill="#38bdf8"/>
        <circle cx="0" cy="-4" r="7.5" fill="#fde68a"/>
        <path d="M-8 -6 Q0 -14 8 -6 Z" fill="#f43f5e"/>
        <rect x="-8" y="-7" width="17" height="3.2" rx="1.5" fill="#f43f5e"/>
        <circle cx="-2.5" cy="-4" r="1.2" fill="#070c1c" stroke="none"/>
        <circle cx="2.5" cy="-4" r="1.2" fill="#070c1c" stroke="none"/>
      </g>
      ${starsLayer([[14, 14, 4, '#facc15'], [142, 16, 1.8, '#22d3ee']])}`;
  },

  // 3. 2D 탑쌓기: 깊은 성운 밤하늘 + 테트로미노 블록 + 체크 깃발
  tower2d(id) {
    const cell = (x, y, c, hi) => `
      <g stroke="#070c1c" stroke-width="2">
        <rect x="${x}" y="${y}" width="16" height="16" rx="3" fill="${c}"/>
        <line x1="${x + 3}" y1="${y + 3}" x2="${x + 13}" y2="${y + 3}" stroke="${hi}" stroke-width="2" stroke-linecap="round"/>
      </g>`;
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#070c1c"/>
          <stop offset="60%" stop-color="#172554"/>
          <stop offset="100%" stop-color="#1e1b4b"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      ${starsLayer([[18, 16, 1.6], [42, 26, 4, '#facc15'], [138, 18, 1.6], [124, 34, 3.5, '#22d3ee'], [16, 56, 1.2]])}
      <!-- stone base platform -->
      <g stroke="#070c1c" stroke-width="2.2">
        <rect x="20" y="98" width="120" height="15" rx="5" fill="#64748b"/>
        <rect x="20" y="98" width="120" height="5" rx="3" fill="#94a3b8"/>
      </g>
      <!-- stacked tetromino pieces -->
      ${cell(42, 82, '#f472b6', '#fbcfe8')}${cell(58, 82, '#f472b6', '#fbcfe8')}${cell(74, 82, '#f472b6', '#fbcfe8')}${cell(90, 82, '#f472b6', '#fbcfe8')}
      ${cell(42, 66, '#475569', '#94a3b8')}${cell(58, 66, '#475569', '#94a3b8')}${cell(42, 50, '#475569', '#94a3b8')}${cell(58, 50, '#475569', '#94a3b8')}
      ${cell(74, 66, '#34d399', '#a7f3d0')}${cell(90, 66, '#34d399', '#a7f3d0')}${cell(74, 50, '#34d399', '#a7f3d0')}${cell(74, 34, '#34d399', '#a7f3d0')}
      ${cell(42, 34, '#facc15', '#fef08a')}${cell(58, 34, '#facc15', '#fef08a')}${cell(58, 18, '#facc15', '#fef08a')}
      <!-- finish flag -->
      <g stroke="#070c1c" stroke-width="1.8">
        <line x1="122" y1="42" x2="122" y2="98" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <rect x="123" y="44" width="22" height="14" rx="2" fill="#ffffff"/>
        <rect x="123" y="44" width="7" height="7" fill="#0b1229" stroke="none"/>
        <rect x="137" y="44" width="8" height="7" fill="#0b1229" stroke="none"/>
        <rect x="130" y="51" width="7" height="7" fill="#0b1229" stroke="none"/>
        <circle cx="122" cy="40" r="3.5" fill="#facc15"/>
      </g>`;
  },

  // 4. 3D 탑쌓기: 네온-비비드 아이소메트릭 슬랩 타워 + 잘린 조각
  stack3d(id) {
    const layers = [
      [72, 92, 42, 16, 12, '#f472b6', '#db2777', '#9d174d'],
      [75, 79, 40, 15, 12, '#fb923c', '#ea580c', '#9a3412'],
      [70, 66, 38, 14.5, 12, '#facc15', '#ca8a04', '#854d0e'],
      [74, 53, 35, 13.5, 12, '#34d399', '#059669', '#065f46'],
      [72, 40, 32, 12.5, 11, '#38bdf8', '#0284c7', '#075985'],
    ];
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e1b4b"/>
          <stop offset="55%" stop-color="#4c1d95"/>
          <stop offset="100%" stop-color="#be185d"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      ${starsLayer([[18, 18, 1.5], [140, 22, 4.5, '#facc15'], [26, 54, 3.2, '#22d3ee'], [142, 64, 1.6]])}
      ${layers.map((a) => isoSlab(...a)).join('')}
      <!-- falling cut slice -->
      <line x1="120" y1="42" x2="128" y2="70" stroke="#f0abfc" stroke-width="2" stroke-dasharray="4 4" opacity="0.7"/>
      <g transform="translate(128 84) rotate(14)">
        ${isoSlab(0, 0, 15, 6.5, 7, '#38bdf8', '#0284c7', '#075985')}
      </g>
      <path d="${starPath(72, 18, 8, 2.8, 4)}" fill="#fef08a"/>`;
  },

  // 5. 3학년은 못깨는 타워 (Obby): 오로라 하늘 + 중앙 타워 + 장애물 + 가시 + 정상 깃발
  obby(id) {
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e1b4b"/>
          <stop offset="48%" stop-color="#2563eb"/>
          <stop offset="100%" stop-color="#f472b6"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      ${starsLayer([[20, 16, 3.6, '#facc15'], [138, 18, 1.6], [122, 30, 3, '#ffffff']])}
      <!-- central tower shaft -->
      <rect x="58" y="34" width="44" height="86" fill="#312e81" stroke="#070c1c" stroke-width="2.2"/>
      <rect x="61" y="36" width="6" height="82" fill="#4338ca"/>
      <!-- striped platforms -->
      <g stroke="#070c1c" stroke-width="2">
        <rect x="12" y="94" width="76" height="11" rx="4" fill="#f43f5e"/>
        <rect x="62" y="76" width="84" height="11" rx="4" fill="#22d3ee"/>
        <rect x="16" y="58" width="72" height="11" rx="4" fill="#4ade80"/>
        <rect x="66" y="40" width="74" height="11" rx="4" fill="#facc15"/>
      </g>
      <!-- spikes -->
      <g fill="#f1f5f9" stroke="#070c1c" stroke-width="1.8" stroke-linejoin="round">
        <polygon points="106,76 112,64 118,76"/>
        <polygon points="118,76 124,64 130,76"/>
        <polygon points="130,76 136,64 142,76"/>
      </g>
      <!-- top flag -->
      <g stroke="#070c1c" stroke-width="1.8">
        <line x1="80" y1="10" x2="80" y2="34" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="81,12 103,18 81,24" fill="#facc15"/>
      </g>
      <!-- climber -->
      <g transform="translate(36 46)" stroke="#070c1c" stroke-width="2">
        <circle cx="0" cy="0" r="10" fill="#fb923c"/>
        <circle cx="-3" cy="-1" r="2.2" fill="#ffffff" stroke-width="1"/>
        <circle cx="3" cy="-1" r="2.2" fill="#ffffff" stroke-width="1"/>
        <circle cx="-2.4" cy="-1" r="1" fill="#070c1c" stroke="none"/>
        <circle cx="3.6" cy="-1" r="1" fill="#070c1c" stroke="none"/>
      </g>`;
  },

  // 6. 타이탄 러시: 강렬한 배틀 아레나 + 검 히어로 + 늑대 + 거인 보스
  titans(id) {
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="55%" stop-color="#7f1d1d"/>
          <stop offset="100%" stop-color="#ea580c"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      <circle cx="128" cy="24" r="14" fill="#fef08a" opacity="0.25"/>
      <circle cx="128" cy="24" r="9" fill="#facc15"/>
      <!-- ground -->
      <rect x="0" y="96" width="160" height="24" fill="#3f2818" stroke="#070c1c" stroke-width="2"/>
      <rect x="0" y="94" width="160" height="7" fill="#22c55e" stroke="#070c1c" stroke-width="2"/>
      <!-- ancient giant boss on right -->
      <g stroke="#070c1c" stroke-width="2.2">
        <rect x="102" y="36" width="46" height="58" rx="10" fill="#78350f"/>
        <circle cx="112" cy="30" r="12" fill="#16a34a"/>
        <circle cx="128" cy="24" r="14" fill="#22c55e"/>
        <circle cx="144" cy="32" r="11" fill="#15803d"/>
        <polygon points="112,54 123,58 114,62" fill="#facc15" stroke-width="1.4"/>
        <polygon points="138,54 127,58 136,62" fill="#facc15" stroke-width="1.4"/>
        <rect x="116" y="70" width="18" height="6" rx="2" fill="#1c1917"/>
      </g>
      <!-- rushing wolf on left -->
      <g transform="translate(26 84)" stroke="#070c1c" stroke-width="2">
        <ellipse cx="0" cy="0" rx="15" ry="9" fill="#94a3b8"/>
        <circle cx="13" cy="-5" r="7" fill="#cbd5e1"/>
        <polygon points="10,-11 12,-19 17,-10" fill="#64748b"/>
        <circle cx="15" cy="-6" r="1.6" fill="#facc15" stroke="none"/>
      </g>
      <!-- sword hero in center -->
      <g transform="translate(72 78)" stroke="#070c1c" stroke-width="2">
        <!-- energy slash arc -->
        <path d="M12 -24 Q32 -6 14 14" fill="none" stroke="#22d3ee" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="8" y1="2" x2="22" y2="-22" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round"/>
        <rect x="-8" y="0" width="16" height="16" rx="4" fill="#2563eb"/>
        <path d="M-8 1 L-20 4 L-16 9 L-6 6 Z" fill="#f43f5e"/>
        <circle cx="0" cy="-8" r="8.5" fill="#fde68a"/>
        <path d="M-9 -11 Q0 -20 9 -11 Z" fill="#451a03"/>
        <rect x="-9" y="-11" width="18" height="3.2" fill="#f43f5e"/>
      </g>`;
  },

  // 7. 애니멀X (Launch): 대기권 돌파 하늘 + 발사대 + 붉은 망토 슈퍼 펭귄 + 스피드 링 & 코인
  launch(id) {
    return `
      <defs>
        <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#070c1c"/>
          <stop offset="45%" stop-color="#0369a1"/>
          <stop offset="100%" stop-color="#38bdf8"/>
        </linearGradient>
        <linearGradient id="${id}trail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#f43f5e" stop-opacity="0.1"/>
          <stop offset="55%" stop-color="#fb923c" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#fef08a"/>
        </linearGradient>
      </defs>
      <rect width="160" height="120" fill="url(#${id}bg)"/>
      ${starsLayer([[20, 14, 1.6], [56, 12, 4, '#facc15'], [114, 14, 1.5], [142, 22, 4.5, '#22d3ee']])}
      <!-- ground & golden launchpad -->
      <rect x="0" y="102" width="160" height="18" fill="#16a34a" stroke="#070c1c" stroke-width="2"/>
      <g stroke="#070c1c" stroke-width="2">
        <rect x="8" y="90" width="38" height="12" rx="4" fill="#475569"/>
        <rect x="8" y="88" width="38" height="5" rx="2.5" fill="#facc15"/>
      </g>
      <!-- thrust trail -->
      <path d="M24 88 Q58 64 96 44" fill="none" stroke="url(#${id}trail)" stroke-width="9" stroke-linecap="round"/>
      <!-- speed ring -->
      <ellipse cx="68" cy="60" rx="8" ry="18" fill="none" stroke="#facc15" stroke-width="4" transform="rotate(-24 68 60)"/>
      <!-- super penguin with red cape -->
      <g transform="translate(104 42) rotate(-22)" stroke="#070c1c" stroke-width="2">
        <path d="M-6 -4 L-32 4 L-26 14 L-4 6 Z" fill="#f43f5e"/>
        <ellipse cx="0" cy="0" rx="14" ry="11" fill="#1e3a8a"/>
        <ellipse cx="2" cy="3" rx="9" ry="6" fill="#ffffff" stroke="none"/>
        <circle cx="11" cy="-5" r="7.5" fill="#172554"/>
        <circle cx="13" cy="-6" r="2.2" fill="#ffffff" stroke="none"/>
        <circle cx="14" cy="-6" r="1.1" fill="#070c1c" stroke="none"/>
        <polygon points="18,-6 27,-3 18,0" fill="#fb923c"/>
      </g>
      <!-- gold coin -->
      <g transform="translate(136 52)" stroke="#070c1c" stroke-width="2">
        <circle cx="0" cy="0" r="9" fill="#facc15"/>
        <circle cx="0" cy="0" r="5" fill="#fef08a" stroke="none"/>
      </g>`;
  },
};

// Crisp 24x24 vector UI icons
const UI_ICONS = {
  bolt: `<path d="M13.5 2L5 13h6l-1.5 9L19 10.5h-6L13.5 2Z" fill="#facc15" stroke="#070c1c" stroke-width="1.8" stroke-linejoin="round"/>`,
  subject: `<rect x="4" y="3" width="16" height="18" rx="3" fill="#f43f5e" stroke="#070c1c" stroke-width="1.8"/><path d="M8 7h8M8 11h8M8 15h5" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>`,
  quiz: `<rect x="3" y="3" width="18" height="18" rx="4" fill="#facc15" stroke="#070c1c" stroke-width="1.8"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.8-2.5 2.1-2.5 3.6" fill="none" stroke="#070c1c" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="#070c1c"/>`,
  unit: `<g fill="#22d3ee" stroke="#070c1c" stroke-width="1.8"><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/></g>`,
  close: `<path d="M6 6l12 12M18 6L6 18" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>`,
  check: `<path d="M4.5 12.5l5 5 10-11" fill="none" stroke="#34d399" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  trophy: `<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" fill="#facc15" stroke="#070c1c" stroke-width="1.8"/><path d="M7 6H4.5a2.5 2.5 0 0 0 2.5 3.5M17 6h2.5A2.5 2.5 0 0 1 17 9.5" fill="none" stroke="#facc15" stroke-width="2" stroke-linecap="round"/><path d="M12 14v4M8.5 20h7" stroke="#facc15" stroke-width="2.4" stroke-linecap="round"/>`,
  star: `<path d="${starPath(12, 12, 9.5, 4.2, 5)}" fill="#facc15" stroke="#070c1c" stroke-width="1.6" stroke-linejoin="round"/>`,
  gamepad: `<rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#38bdf8" stroke="#070c1c" stroke-width="1.8"/><path d="M7 12h4M9 10v4" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/><circle cx="15.5" cy="11" r="1.2" fill="#facc15"/><circle cx="17.5" cy="13.5" r="1.2" fill="#f43f5e"/>`,
  versus: `<g stroke="#070c1c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l13 13-2.5 2.5L4 9V4Z" fill="#e2e8f0"/><path d="M20 4L7 17l2.5 2.5L20 9V4Z" fill="#22d3ee"/><path d="M4 18l3-3M20 18l-3-3" stroke="#facc15" stroke-width="2.6"/></g>`,
  crown: `<path d="M3 17L5 7l4.5 4.5L12 5l2.5 6.5L19 7l2 10H3Z" fill="#facc15" stroke="#070c1c" stroke-width="1.8" stroke-linejoin="round"/><rect x="4" y="17" width="16" height="3" rx="1" fill="#f59e0b" stroke="#070c1c" stroke-width="1.6"/>`,
  door: `<rect x="9" y="3" width="11" height="18" rx="2.5" fill="#38bdf8" stroke="#070c1c" stroke-width="1.8"/><path d="M3 12h9m0 0l-3.2-3.2M12 12l-3.2 3.2" fill="none" stroke="#facc15" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
};

function makeSvgElement(viewBox, inner, cls, opts = {}) {
  const isRealDom = typeof document !== 'undefined' && typeof document.createElementNS === 'function';
  if (!isRealDom) {
    const stub = document.createElement('span');
    stub.className = cls;
    stub.setAttribute('aria-hidden', 'true');
    return stub;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', cls);
  if (opts.size) {
    const [, , w, h] = viewBox.split(' ').map(Number);
    svg.style.width = `${opts.size}px`;
    svg.style.height = `${Math.round((opts.size * h) / w)}px`;
  }
  svg.innerHTML = inner;
  return svg;
}

export function iconNames() {
  return [...new Set([...Object.keys(UI_ICONS), ...Object.keys(THUMB_BUILDERS)])];
}

export function createIcon(name, opts = {}) {
  const extra = opts.className ? ` ${opts.className}` : '';
  if (THUMB_BUILDERS[name]) {
    const id = nextUid(`th_${name}`);
    return makeSvgElement('0 0 160 120', THUMB_BUILDERS[name](id), `px-icon px-icon-${name} px-art${extra}`, opts);
  }
  const body = UI_ICONS[name] || UI_ICONS.gamepad;
  return makeSvgElement('0 0 24 24', body, `px-icon px-icon-${name}${extra}`, opts);
}

export function gameIconName(gameId) {
  return (THUMB_BUILDERS[gameId] || UI_ICONS[gameId]) ? gameId : 'gamepad';
}

export default { createIcon, gameIconName, iconNames };
