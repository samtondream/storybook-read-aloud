/**
 * Dynamic Storybook Illustration Renderer:
 * - Renders AI-generated image assets (/assets/... or https://...) when present
 * - Otherwise renders layered theme SVG artwork + personalized cartoon character overlay
 * - Also provides renderCartoonAvatarSvg(character) for character sheet previews
 */

const PALETTES = {
  space: { skyTop: '#161b40', skyBot: '#312b6b', ground: '#242054', accent: '#ffd166', secondary: '#7bdff2' },
  ocean: { skyTop: '#9be7ff', skyBot: '#dff7ff', ground: '#2a9d8f', accent: '#ffb703', secondary: '#0077b6' },
  forest: { skyTop: '#bfe6c8', skyBot: '#eef9e6', ground: '#4d9058', accent: '#f4a261', secondary: '#2a6f4e' },
  dinosaur: { skyTop: '#d7f3dc', skyBot: '#fefae0', ground: '#7cb56b', accent: '#e76f51', secondary: '#52b788' },
  garden: { skyTop: '#b8e8ff', skyBot: '#fff6d6', ground: '#7bc96f', accent: '#ff7b9c', secondary: '#ffd166' },
  baking: { skyTop: '#ffe8d6', skyBot: '#fff8f0', ground: '#e6b89c', accent: '#e76f51', secondary: '#f4a261' },
  robot: { skyTop: '#d8e8ff', skyBot: '#f0f7ff', ground: '#94b0da', accent: '#ff9f1c', secondary: '#2ec4b6' },
  school: { skyTop: '#dbeeff', skyBot: '#fff7e8', ground: '#e9c46a', accent: '#e76f51', secondary: '#457b9d' },
  winter: { skyTop: '#9ec5eb', skyBot: '#eef7ff', ground: '#ffffff', accent: '#e63946', secondary: '#457b9d' },
  farm: { skyTop: '#b7e4ff', skyBot: '#fff8db', ground: '#8ac926', accent: '#e63946', secondary: '#ffca3a' },
  music: { skyTop: '#f3d5ff', skyBot: '#fff0f6', ground: '#b5838d', accent: '#ff006e', secondary: '#8338ec' },
  adventure: { skyTop: '#b8e0ff', skyBot: '#fff5dc', ground: '#76c893', accent: '#f77f00', secondary: '#3a86ff' }
};

