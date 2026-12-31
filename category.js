// Gacha Charm — Dedicated Category / Collection Page (category.html)
const S = window.GCShared;
const B = window.GCBackend;

const HEART_SVG = `
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M9 15.2L7.9 14.2C4.05 10.7 1.5 8.4 1.5 5.6C1.5 3.3 3.3 1.5 5.6 1.5C6.9 1.5 8.15 2.1 9 3.05C9.85 2.1 11.1 1.5 12.4 1.5C14.7 1.5 16.5 3.3 16.5 5.6C16.5 8.4 13.95 10.7 10.1 14.2L9 15.2Z" stroke="#F8F6FF" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>
`;

const SORT_LABELS = {
  featured: 'Nổi bật → Mới nhất',
  newest: 'Mới nhất',
  'price-asc': 'Giá thấp → cao',
  'price-desc': 'Giá cao → thấp',
};

const QUICK_CHIPS = [
  { label: 'Tất cả', cat: 'all' },
  { label: 'Móc cặp / Balo', cat: 'all', tag: 'moc-cap' },
  { label: 'Móc điện thoại', cat: 'all', tag: 'moc-dien-thoai' },
  { label: 'Móc chìa khóa', cat: 'all', tag: 'moc-chia-khoa' },
  { label: 'Quà tặng', cat: 'all', tag: 'qua-tang' },
  { label: 'Game Gacha', cat: 'gacha' },
  { label: 'Siêu nhân', cat: 'hero' },
  { label: 'Yêu thích', cat: 'wishlist' },
];

const qp = new URLSearchParams(window.location.search);
const initialSort = SORT_LABELS[qp.get('sort')] ? qp.get('sort') : 'featured';

const state = {
  products: S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null)),
  shopSettings: { ...S.DEFAULT_SETTINGS, ...S.loadJSON(S.STORAGE_SETTINGS, {}) },
  cart: S.loadJSON(S.STORAGE_CART, {}),
  wishlist: S.loadJSON(S.STORAGE_WISH, []),
  orders: S.loadJSON(S.STORAGE_ORDERS, []),
  user: S.loadJSON(S.STORAGE_USER, null),
  cat: ['all', 'gacha', 'hero', 'wishlist'].includes(qp.get('cat')) ? qp.get('cat') : 'all',
  tag: String(qp.get('tag') || '').trim(),
  series: String(qp.get('series') || '').trim(),
  badge: String(qp.get('badge') || '').trim(),
  search: '',
  priceRange: '',
  inStockOnly: false,
  sort: initialSort,
  visibleLimit: 8,
};

// DOM refs
const announcementText = document.getElementById('announcementText');
const cartBadge = document.getElementById('cartBadge');
const ordersBadge = document.getElementById('ordersBadge');
const accountBtnIcon = document.getElementById('accountBtnIcon');
const accountBtnAvatar = document.getElementById('accountBtnAvatar');
const openAdminHeaderBtn = document.getElementById('openAdminHeaderBtn');
const mobileAdminBtn = document.getElementById('mobileAdminBtn');
const mobileAdminRoleBadge = document.getElementById('mobileAdminRoleBadge');

const catBreadcrumbName = document.getElementById('catBreadcrumbName');
const catTitle = document.getElementById('catTitle');
const catCountPill = document.getElementById('catCountPill');
const catChipsBar = document.getElementById('catChipsBar');
const catEmpty = document.getElementById('catEmpty');
const catFeaturedSection = document.getElementById('catFeaturedSection');
const catFeaturedHeading = document.getElementById('catFeaturedHeading');
const catFeaturedMeta = document.getElementById('catFeaturedMeta');
const catFeaturedGrid = document.getElementById('catFeaturedGrid');
const catNewestSection = document.getElementById('catNewestSection');
const catNewestHeading = document.getElementById('catNewestHeading');
const catNewestMeta = document.getElementById('catNewestMeta');
const catNewestGrid = document.getElementById('catNewestGrid');
const catSingleNote = document.getElementById('catSingleNote');
const catLoadMoreWrap = document.getElementById('catLoadMoreWrap');
const catLoadMoreBtn = document.getElementById('catLoadMoreBtn');

