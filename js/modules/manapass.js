/* ═══════════════════════════════════════════════════════
   js/modules/manapass.js
   Mana Pass — horizontal scroll track, JSON data
═══════════════════════════════════════════════════════ */

let mpInitialized = false;
let currentPass   = 'silver';
let playerPoints  = 0;
let MP_DATA       = null;

const MP_PER_TIER = 500;

/* ── Load data then init ── */
async function initManaPass() {
  if (mpInitialized) return;
  mpInitialized = true;

  try {
    const res = await fetch('data/manapass.json?v=3');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    MP_DATA = await res.json();
  } catch(e) {
    console.error('manapass.json yüklənmədi', e);
    mpInitialized = false;
    document.getElementById('manapass-section').textContent = 'Mana Pass yüklənmədi. Menyudan yenidən aç.';

    return;
  }

  currentPass = ownedManaPass;
  buildUI();
  bindEvents();
  rerender();
}

/* ── Build static HTML ── */
function buildUI() {
  const sec = document.getElementById('manapass-section');
  sec.innerHTML = `
    <div class="section-wrap">
    <div class="mp-hero">
      <p class="section-eyebrow">Mövsüm Keçidi</p>
      <h2 class="mp-hero__title section-title">Mana Pass</h2>
      <p class="mp-hero__sub">Hər oyun, hər qələbə — daha çox Mana. 100 tier keç, ödüllərini topla.</p>

      <div class="mp-pass-selector" id="mp-pass-selector" role="group" aria-label="Mana Pass planları">
        ${Object.entries(MP_DATA.plans).map(([key, plan]) => `
          <button type="button" class="mp-pass-btn mp-pass-btn--${key}" data-pass="${key}" aria-label="${plan.name}">
            <span class="court-treasure pass" aria-hidden="true"></span>
            ${plan.name.replace('Mana Pass ', '')}
            <span class="mp-pass-price" ${plan.cents ? `data-shop-usd="${plan.cents}"` : ''}>${plan.cents ? shopDollarOffer(plan.cents) : 'Pulsuz'}</span>
          </button>
        `).join('')}
      </div>
      <div class="mp-purchase">
        <button type="button" class="btn-secondary" id="mp-buy" hidden></button>
        <span id="mp-purchase-status" role="status"></span>
      </div>

      <div class="mp-info-bar">
        <div class="mp-info-item"><span class="mp-info-label">Mövsüm</span><span class="mp-info-val">50 gün</span></div>
        <div class="mp-info-item"><span class="mp-info-label">Hər tier</span><span class="mp-info-val">500 MP</span></div>
        <div class="mp-info-item"><span class="mp-info-label">Gündəlik</span><span class="mp-info-val">5 tier</span></div>
        <div class="mp-info-item"><span class="mp-info-label">1. həftə</span><span class="mp-info-val">20. tier</span></div>
      </div>

      <details class="mp-earning">
      <summary>Mana xalları necə qazanılır?</summary>
      <div class="mp-earn-grid">
        <div class="mp-earn-row"><span>Qazanma</span><span class="mp-earn-pts">+250</span></div>
        <div class="mp-earn-row"><span>Uduzma</span><span class="mp-earn-pts">+125</span></div>
        <div class="mp-earn-row"><span>3-5 oyun</span><span class="mp-earn-pts">+150</span></div>
        <div class="mp-earn-row"><span>6-7 oyun</span><span class="mp-earn-pts">+175</span></div>
        <div class="mp-earn-row"><span>8-9 oyun</span><span class="mp-earn-pts">+200</span></div>
        <div class="mp-earn-row"><span>10+ oyun</span><span class="mp-earn-pts">+225</span></div>
        <div class="mp-earn-row"><span>Qoşulma</span><span class="mp-earn-pts">+75</span></div>
        <div class="mp-earn-row"><span>Kart UP</span><span class="mp-earn-pts">+50</span></div>
      </div>
    </details>
    </div>

    <!-- Progress -->
    <div class="mp-progress-section">
      <div class="mp-progress-inner">
        <div class="mp-prog-left">
          <span class="mp-prog-label">Tier</span>
          <span class="mp-prog-tier" id="mp-tier-display">0</span>
        </div>
        <div class="mp-prog-center">
          <div class="mp-prog-bar"><div class="mp-prog-fill" id="mp-prog-fill"></div></div>
          <div class="mp-prog-sub"><span id="mp-pts-cur">0</span> / 500 MP</div>
        </div>
        <div class="mp-prog-right">
          <span class="mp-prog-label">Toplam</span>
          <span class="mp-prog-total" id="mp-total-pts">0</span>
        </div>
      </div>
      <div class="mp-sim-btns" role="group" aria-label="Mana Pass simulyatoru">
        <button class="mp-sim-btn" data-pts="250">+250</button>
        <button class="mp-sim-btn" data-pts="125">+125</button>
        <button class="mp-sim-btn" data-pts="175">+175</button>
        <button class="mp-sim-btn" data-pts="150">+150</button>
        <button class="mp-sim-btn" data-pts="50">+50</button>
        <button class="mp-sim-btn" data-pts="75">+75</button>
        <button type="button" class="mp-sim-btn mp-sim-btn--max" data-pts="${tierLimit() * MP_PER_TIER}">${tierLimit()}-cü səviyyəyə keç</button>
        <button class="mp-sim-btn mp-sim-btn--reset" id="mp-reset-btn">↺ Sıfırla</button>
      </div>
    </div>

    <div class="mp-legend">
      <button type="button" class="mp-shift" data-shift="-1" aria-label="Əvvəlki səviyyələr">←</button>
      <span id="mp-plan-track-label"></span>
      <button type="button" class="mp-shift" data-shift="1" aria-label="Sonrakı səviyyələr">→</button>
    </div>
    <div class="mp-track-outer" id="mp-track-outer" tabindex="0" role="region" aria-labelledby="mp-plan-track-label">
      <div class="mp-track-scroll">
        <div class="mp-track-row-tier" id="mp-row-tier"></div>
        <div id="mp-row-rewards"></div>
      </div>
    </div>

    <section class="mp-totals-section" aria-labelledby="mp-totals-title">
      <h3 class="mp-totals-title" id="mp-totals-title">Toplanan ödüllər</h3>
      <div class="mp-totals-grid" id="mp-totals-grid"></div>
      <h3 class="mp-totals-title mp-cosmetics-title" id="mp-cosmetics-title">Cosmetics</h3>
      <div class="mp-totals-grid" id="mp-cosmetics" aria-labelledby="mp-cosmetics-title"></div>
    </section>
    </div>
  `;
}

