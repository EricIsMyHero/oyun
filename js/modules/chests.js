/* ═══════════════════════════════════════════════════════
   js/modules/chests.js
   Sandıq sistemi — xətti çəki əsaslı mükafat paylanması
═══════════════════════════════════════════════════════ */

/* ── Weighted Random Reward (Xətti Azalan Çəki) ── */
function getContinuousWeightedReward(minReward, maxReward) {
  if (minReward === maxReward) return minReward;
  if (minReward > maxReward) return minReward;

  const rewards = [];
  const weights = [];
  const totalSteps = maxReward - minReward;
  const startChance = 0.40;
  const endChance   = 0.10;
  const stepChance  = (startChance - endChance) / totalSteps;

  for (let i = 0; i <= totalSteps; i++) {
    rewards.push(minReward + i);
    weights.push(startChance - i * stepChance);
  }

  const totalWeight = weights.reduce((a, w) => a + w, 0);
  let rand = Math.random() * totalWeight;

  for (let i = 0; i < rewards.length; i++) {
    if (rand < weights[i]) return rewards[i];
    rand -= weights[i];
  }
  return maxReward;
}

/* ── Sandıq Konfiqurasiyası ──
   reward fields: [min, max] or null (o resurs bu sandıqda yoxdur)
   Columns: gold, cardPiece, rubyPiece, towerGearPiece, cardShard,
            dungeonKey, goldCard, pieceCard
*/
const CHEST_DEFS = [
  {
    id: 'mundane',
    name: 'Mundane',
    icon: '📦',
    rarity: 'mundane',
    priceRuby: 10,
    priceUSD: '$0.44',
    priceUSDReal: '$0.50',
    desc: 'Başlanğıc səviyyəsi. Əsas resurslara sahib ol.',
    rewards: {
      gold:          [75, 250],
      cardPiece:     [150, 500],
      rubyPiece:     [1, 5],
      towerGearPiece:[4, 6],
      cardShard:     [0, 10],
      dungeonKey:    null,
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'familiar',
    name: 'Familiar',
    icon: '🟢',
    rarity: 'familiar',
    priceRuby: 25,
    priceUSD: '$1.18',
    priceUSDReal: '$1.24',
    desc: 'Tanış resurslara daha güclü giriş.',
    rewards: {
      gold:          [125, 375],
      cardPiece:     [250, 750],
      rubyPiece:     [3, 7],
      towerGearPiece:[6, 8],
      cardShard:     [0, 15],
      dungeonKey:    null,
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'arcane',
    name: 'Arcane',
    icon: '🔮',
    rarity: 'arcane',
    priceRuby: 50,
    priceUSD: '$2.32',
    priceUSDReal: '$2.38',
    desc: 'Sehrli aura. Zindana açar ehtimalı başlayır.',
    rewards: {
      gold:          [250, 500],
      cardPiece:     [500, 1000],
      rubyPiece:     [5, 10],
      towerGearPiece:[8, 10],
      cardShard:     [5, 20],
      dungeonKey:    [0, 1],
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'relic',
    name: 'Relic',
    icon: '🔴',
    rarity: 'relic',
    priceRuby: 75,
    priceUSD: '$3.50',
    priceUSDReal: '$3.56',
    desc: 'Qədim əşyalar. Daha çox açar, daha çox güc.',
    rewards: {
      gold:          [375, 750],
      cardPiece:     [750, 1500],
      rubyPiece:     [10, 15],
      towerGearPiece:[10, 12],
      cardShard:     [5, 25],
      dungeonKey:    [0, 2],
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'ascendant',
    name: 'Ascendant',
    icon: '🟠',
    rarity: 'ascendant',
    priceRuby: 150,
    priceUSD: '$6.31',
    priceUSDReal: '$6.37',
    desc: 'Yüksək dərəcə. Qızıl kart və parça kart şansı!',
    rewards: {
      gold:          [625, 1000],
      cardPiece:     [1250, 2000],
      rubyPiece:     [15, 25],
      towerGearPiece:[12, 14],
      cardShard:     [10, 30],
      dungeonKey:    [0, 3],
      goldCard:      [0, 1],
      pieceCard:     [0, 1],
    }
  },
  {
    id: 'apex',
    name: 'Apex',
    icon: '⚡',
    rarity: 'apex',
    priceRuby: 225,
    priceUSD: '$9.49',
    priceUSDReal: '$9.55',
    desc: 'Zirvə gücü. Elite mükafatlar.',
    rewards: {
      gold:          [875, 1375],
      cardPiece:     [1750, 2750],
      rubyPiece:     [25, 50],
      towerGearPiece:[14, 16],
      cardShard:     [10, 35],
      dungeonKey:    [1, 3],
      goldCard:      [0, 1],
      pieceCard:     [0, 1],
    }
  },
  {
    id: 'emergent',
    name: 'Emergent',
    icon: '🌱',
    rarity: 'emergent',
    priceRuby: 300,
    priceUSD: '$11.26',
    priceUSDReal: '$11.32',
    desc: 'İstifadə etdikcə güclənən enerjinin sandığı.',
    rewards: {
      gold:          [1000, 1750],
      cardPiece:     [2000, 3500],
      rubyPiece:     [50, 75],
      towerGearPiece:[16, 18],
      cardShard:     [20, 40],
      dungeonKey:    [1, 4],
      goldCard:      [0, 1],
      pieceCard:     [0, 1],
    }
  },
  {
    id: 'ethereal',
    name: 'Ethereal',
    icon: '👻',
    rarity: 'ethereal',
    priceRuby: 375,
    priceUSD: '$14.09',
    priceUSDReal: '$14.15',
    desc: 'Saf enerjinin mükafatı. Ən yüksək tier.',
    rewards: {
      gold:          [1250, 2250],
      cardPiece:     [2500, 4500],
      rubyPiece:     [75, 100],
      towerGearPiece:[18, 20],
      cardShard:     [20, 50],
      dungeonKey:    [1, 5],
      goldCard:      [1, 2],
      pieceCard:     [1, 2],
    }
  },
  {
    id: 'lucky1',
    name: 'Lucky Chest I',
    icon: '🍀',
    rarity: 'ascendant',
    priceRuby: 30,
    priceUSD: '$1.43',
    priceUSDReal: '$1.48',
    desc: 'Sürpriz sandıq. Geniş aralıq, tam şanslı!',
    rewards: {
      gold:          [100, 500],
      cardPiece:     [200, 1000],
      rubyPiece:     [0, 20],
      towerGearPiece:[0, 8],
      cardShard:     [0, 10],
      dungeonKey:    [0, 3],
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'lucky2',
    name: 'Lucky Chest II',
    icon: '🌠',
    rarity: 'apex',
    priceRuby: 80,
    priceUSD: '$3.75',
    priceUSDReal: '$3.80',
    desc: 'Böyük şans sandığı. Kəskin mükafat potensialı.',
    rewards: {
      gold:          [100, 1250],
      cardPiece:     [200, 2500],
      rubyPiece:     [0, 50],
      towerGearPiece:[0, 20],
      cardShard:     [0, 25],
      dungeonKey:    [0, 5],
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'ruby',
    name: 'Ruby Chest',
    icon: '💎',
    rarity: 'relic',
    priceRuby: 50,
    priceUSD: '$2.43',
    priceUSDReal: '$2.48',
    desc: 'Ruby parçaları üçün xüsusi sandıq. Min. 10 parça!',
    rewards: {
      gold:          [25, 50],
      cardPiece:     [50, 100],
      rubyPiece:     [0, 1000],
      towerGearPiece:[2, 4],
      cardShard:     null,
      dungeonKey:    null,
      goldCard:      null,
      pieceCard:     null,
    }
  },
  {
    id: 'piece',
    name: 'Piece Chest',
    icon: '🧩',
    rarity: 'familiar',
    priceRuby: 25,
    priceUSD: '$1.19',
    priceUSDReal: '$1.24',
    desc: 'Yalnız kart parçası verir. Dəstə qurmaq üçün ideal.',
    rewards: {
      gold:          null,
      cardPiece:     [500, 1000],
      rubyPiece:     [25, 50],
      towerGearPiece:null,
      cardShard:     null,
      dungeonKey:    null,
      goldCard:      null,
      pieceCard:     null,
    }
  },
];

/* ── Reward meta (label, icon, wallet key) ── */
const REWARD_META = {
  gold:           { label: 'Gold',              icon: '🪙',  walletKey: 'gold'      },
  cardPiece:      { label: 'Card Piece',        icon: '🃏',  walletKey: 'cardPiece' },
  rubyPiece:      { label: 'Ruby Piece',        icon: '🔴',  walletKey: 'rubyPiece' },
  towerGearPiece: { label: 'Tower Gear Piece',  icon: '⚙️',  walletKey: 'gear'      },
  cardShard:      { label: 'Card Shard',        icon: '✨',  walletKey: 'cardShard' },
  dungeonKey:     { label: 'Dungeon Key',       icon: '🗝️',  walletKey: 'key'       },
  goldCard:       { label: 'Gold Card',         icon: '🌟',  walletKey: 'goldCard'  },
  pieceCard:      { label: 'Piece Card',        icon: '🧩',  walletKey: 'pieceCard' },
};

/* ── Roll rewards for a chest ── */
function rollChest(chest) {
  const rolled = {};
  for (const [key, range] of Object.entries(chest.rewards)) {
    if (!range) continue;
    const val = getContinuousWeightedReward(range[0], range[1]);
    if (val > 0) rolled[key] = val;
  }
  return rolled;
}

/* ── Render chest grid ── */
let chestsInitialized = false;
let chestTrigger;

function initChests() {
  if (chestsInitialized) return;
  chestsInitialized = true;

  const grid = document.getElementById('chests-grid');
  if (!grid) return;

  grid.innerHTML = CHEST_DEFS.map(c => `
    <div class="chest-card chest-card--${c.rarity}" data-chest-id="${c.id}">
      <div class="chest-card__bg-glow"></div>
      <div class="chest-card__icon"><span class="court-treasure chest" aria-hidden="true"></span></div>
      <div class="chest-rarity-tag chest-rarity--${c.rarity}">${c.rarity.toUpperCase()}</div>
      <div class="chest-name">${c.name}</div>
      <p class="chest-desc">${c.desc}</p>
      <div class="chest-reward-preview">
        ${Object.entries(c.rewards).filter(([,v]) => v).map(([k, range]) => `
          <div class="chest-reward-row">
            <span class="chest-reward-icon">${treasuryIcon(REWARD_META[k].label)}</span>
            <span class="chest-reward-label">${REWARD_META[k].label}</span>
            <span class="chest-reward-range">${range[0]}–${range[1]}</span>
          </div>
        `).join('')}
      </div>
      <div class="chest-footer">
        <div class="chest-prices">
          <span class="chest-price-ruby">${treasuryIcon('Ruby')} ${c.priceRuby}</span>
          <span class="chest-price-usd" data-shop-usd="${shopDollarCents(c.priceUSD)}">${shopDollarOffer(shopDollarCents(c.priceUSD))}</span>
        </div>
        <div class="chest-payment-actions">
          <button type="button" class="chest-open-btn" data-chest-payment="ruby" aria-label="${c.name} · Ruby ilə aç">Ruby ilə aç</button>
          <button type="button" class="chest-open-btn" data-chest-payment="usd" aria-label="${c.name} · USD ilə al">USD ilə al</button>
        </div>
      </div>
    </div>
  `).join('');

  /* Open button listeners */
  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-chest-payment]');
    if (!button) return;
    openChest(button.closest('[data-chest-id]').dataset.chestId, button.dataset.chestPayment);
  });

  /* Close result overlay */
  const result = document.getElementById('chest-result-overlay');
  result.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeChestResult();
    if (e.key !== 'Tab') return;
    const close = document.getElementById('chest-result-close');
    const again = document.getElementById('chest-open-again-btn');
    e.preventDefault();
    (document.activeElement === close ? again : close).focus();
  });
  document.getElementById('chest-result-close').addEventListener('click', closeChestResult);
  document.getElementById('chest-result-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeChestResult();
  });

  /* Open again */
  document.getElementById('chest-open-again-btn').addEventListener('click', () => {
    const { lastChest, lastPayment } = document.getElementById('chest-result-overlay').dataset;
    if (lastChest) openChest(lastChest, lastPayment, true);
  });
}