const sortControl = document.getElementById('sortControl');
const sortTrigger = document.getElementById('sortTrigger');
const sortLabel = document.getElementById('sortLabel');
const sortMenu = document.getElementById('sortMenu');
const toastRegion = document.getElementById('toastRegion');

function showToast(message, actionHref = '', actionLabel = '') {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = actionHref
    ? `<span>${S.escapeHTML(message)}</span> <a class="toast-link" href="${S.escapeHTML(actionHref)}">${S.escapeHTML(actionLabel)}</a>`
    : S.escapeHTML(message);
  toastRegion.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, actionHref ? 3200 : 2300);
}

function syncHeaderUI() {
  if (announcementText) {
    announcementText.textContent = state.shopSettings.announcement || S.DEFAULT_SETTINGS.announcement;
  }

  const cartCount = Object.values(state.cart || {}).reduce((sum, q) => sum + (Number(q) > 0 ? Math.floor(Number(q)) : 0), 0);
  cartBadge.textContent = cartCount;
  cartBadge.hidden = cartCount === 0;

  const activeOrders = state.orders.filter((o) => o.status !== 'delivered').length;
  ordersBadge.textContent = activeOrders;
  ordersBadge.hidden = activeOrders === 0;

  if (state.user) {
    accountBtnIcon.hidden = true;
    accountBtnAvatar.hidden = false;
    if (state.user.picture) {
      accountBtnAvatar.innerHTML = `<img src="${S.escapeHTML(state.user.picture)}" alt="${S.escapeHTML(state.user.name || '')}">`;
    } else {
      accountBtnAvatar.textContent = S.getInitials(state.user.name);
    }
  } else {
    accountBtnIcon.hidden = false;
    accountBtnAvatar.hidden = true;
    accountBtnAvatar.textContent = '';
  }

  const canManage = S.isShopManager(state.user, state.shopSettings);
  const roleLabel = S.isPrimaryOwner(state.user) ? 'Quản lý chính' : 'Quản lý phụ';
  if (openAdminHeaderBtn) openAdminHeaderBtn.hidden = !canManage;
  if (mobileAdminBtn) mobileAdminBtn.hidden = !canManage;
  if (mobileAdminRoleBadge) mobileAdminRoleBadge.textContent = roleLabel;
}

function getMatchingProducts() {
  let list = state.products.filter((p) => p.visible !== false);
  if (state.cat === 'wishlist') {
    list = list.filter((p) => state.wishlist.includes(p.id));
  } else if (state.cat !== 'all') {
    list = list.filter((p) => p.category === state.cat);
  }
  if (state.tag) {
    list = list.filter((p) => S.getProductTags(p).includes(state.tag));
  }
  if (state.series) {
    list = list.filter((p) => String(p.series || '').toLowerCase() === state.series.toLowerCase());
  }
  if (state.badge) {
    list = list.filter((p) => String(p.badge || '').toUpperCase() === state.badge.toUpperCase());
  }
  if (state.search) {
    const q = state.search.toLowerCase();
    list = list.filter((p) =>
      String(p.name || '').toLowerCase().includes(q)
      || String(p.series || '').toLowerCase().includes(q)
      || String(p.sku || '').toLowerCase().includes(q)
    );
  }
  if (state.priceRange) {
    const [minS, maxS] = state.priceRange.split('-');
    const min = Number(minS) || 0;
    const max = Number(maxS) || Infinity;
    list = list.filter((p) => p.price >= min && p.price <= max);
  }
  if (state.inStockOnly) {
    list = list.filter((p) => S.getProductStock(p) > 0);
  }
  return list;
}