/* ── Bind events ── */
function bindEvents() {
  /* Pass selector */
  document.querySelectorAll('.mp-pass-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentPass = btn.dataset.pass;
      rerender();
    });
  });
  document.getElementById('mp-buy').addEventListener('click', () => {
    if (!canBuyManaPass(currentPass)) return;
    const selection = currentPass;
    const plan = MP_DATA.plans[selection];
    const confirmed = purchaseShopUSD(plan.name, plan.cents, {
      discount: true,
      grant: () => { ownedManaPass = selection; },
    });
    if (confirmed) rerender();
  });
  document.addEventListener('shop-offers-updated', rerender);

  const track = document.getElementById('mp-track-outer');
  document.querySelectorAll('.mp-shift').forEach(button => {
    button.addEventListener('click', () => track.scrollBy({
      left: Number(button.dataset.shift) * (track.clientWidth - 85),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }));
  });

  /* Sim buttons */
  document.querySelectorAll('.mp-sim-btn[data-pts]').forEach(btn => {
    btn.addEventListener('click', () => {
      playerPoints = Math.min(tierLimit() * MP_PER_TIER, playerPoints + Number(btn.dataset.pts));
      rerender();
      scrollToCurrentTier();
    });
  });

  document.getElementById('mp-reset-btn')?.addEventListener('click', () => {
    playerPoints = 0;
    rerender();
    scrollToCurrentTier();
  });
}