function openChest(chestId, payment = 'ruby', repeat = false) {
  const chest = CHEST_DEFS.find(c => c.id === chestId);
  if (!chest) return;

  const bonus = shopRubyBonus();
  let rewards, charm;
  function grantRewards() {
    rewards = rollChest(chest);
    charm = Charms.chest(rewards);
    for (const [key, value] of Object.entries(rewards)) {
      wallet[REWARD_META[key].walletKey] += value;
    }
  }
  if (payment === 'usd') {
    const paid = purchaseShopUSD(chest.name + ' Sandığı', shopDollarCents(chest.priceUSD), {
      discount: true, bonus, grant: grantRewards,
    });
    if (!paid) return;
  } else {
    if (wallet.ruby < chest.priceRuby) {
      showShopToast(`Ruby kifayət deyil! ${chest.priceRuby} Ruby lazımdır.`, false);
      return;
    }
    wallet.ruby -= chest.priceRuby;
    grantRewards();
    finishShopPurchase(bonus);
  }

  /* Build result HTML */
  const rewardRows = Object.entries(rewards).map(([key, val]) => {
    const meta = REWARD_META[key];
    const isJackpot = chest.rewards[key] && val - (charm.extra[key] || 0) >= chest.rewards[key][1];
    const isZero = val === 0;
    if (isZero) return '';
    return `
      <div class="chest-result-reward-row ${isJackpot ? 'jackpot' : ''}">
        <span class="chest-result-reward-icon">${treasuryIcon(meta.label)}</span>
        <span class="chest-result-reward-label">${meta.label}</span>
        <span class="chest-result-reward-val ${isJackpot ? 'jackpot-val' : ''}">
          ${val.toLocaleString()}${charm.extra[key] ? ' (+' + charm.extra[key] + ')' : ''}${isJackpot ? ' 🎉' : ''}
        </span>
      </div>
    `;
  }).join('');

  /* Show overlay */
  const overlay = document.getElementById('chest-result-overlay');
  overlay.dataset.lastChest = chestId;
  overlay.dataset.lastPayment = payment;
  document.getElementById('chest-result-icon').innerHTML = treasuryIcon('Chest');
  document.getElementById('chest-result-chest-name').textContent = chest.name + ' Sandığı';
  document.getElementById('chest-result-rewards').innerHTML = rewardRows || '<p style="color:var(--muted);font-style:italic">Bu dəfə heç nə çıxmadı...</p>';
  const bonusLabel = document.getElementById('chest-result-bonus');
  bonusLabel.textContent = [
    bonus && `Abunəlik bonusu · +${bonus} Ruby`,
    charm.item && `${charm.item.rarity} tılsım · +${charm.item.percent}% · ${charm.remaining} sandıq qaldı`
  ].filter(Boolean).join(' · ');
  bonusLabel.hidden = !bonusLabel.textContent;
  const cost = payment === 'usd' ? shopDollarPrice(shopCheckoutCents(shopDollarCents(chest.priceUSD), true)) : `${chest.priceRuby} Ruby`;
  document.getElementById('chest-open-again-btn').textContent = `Yenidən aç · ${cost}`;

  /* Animate open */
  const box = document.getElementById('chest-result-box');
  overlay.classList.add('active');
  if (!repeat) {
    chestTrigger = document.activeElement;
    document.getElementById('chest-result-close').focus({ preventScroll: true });
    box.style.animation = 'none';
    void box.offsetWidth;
    box.style.animation = 'chest-pop 0.5s cubic-bezier(0.34,1.56,0.64,1) both';
  }

  /* Stagger reward rows */
  const rows = document.querySelectorAll('.chest-result-reward-row');
  rows.forEach((row, i) => {
    row.style.animationDelay = `${0.1 + i * 0.07}s`;
    row.classList.remove('row-reveal');
    void row.offsetWidth;
    row.classList.add('row-reveal');
  });
}

function closeChestResult() {
  document.getElementById('chest-result-overlay').classList.remove('active');
  chestTrigger?.focus({ preventScroll: true });
}

window.initChests = initChests;