function renderCardHTML(product) {
  const liked = state.wishlist.includes(product.id);
  const stock = S.getProductStock(product);
  const out = stock === 0;
  const href = `product.html?id=${encodeURIComponent(product.id)}`;
  const badgeHTML = out
    ? '<span class="product-badge badge-out-of-stock">HẾT HÀNG</span>'
    : product.badge
      ? `<span class="product-badge">${S.escapeHTML(product.badge)}</span>`
      : '';
  return `
    <article class="product-card ${out ? 'is-out-of-stock' : ''}" data-product-id="${S.escapeHTML(product.id)}">
      <div class="product-media" style="background:${S.escapeHTML(product.bg)}">
        <a class="product-media-btn" href="${href}" aria-label="Xem chi tiết ${S.escapeHTML(product.name)}">
          <img class="product-img" src="${S.escapeHTML(product.image)}" width="306" height="254" alt="${S.escapeHTML(product.name)}">
        </a>
        ${badgeHTML}
        <button type="button" class="heart-btn ${liked ? 'is-liked' : ''}" data-toggle-wish="${S.escapeHTML(product.id)}" aria-pressed="${liked}" aria-label="${liked ? 'Bỏ yêu thích' : 'Yêu thích'} ${S.escapeHTML(product.name)}">
          ${HEART_SVG}
        </button>
      </div>
      <div class="product-info">
        <p class="product-series">${S.escapeHTML(product.series)}</p>
        <a class="product-title-btn" href="${href}">${S.escapeHTML(product.name)}</a>
        <div class="product-bottom">
          <div class="product-price-wrap">
            <p class="product-price">${S.formatVND(product.price)}${Number(product.regularPrice) > Number(product.price) ? ` <span class="product-price-old">${S.formatVND(product.regularPrice)}</span>` : ''}</p>
            <span class="product-stock-note ${out ? 'is-out' : stock <= 3 ? 'is-low' : ''}">${out ? 'Hết hàng' : `Còn ${stock}`}</span>
          </div>
          <button type="button" class="add-btn" data-add-cart="${S.escapeHTML(product.id)}" ${out ? 'disabled aria-label="Hết hàng"' : `aria-label="Thêm ${S.escapeHTML(product.name)} vào giỏ hàng"`}>
            <img src="assets/icons/plus.svg" width="19" height="19" alt="">
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderChips() {
  catChipsBar.innerHTML = QUICK_CHIPS.map((chip) => {
    const isActive = !state.series
      && !state.badge
      && chip.cat === state.cat
      && (chip.tag || '') === state.tag;
    const href = S.buildTopicUrl(chip);
    return `<a class="chip ${isActive ? 'is-active' : ''}" href="${S.escapeHTML(href)}">${S.escapeHTML(chip.label)}</a>`;
  }).join('');
}

function renderPage() {
  syncHeaderUI();

  const title = S.getTopicTitle({
    cat: state.cat,
    tag: state.tag,
    series: state.series,
    badge: state.badge,
    sort: state.sort,
  });

  document.title = `${title} — Gacha Charm`;
  catBreadcrumbName.textContent = title;
  catTitle.textContent = title;

  sortLabel.textContent = SORT_LABELS[state.sort] || SORT_LABELS.featured;
  sortMenu.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.sort === state.sort));
  });

  renderChips();

  const matched = getMatchingProducts();
  catCountPill.textContent = `${matched.length} mẫu`;

  if (matched.length === 0) {
    catEmpty.hidden = false;
    catFeaturedSection.hidden = true;
    catNewestSection.hidden = true;
    catSingleNote.hidden = true;
    if (catLoadMoreWrap) catLoadMoreWrap.hidden = true;
    return;
  }

  catEmpty.hidden = true;
  const limited = matched.slice(0, state.visibleLimit);
  const hasMore = matched.length > state.visibleLimit;
  if (catLoadMoreWrap) {
    catLoadMoreWrap.hidden = !hasMore;
    if (hasMore && catLoadMoreBtn) {
      catLoadMoreBtn.textContent = `Xem thêm ${matched.length - limited.length} sản phẩm`;
    }
  }

  if (state.sort === 'featured') {
    const { featured, newest } = S.splitFeaturedAndNewest(limited, 4);
    catFeaturedSection.hidden = false;
    catFeaturedHeading.textContent = 'Sản phẩm nổi bật';
    catFeaturedMeta.textContent = `${featured.length} mẫu`;
    catFeaturedGrid.innerHTML = featured.map(renderCardHTML).join('');

    if (newest.length > 0) {
      catNewestSection.hidden = false;
      catNewestHeading.textContent = 'Mới nhất';
      catNewestMeta.textContent = `${newest.length} mẫu`;
      catNewestGrid.innerHTML = newest.map(renderCardHTML).join('');
      catSingleNote.hidden = true;
    } else {
      catNewestSection.hidden = true;
      catSingleNote.hidden = false;
    }
  } else {
    let sorted = [...limited];
    if (state.sort === 'newest') {
      sorted = S.sortByNewest(sorted);
      catNewestHeading.textContent = 'Mới nhất';
    } else if (state.sort === 'price-asc') {
      sorted.sort((a, b) => a.price - b.price);
      catNewestHeading.textContent = 'Giá thấp đến cao';
    } else if (state.sort === 'price-desc') {
      sorted.sort((a, b) => b.price - a.price);
      catNewestHeading.textContent = 'Giá cao đến thấp';
    }
    catFeaturedSection.hidden = true;
    catSingleNote.hidden = true;
    catNewestSection.hidden = false;
    catNewestMeta.textContent = `${sorted.length} mẫu`;
    catNewestGrid.innerHTML = sorted.map(renderCardHTML).join('');
  }
}

function handleGridClick(e) {
  const addBtn = e.target.closest('[data-add-cart]');
  if (addBtn) {
    const pid = addBtn.dataset.addCart;
    if (!B?.isConfigured()) {
      state.products = S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null));
    }
    const product = state.products.find((p) => p.id === pid);
    if (!product) return;
    if (S.isOutOfStock(product)) {
      renderPage();
      showToast(`"${product.name}" đã hết hàng`);
      return;
    }
    const remaining = S.getRemainingStockForAdd(product, state.cart);
    if (remaining <= 0) {
      showToast('Số lượng không đủ');
      return;
    }
    const key = S.makeCartKey(pid, '');
    state.cart[key] = (Number(state.cart[key]) || 0) + 1;
    S.saveJSON(S.STORAGE_CART, state.cart);
    syncCategoryCartToServer();
    syncHeaderUI();
    showToast(`Đã thêm "${product.name}" vào giỏ`, 'index.html?open=cart', 'Xem giỏ →');
    return;
  }

  const wishBtn = e.target.closest('[data-toggle-wish]');
  if (wishBtn) {
    const pid = wishBtn.dataset.toggleWish;
    const product = state.products.find((p) => p.id === pid);
    if (!product) return;
    const idx = state.wishlist.indexOf(pid);
    if (idx >= 0) {
      state.wishlist.splice(idx, 1);
      showToast(`Đã bỏ "${product.name}" khỏi yêu thích`);
    } else {
      state.wishlist.push(pid);
      showToast(`Đã lưu "${product.name}" vào yêu thích`);
    }
    S.saveJSON(S.STORAGE_WISH, state.wishlist);
    renderPage();
  }
}

// Listeners
catFeaturedGrid.addEventListener('click', handleGridClick);
catNewestGrid.addEventListener('click', handleGridClick);

document.getElementById('catMobileBackBtn').addEventListener('click', () => {
  try {
    if (window.history.length > 1 && document.referrer && new URL(document.referrer).origin === window.location.origin) {
      window.history.back();
      return;
    }
  } catch {
    // fallback
  }
  window.location.href = 'index.html';
});

sortTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = sortMenu.hidden;
  sortMenu.hidden = !willOpen;
  sortTrigger.setAttribute('aria-expanded', String(willOpen));
});

sortMenu.addEventListener('click', (e) => {
  const opt = e.target.closest('[data-sort]');
  if (!opt) return;
  state.sort = opt.dataset.sort;
  sortMenu.hidden = true;
  sortTrigger.setAttribute('aria-expanded', 'false');
  renderPage();
});

document.addEventListener('click', (e) => {
  if (!sortControl.contains(e.target)) {
    sortMenu.hidden = true;
    sortTrigger.setAttribute('aria-expanded', 'false');
  }
  const closeBtn = e.target.closest('[data-close="mobileMenu"]');
  if (closeBtn) {
    document.getElementById('mobileMenu').hidden = true;
    document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }
  if (e.target.id === 'mobileMenu') {
    e.target.hidden = true;
    document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }
});

document.getElementById('openMenuBtn').addEventListener('click', () => {
  const menu = document.getElementById('mobileMenu');
  menu.hidden = false;
  document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    sortMenu.hidden = true;
    sortTrigger.setAttribute('aria-expanded', 'false');
    const menu = document.getElementById('mobileMenu');
    if (!menu.hidden) {
      menu.hidden = true;
      document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }
  }
});

window.addEventListener('storage', () => {
  state.cart = S.loadJSON(S.STORAGE_CART, {});
  state.wishlist = S.loadJSON(S.STORAGE_WISH, []);
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null));
    state.shopSettings = { ...S.DEFAULT_SETTINGS, ...S.loadJSON(S.STORAGE_SETTINGS, {}) };
    state.orders = S.loadJSON(S.STORAGE_ORDERS, []);
    state.user = S.loadJSON(S.STORAGE_USER, null);
  }
  renderPage();
});

const catSearchInput = document.getElementById('catSearchInput');
const catSeriesSelect = document.getElementById('catSeriesSelect');
const catPriceSelect = document.getElementById('catPriceSelect');
const catInStockOnly = document.getElementById('catInStockOnly');

function populateSeriesSelect() {
  if (!catSeriesSelect) return;
  const allSeries = [...new Set(state.products.map((p) => p.series).filter(Boolean))].sort();
  catSeriesSelect.innerHTML = `<option value="">Tất cả series</option>${allSeries
    .map((s) => `<option value="${S.escapeHTML(s)}" ${state.series.toLowerCase() === s.toLowerCase() ? 'selected' : ''}>${S.escapeHTML(s)}</option>`)
    .join('')}`;
}

catSearchInput?.addEventListener('input', (e) => {
  state.search = String(e.target.value || '').trim();
  renderPage();
});
catSeriesSelect?.addEventListener('change', (e) => {
  state.series = String(e.target.value || '').trim();
  renderPage();
});
catPriceSelect?.addEventListener('change', (e) => {
  state.priceRange = String(e.target.value || '').trim();
  renderPage();
});
catInStockOnly?.addEventListener('change', (e) => {
  state.inStockOnly = Boolean(e.target.checked);
  state.visibleLimit = 8;
  renderPage();
});

catLoadMoreBtn?.addEventListener('click', () => {
  state.visibleLimit += 8;
  renderPage();
});

function syncCategoryCartToServer() {
  if (!B?.isConfigured() || !state.user?.id) return;
  const entries = Object.entries(state.cart || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([key, qty]) => {
      const { productId, color } = S.parseCartKey(key);
      const p = state.products.find((x) => x.id === productId);
      const variant = color && Array.isArray(p?.variants) ? p.variants.find((v) => v.name === color) : null;
      return { productId, variantId: variant?.id || null, quantity: Math.floor(Number(qty)) };
    });
  B.syncCartSnapshot(entries).catch(() => {});
}

async function bootstrapCategoryBackend() {
  populateSeriesSelect();
  if (!B?.isConfigured()) return;
  try {
    const [settings, prodRes, userCtx] = await Promise.all([
      B.fetchStoreSettings().catch(() => null),
      B.fetchProducts({ sort: 'newest' }),
      B.getCurrentUserContext().catch(() => null),
    ]);
    if (settings) {
      state.shopSettings = {
        announcement: settings.announcement || S.DEFAULT_SETTINGS.announcement,
        shippingFee: Number(settings.shipping_fee) || 25000,
        freeShipThreshold: Number(settings.free_ship_threshold) || 250000,
      };
    }
    if (Array.isArray(prodRes?.items) && prodRes.items.length > 0) {
      state.products = prodRes.items;
    }
    state.user = userCtx;
    if (userCtx) {
      const orders = await B.fetchMyOrders().catch(() => []);
      state.orders = orders.map((o) => ({ status: o.order_status }));
    }
    populateSeriesSelect();
    renderPage();
  } catch (err) {
    showToast(B.friendlyError(err));
  }
}

renderPage();
bootstrapCategoryBackend();