function canBuyManaPass(plan) {
  return MP_DATA.plans[plan].cents > MP_DATA.plans[ownedManaPass].cents;
}

function renderManaPassOffer() {
  for (const button of document.querySelectorAll('#mp-pass-selector [data-pass]')) {
    const selected = button.dataset.pass === currentPass;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  const plan = MP_DATA.plans[currentPass];
  const buy = document.getElementById('mp-buy');
  const status = document.getElementById('mp-purchase-status');
  buy.hidden = !canBuyManaPass(currentPass);
  buy.textContent = buy.hidden ? '' : `${plan.name} al · ${shopDollarPrice(shopCheckoutCents(plan.cents, true))}`;
  const active = MP_DATA.plans[ownedManaPass];
  status.textContent = buy.hidden && plan.cents ? `${active.name} aktivdir` : '';
}

function tierLimit() {
  return MP_DATA.tiers.at(-1).tier;
}

function currentTier() {
  return Math.min(Math.floor(playerPoints / MP_PER_TIER), tierLimit());
}

function renderTrack(tier, visiblePlans) {
  const lastTier = tierLimit();
  const nextTier = Math.min(tier + 1, lastTier);
  const levels = MP_DATA.tiers.map(level => {
    const number = level.tier;
    const current = number === nextTier && tier < lastTier;
    const classes = [
      number === lastTier ? 'final' : '',
      number % 10 === 0 && number !== lastTier ? 'milestone' : '',
      current ? 'current' : '',
    ].join(' ');
    return { level, number, reached: number <= tier, current, classes };
  });

  const tierCells = levels.map(({ number, reached, current, classes }) =>
    `<div class="mp-cell mp-cell--tier ${classes} ${reached ? 'claimed' : ''}" data-i="${number}">
      ${number === lastTier ? '<span class="mp-final-star" aria-hidden="true">★</span>' : ''}
      <span class="mp-tier-num">${number}</span>
      ${reached ? '<div class="mp-check" aria-hidden="true">✓</div>' : ''}
      ${current ? '<div class="mp-cur-arrow" aria-hidden="true">▼</div>' : ''}
    </div>`).join('');

  const rewardRows = visiblePlans.map(plan => {
    const name = MP_DATA.plans[plan].name;
    const rewardCells = levels.map(({ level, number, reached, classes }) => {
      const [key, quantity] = level[plan];
      const reward = MP_DATA.rewards[key];
      return `<div class="mp-cell mp-cell--reward ${classes} ${reached ? 'claimed' : ''}"
        title="${number} · ${quantity} ${modalEscape(reward.name)}${reached ? ' · Toplanıb' : ''}">
        ${reached ? '<div class="mp-check-sm" aria-hidden="true">✓</div>' : ''}
        <span class="mp-rwd-icon" aria-hidden="true">${window.treasuryIcon?.(reward.name) || reward.icon}</span>
        <span class="mp-rwd-qty">${quantity}</span>
        <span class="mp-rwd-lbl">${modalEscape(reward.name)}</span>
      </div>`;
    }).join('');
    return `<div class="mp-track-row-rewards" data-plan="${plan}" role="group" aria-label="${modalEscape(name)}">
      <span class="mp-track-row-label" aria-hidden="true">${modalEscape(name.replace('Mana Pass ', ''))}</span>
      ${rewardCells}
    </div>`;
  }).join('');

  document.getElementById('mp-plan-track-label').textContent = MP_DATA.plans[currentPass].name;
  document.getElementById('mp-row-tier').innerHTML = '<span class="mp-track-row-label">Tier</span>' + tierCells;
  document.getElementById('mp-row-rewards').innerHTML = rewardRows;
}

function renderCollectedRewards(tier, visiblePlans) {
  const totals = {};
  const cosmetics = [];
  document.getElementById('mp-totals-title').textContent = `Səviyyə ${tier} · Toplanan ödüllər`;

  for (const level of MP_DATA.tiers) {
    if (level.tier > tier) break;
    for (const plan of visiblePlans) {
      const [key, quantity] = level[plan];
      const reward = MP_DATA.rewards[key];
      if (reward.kind) {
        cosmetics.push({ ...reward, quantity, plan, tier: level.tier });
      } else {
        totals[key] = (totals[key] || 0) + quantity;
      }
    }
  }

  const totalCard = (name, icon, quantity) => `<div class="mp-total-card" data-qty="${quantity}">
    <span class="mp-total-icon" aria-hidden="true">${window.treasuryIcon?.(name) || icon}</span>
    <span class="mp-total-qty">${quantity.toLocaleString()}</span>
    <span class="mp-total-name">${modalEscape(name)}</span>
  </div>`;
  const cards = Object.entries(totals)
    .map(([key, quantity]) => totalCard(MP_DATA.rewards[key].name, MP_DATA.rewards[key].icon, quantity))
    .join('');
  const cosmeticCount = cosmetics.reduce((sum, item) => sum + item.quantity, 0);
  const cosmeticTotal = cosmeticCount ? totalCard('Cosmetics', '◇', cosmeticCount) : '';
  document.getElementById('mp-totals-grid').innerHTML = cards + cosmeticTotal ||
    '<p class="mp-totals-empty">İlk səviyyəni tamamladıqda ödüllər burada görünəcək.</p>';

  document.getElementById('mp-cosmetics-title').hidden = cosmetics.length === 0;
  document.getElementById('mp-cosmetics').innerHTML = cosmetics.map(item => `
    <div class="mp-total-card mp-cosmetic-card">
      <span class="mp-total-icon" aria-hidden="true">${window.treasuryIcon?.(item.name) || item.icon}</span>
      <div>
        <strong>${modalEscape(item.name)}</strong>
        <p>${modalEscape(item.kind)} · ${modalEscape(MP_DATA.plans[item.plan].name)} · Tier ${item.tier}</p>
      </div>
    </div>`).join('');
}

/* ── Progress bar ── */
function updateProgress() {
  const t = currentTier();
  const pts = playerPoints % MP_PER_TIER;
  const finished = t === tierLimit();
  const pct = finished ? 100 : (pts / MP_PER_TIER) * 100;

  const tierEl  = document.getElementById('mp-tier-display');
  const fillEl  = document.getElementById('mp-prog-fill');
  const ptsEl   = document.getElementById('mp-pts-cur');
  const totalEl = document.getElementById('mp-total-pts');

  if (tierEl)  tierEl.textContent  = finished ? `${t} ✓` : t;
  if (fillEl)  { fillEl.style.width = pct + '%'; fillEl.classList.add('flash'); setTimeout(()=>fillEl.classList.remove('flash'),500); }
  if (ptsEl)   ptsEl.textContent   = finished ? '—' : pts;
  if (totalEl) totalEl.textContent = playerPoints.toLocaleString();
}

/* ── Scroll to current tier ── */
function scrollToCurrentTier() {
  const t = currentTier();
  const outer = document.getElementById('mp-track-outer');
  if (!outer) return;
  const cell = outer.querySelector(`[data-i="${Math.max(1, t)}"]`);
  if (!cell) return;
  const left = cell.offsetLeft + (cell.offsetWidth - outer.clientWidth) / 2;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  outer.scrollTo({ left: Math.max(0, left), behavior });
}

function rerender() {
  const tier = currentTier();
  const plans = Object.keys(MP_DATA.plans);
  const visiblePlans = plans.slice(0, plans.indexOf(currentPass) + 1);
  renderManaPassOffer();
  updateProgress();
  renderTrack(tier, visiblePlans);
  renderCollectedRewards(tier, visiblePlans);
}

window.initManaPass = initManaPass;