function sanitizeHex(val, fallback) {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function sanitizeImageUrl(url) {
  const s = String(url || '').trim();
  if (/^\/assets\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return '';
}

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderCartoonCharacterGroup(character = {}, x = 270, y = 272, scale = 1.15) {
  const skin = sanitizeHex(character.skinTone, '#ffd7ba');
  const hair = sanitizeHex(character.hairColor, '#3b2820');
  const outfit = sanitizeHex(character.outfitColor, '#ff7a45');
  const style = character.hairStyle || 'bob';
  const hasGlasses = Boolean(character.hasGlasses);

  let hairBack = '';
  let hairFront = '';
  if (style === 'twintails') {
    hairBack = `
      <circle cx="-32" cy="-20" r="14" fill="${hair}" />
      <circle cx="32" cy="-20" r="14" fill="${hair}" />
      <circle cx="-24" cy="-26" r="4" fill="#ff7b9c" />
      <circle cx="24" cy="-26" r="4" fill="#ff7b9c" />
    `;
    hairFront = `<path d="M-26 -24 Q 0 -48 26 -24 Q 10 -34 0 -28 Q -12 -34 -26 -24 Z" fill="${hair}" />`;
  } else if (style === 'bob') {
    hairBack = `<path d="M-28 -18 Q -32 10 -18 14 L 18 14 Q 32 10 28 -18 Z" fill="${hair}" />`;
    hairFront = `<path d="M-27 -20 Q 0 -48 27 -20 Q 12 -30 -2 -26 Q -15 -30 -27 -20 Z" fill="${hair}" />`;
  } else if (style === 'curly') {
    hairBack = `
      <circle cx="-22" cy="-34" r="13" fill="${hair}" />
      <circle cx="0" cy="-40" r="15" fill="${hair}" />
      <circle cx="22" cy="-34" r="13" fill="${hair}" />
      <circle cx="-26" cy="-16" r="10" fill="${hair}" />
      <circle cx="26" cy="-16" r="10" fill="${hair}" />
    `;
    hairFront = `<path d="M-22 -26 Q 0 -38 22 -26" fill="none" stroke="${hair}" stroke-width="6" stroke-linecap="round" />`;
  } else if (style === 'spiky') {
    hairFront = `
      <polygon points="-24,-22 -18,-44 -6,-30 2,-48 12,-30 22,-42 26,-20 12,-28 -12,-28" fill="${hair}" />
    `;
  } else {
    // short
    hairFront = `<path d="M-25 -20 Q -22 -46 0 -45 Q 22 -46 25 -20 Q 10 -30 -10 -28 Z" fill="${hair}" />`;
  }

  const glassesSvg = hasGlasses
    ? `
      <circle cx="-9" cy="-14" r="7" fill="none" stroke="#2c2520" stroke-width="2.2" />
      <circle cx="9" cy="-14" r="7" fill="none" stroke="#2c2520" stroke-width="2.2" />
      <line x1="-2" y1="-14" x2="2" y2="-14" stroke="#2c2520" stroke-width="2.2" />
    `
    : '';

  return `
    <g transform="translate(${x}, ${y}) scale(${scale})">
      <!-- Body & Outfit -->
      <path d="M-22 14 C -22 4 22 4 22 14 L 26 52 L -26 52 Z" fill="${outfit}" />
      <rect x="-8" y="20" width="16" height="14" rx="4" fill="#ffffff" opacity="0.28" />
      <path d="M-22 18 L -34 38" stroke="${outfit}" stroke-width="9" stroke-linecap="round" />
      <path d="M22 18 L 34 38" stroke="${outfit}" stroke-width="9" stroke-linecap="round" />
      <circle cx="-35" cy="40" r="5" fill="${skin}" />
      <circle cx="35" cy="40" r="5" fill="${skin}" />
      <!-- Neck & Head -->
      <rect x="-6" y="4" width="12" height="10" rx="4" fill="${skin}" />
      ${hairBack}
      <circle cx="-24" cy="-12" r="5" fill="${skin}" />
      <circle cx="24" cy="-12" r="5" fill="${skin}" />
      <circle cx="0" cy="-16" r="24" fill="${skin}" />
      ${hairFront}
      <!-- Cheeks & Eyes & Smile -->
      <circle cx="-13" cy="-7" r="4" fill="#ff8fa3" opacity="0.45" />
      <circle cx="13" cy="-7" r="4" fill="#ff8fa3" opacity="0.45" />
      <circle cx="-9" cy="-14" r="3" fill="#222222" />
      <circle cx="9" cy="-14" r="3" fill="#222222" />
      <circle cx="-8" cy="-15" r="1" fill="#ffffff" />
      <circle cx="10" cy="-15" r="1" fill="#ffffff" />
      ${glassesSvg}
      <path d="M-7 -4 Q 0 3 7 -4" fill="none" stroke="#222222" stroke-width="2.4" stroke-linecap="round" />
    </g>
  `;
}

/**
 * Render a standalone SVG cartoon bust portrait for a CharacterProfile.
 * @param {object} character
 */
export function renderCartoonAvatarSvg(character = {}) {
  const safeName = escapeAttr(character.name || 'Hero');
  const outfit = sanitizeHex(character.outfitColor, '#ff7a45');
  return `
    <svg viewBox="0 0 240 240" width="100%" height="100%" role="img" aria-label="Cartoon avatar ${safeName}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="avatar-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fff4db" />
          <stop offset="100%" stop-color="#e4f6f4" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" rx="28" fill="url(#avatar-bg)" />
      <circle cx="120" cy="116" r="88" fill="#ffffff" opacity="0.72" />
      <circle cx="46" cy="48" r="5" fill="#ffd166" />
      <circle cx="196" cy="54" r="6" fill="#ff7b9c" opacity="0.6" />
      ${renderCartoonCharacterGroup(character, 120, 128, 1.85)}
      <rect x="46" y="196" width="148" height="28" rx="14" fill="${outfit}" />
      <text x="120" y="215" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="700" font-family="sans-serif">${safeName}</text>
    </svg>
  `.trim();
}

function renderSkyCelestial(theme, timeOfDay, pageNumber) {
  if (theme === 'space' || timeOfDay === 'night') {
    const stars = Array.from({ length: 14 }, (_, i) => {
      const x = ((i * 53 + pageNumber * 37) % 580) + 30;
      const y = ((i * 29 + pageNumber * 19) % 190) + 25;
      const r = (i % 3) + 1.4;
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff7cc" opacity="${0.6 + (i % 4) * 0.1}" />`;
    }).join('');
    return `
      ${stars}
      <circle cx="515" cy="92" r="36" fill="#ffe082" opacity="0.95" />
      <circle cx="530" cy="84" r="32" fill="#232056" />
      <circle cx="155" cy="110" r="24" fill="#ff9f68" opacity="0.9" />
      <ellipse cx="155" cy="112" rx="44" ry="10" fill="none" stroke="#ffd166" stroke-width="4" transform="rotate(-16 155 112)" />
    `;
  }

  const sunX = 110 + ((pageNumber * 95) % 420);
  const sunY = timeOfDay === 'sunset' ? 175 : 88;
  const sunColor = timeOfDay === 'sunset' ? '#ff8c42' : '#ffd166';
  return `
    <circle cx="${sunX}" cy="${sunY}" r="42" fill="${sunColor}" opacity="0.25" />
    <circle cx="${sunX}" cy="${sunY}" r="28" fill="${sunColor}" />
    <g fill="#ffffff" opacity="0.82">
      <ellipse cx="160" cy="88" rx="44" ry="18" />
      <ellipse cx="185" cy="78" rx="28" ry="16" />
      <ellipse cx="470" cy="108" rx="48" ry="18" />
      <ellipse cx="445" cy="98" rx="28" ry="15" />
    </g>
  `;
}

function renderThemeScene(theme, p, pageNumber, character) {
  const shift = ((pageNumber - 1) * 28) % 140;

  let baseSvg;
  switch (theme) {
    case 'space':
      baseSvg = `
        <path d="M0 320 Q 180 265 360 315 T 640 300 L 640 420 L 0 420 Z" fill="${p.ground}" />
        <circle cx="130" cy="360" r="16" fill="#3a357a" />
        <circle cx="480" cy="348" r="22" fill="#3a357a" />
        <g transform="translate(${410 - (shift % 60)}, ${185 - (pageNumber % 2) * 22}) rotate(-12)">
          <path d="M0 -48 C 22 -22 24 18 16 42 L -16 42 C -24 18 -22 -22 0 -48 Z" fill="#ffffff" />
          <path d="M0 -48 C 12 -32 16 -18 16 -10 L -16 -10 C -16 -18 -12 -32 0 -48 Z" fill="#ff6b6b" />
          <circle cx="0" cy="8" r="10" fill="#4ecdc4" stroke="#264653" stroke-width="3" />
          <path d="M-16 25 L -30 46 L -12 40 Z" fill="#ff6b6b" />
          <path d="M16 25 L 30 46 L 12 40 Z" fill="#ff6b6b" />
          <path d="M-8 44 L 0 68 L 8 44 Z" fill="#ffd166" />
        </g>
      `;
      break;

    case 'ocean':
      baseSvg = `
        <path d="M0 245 Q 80 225 160 245 T 320 245 T 480 245 T 640 245 L 640 420 L 0 420 Z" fill="#48cae4" />
        <path d="M0 295 Q 90 272 180 295 T 360 295 T 540 295 T 640 295 L 640 420 L 0 420 Z" fill="#0096c7" />
        <path d="M0 345 Q 100 326 200 345 T 400 345 T 640 345 L 640 420 L 0 420 Z" fill="#023e8a" opacity="0.45" />
        <g transform="translate(${420 + (shift % 40)}, 248)">
          <path d="M-45 10 Q -15 -34 32 -12 Q 52 0 65 -14 Q 58 8 42 14 Q 55 24 68 24 Q 44 30 28 22 Q -14 34 -45 10 Z" fill="#90e0ef" />
          <circle cx="-18" cy="4" r="3.5" fill="#03045e" />
        </g>
        <g transform="translate(150, 212)">
          <path d="M-42 12 L 42 12 L 30 32 L -30 32 Z" fill="#ff7b54" />
          <path d="M0 -34 L 0 12 L 32 6 Z" fill="#ffffff" />
          <path d="M-4 -24 L -4 12 L -26 6 Z" fill="#ffd166" />
        </g>
      `;
      break;

    case 'forest':
      baseSvg = `
        <path d="M0 305 Q 160 265 320 298 T 640 285 L 640 420 L 0 420 Z" fill="#6ab04c" />
        <path d="M0 345 Q 200 320 420 350 T 640 335 L 640 420 L 0 420 Z" fill="${p.ground}" />
        ${[90, 210, 440, 545].map((x, idx) => `
          <g transform="translate(${x}, ${255 + (idx % 2) * 18})">
            <rect x="-8" y="25" width="16" height="52" rx="4" fill="#7f5539" />
            <polygon points="0,-48 -42,15 42,15" fill="${idx % 2 === 0 ? '#2d6a4f' : '#40916c'}" />
            <polygon points="0,-24 -48,35 48,35" fill="${idx % 2 === 0 ? '#1b4332' : '#2d6a4f'}" />
          </g>
        `).join('')}
        <g transform="translate(${425 + (shift % 40)}, 315)">
          <ellipse cx="0" cy="8" rx="26" ry="18" fill="#e76f51" />
          <circle cx="-16" cy="-12" r="14" fill="#e76f51" />
          <polygon points="-25,-22 -20,-35 -12,-23" fill="#e76f51" />
          <polygon points="-14,-23 -8,-35 -4,-20" fill="#e76f51" />
          <circle cx="-20" cy="-14" r="2.3" fill="#1d1d1d" />
          <circle cx="-11" cy="-14" r="2.3" fill="#1d1d1d" />
          <ellipse cx="28" cy="4" rx="18" ry="9" fill="#f4a261" transform="rotate(-20 28 4)" />
        </g>
      `;
      break;

    case 'garden':
      baseSvg = `
        <path d="M0 295 Q 180 260 360 295 T 640 285 L 640 420 L 0 420 Z" fill="#8fd175" />
        <path d="M0 345 Q 190 315 390 345 T 640 330 L 640 420 L 0 420 Z" fill="${p.ground}" />
        ${[110, 195, 455, 535].map((x, i) => `
          <g transform="translate(${x}, ${325 - (i % 2) * 16})">
            <rect x="-3" y="0" width="6" height="45" fill="#2d6a4f" />
            <circle cx="0" cy="0" r="13" fill="${i % 2 === 0 ? '#ff7b9c' : '#ffd166'}" />
            <circle cx="0" cy="0" r="6" fill="#fff3b0" />
          </g>
        `).join('')}
        <g transform="translate(${430 - (shift % 50)}, 222)">
          <ellipse cx="-8" cy="0" rx="10" ry="7" fill="#ff5d8f" />
          <ellipse cx="8" cy="0" rx="10" ry="7" fill="#ff5d8f" />
          <rect x="-2" y="-8" width="4" height="16" rx="2" fill="#3d405b" />
        </g>
      `;
      break;

    case 'winter':
      baseSvg = `
        <path d="M0 295 Q 170 255 340 295 T 640 285 L 640 420 L 0 420 Z" fill="#e6f2ff" />
        <path d="M0 340 Q 200 315 420 340 T 640 330 L 640 420 L 0 420 Z" fill="#ffffff" />
        ${[80, 175, 290, 410, 520, 580].map((x, idx) => `
          <circle cx="${x}" cy="${110 + ((idx * 47 + pageNumber * 25) % 160)}" r="4" fill="#ffffff" opacity="0.9" />
        `).join('')}
        <g transform="translate(460, 292)">
          <circle cx="0" cy="30" r="32" fill="#ffffff" stroke="#cfe2f3" stroke-width="3" />
          <circle cx="0" cy="-12" r="22" fill="#ffffff" stroke="#cfe2f3" stroke-width="3" />
          <rect x="-18" y="-38" width="36" height="8" rx="4" fill="#3d5a80" />
          <rect x="-12" y="-56" width="24" height="20" rx="3" fill="#3d5a80" />
          <path d="M-16 6 L 16 6 L 14 14 L -14 14 Z" fill="#e63946" />
          <polygon points="0,-10 16,-7 0,-4" fill="#f77f00" />
          <circle cx="-7" cy="-16" r="2.5" fill="#1d3557" />
          <circle cx="7" cy="-16" r="2.5" fill="#1d3557" />
        </g>
      `;
      break;

    case 'robot':
      baseSvg = `
        <path d="M0 315 L 640 315 L 640 420 L 0 420 Z" fill="${p.ground}" />
        <rect x="75" y="210" width="490" height="105" rx="16" fill="#edf2fb" opacity="0.85" />
        <g transform="translate(455, 260)">
          <rect x="-34" y="-12" width="68" height="58" rx="12" fill="#4cc9f0" />
          <rect x="-26" y="-56" width="52" height="38" rx="10" fill="#4895ef" />
          <line x1="0" y1="-56" x2="0" y2="-74" stroke="#2b2d42" stroke-width="4" />
          <circle cx="0" cy="-76" r="6" fill="#ffbe0b" />
          <circle cx="-11" cy="-38" r="5" fill="#ffffff" />
          <circle cx="11" cy="-38" r="5" fill="#ffffff" />
          <rect x="-16" y="4" width="32" height="18" rx="5" fill="#ffd166" />
        </g>
      `;
      break;

    default:
      baseSvg = `
        <path d="M0 300 Q 170 250 350 296 T 640 280 L 640 420 L 0 420 Z" fill="#95d5b2" />
        <path d="M0 342 Q 210 312 420 344 T 640 330 L 640 420 L 0 420 Z" fill="${p.ground}" />
        <g transform="translate(465, 290)">
          <rect x="-10" y="15" width="20" height="50" rx="5" fill="#7f5539" />
          <circle cx="0" cy="0" r="34" fill="#52b788" />
          <circle cx="-20" cy="10" r="22" fill="#40916c" />
          <circle cx="20" cy="10" r="22" fill="#40916c" />
        </g>
      `;
  }

  if (character) {
    const heroX = 210 + ((pageNumber - 1) * 26) % 120;
    const heroY = theme === 'ocean' ? 215 : 282;
    return `${baseSvg}${renderCartoonCharacterGroup(character, heroX, heroY, 1.45)}`;
  }

  // Default cute mascot when no personalized character is attached
  if (theme === 'garden') {
    return `${baseSvg}
      <g transform="translate(${280 + (shift % 70)}, 308)">
        <ellipse cx="0" cy="14" rx="24" ry="18" fill="#ffb703" />
        <circle cx="0" cy="-10" r="16" fill="#ffb703" />
        <polygon points="-13,-20 -9,-34 -2,-23" fill="#fb8500" />
        <polygon points="13,-20 9,-34 2,-23" fill="#fb8500" />
        <circle cx="-6" cy="-12" r="2.4" fill="#2b2d42" />
        <circle cx="6" cy="-12" r="2.4" fill="#2b2d42" />
      </g>
    `;
  }
  return baseSvg;
}

/**
 * Render an illustration (AI-generated image if available, else themed SVG + personalized cartoon hero).
 * @param {object} illustration
 * @param {{ compact?: boolean }} [options]
 * @returns {string}
 */
export function renderStoryIllustration(illustration = {}, options = {}) {
  const safeImg = sanitizeImageUrl(illustration.imageUrl);
  const pageNumber = Number(illustration.pageNumber) || 1;
  if (safeImg) {
    return `<img class="story-ai-img" src="${escapeAttr(safeImg)}" alt="Story illustration page ${pageNumber}" loading="lazy" />`;
  }

  const theme = illustration.theme || 'adventure';
  const palette = PALETTES[theme] || PALETTES.adventure;
  const timeOfDay = illustration.timeOfDay || 'day';
  const gradId = `sky-${theme}-${pageNumber}-${options.compact ? 'c' : 'f'}`;

  return `
    <svg viewBox="0 0 640 420" width="100%" height="100%" role="img" aria-label="Story illustration page ${pageNumber}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${palette.skyTop}" />
          <stop offset="100%" stop-color="${palette.skyBot}" />
        </linearGradient>
      </defs>
      <rect width="640" height="420" rx="20" fill="url(#${gradId})" />
      ${renderSkyCelestial(theme, timeOfDay, pageNumber)}
      ${renderThemeScene(theme, palette, pageNumber, illustration.character || null)}
    </svg>
  `.trim();
}
