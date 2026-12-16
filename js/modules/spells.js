/* ═══════════════════════════════════════════════════════
   js/modules/spells.js
   Spell archive – fetch, filter, render
═══════════════════════════════════════════════════════ */

let allSpells        = [];
let activeSpellRarity = 'all';
let activeSpellType   = 'all';
let spellFiltersReady = false;

/* ── Entry point ── */
async function initSpells() {
  if (allSpells.length === 0) {
    document.getElementById('spells-grid').innerHTML =
      '<div class="no-results">Loading arcane archive…</div>';

    try {
      const res = await fetch('data/spells.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      allSpells = await res.json();
    } catch (e) {
      console.error('Spell load error:', e);
      document.getElementById('spells-grid').innerHTML =
        '<div class="no-results">Could not load spell data.</div>';
      return;
    }
  }

  renderSpells();

  if (!spellFiltersReady) {
    setupSpellFilters();
    spellFiltersReady = true;
  }
}

/* ── Wire filter buttons ── */
function setupSpellFilters() {
  document.querySelectorAll('.spell-filter').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.spell-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeSpellRarity = btn.dataset.filter;
      renderSpells();
    };
  });

  document.querySelectorAll('.spell-type').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.spell-type').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeSpellType = btn.dataset.type;
      renderSpells();
    };
  });
}

/* ── Render filtered spell list ── */
function renderSpells() {
  const grid  = document.getElementById('spells-grid');
  const count = document.getElementById('spell-count');

  let filtered = allSpells;
  if (activeSpellRarity !== 'all')
    filtered = filtered.filter(s => (s.rarity || '').toLowerCase() === activeSpellRarity);
  if (activeSpellType !== 'all')
    filtered = filtered.filter(s => (s.type || '').toLowerCase() === activeSpellType.toLowerCase());

  count.textContent = filtered.length;
  document.querySelectorAll('.spell-type, .spell-filter').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
  });

  if (!filtered.length) {
    grid.innerHTML = '<div class="no-results">No spells found matching your filters.</div>';
    return;
  }

  grid.innerHTML = '';
  filtered.forEach((spell, i) => grid.appendChild(createSpellEl(spell, i)));
}

/* ── Spell stat bar builder ── */
const SPELL_STAT_DEFS = [
  { key: 'damageToCard',      label: 'Card Damage',  icon: '💥', max: 1000, color: '#f87171' },
  { key: 'damageToCastle',    label: 'Tower Damage',   icon: '🏰', max: 500,  color: '#fb923c' },
  { key: 'health',            label: 'Health',           icon: '❤️', max: 1000, color: '#4ade80' },
  { key: 'range',             label: 'Range',        icon: '🏹', max: 5000, color: '#60a5fa' },
  { key: 'vision',            label: 'Vision',       icon: '👁', max: 8000, color: '#a78bfa' },
  { key: 'speed',             label: 'Speed',        icon: '⚡', max: 3000, color: '#60a5fa' },
  { key: 'attackSpeed',       label: 'Attack Speed',   icon: '⏳', max: 5,    color: '#fb923c' },
  { key: 'timeBetweenDamage', label: 'Interval',     icon: '⏱️', max: 5,    color: '#fbbf24' },
  { key: 'lifetime',          label: 'Lifetime',          icon: '⌛', max: 200,  color: '#a78bfa' },
  { key: 'size',              label: 'Size',          icon: '📐', max: 10,   color: '#94a3b8' },
];

function spellStatDisplay(key,value) {
  const rectangle=key==='range'&&String(value).match(/^(\d+)\s*[x×]\s*(\d+)$/i);
  if(rectangle)return `${Number(rectangle[1])/1000} × ${Number(rectangle[2])/1000} tiles`;
  return key==='vision'?modalTiles(value):modalStatDisplay(key,value);
}

function buildSpellStatBars(stats) {
  return SPELL_STAT_DEFS
    .filter(s => stats[s.key] && stats[s.key] !== '-')
    .map(s => {
      const raw = parseFloat(String(stats[s.key]).replace(/[^0-9.]/g, '')) || 0;
      const pct = Math.min(100, (raw / s.max) * 100);
      return `
        <div class="stat-bar-row">
          <div class="stat-label-sm">${modalIcon(s.key)} ${s.label}</div>
          <div class="stat-bar-track">
            <div class="stat-bar-fill"
                 style="width:${pct}%;background:${s.color};box-shadow:0 0 8px ${s.color}60">
            </div>
          </div>
            <div class="stat-val-sm">${modalEscape(spellStatDisplay(s.key, stats[s.key]))}</div>
        </div>`;
    })
    .join('');
}

