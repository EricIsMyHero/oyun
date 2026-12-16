/* ═══════════════════════════════════════════════════════
   js/modules/shop.js
   Shop section — currency, packs, boosters, cosmetics, bundles
═══════════════════════════════════════════════════════ */

let shopInitialized = false;

const SHOP_SAVE_KEY = 'clash-a-mana-shop-v1';
const SHOP_SUBSCRIPTION = { cents: 499, discountPercent: 5, purchaseRuby: 1 };
const RUBY_PACKS = {
  20:   { cents: 99,   weekend: 2,  first: 4,   subscription: 1 },
  105:  { cents: 499,  weekend: 9,  first: 19,  subscription: 5 },
  235:  { cents: 999,  weekend: 19, first: 38,  subscription: 9 },
  530:  { cents: 1999, weekend: 32, first: 64,  subscription: 19 },
  1185: { cents: 3999, weekend: 47, first: 118, subscription: 36 },
  3205: { cents: 9999, weekend: 64, first: 256, subscription: 80 },
};
let shopSubscriber = false;
let ownedManaPass = 'silver';
const purchasedRubyPacks = new Set();

/* Player wallet state */
const wallet = {
  gold:       5000,
  cardPiece:  10000,
  ruby:       1000,
  rubyPiece:  10000,
  gear:       100,
  cardShard:  1000,
  mana:       100,
  key:        10,
  goldCard:   10,
  pieceCard:  10,
};

/* Wallet field → DOM id map */
const WALLET_IDS = {
  gold:      'wallet-gold',
  cardPiece: 'wallet-cardpiece',
  ruby:      'wallet-ruby',
  rubyPiece: 'wallet-rubypiece',
  gear:      'wallet-gear',
  cardShard: 'wallet-cardshard',
  mana:      'wallet-mana',
  key:       'wallet-key',
  goldCard:  'wallet-goldcard',
  pieceCard: 'wallet-piececard',
};

/* The same marks identify resources in the wallet, shop and reward tracks. */
const TREASURY_MARKS = {
  Gold: '<circle cx="16" cy="16" r="14" fill="#bd7023" stroke="#ffda75" stroke-width="2"/><circle cx="16" cy="15" r="11" fill="#ffd974" stroke="#874918"/><path fill="#ae570f" d="m16 5 7 10-7 10-7-10Z"/><path fill="#fff6c3" d="m16 8 4 7h-8Z"/>',
  Ruby: '<path d="M2 11 10 3h12l8 8-14 18Z" stroke="#ffabaf" fill="#c51a52"/><path fill="#ff8192" d="M3 11h26l-7-7H10Z"/><path fill="#801642" d="M20 11h9L16 28Z"/><path fill="#ff405c" d="M10 11 16 4l6 7-6 16Z"/><path fill="white" d="m5 10 6-6h4l-5 6Z"/>',
  'Ruby Piece': '<path d="m6 27 4-17 15-7-3 19Z" fill="#cb2451" stroke="#ffbfbf"/><path fill="#ff92af" d="m7 26 4-16 13-6-9 12Z"/><path fill="#7d1b44" d="M7 26 22 15l-1 6Z"/>',
  'Card Piece': '<g transform="rotate(16 16 16)"><path d="M6 3h20v26H6V19h6l2-6-8 1Z" fill="#426198" stroke="#ffdc96" stroke-width="2"/><path fill="#acc9ff" d="m19 9 4 7-4 7-4-7Z"/></g>',
  'Mana Shard': '<path fill="#8960da" stroke="#efd6ff" d="m20 2 7 11-13 17-9-11Z"/><path fill="#dee0ff" d="M6 19 20 3l-5 14Z"/><path fill="#6326af" d="m15 17 12-4-13 16Z"/><path fill="#d3a5ff" d="m6 19 9-2-1 12Z"/>',
  'Card Shard': '<path fill="#90edcc" stroke="#e2fff0" d="m17 2 10 5-6 18-16 5Z"/><path fill="#248472" d="m6 29 11-25 1 15 8-11-5 16Z"/>',
  'Dungeon Key': '<g transform="rotate(35 16 16)" fill="none" stroke="#f7d586" stroke-width="3"><circle cx="16" cy="9" r="6"/><path d="M16 15v16m0-4h7m-7-5h4"/></g>',
  'Tower Gear': '<g fill="none" stroke="#bccfea" stroke-width="4"><circle cx="16" cy="16" r="9"/><path d="M16 2v5m0 18v5M2 16h5m18 0h5M6 6l4 4m12 12 4 4M6 26l4-4m12-12 4-4"/></g><circle cx="16" cy="16" r="4" fill="#f1c370"/>',
  'Gold Card': '<rect x="5" y="2" width="22" height="28" rx="4" fill="#b57731" stroke="#ffdb82"/><path fill="#ffe4a0" d="m16 6 7 10-7 10-7-10Z"/>',
  'Piece Card': '<rect x="5" y="2" width="22" height="28" rx="4" fill="#614995" stroke="#f8d585"/><path fill="#e6c5ff" d="m16 6 7 10-7 10-7-10Z"/>',
  'Crimson Crown': '<path fill="#ce6d3a" stroke="#ffe1a4" d="M6 26 2 7l8 7 6-10 6 10 8-7-4 19Z"/><path fill="#fff0b7" d="M6 21h20v3H6Z"/><path fill="#e71257" stroke="#fff0ba" d="m16 10 4 5-4 5-4-5Z"/>',
  'Azure Core Border': '<rect x="6" y="2" width="20" height="28" rx="4" fill="#21436c" stroke="#7acffb" stroke-width="2"/><path fill="#98f1ff" d="m16 7 6 9-6 9-6-9Z"/>',
  'Mana Crackle': '<path d="m21 1-17 18h10l-3 12L28 13H18Z" fill="#fcbd4a" stroke="#fff9bf"/>',
  'Void Coliseum': '<circle cx="16" cy="16" r="12" fill="#181930" stroke="#dcbfff"/><ellipse cx="16" cy="16" rx="16" ry="4" transform="rotate(-25 16 16)" fill="none" stroke="#dcbfff"/>',
  Trophy: '<path fill="#bf8531" stroke="#ffe6a4" stroke-width="1.6" d="M8 5H2c0 8 4 11 9 12m13-12h6q0 12-10 12M7 3h18q0 15-8 16v5l6 3v2H9v-2l6-3v-5Q7 18 7 3Z"/><path fill="#fff6b3" d="m16 5 4 6-4 5-4-5Z"/>',
  Lock: '<g stroke="#f7d894" stroke-width="2.5"><rect x="6" y="13" width="20" height="15" rx="3" fill="#624838"/><path d="M10 13V9a6 6 0 0 1 12 0v4m-6 6v4" fill="none"/></g>',
  Star: '<path fill="#ffdf96" d="m16 0 4 12 12 4-12 4-4 12-4-12L0 16l12-4Z"/><path fill="#fff" d="m16 7 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/>',
};

