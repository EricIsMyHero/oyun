/* ═══════════════════════════════════════════════════════
   js/modules/powerups.js
   Power Up section – fetch and render the Power Up table
═══════════════════════════════════════════════════════ */

let powerUpsData = null;

const LEVEL_LABELS = ['1-ci Səviyyə', '2-ci Səviyyə', '3-cü Səviyyə', '4-cü Səviyyə'];

/* Use the same inline linework as the game details, including offline. */
const POWER_UP_MARKS = {
  'screwdriver-wrench': 'attackType', bullseye: 'criticalChance', satellite: 'multiTarget',
  water: 'mana', bolt: 'speed', eye: 'vision', bomb: 'sps', ghost: 'hovering',
  'battery-full': 'ability', clock: 'life', running: 'dodge', snowflake: 'healBonus',
  'arrow-up-trending-smart': 'levels', 'wave-square': 'flexibility', droplet: 'lifesteal',
  'skull-crossbones': 'attackType', heart: 'health', dumbbell: 'weight', gem: 'attackShape',
  'wand-magic-sparkles': 'star', 'shield-halved': 'shieldrecovery', 'hand-fist': 'damage',
  skull: 'lifestealChance', 'user-shield': 'damageminimiser', biohazard: 'multiTarget',
  shield: 'shield', crown: 'star', atom: 'type', 'heart-pulse': 'health', 'hat-cowboy': 'sps',
};

function powerUpIcon(pu) {
  const mark = POWER_UP_MARKS[pu.icon?.replace('fa-solid fa-', '')] || 'ability';
  return `<span class="pu-name-icon">${modalIcon(mark)}</span>`;
}

/* ── Entry point ── */
async function initPowerUps() {
  const wrap = document.getElementById('powerups-table-wrap');

  /* Already initialised – skip */
  if (powerUpsData) return;

  try {
    const res = await fetch('data/powerups.json?v=2');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    powerUpsData = await res.json();
  } catch (e) {
    console.error('Power Up load error:', e);
    wrap.innerHTML = '<p style="color:var(--muted);padding:40px">Power Up məlumatları yüklənə bilmədi.</p>';
    return;
  }

  renderPowerUpsTable(powerUpsData);
}

/* ── Render table + mobile cards ── */
function renderPowerUpsTable(data) {
  const wrap = document.getElementById('powerups-table-wrap');

  const headCols = LEVEL_LABELS.map(l => `<th scope="col">${l}</th>`).join('');

  const rows = data.map(pu => {
    const cells = pu.levels.map((txt, i) =>
      `<td><span class="pu-level-tag">Lv.${i + 1}</span><span class="pu-cell-text">${modalEscape(txt)}</span></td>`
    ).join('');

    return `
      <tr class="pu-row">
        <td class="pu-num">${pu.id}</td>
        <th scope="row" class="pu-name">
          ${powerUpIcon(pu)}
          <span>${modalEscape(pu.name)}</span>
        </th>
        ${cells}
        <td class="pu-capacity">${pu.capacity}</td>
      </tr>`;
  }).join('');

  /* Mobile card view */
  const cards = data.map(pu => `
    <div class="pu-card">
      <div class="pu-card-head">
        <span class="pu-card-num">№${pu.id}</span>
        ${powerUpIcon(pu)}
        <span class="pu-card-name">${modalEscape(pu.name)}</span>
        <span class="pu-card-capacity">Tutum: ${pu.capacity}</span>
      </div>
      <div class="pu-card-levels">
        ${pu.levels.map((txt, i) => `
          <div class="pu-card-level">
            <span class="pu-level-tag">${LEVEL_LABELS[i]}</span>
            <p>${modalEscape(txt)}</p>
          </div>`).join('')}
      </div>
    </div>`).join('');

  wrap.innerHTML = `
    <div class="pu-table-scroll">
      <table class="pu-table" lang="az">
        <thead>
          <tr>
            <th scope="col">№</th>
            <th scope="col">Ad</th>
            ${headCols}
            <th scope="col">Tutum</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="pu-cards" lang="az">${cards}</div>
  `;
}