/* ── Form switcher for isMulti spells ── */
function buildSpellFormSwitcher(spell, activeIndex) {
  if (!spell.forms || !spell.forms.length) return '';
  const buttons = [
    `<button class="form-switch-btn spell-form-btn ${activeIndex === -1 ? 'active' : ''}"
             data-spell-form-index="-1">${modalIcon('lore')} ${spell.name}</button>`
  ].concat(
    spell.forms.map((f, i) =>
      `<button class="form-switch-btn spell-form-btn ${activeIndex === i ? 'active' : ''}"
               data-spell-form-index="${i}">${modalIcon('forms')} ${f.name}</button>`
    )
  ).join('');

  return `
    <div class="form-switcher spell-form-switcher">
      <div class="form-switcher-label">${modalIcon('forms')} Forms</div>
      <div class="form-switcher-btns">${buttons}</div>
    </div>`;
}

/* ── Modal renderer for spells ── */
function renderSpellModal(spell, activeFormIndex) {
  const rarity = (spell.rarity || 'common').toLowerCase();
  modal.dataset.kind = 'spell';
  renderModalIdentity(spell);
  applyModalRarity(rarity, spell.name);
  const stats  = spell.stats || {};
  const energy = stats.energy;
  const charge = stats.charge;

  const treat = spell.treat && spell.treat !== '-' ? spell.treat : null;
  const story = spell.story && spell.story !== '-' ? spell.story : null;

  /* Decide what content body to show */
  let bodyHtml = '';
  if (spell.isMulti && spell.forms && spell.forms.length && activeFormIndex >= 0) {
    const form = spell.forms[activeFormIndex];
    const fStats = { ...(form.stats || {}), ...(form.additionalStats || {}) };
    bodyHtml = `
      <div class="spell-modal-form-card">
        <div class="spell-modal-form-name">${modalIcon('forms')} ${form.name}</div>
        ${form.type ? `<div class="spell-modal-form-type">${modalTypes(form.type).join(' / ')}${form.note ? ' · ' + form.note : ''}</div>` : ''}
        <div class="spell-form-stat-bars">
          ${buildSpellStatBars(fStats) || '<p class="no-stat-msg">No stats available.</p>'}
        </div>
        ${form.trait ? `<div class="modal-section-label">Ability</div><div class="modal-trait-box" lang="az">${form.trait}</div>` : ''}
        ${buildLoreBlock(form.story && form.story !== '-' ? form.story : null)}
      </div>`;
  } else {
    bodyHtml = `
      <div id="panel-primary">
        ${buildSpellStatBars(stats) || '<p class="no-stat-msg">No stats available.</p>'}
      </div>
      ${treat ? `<div class="modal-section-label">Ability</div><div class="modal-trait-box" lang="az">${treat}</div>` : ''}
      ${buildLoreBlock(story)}`;
  }

  document.getElementById('modal-content').innerHTML = `
    <div class="spell-modal-badges">
      ${energy ? `<div class="spell-modal-energy">${modalIcon('mana')} <span>${energy}</span> Energy</div>` : ''}
      ${charge ? `<div class="spell-modal-charge">${'◆'.repeat(Math.min(charge, 5))} <span>${charge}</span> ${Number(charge) === 1 ? 'Charge' : 'Charges'}</div>` : ''}
    </div>

    ${spell.isMulti && spell.forms ? buildSpellFormSwitcher(spell, activeFormIndex) : ''}

    ${bodyHtml}
  `;

  const activeLoreName = (spell.isMulti && spell.forms && spell.forms.length && activeFormIndex >= 0)
    ? spell.forms[activeFormIndex].name : spell.name;
  const activeLoreText = (spell.isMulti && spell.forms && spell.forms.length && activeFormIndex >= 0)
    ? (spell.forms[activeFormIndex].story && spell.forms[activeFormIndex].story !== '-' ? spell.forms[activeFormIndex].story : null)
    : story;
  wireLoreExpand(document.getElementById('modal-content'), activeLoreName, activeLoreText);

  /* Wire form switcher buttons */
  document.querySelectorAll('.spell-form-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.spellFormIndex, 10);
      renderSpellModal(spell, idx);
    });
  });
}

/* Each spell has a silhouette and an enamel colour. The same seal is
   used for the archive and the larger illustration in its dialog. */