function treasuryIcon(name) {
  if (name.endsWith('Chest')) return '<span class="court-treasure chest" aria-hidden="true"></span>';
  const alias = { 'Tower Gear Piece': 'Tower Gear', 'Power Up Piece': 'Mana Crackle', 'Stagnantia’s Chosen': 'Gold Card' };
  const mark = TREASURY_MARKS[alias[name] || name] || TREASURY_MARKS.Star;
  return `<svg class="treasury-icon" viewBox="0 0 32 32" aria-hidden="true">${mark}</svg>`;
}

function decorateShop() {
  const shop = document.getElementById('shop-section');
  const balances = shop.querySelector('.wallet-bar');
  balances.tabIndex = 0;
  balances.setAttribute('role', 'region');
  balances.setAttribute('aria-label', 'Wallet');
  const art = type => `<span class="court-treasure ${type}" aria-hidden="true"></span>`;
  shop.querySelectorAll('.wallet-item').forEach(item => {
    item.querySelector('.wallet-icon').innerHTML = treasuryIcon(item.querySelector('.wallet-label').textContent);
  });
  shop.querySelectorAll('.currency-icon').forEach((icon, i) => {
    icon.innerHTML = i < 2 ? treasuryIcon(i ? 'Mana Shard' : 'Gold') : art('rubies');
  });
  shop.querySelectorAll('.pack-icon, .bundle-icon').forEach(icon => icon.innerHTML = art('chest'));
  shop.querySelectorAll('.cosm-preview').forEach(icon => {
    icon.innerHTML = treasuryIcon(icon.parentElement.querySelector('.cosm-name').textContent);
  });
  shop.querySelectorAll('.booster-icon').forEach((icon, i) => {
    icon.innerHTML = treasuryIcon(['Mana Shard', 'Mana Crackle', 'Star', 'Azure Core Border', 'Void Coliseum'][i]);
  });
  shop.querySelectorAll('.shop-tab, .booster-duration, .bundle-timer, .bundle-item').forEach(el => {
    if (el.dataset.shopTab) el.setAttribute('aria-pressed', String(el.classList.contains('active')));
    el.textContent = el.textContent.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '');
  });
  shop.querySelectorAll('.pack-price, .cosm-price').forEach(el => {
    const [symbol, ...price] = el.textContent.split(' ');
    const currency = { '⚡': 'Mana Shard', '💎': 'Ruby', '🪙': 'Gold' }[symbol];
    if (!currency) return;
    el.textContent = price.join(' ');
    el.insertAdjacentHTML('afterbegin', treasuryIcon(currency));
    el.setAttribute('aria-label', price[0] + ' ' + currency);
  });
  shop.querySelector('.shop-subscription-card').insertAdjacentHTML('afterbegin', art('pass'));
}

