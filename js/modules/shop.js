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

function initShop() {
  if (shopInitialized) return;
  shopInitialized = true;

  /* Tab switching */
  document.querySelectorAll('.shop-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.shop-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.shop-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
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
      // Switch to currency tab
      document.querySelectorAll('.shop-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.shop-panel').forEach(p => p.classList.remove('active'));
      const currTab = document.querySelector('[data-shop-tab="currency"]');
      const currPanel = document.getElementById('shop-currency');
      if (currTab) currTab.classList.add('active');
      if (currPanel) currPanel.classList.add('active');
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