const SPELL_SEALS = {
  'Giga Bomb': ['#f57732', 'M13 2l2 6 6-3-3 6 5 3-7 1 1 7-5-5-5 5 1-7-7-1 5-3-3-6 6 3 2-6 1 3ZM12 8l-3 5 3 2 3-2Z'],
  'Spirit Of The Wild': ['#42c98c', 'M12 21C6 19 1 17 2 7Q8 8 11 15L6 12 12 19 18 12 13 15Q16 8 22 7C23 17 18 19 12 21ZM12 14Q6 9 12 1 18 9 12 14Z'],
  'Illustration Spell': ['#be8cff', 'M2 23 13 9 7 14Q9 5 22 2L19 9 15 10 18 11 14 16 8 17ZM16 20l3-1 1-3 1 3 3 1-3 1-1 3-1-3Z'],
  'Laser': ['#f46687', 'M1 23 10 11 8 8 13 9 16 2 17 7 23 2 18 10 23 11 16 13 17 17 13 14ZM2 7 9 3 8 6ZM16 19l6-3-7 6Z'],
  'Ember Strike': ['#fd6237', 'M12 22C2 21 2 12 7 8Q6 13 9 13C7 9 15 7 11 1Q19 6 16 13L20 9Q24 20 12 22ZM12 21Q17 20 13 13C13 17 7 17 12 21Z'],
  'Nightfall Curse': ['#9a78ee', 'M14 2A10 10 0 1 0 22 15Q6 20 14 2ZM17 2l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z'],
  'Present': ['#f58d9d', 'M3 12h7v9H3ZM14 12h7v9h-7ZM1 7h4Q3-2 12 5 21-2 19 7h4v4h-9V7h-4v4H1ZM10 7 6 4 7 7ZM14 7 18 4 17 7Z'],
  'Meteor': ['#fb7b47', 'M12 5 10 9 21 2 14 12 22 8 13 20A7 7 0 0 1 4 10ZM5 17Q6 12 10 12 4 10 5 17Z'],
  'Roots': ['#68cb86', 'M12 2Q9 16 1 20L9 17 7 22 12 18 18 23 16 17 23 20Q15 16 12 2ZM9 11Q3 12 2 5 9 6 9 11ZM15 9Q16 3 22 3 22 9 15 9Z'],
  'Lunar Mirrage': ['#68a1ec', 'M8 1A8 8 0 1 0 16 13Q4 16 8 1ZM16 2A8 8 0 1 1 8 15Q20 18 16 2ZM12 3l2 5-2 4-2-4Z'],
  'Shock Bomb': ['#9ab1ff', 'M14 1 3 14h8L8 23 21 9h-9ZM4 3h4L3 8ZM20 21h-5l6-6Z'],
  'Shield Of Serenity': ['#42caa5', 'M12 1 22 5Q22 18 12 23 2 18 2 5ZM12 5 5 8Q6 16 12 20 18 16 19 8ZM8 11l4-3 4 3-4 5Z'],
  'Healing Light': ['#83da89', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6ZM4 4l4 1-2 2ZM20 4l-4 1 2 2Z'],
  'Crystalline Prison': ['#60c9eb', 'M12 1 17 8 12 22 7 8ZM2 7 6 10 10 22 4 17ZM22 7 18 10 14 22 20 17Z'],
  'Dark Orb': ['#9e5adc', 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0ZM5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0ZM12 6 16 12 12 18 8 12Z'],
  'Reflector': ['#90aefe', 'M1 12 10 2v20ZM23 12 14 2v20ZM4 12 8 8v8ZM20 12 16 8v8Z'],
  'Guard Post': ['#a9a2cc', 'M5 22 7 10 4 7V2h4v4h2V2h4v4h2V2h4v5l-3 3 2 12h-5v-7h-4v7Z'],
  'Watchtower': ['#57a6e2', 'M1 12Q12-3 23 12 12 27 1 12ZM6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0ZM12 7 15 12 12 17 9 12Z'],
  'Ice Tower': ['#6eceff', 'M11 2h2v4l4-3-4 7 7-4 1 2-7 4 7 4-1 2-7-4 4 7-4-3v4h-2v-4l-4 3 4-7-7 4-1-2 7-4-7-4 1-2 7 4-4-7 4 3Z'],
  'Stone Wall': ['#8e9dba', 'M2 4h9v4H2ZM13 4h9v4h-9ZM1 10h5v4H1ZM8 10h8v4H8ZM18 10h5v4h-5ZM2 16h9v4H2ZM13 16h9v4h-9Z'],
  'Dragon Nest': ['#ed784e', 'M12 23Q11 13 1 17L3 7 9 2 7 9 12 13 17 9 15 2 21 7 23 17Q13 13 12 23ZM12 10 9 6 12 2 15 6Z'],
  'Obsidian Fortress': ['#ac76e7', 'M2 21 3 5 7 9 8 21ZM22 21 21 5 17 9 16 21ZM12 1 16 7 14 21h-4L8 7Z'],
  'Mana Surge': ['#4677f2', 'M12 1Q-4 21 12 22 28 21 12 1ZM7 13Q8 18 13 19 6 20 7 13Z'],
  'Arcane Shield': ['#8a7bf9', 'M12 1 22 5Q22 18 12 23 2 18 2 5ZM12 5 10 10 5 11 10 13 12 19 14 13 19 11 14 10Z'],
  'Void Rift': ['#bc60f1', 'M12 1 19 9 17 16 12 23 5 15 7 8ZM12 4 9 13 12 19 15 10ZM3 3 6 5 3 10ZM21 21 18 19 21 14Z'],
  "Stagnantia's Wrath": ['#fca243', 'M2 6 8 11 12 2 16 11 22 6 19 17H5ZM5 19h14v2H5ZM12 9l2 4-2 2-2-2Z'],
};

function spellSeal(spell) {
  const [tint, path] = SPELL_SEALS[spell.name] || SPELL_SEALS['Shock Bomb'];
  return `<div class="spell-seal" aria-hidden="true" style="--enamel:${tint}">
    <svg viewBox="-50 -50 100 100" fill="none" stroke="currentColor" stroke-width=".6">
      <circle r="44" stroke-dasharray="1 3" opacity=".8"/>
      <circle r="39"/>
      <path d="M0-49 8-40 36-36 40-8 49 0 40 8 36 36 8 40 0 49-8 40-36 36-40 8-49 0-40-8-36-36-8-40Z"/>
      <circle r="33" stroke-width="2" stroke-dasharray=".6 4.1"/>
      <circle r="29"/>
      <path fill="currentColor" d="M0-48 3-39 0-32-3-39ZM0 48 3 39 0 32-3 39ZM48 0 39 3 32 0 39-3ZM-48 0-39 3-32 0-39-3Z"/>
      <path class="spell-symbol" fill-rule="evenodd" stroke="none" transform="translate(-26 -26) scale(2.1667)" d="${path}"/>
    </svg>
  </div>`;
}

/* ── Build a single spell card element ── */
function createSpellEl(spell, idx) {
  const rarity = (spell.rarity || 'common').toLowerCase();
  const stats  = spell.stats || {};
  const energy = stats.energy;
  const charge = stats.charge;

  const el = document.createElement('div');
  el.className = `spell-item spell-${rarity}`;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-haspopup', 'dialog');
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
  });
  el.style.animationDelay = `${Math.min(idx, 8) * 0.025}s`;

  const statPairs = [
    ['DMG',    stats.damageToCard],
    ['Tower',   stats.damageToCastle],
    ['Range', stats.range && stats.range !== '-' ? spellStatDisplay('range', stats.range) : stats.range],
  ].filter(([, v]) => v && v !== '-');

  /* Charge dots */
  const maxChargeDots = 5;
  const chargeDots = charge
    ? Array.from({ length: maxChargeDots }, (_, i) =>
        `<span class="spell-charge-dot ${i < charge ? 'filled' : ''}"></span>`
      ).join('')
    : '';

  /* isMulti badge */
  const multiBadge = spell.isMulti
    ? `<span class="spell-multi-badge">${modalIcon('forms')} Multi</span>`
    : '';

  el.innerHTML = `
    ${spellSeal(spell)}
    <div class="spell-top-left-badges">
      ${energy ? `<div class="spell-energy-pill" title="Energy">${modalIcon('mana')} <strong>${energy}</strong></div>` : ''}
      ${charge ? `<div class="spell-charge-pill">
        <div class="spell-charge-dots">${chargeDots}</div>
        <span class="spell-charge-num">${charge} ${Number(charge) === 1 ? 'Charge' : 'Charges'}</span>
      </div>` : ''}
    </div>
    <div class="spell-top">
      <div>
        <div class="spell-rarity-tag">
          ${spell.rarity || ''} · ${spell.type || ''}
        </div>
        <div class="spell-name">${spell.name || 'Unknown'} ${multiBadge}</div>
      </div>
    </div>
    ${spell.treat ? `<p class="spell-treat" lang="az">${modalEscape(spell.treat)}</p>` : ''}
    <div class="spell-stats-row">
      ${statPairs.map(([l, v]) => `
        <div class="spell-stat">
          <span class="spell-stat-label">${l}</span>
          <span class="spell-stat-val">${v}</span>
        </div>`).join('')}
    </div>
  `;

  /* Click → spell modal */
  el.addEventListener('click', () => {
    el.focus({preventScroll:true});
    const modal = document.getElementById('modal-overlay');
    const img   = document.getElementById('modal-img');
    const ph    = document.getElementById('modal-placeholder');

    img.style.display = 'none';
    ph.style.display  = 'flex';
    ph.innerHTML = spellSeal(spell);
    document.getElementById('modal-artwork-open').hidden = true;

    const activeFormIndex = spell.isMulti && spell.forms && spell.forms.length ? -1 : null;
    renderSpellModal(spell, activeFormIndex);

    showModalDialog();
  });

  return el;
}