function initShop() {
  if (shopInitialized) return;
  shopInitialized = true;
  decorateShop();

  /* Tab switching */
  document.querySelectorAll('.shop-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.shop-tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-pressed', 'false');
      });
      document.querySelectorAll('.shop-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      tab.setAttribute('aria-pressed', 'true');
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const tabKey = tab.dataset.shopTab;
      const panelId = 'shop-' + tabKey;
      const panel = document.getElementById(panelId);
      if (panel) {
        panel.classList.add('active');
        panel.querySelectorAll('.reveal').forEach(el => el.classList.add('visible'));
      }
      /* Lazy init chests when that tab is opened */
      if (tabKey === 'chests' && typeof initChests === 'function') initChests();
    });
  });

  /* Top-up button */
  const topupBtn = document.getElementById('topup-btn');
  if (topupBtn) {
    topupBtn.addEventListener('click', () => {
      document.querySelector('[data-shop-tab="currency"]')?.click();
      const currPanel = document.getElementById('shop-currency');
      currPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  document.getElementById('shop-subscribe').addEventListener('click', buyShopSubscription);
  document.getElementById('shop-pass-link').addEventListener('click', () => switchSection('manapass'));
  document.querySelectorAll('[data-ruby-pack]').forEach(card => {
    const amount = Number(card.dataset.rubyPack);
    const pack = RUBY_PACKS[amount];
    card.querySelector('.currency-amount').textContent = `${amount.toLocaleString()} Rubies`;
    card.querySelector('[data-ruby-weekend]').textContent = `+${pack.weekend} Weekend Bonus`;
    card.querySelector('[data-ruby-first]').textContent = `+${pack.first} First Purchase Bonus`;
    card.querySelector('[data-ruby-subscription]').textContent = `+${pack.subscription} Subscriber Bonus`;
    card.querySelector('.currency-price').textContent = shopDollarPrice(pack.cents);
    card.querySelector('.shop-buy-btn').addEventListener('click', () => buyRubyPack(amount));
  });
  updateWalletUI();
  updateShopOffers();
}

/* Update wallet display */
function updateWalletUI() {
  for (const [key, id] of Object.entries(WALLET_IDS)) {
    const el = document.getElementById(id);
    if (el) el.textContent = wallet[key].toLocaleString();
  }
}

function shopDollarCents(price) {
  return Math.round(Number(price.slice(1)) * 100);
}

function shopDollarPrice(cents) {
  return '$' + (cents / 100).toFixed(2);
}

function shopCheckoutCents(cents, discountEligible) {
  if (!shopSubscriber || !discountEligible) return cents;
  return Math.round(cents * (100 - SHOP_SUBSCRIPTION.discountPercent) / 100);
}

function shopDollarOffer(cents) {
  const total = shopCheckoutCents(cents, true);
  const regularPrice = shopDollarPrice(cents);
  return total === cents ? regularPrice : `<s>${regularPrice}</s> ${shopDollarPrice(total)}`;
}

function updateShopOffers() {
  document.querySelectorAll('[data-shop-usd]').forEach(el => {
    el.innerHTML = shopDollarOffer(Number(el.dataset.shopUsd));
  });
  const button = document.getElementById('shop-subscribe');
  button.disabled = shopSubscriber;
  button.textContent = shopSubscriber ? 'Abunəlik aktivdir' : `Abunə ol · ${shopDollarPrice(SHOP_SUBSCRIPTION.cents)}`;
}

function restoreShopState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHOP_SAVE_KEY));
    if (!saved) return;
    for (const key of Object.keys(wallet)) {
      const value = saved.wallet?.[key];
      if (Number.isSafeInteger(value) && value >= 0) wallet[key] = value;
    }
    shopSubscriber = saved.subscriber === true;
    const migratedPass = { pass: 'gold', plus: 'diamond' }[saved.pass] ?? saved.pass;
    ownedManaPass = ['gold', 'diamond'].includes(migratedPass) ? migratedPass : 'silver';
    purchasedRubyPacks.clear();
    for (const amount of Array.isArray(saved.rubyPacks) ? saved.rubyPacks : []) {
      if (Object.hasOwn(RUBY_PACKS, amount)) purchasedRubyPacks.add(Number(amount));
    }
  } catch {
    // The shop can still be used when browser storage is unavailable.
  }
}

function shopRubyBonus() {
  return shopSubscriber ? SHOP_SUBSCRIPTION.purchaseRuby : 0;
}

function finishShopPurchase(bonus = 0) {
  wallet.ruby += bonus;
  try {
    localStorage.setItem(SHOP_SAVE_KEY, JSON.stringify({
      wallet, subscriber: shopSubscriber, pass: ownedManaPass, rubyPacks: [...purchasedRubyPacks],
    }));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
  updateWalletUI();
}

function showShopToast(message, success) {
  const toast = document.getElementById('shop-toast');
  clearTimeout(toast._timer);
  toast.textContent = message;
  toast.classList.remove('success', 'error');
  toast.classList.add('show', success ? 'success' : 'error');
  toast._timer = setTimeout(() => toast.classList.remove('show'), 3500);
}

function purchaseShopUSD(item, cents, { discount = false, bonus = shopRubyBonus(), grant } = {}) {
  const total = shopDollarPrice(shopCheckoutCents(cents, discount));
  if (!window.confirm(`Sınaq alışı: ${item} · ${total}. Real ödəniş tutulmur. Davam edilsin?`)) return false;
  grant?.();
  finishShopPurchase(bonus);
  const bonusLabel = bonus ? ` · +${bonus} Ruby abunəlik bonusu` : '';
  showShopToast(`${item} · ${total} · Sınaq alışı tamamlandı${bonusLabel}`, true);
  return true;
}

function buyShopSubscription() {
  if (shopSubscriber) return;
  const activated = purchaseShopUSD('Abunəlik', SHOP_SUBSCRIPTION.cents, {
    bonus: 0,
    grant: () => { shopSubscriber = true; },
  });
  if (activated) {
    updateShopOffers();
    document.dispatchEvent(new Event('shop-offers-updated'));
  }
}

function buyRubyPack(amount) {
  const pack = RUBY_PACKS[amount];
  if (!pack) return;
  const day = new Date().getDay();
  const weekend = day === 0 || day === 6 ? pack.weekend : 0;
  const first = purchasedRubyPacks.has(amount) ? 0 : pack.first;
  purchaseShopUSD(`${amount.toLocaleString()} Ruby`, pack.cents, {
    bonus: shopSubscriber ? pack.subscription : 0,
    grant() {
      wallet.ruby += amount + weekend + first;
      purchasedRubyPacks.add(amount);
    },
  });
}

/* Purchase handler for the existing shop items. */
function handlePurchase(itemName, price) {
  if (price === 'free') {
    wallet.gold += 1000;
    finishShopPurchase();
    showShopToast('1,000 Gold cüzdana əlavə edildi!', true);
    return;
  }
  if (price.startsWith('$')) {
    purchaseShopUSD(itemName, shopDollarCents(price), { discount: true });
    return;
  }

  const [currency] = price.slice(price.indexOf(' ') + 1).split(' ');
  const key = { Gold: 'gold', Ruby: 'ruby', Gems: 'ruby', Mana: 'mana' }[currency];
  const cost = Number.parseInt(price, 10);
  if (!key || !Number.isInteger(cost) || cost <= 0) return;
  if (wallet[key] < cost) {
    showShopToast(`${currency} kifayət deyil! ${price} lazımdır.`, false);
    return;
  }

  wallet[key] -= cost;
  const bonus = shopRubyBonus();
  finishShopPurchase(bonus);
  showShopToast(`${itemName} alındı (${price})${bonus ? ` · +${bonus} Ruby` : ''}`, true);
}

restoreShopState();
window.addEventListener('storage', event => {
  if (event.key !== SHOP_SAVE_KEY) return;
  restoreShopState();
  updateWalletUI();
  updateShopOffers();
  document.dispatchEvent(new Event('shop-offers-updated'));
});

window.handlePurchase = handlePurchase;
window.initShop = initShop;
