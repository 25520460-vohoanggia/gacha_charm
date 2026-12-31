// Gacha Charm — Interactive Storefront (Supabase-ready + honest unconfigured mode)
const S = window.GCShared;
const B = window.GCBackend;
const DEFAULT_PRODUCTS = S.DEFAULT_PRODUCTS;
const DEFAULT_SETTINGS = S.DEFAULT_SETTINGS;
const STORAGE_CART = S.STORAGE_CART;
const STORAGE_WISH = S.STORAGE_WISH;
const STORAGE_ORDERS = S.STORAGE_ORDERS;
const STORAGE_USER = S.STORAGE_USER;
const STORAGE_ADDRESSES = S.STORAGE_ADDRESSES;
const STORAGE_PRODUCTS = S.STORAGE_PRODUCTS;
const STORAGE_SETTINGS = S.STORAGE_SETTINGS;
const GOOGLE_CONFIG = S.GOOGLE_CONFIG;
const ORDER_STATUS_META = B?.ORDER_STATUS_META || S.ORDER_STATUS_META;
const loadJSON = S.loadJSON;
const escapeHTML = S.escapeHTML;
const formatDateTime = S.formatDateTime;
const formatVND = S.formatVND;
const getInitials = S.getInitials;
const normalizeEmail = S.normalizeEmail;
const isVerifiedGoogleUser = (user = state.user) => S.isVerifiedGoogleUser(user);
const isPrimaryOwner = (user = state.user) => S.isPrimaryOwner(user);
const getSecondaryOwnerEmails = () => [];
const isShopManager = (user = state.user) => S.isShopManager(user, state.shopSettings);

let currentCheckoutStep = 1;
let currentIdempotencyKey = B?.makeIdempotencyKey ? B.makeIdempotencyKey() : '';
let dbAddresses = [];
let dbOrders = [];
let dbRawSettings = null;
let appliedCoupon = null; // { code, discount_amount, discount_type, discount_value }
let currentAuthMode = 'login';
let cartSyncTimer = null;
let serverCartMergedForUserId = null;

const INFO_CONTENT = {
  shipping: {
    title: 'Chính sách vận chuyển',
    html: `
      <h4>Giao hàng toàn quốc</h4>
      <p>Gacha Charm đóng gói chống sốc bằng túi zip và lớp bọc khí cho từng mẫu móc khóa.</p>
      <ul>
        <li>Nội thành TP.HCM &amp; Hà Nội: dự kiến 1 – 2 ngày làm việc.</li>
        <li>Các tỉnh/thành khác: dự kiến 3 – 5 ngày làm việc.</li>
        <li>Phí giao hàng đồng giá <strong>25.000₫</strong>.</li>
        <li><strong>Miễn phí vận chuyển</strong> cho đơn hàng từ <strong>250.000₫</strong>.</li>
      </ul>
    `,
  },
  returns: {
    title: 'Chính sách đổi trả',
    html: `
      <h4>Đổi mới trong 7 ngày</h4>
      <p>Cửa hàng hỗ trợ đổi sản phẩm nếu xảy ra sự cố trong quá trình vận chuyển hoặc lỗi in ấn.</p>
      <ul>
        <li>Gửi video mở hộp để được xử lý nhanh nhất.</li>
        <li>Đổi mới miễn phí nếu móc khóa bị nứt vỡ, trầy sâu hoặc giao nhầm mẫu.</li>
        <li>Sản phẩm giữ nguyên khoen và màng bảo vệ khi đổi do chọn nhầm mẫu.</li>
      </ul>
    `,
  },
  contact: {
    title: 'Liên hệ Gacha Charm',
    html: `
      <h4>Hỗ trợ sưu tầm &amp; đặt hàng</h4>
      <p>Bạn muốn hỏi về mẫu mới hoặc đặt theo combo? Liên hệ đội ngũ Gacha Charm qua:</p>
      <ul>
        <li>Email: <strong>support@gachacharm.vn</strong></li>
        <li>Giờ phản hồi: 09:00 – 21:00 (Thứ 2 – Chủ nhật)</li>
        <li>Khu vực: TP. Hồ Chí Minh</li>
      </ul>
    `,
  },
};

const state = {
  category: 'all',
  sort: 'featured',
  toolbarOpen: false,
  products: S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null)),
  shopSettings: { ...DEFAULT_SETTINGS, ...loadJSON(STORAGE_SETTINGS, {}) },
  cart: loadJSON(STORAGE_CART, {}),
  wishlist: loadJSON(STORAGE_WISH, []),
  orders: loadJSON(STORAGE_ORDERS, []),
  user: loadJSON(STORAGE_USER, null),
  addressesByUser: loadJSON(STORAGE_ADDRESSES, {}),
  selectedCheckoutAddressId: null,
  ordersTab: 'placed',
  highlightOrderId: null,
  quickViewId: null,
  quickViewQty: 1,
  topicTag: '',
  topicSeries: '',
  topicBadge: '',
  topicLabel: '',
  adminTab: 'overview',
  adminOrderFilter: 'all',
  pendingDeleteProductId: null,
  pendingResetConfirm: false,
};

function getVisibleProducts() {
  return state.products.filter((p) => p.visible !== false);
}

function getShippingFee() {
  const val = Number(state.shopSettings.shippingFee);
  return Number.isFinite(val) && val >= 0 ? val : DEFAULT_SETTINGS.shippingFee;
}

function getExpressShippingFee() {
  const val = Number(state.shopSettings.expressShippingFee);
  return Number.isFinite(val) && val >= 0 ? val : (DEFAULT_SETTINGS.expressShippingFee || 40000);
}

function getFreeShipThreshold() {
  const val = Number(state.shopSettings.freeShipThreshold);
  return Number.isFinite(val) && val >= 0 ? val : DEFAULT_SETTINGS.freeShipThreshold;
}

function scheduleCartSyncToServer() {
  if (!B?.isConfigured() || !state.user?.id) return;
  clearTimeout(cartSyncTimer);
  cartSyncTimer = setTimeout(() => {
    const entries = getCartEntries().map((it) => {
      const variant = it.color && Array.isArray(it.product.variants)
        ? it.product.variants.find((v) => v.name === it.color)
        : null;
      return {
        productId: it.product.id,
        variantId: variant?.id || null,
        quantity: it.qty,
      };
    });
    B.syncCartSnapshot(entries).catch(() => {});
  }, 250);
}

function applyShopSettingsUI() {
  const ann = document.getElementById('announcementText');
  if (ann) {
    ann.textContent = state.shopSettings.announcement || DEFAULT_SETTINGS.announcement;
  }
  const canManage = isShopManager();
  const roleLabel = isPrimaryOwner() ? 'Quản lý chính' : 'Quản lý phụ';

  const openAdminAccountBtn = document.getElementById('openAdminAccountBtn');
  if (openAdminAccountBtn) openAdminAccountBtn.hidden = !canManage;

  const openAdminHeaderBtn = document.getElementById('openAdminHeaderBtn');
  if (openAdminHeaderBtn) openAdminHeaderBtn.hidden = !canManage;

  const mobileAdminBtn = document.getElementById('mobileAdminBtn');
  if (mobileAdminBtn) mobileAdminBtn.hidden = !canManage;

  const adminRoleBadge = document.getElementById('adminRoleBadge');
  if (adminRoleBadge) adminRoleBadge.textContent = roleLabel;

  const mobileAdminRoleBadge = document.getElementById('mobileAdminRoleBadge');
  if (mobileAdminRoleBadge) mobileAdminRoleBadge.textContent = roleLabel;
}

const SORT_LABELS = {
  featured: 'Nổi bật',
  newest: 'Mới nhất',
  'price-asc': 'Giá thấp → cao',
  'price-desc': 'Giá cao → thấp',
};

const HEART_SVG = `
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M9 15.2L7.9 14.2C4.05 10.7 1.5 8.4 1.5 5.6C1.5 3.3 3.3 1.5 5.6 1.5C6.9 1.5 8.15 2.1 9 3.05C9.85 2.1 11.1 1.5 12.4 1.5C14.7 1.5 16.5 3.3 16.5 5.6C16.5 8.4 13.95 10.7 10.1 14.2L9 15.2Z" stroke="#F8F6FF" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>
`;

// DOM references
const productsGrid = document.getElementById('productsGrid');
const productsEmpty = document.getElementById('productsEmpty');
const catalogToolbar = document.getElementById('catalogToolbar');
const toolbarStatus = document.getElementById('toolbarStatus');
const activeTopicBar = document.getElementById('activeTopicBar');
const activeTopicText = document.getElementById('activeTopicText');
const clearTopicBtn = document.getElementById('clearTopicBtn');
const countAll = document.getElementById('countAll');
const countGacha = document.getElementById('countGacha');
const countHero = document.getElementById('countHero');
const countWishlist = document.getElementById('countWishlist');
const viewAllBtn = document.getElementById('viewAllBtn');
const viewAllLabel = document.getElementById('viewAllLabel');

const sortControl = document.getElementById('sortControl');
const sortTrigger = document.getElementById('sortTrigger');
const sortLabel = document.getElementById('sortLabel');
const sortMenu = document.getElementById('sortMenu');

const cartBadge = document.getElementById('cartBadge');
const mobileCartCount = document.getElementById('mobileCartCount');
const cartHeaderCount = document.getElementById('cartHeaderCount');
const cartBody = document.getElementById('cartBody');
const cartFooter = document.getElementById('cartFooter');
const shippingProgress = document.getElementById('shippingProgress');
const cartSubtotalEl = document.getElementById('cartSubtotal');
const cartShippingEl = document.getElementById('cartShipping');
const cartTotalEl = document.getElementById('cartTotal');
const checkoutBtn = document.getElementById('checkoutBtn');
const checkoutForm = document.getElementById('checkoutForm');
const backToCartBtn = document.getElementById('backToCartBtn');
const orderSuccess = document.getElementById('orderSuccess');
const orderSuccessCode = document.getElementById('orderSuccessCode');
const orderSuccessText = document.getElementById('orderSuccessText');
const viewPlacedOrdersBtn = document.getElementById('viewPlacedOrdersBtn');

const ordersBadge = document.getElementById('ordersBadge');
const mobileOrdersCount = document.getElementById('mobileOrdersCount');
const placedOrdersCount = document.getElementById('placedOrdersCount');
const deliveredOrdersCount = document.getElementById('deliveredOrdersCount');
const ordersBody = document.getElementById('ordersBody');

const accountBtnIcon = document.getElementById('accountBtnIcon');
const accountBtnAvatar = document.getElementById('accountBtnAvatar');
const accountSignedOutView = document.getElementById('accountSignedOutView');
const accountSignedInView = document.getElementById('accountSignedInView');
const googleSignInBtn = document.getElementById('googleSignInBtn');
const authConfigNote = document.getElementById('authConfigNote');
const profileAvatar = document.getElementById('profileAvatar');
const profileName = document.getElementById('profileName');
const profileEmail = document.getElementById('profileEmail');
const profileAuthBadge = document.getElementById('profileAuthBadge');
const signOutBtn = document.getElementById('signOutBtn');

const addressCount = document.getElementById('addressCount');
const toggleAddAddressBtn = document.getElementById('toggleAddAddressBtn');
const addressForm = document.getElementById('addressForm');
const cancelAddressFormBtn = document.getElementById('cancelAddressFormBtn');
const addressList = document.getElementById('addressList');

const checkoutAddressList = document.getElementById('checkoutAddressList');
const manageAddressesFromCheckoutBtn = document.getElementById('manageAddressesFromCheckoutBtn');
const saveAddressOnCheckout = document.getElementById('saveAddressOnCheckout');
const saveAddressCheckboxWrap = document.getElementById('saveAddressCheckboxWrap');
const guestAddressHint = document.getElementById('guestAddressHint');
const cartDrawerPanel = document.getElementById('cartDrawerPanel');

const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

const pmMedia = document.getElementById('pmMedia');
const pmImg = document.getElementById('pmImg');
const pmBadge = document.getElementById('pmBadge');
const pmSeries = document.getElementById('pmSeries');
const pmTitle = document.getElementById('pmTitle');
const pmPrice = document.getElementById('pmPrice');
const pmDesc = document.getElementById('pmDesc');
const pmSpecs = document.getElementById('pmSpecs');
const pmQtyValue = document.getElementById('pmQtyValue');
const pmQtyMinus = document.getElementById('pmQtyMinus');
const pmQtyPlus = document.getElementById('pmQtyPlus');
const pmAddBtn = document.getElementById('pmAddBtn');

const toastRegion = document.getElementById('toastRegion');

function saveState() {
  try {
    localStorage.setItem(STORAGE_CART, JSON.stringify(state.cart));
    localStorage.setItem(STORAGE_WISH, JSON.stringify(state.wishlist));
    localStorage.setItem(STORAGE_ORDERS, JSON.stringify(state.orders));
    if (state.user) {
      localStorage.setItem(STORAGE_USER, JSON.stringify(state.user));
    } else {
      localStorage.removeItem(STORAGE_USER);
    }
    localStorage.setItem(STORAGE_ADDRESSES, JSON.stringify(state.addressesByUser));
    localStorage.setItem(STORAGE_PRODUCTS, JSON.stringify(state.products));
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.shopSettings));
  } catch {
    // ignore storage errors
  }
}

function getAccountKey() {
  return state.user?.email ? state.user.email.toLowerCase() : null;
}

function getAddresses() {
  const key = getAccountKey();
  if (!key) return [];
  return Array.isArray(state.addressesByUser[key]) ? state.addressesByUser[key] : [];
}

function setAddresses(list) {
  const key = getAccountKey();
  if (!key) return;
  state.addressesByUser[key] = list;
  saveState();
}

function generateAddressId() {
  return `addr_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
}

function getFilteredProducts() {
  let list = [...getVisibleProducts()];
  if (state.category === 'wishlist') {
    list = list.filter((p) => state.wishlist.includes(p.id));
  } else if (state.category !== 'all') {
    list = list.filter((p) => p.category === state.category);
  }
  if (state.topicTag) {
    list = list.filter((p) => S.getProductTags(p).includes(state.topicTag));
  }
  if (state.topicSeries) {
    list = list.filter((p) => p.series.toLowerCase() === state.topicSeries.toLowerCase());
  }
  if (state.topicBadge) {
    list = list.filter((p) => String(p.badge || '').toUpperCase() === state.topicBadge.toUpperCase());
  }

  switch (state.sort) {
    case 'newest':
      list.sort((a, b) => (a.newestRank || 999) - (b.newestRank || 999));
      break;
    case 'price-asc':
      list.sort((a, b) => a.price - b.price);
      break;
    case 'price-desc':
      list.sort((a, b) => b.price - a.price);
      break;
    default:
      list.sort((a, b) => (a.featuredRank || 999) - (b.featuredRank || 999));
  }
  return list;
}

function clearTopicFilter() {
  state.topicTag = '';
  state.topicSeries = '';
  state.topicBadge = '';
  state.topicLabel = '';
}

function applyMegaTopic(item, scroll = true) {
  clearTopicFilter();
  state.category = item?.cat && ['all', 'gacha', 'hero', 'wishlist'].includes(item.cat) ? item.cat : 'all';
  if (item?.tag) state.topicTag = item.tag;
  if (item?.series) state.topicSeries = item.series;
  if (item?.badge) state.topicBadge = item.badge;
  if (item?.sort && SORT_LABELS[item.sort]) {
    state.sort = item.sort;
    sortLabel.textContent = SORT_LABELS[state.sort];
    sortMenu.querySelectorAll('[data-sort]').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.sort === state.sort));
    });
  }
  const derivedLabel = item?.label
    || (item?.tag ? S.getTagLabel(item.tag) : '')
    || item?.series
    || item?.badge
    || '';
  state.topicLabel = state.topicTag || state.topicSeries || state.topicBadge ? derivedLabel : '';
  if (state.topicLabel) state.toolbarOpen = true;
  renderProducts();
  if (scroll) {
    document.getElementById('san-pham').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderProducts() {
  const visible = getVisibleProducts();
  const list = getFilteredProducts();

  countAll.textContent = visible.length;
  countGacha.textContent = visible.filter((p) => p.category === 'gacha').length;
  countHero.textContent = visible.filter((p) => p.category === 'hero').length;
  countWishlist.textContent = state.wishlist.filter((id) => visible.some((p) => p.id === id)).length;

  catalogToolbar.hidden = !state.toolbarOpen;
  viewAllLabel.textContent = state.toolbarOpen ? 'Thu gọn bộ lọc' : 'Xem tất cả sản phẩm';
  toolbarStatus.textContent = `Đang hiển thị ${list.length} sản phẩm`;

  const hasTopic = Boolean(state.topicTag || state.topicSeries || state.topicBadge);
  if (activeTopicBar && activeTopicText) {
    activeTopicBar.hidden = !hasTopic;
    if (hasTopic) {
      const label = state.topicLabel || (state.topicTag ? S.getTagLabel(state.topicTag) : '') || state.topicSeries || state.topicBadge;
      activeTopicText.innerHTML = `Chủ đề đang xem: <strong>${escapeHTML(label)}</strong> (${list.length} mẫu)`;
    }
  }

  document.querySelectorAll('.category-card').forEach((card) => {
    const active = card.dataset.category === state.category;
    card.classList.toggle('is-active', active);
    card.setAttribute('aria-selected', String(active));
  });

  document.querySelectorAll('[data-filter-chip]').forEach((chip) => {
    chip.classList.toggle('is-active', chip.dataset.filterChip === state.category);
  });

  document.querySelectorAll('.primary-nav .nav-link').forEach((link) => {
    const key = link.dataset.nav;
    link.classList.toggle('is-active', key === 'home');
  });

  if (list.length === 0) {
    productsGrid.innerHTML = '';
    productsEmpty.hidden = false;
    return;
  }

  productsEmpty.hidden = true;
  productsGrid.innerHTML = list
    .map((product) => {
      const liked = state.wishlist.includes(product.id);
      const stock = S.getProductStock(product);
      const out = stock === 0;
      const productHref = `product.html?id=${encodeURIComponent(product.id)}`;
      const badgeHTML = out
        ? '<span class="product-badge badge-out-of-stock">HẾT HÀNG</span>'
        : product.badge
          ? `<span class="product-badge">${escapeHTML(product.badge)}</span>`
          : '';
      return `
        <article class="product-card ${out ? 'is-out-of-stock' : ''}" data-product-id="${escapeHTML(product.id)}">
          <div class="product-media" style="background:${escapeHTML(product.bg)}">
            <a class="product-media-btn" href="${productHref}" aria-label="Xem chi tiết ${escapeHTML(product.name)}">
              <img class="product-img" src="${escapeHTML(product.image)}" width="306" height="254" alt="${escapeHTML(product.name)}">
            </a>
            ${badgeHTML}
            <button type="button" class="heart-btn ${liked ? 'is-liked' : ''}" data-toggle-wish="${escapeHTML(product.id)}" aria-pressed="${liked}" aria-label="${liked ? 'Bỏ yêu thích' : 'Yêu thích'} ${escapeHTML(product.name)}">
              ${HEART_SVG}
            </button>
          </div>
          <div class="product-info">
            <p class="product-series">${escapeHTML(product.series)}</p>
            <a class="product-title-btn" href="${productHref}">${escapeHTML(product.name)}</a>
            <div class="product-bottom">
              <div class="product-price-wrap">
                <p class="product-price">${formatVND(product.price)}${Number(product.regularPrice) > Number(product.price) ? ` <span class="product-price-old">${formatVND(product.regularPrice)}</span>` : ''}</p>
                <span class="product-stock-note ${out ? 'is-out' : stock <= 3 ? 'is-low' : ''}">${out ? 'Hết hàng' : `Còn ${stock}`}</span>
              </div>
              <button type="button" class="add-btn" data-add-cart="${escapeHTML(product.id)}" ${out ? 'disabled aria-label="Hết hàng"' : `aria-label="Thêm ${escapeHTML(product.name)} vào giỏ hàng"`}>
                <img src="assets/icons/plus.svg" width="19" height="19" alt="">
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function getCartEntries() {
  return Object.entries(state.cart)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([cartKey, qty]) => {
      const { productId, color } = S.parseCartKey(cartKey);
      return {
        cartKey,
        color,
        product: state.products.find((p) => p.id === productId),
        qty: Math.floor(Number(qty)),
      };
    })
    .filter((entry) => entry.product);
}

function updateCartUI(bump = false) {
  const entries = getCartEntries();
  const totalCount = entries.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = entries.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  const freeThreshold = getFreeShipThreshold();
  const shipFee = getShippingFee();
  const shipping = totalCount === 0 || subtotal >= freeThreshold ? 0 : shipFee;

  cartBadge.textContent = totalCount;
  cartBadge.hidden = totalCount === 0;
  mobileCartCount.textContent = totalCount;
  cartHeaderCount.textContent = totalCount;

  if (bump && totalCount > 0) {
    cartBadge.classList.remove('is-bump');
    void cartBadge.offsetWidth;
    cartBadge.classList.add('is-bump');
  }

  if (entries.length === 0) {
    cartBody.innerHTML = `
      <div class="cart-empty">
        <p>Giỏ hàng của bạn đang trống.</p>
        <button type="button" class="btn-outline" data-close="cartDrawer">Khám phá móc khóa</button>
      </div>
    `;
    cartFooter.hidden = true;
    checkoutForm.hidden = true;
    return;
  }

  cartBody.innerHTML = entries
    .map(({ cartKey, color, product, qty }) => {
      const stock = S.getProductStock(product);
      const totalForProd = S.getProductQtyInCart(state.cart, product.id);
      const overStock = totalForProd > stock;
      const out = stock === 0;
      const encodedKey = escapeHTML(cartKey);
      return `
        <div class="cart-item ${out ? 'is-out-of-stock' : ''}">
          <a class="cart-item-thumb" href="product.html?id=${encodeURIComponent(product.id)}" style="background:${escapeHTML(product.bg)}">
            <img src="${escapeHTML(product.image)}" width="72" height="60" alt="${escapeHTML(product.name)}">
          </a>
          <div class="cart-item-info">
            <div class="cart-item-top">
              <a class="cart-item-title" href="product.html?id=${encodeURIComponent(product.id)}">${escapeHTML(product.name)}</a>
              <button type="button" class="cart-remove" data-remove-cart="${encodedKey}" aria-label="Xóa ${escapeHTML(product.name)}">Xóa</button>
            </div>
            <p class="cart-item-series">${escapeHTML(product.series)}${color ? ` · <span class="item-color-tag">Màu: ${escapeHTML(color)}</span>` : ''}</p>
            ${out ? '<p class="cart-stock-warn">Sản phẩm đã hết hàng</p>' : overStock ? `<p class="cart-stock-warn">Số lượng không đủ (chỉ còn ${stock})</p>` : ''}
            <div class="cart-item-bottom">
              <div class="qty-picker">
                <button type="button" class="qty-btn" data-cart-dec="${encodedKey}" aria-label="Giảm số lượng">−</button>
                <span>${qty}</span>
                <button type="button" class="qty-btn" data-cart-inc="${encodedKey}" aria-label="Tăng số lượng">+</button>
              </div>
              <span class="cart-item-price">${formatVND(product.price * qty)}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  if (subtotal >= freeThreshold) {
    shippingProgress.innerHTML = 'Đơn hàng đã đạt mức <strong>miễn phí vận chuyển</strong>.';
  } else {
    const remain = freeThreshold - subtotal;
    shippingProgress.innerHTML = `Mua thêm <strong>${formatVND(remain)}</strong> để được miễn phí vận chuyển.`;
  }

  const discountAmt = appliedCoupon?.code ? Math.min(subtotal, Math.max(0, Number(appliedCoupon.discount_amount) || 0)) : 0;
  const total = Math.max(0, subtotal + shipping - discountAmt);
  const invalidItems = entries.filter(({ product }) => {
    const stock = S.getProductStock(product);
    return stock === 0 || S.getProductQtyInCart(state.cart, product.id) > stock;
  });
  const blockWarn = document.getElementById('cartBlockWarn');
  if (blockWarn) {
    if (invalidItems.length > 0) {
      blockWarn.textContent = 'Có sản phẩm đã hết hàng hoặc vượt quá tồn kho trong giỏ. Vui lòng giảm số lượng hoặc xóa trước khi đặt hàng.';
      blockWarn.hidden = false;
    } else {
      blockWarn.hidden = true;
    }
  }
  if (checkoutBtn) checkoutBtn.disabled = invalidItems.length > 0;

  const discRow = document.getElementById('cartDiscountRow');
  const discCode = document.getElementById('cartDiscountCode');
  const discAmtEl = document.getElementById('cartDiscountAmt');
  if (discRow && discCode && discAmtEl) {
    if (discountAmt > 0 && appliedCoupon?.code) {
      discRow.hidden = false;
      discCode.textContent = appliedCoupon.code;
      discAmtEl.textContent = `-${formatVND(discountAmt)}`;
    } else {
      discRow.hidden = true;
    }
  }

  cartSubtotalEl.textContent = formatVND(subtotal);
  cartShippingEl.textContent = shipping === 0 ? 'Miễn phí' : formatVND(shipping);
  cartTotalEl.textContent = formatVND(total);

  if (checkoutForm.hidden && orderSuccess.hidden) {
    cartFooter.hidden = false;
  }
}

function addToCart(productId, qty = 1, color = '') {
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null));
  }
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const stock = S.getProductStock(product);
  if (stock === 0) {
    renderProducts();
    showToast(`"${product.name}" hiện đã hết hàng`);
    return;
  }
  const remaining = S.getRemainingStockForAdd(product, state.cart);
  if (remaining <= 0) {
    showToast('Số lượng không đủ');
    return;
  }
  const addQty = Math.min(qty, remaining);
  const cartKey = S.makeCartKey(productId, color);
  state.cart[cartKey] = (Number(state.cart[cartKey]) || 0) + addQty;
  saveState();
  scheduleCartSyncToServer();
  updateCartUI(true);
  if (addQty < qty) {
    showToast('Số lượng không đủ');
  } else {
    showToast(`Đã thêm "${product.name}" vào giỏ hàng`);
  }
}

function toggleWishlist(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const idx = state.wishlist.indexOf(productId);
  if (idx >= 0) {
    state.wishlist.splice(idx, 1);
    showToast(`Đã bỏ "${product.name}" khỏi yêu thích`);
  } else {
    state.wishlist.push(productId);
    showToast(`Đã lưu "${product.name}" vào yêu thích`);
  }
  saveState();
  renderProducts();
}

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastRegion.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2300);
}

function setCategory(category, scroll = false) {
  clearTopicFilter();
  state.category = category;
  renderProducts();
  if (scroll) {
    document.getElementById('san-pham').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function openOverlay(id) {
  const el = document.getElementById(id);
  if (!el) return;
  document.querySelectorAll('.overlay').forEach((ov) => {
    if (ov.id !== id && !ov.hidden) {
      ov.hidden = true;
      if (ov.id === 'mobileMenu') {
        document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'false');
      }
    }
  });
  el.hidden = false;
  document.body.style.overflow = 'hidden';
  if (id === 'mobileMenu') {
    document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'true');
  }
  if (id === 'searchModal') {
    renderSearchResults(searchInput.value);
    setTimeout(() => searchInput.focus(), 40);
  }
  if (id === 'cartDrawer') {
    orderSuccess.hidden = true;
    checkoutForm.hidden = true;
    cartBody.hidden = false;
    updateCartUI();
  }
  if (id === 'ordersDrawer') {
    renderOrders();
  }
  if (id === 'accountDrawer') {
    renderAccount();
    renderAddresses();
    applyShopSettingsUI();
    initGoogleIdentity();
  }
}

function closeOverlay(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = true;
  if (id === 'mobileMenu') {
    document.getElementById('openMenuBtn').setAttribute('aria-expanded', 'false');
  }
  const anyOpen = Array.from(document.querySelectorAll('.overlay')).some((ov) => !ov.hidden);
  if (!anyOpen) {
    document.body.style.overflow = '';
  }
}

function openProductModal(productId) {
  const product = getVisibleProducts().find((p) => p.id === productId);
  if (!product) return;
  state.quickViewId = productId;
  state.quickViewQty = 1;
  pmMedia.style.background = product.bg;
  pmImg.src = product.image;
  pmImg.alt = product.name;
  pmBadge.textContent = product.badge || '';
  pmBadge.hidden = !product.badge;
  pmSeries.textContent = product.series;
  pmTitle.textContent = product.name;
  pmPrice.textContent = formatVND(product.price);
  pmDesc.textContent = product.description;
  pmSpecs.innerHTML = product.specs.map((line) => `<li>${line}</li>`).join('');
  pmQtyValue.textContent = '1';
  openOverlay('productModal');
}

function renderSearchResults(query) {
  const q = query.trim().toLowerCase();
  const visible = getVisibleProducts();
  const hits = q
    ? visible.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.series.toLowerCase().includes(q) ||
          (q.includes('gacha') && p.category === 'gacha') ||
          (q.includes('siêu nhân') && p.category === 'hero')
      )
    : visible;

  if (hits.length === 0) {
    searchResults.innerHTML = '<div class="cart-empty"><p>Không tìm thấy sản phẩm phù hợp.</p></div>';
    return;
  }

  searchResults.innerHTML = hits
    .map((p) => {
      const out = S.isOutOfStock(p);
      return `
        <a class="search-item ${out ? 'is-out-of-stock' : ''}" href="product.html?id=${encodeURIComponent(p.id)}">
          <span class="search-thumb" style="background:${escapeHTML(p.bg)}">
            <img src="${escapeHTML(p.image)}" width="56" height="48" alt="${escapeHTML(p.name)}">
          </span>
          <span class="search-meta">
            <strong>${escapeHTML(p.name)}</strong>
            <span>${escapeHTML(p.series)}${out ? ' · Hết hàng' : ''}</span>
          </span>
          <span class="search-price">${formatVND(p.price)}</span>
        </a>
      `;
    })
    .join('');
}

function openInfoModal(key) {
  const data = INFO_CONTENT[key];
  if (!data) return;
  document.getElementById('infoTitle').textContent = data.title;
  if (key === 'shipping') {
    document.getElementById('infoBody').innerHTML = `
      <h4>Giao hàng toàn quốc</h4>
      <p>Gacha Charm đóng gói chống sốc bằng túi zip và lớp bọc khí cho từng mẫu móc khóa.</p>
      <ul>
        <li>Nội thành TP.HCM &amp; Hà Nội: dự kiến 1 – 2 ngày làm việc.</li>
        <li>Các tỉnh/thành khác: dự kiến 3 – 5 ngày làm việc.</li>
        <li>Phí giao hàng đồng giá <strong>${formatVND(getShippingFee())}</strong>.</li>
        <li><strong>Miễn phí vận chuyển</strong> cho đơn hàng từ <strong>${formatVND(getFreeShipThreshold())}</strong>.</li>
      </ul>
    `;
  } else if (key === 'contact') {
    const email = dbRawSettings?.contact_email || 'support@gachacharm.vn';
    const policy = dbRawSettings?.shipping_policy || '';
    document.getElementById('infoBody').innerHTML = `
      <h4>Hỗ trợ sưu tầm &amp; đặt hàng</h4>
      <p>Bạn muốn hỏi về mẫu mới hoặc đặt theo combo? Liên hệ đội ngũ Gacha Charm qua:</p>
      <ul>
        <li>Email: <strong>${escapeHTML(email)}</strong></li>
        <li>Giờ phản hồi: 09:00 – 21:00 (Thứ 2 – Chủ nhật)</li>
        <li>Khu vực: TP. Hồ Chí Minh</li>
      </ul>
      ${policy ? `<p>${escapeHTML(policy)}</p>` : ''}
    `;
  } else {
    document.getElementById('infoBody').innerHTML = data.html;
  }
  openOverlay('infoModal');
}

function getOrdersByTab(tab) {
  if (tab === 'delivered') {
    return state.orders.filter((order) => order.status === 'delivered');
  }
  return state.orders.filter((order) => order.status !== 'delivered');
}

function updateOrdersBadges() {
  const activeCount = getOrdersByTab('placed').length;
  const deliveredCount = getOrdersByTab('delivered').length;
  const totalCount = state.orders.length;

  ordersBadge.textContent = activeCount;
  ordersBadge.hidden = activeCount === 0;
  mobileOrdersCount.textContent = totalCount;
  placedOrdersCount.textContent = activeCount;
  deliveredOrdersCount.textContent = deliveredCount;
}

function renderOrderSteps(status) {
  if (status === 'cancelled') {
    return `
      <div class="order-steps" aria-label="Tiến trình đơn hàng">
        <div class="order-step is-done"><span class="order-step-bar"></span><span>Đã đặt</span></div>
        <div class="order-step is-returning"><span class="order-step-bar"></span><span>Đã hủy</span></div>
      </div>
    `;
  }
  if (status === 'refunded') {
    return `
      <div class="order-steps" aria-label="Tiến trình đơn hàng">
        <div class="order-step is-done"><span class="order-step-bar"></span><span>Đã đặt</span></div>
        <div class="order-step is-returning"><span class="order-step-bar"></span><span>Trả / Hủy</span></div>
        <div class="order-step is-done"><span class="order-step-bar"></span><span>Đã hoàn tiền</span></div>
      </div>
    `;
  }
  if (status === 'returned' || status === 'returning') {
    return `
      <div class="order-steps" aria-label="Tiến trình đơn hàng">
        <div class="order-step is-done"><span class="order-step-bar"></span><span>Đã đặt</span></div>
        <div class="order-step is-done"><span class="order-step-bar"></span><span>Vận chuyển</span></div>
        <div class="order-step is-returning"><span class="order-step-bar"></span><span>Đã trả hàng</span></div>
      </div>
    `;
  }
  const s2 = ['confirmed', 'processing', 'shipping', 'delivered'].includes(status);
  const s3 = ['shipping', 'delivered'].includes(status);
  const s4 = status === 'delivered';
  return `
    <div class="order-steps" aria-label="Tiến trình đơn hàng">
      <div class="order-step is-done"><span class="order-step-bar"></span><span>Chờ XN</span></div>
      <div class="order-step ${s2 ? 'is-done' : ''}"><span class="order-step-bar"></span><span>Đã XN</span></div>
      <div class="order-step ${s3 ? 'is-done' : ''}"><span class="order-step-bar"></span><span>Đang giao</span></div>
      <div class="order-step ${s4 ? 'is-done is-delivered' : ''}"><span class="order-step-bar"></span><span>Đã giao</span></div>
    </div>
  `;
}

function renderOrderActions(order) {
  const btns = [];
  if (order.paymentMethod === 'vietqr' && order.paymentStatus === 'pending' && order.status !== 'cancelled') {
    btns.push(`<button type="button" class="order-action-btn order-action-primary" data-show-vietqr="${escapeHTML(order.id)}">Xem mã VietQR</button>`);
  }
  if (order.status === 'pending' || order.status === 'confirmed') {
    btns.push(`<button type="button" class="order-action-btn order-action-danger" data-cancel-order-db="${escapeHTML(order.dbId || order.id)}">Hủy đơn hàng</button>`);
  }
  if (order.status === 'delivered' || order.status === 'cancelled') {
    btns.push(`<button type="button" class="order-action-btn order-action-secondary" data-reorder-id="${escapeHTML(order.id)}">Mua lại đơn này</button>`);
  }
  return btns.length > 0 ? `<div class="order-actions">${btns.join('')}</div>` : '';
}

function renderOrders() {
  updateOrdersBadges();

  document.querySelectorAll('[data-orders-tab]').forEach((tabBtn) => {
    const active = tabBtn.dataset.ordersTab === state.ordersTab;
    tabBtn.classList.toggle('is-active', active);
    tabBtn.setAttribute('aria-selected', String(active));
  });

  const list = getOrdersByTab(state.ordersTab);

  if (list.length === 0) {
    const emptyMsg =
      state.ordersTab === 'delivered'
        ? 'Chưa có đơn hàng nào giao thành công.'
        : 'Bạn chưa có đơn hàng nào đang xử lý.';
    const emptySub =
      state.ordersTab === 'delivered'
        ? 'Khi bạn xác nhận đã nhận hàng thành công, đơn sẽ chuyển vào danh sách này.'
        : 'Hãy chọn móc khóa yêu thích và đặt hàng để theo dõi trạng thái vận chuyển.';
    ordersBody.innerHTML = `
      <div class="cart-empty">
        <p>${emptyMsg}</p>
        <p style="font-size:13px">${emptySub}</p>
        <button type="button" class="btn-outline" data-close="ordersDrawer">Khám phá sản phẩm</button>
      </div>
    `;
    return;
  }

  ordersBody.innerHTML = list
    .map((order) => {
      const meta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.placed;
      const highlightClass = state.highlightOrderId === order.id ? 'is-highlight' : '';
      const payMeta = B?.PAYMENT_STATUS_META?.[order.paymentStatus] || { label: order.paymentStatus || 'Chưa rõ', className: 'pay-unpaid' };
      const payLabel = order.paymentMethod === 'vietqr' ? 'VietQR' : 'COD';
      const returningAlert =
        order.status === 'returning' || order.status === 'returned'
          ? '<div class="order-alert">Đơn hàng bị trả hàng và đã được cập nhật trạng thái trả hàng.</div>'
          : order.status === 'cancelled'
            ? '<div class="order-alert">Đơn hàng đã bị hủy.</div>'
            : '';

      const itemsHTML = order.items
        .map(
          (item) => `
            <div class="order-item-row">
              <div class="order-item-thumb" style="background:${escapeHTML(item.bg)}">
                <img src="${escapeHTML(item.image)}" width="48" height="40" alt="${escapeHTML(item.name)}">
              </div>
              <div class="order-item-meta">
                <p class="order-item-name">${escapeHTML(item.name)}</p>
                <p class="order-item-qty">${item.qty} × ${formatVND(item.price)}${item.color ? ` · ${escapeHTML(item.color)}` : ''}</p>
              </div>
              <span class="order-item-sub">${formatVND(item.price * item.qty)}</span>
            </div>
          `
        )
        .join('');

      const historyHTML = (order.history || [])
        .map(
          (entry) => `
            <li class="history-item">
              <strong>${escapeHTML(entry.label)}</strong> · ${formatDateTime(entry.at)}
              ${entry.note ? `<br>${escapeHTML(entry.note)}` : ''}
            </li>
          `
        )
        .join('');

      return `
        <article class="order-card ${highlightClass}" data-order-card="${escapeHTML(order.id)}">
          <div class="order-card-head">
            <div>
              <p class="order-code">#${escapeHTML(order.id)}</p>
              <p class="order-date">${formatDateTime(order.createdAt)} · ${payLabel} · <span class="pay-badge ${payMeta.className}">${escapeHTML(payMeta.label)}</span></p>
            </div>
            <span class="order-status ${meta.className}">${meta.label}</span>
          </div>

          ${renderOrderSteps(order.status)}
          ${returningAlert}

          <div class="order-recipient">
            <strong>${escapeHTML(order.customer.fullName)}</strong> · ${escapeHTML(order.customer.phone)}<br>
            ${escapeHTML(order.customer.address)}
          </div>

          <div class="order-items">${itemsHTML}</div>

          <div class="order-total-line">
            <span>Tổng thanh toán</span>
            <strong>${formatVND(order.total)}</strong>
          </div>

          ${renderOrderActions(order)}

          <details class="order-history">
            <summary>Lịch sử cập nhật (${(order.history || []).length})</summary>
            <ul class="history-list">${historyHTML}</ul>
          </details>
        </article>
      `;
    })
    .join('');
}

function reorderItems(orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return;
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null));
  }
  let skipped = 0;
  order.items.forEach((item) => {
    const prod = state.products.find((p) => p.id === item.id);
    if (!prod) return;
    const remaining = S.getRemainingStockForAdd(prod, state.cart);
    if (remaining <= 0) {
      skipped += 1;
      return;
    }
    const addQty = Math.min(item.qty, remaining);
    if (addQty < item.qty) skipped += 1;
    const key = S.makeCartKey(item.id, item.color || '');
    state.cart[key] = (Number(state.cart[key]) || 0) + addQty;
  });
  saveState();
  updateCartUI(true);
  closeOverlay('ordersDrawer');
  openOverlay('cartDrawer');
  showToast(
    skipped > 0
      ? 'Đã thêm sản phẩm còn hàng (một số mẫu số lượng không đủ)'
      : `Đã thêm lại sản phẩm từ đơn #${order.id} vào giỏ hàng`
  );
}

const checkoutProvinceInput = document.getElementById('checkoutProvinceInput');
const checkoutWardInput = document.getElementById('checkoutWardInput');
const checkoutDetailInput = document.getElementById('checkoutDetailInput');
const addrProvinceInput = document.getElementById('addrProvinceInput');
const addrWardInput = document.getElementById('addrWardInput');
const addrDetailInput = document.getElementById('addrDetailInput');

// Vietnam 2-tier administrative locations (34 provinces/cities -> 3,321 wards/communes)
let vnLocations = [];
let vnLocationsPromise = null;

function normalizeVN(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function loadVNLocations() {
  if (vnLocations.length > 0) return Promise.resolve(vnLocations);
  if (vnLocationsPromise) return vnLocationsPromise;
  vnLocationsPromise = fetch('assets/data/vn-locations.json')
    .then((res) => res.json())
    .then((data) => {
      vnLocations = Array.isArray(data) ? data : [];
      return vnLocations;
    })
    .catch(() => []);
  return vnLocationsPromise;
}

function composeFullAddress({ detail, ward, province }) {
  return [detail, ward, province]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

function setupLocationPair(provinceWrapSelector, wardWrapSelector) {
  const pWrap = document.querySelector(provinceWrapSelector);
  const wWrap = document.querySelector(wardWrapSelector);
  const pInput = pWrap.querySelector('.combo-input');
  const pToggle = pWrap.querySelector('.combo-toggle');
  const pList = pWrap.querySelector('.combo-list');
  const wInput = wWrap.querySelector('.combo-input');
  const wToggle = wWrap.querySelector('.combo-toggle');
  const wList = wWrap.querySelector('.combo-list');

  let selectedProvince = '';
  let selectedWard = '';

  function getProvinceOptions(query) {
    const q = normalizeVN(query);
    const names = vnLocations.map((p) => p.name);
    if (!q) return names;
    return names.filter((name) => normalizeVN(name).includes(q));
  }

  function getWardOptions(query) {
    const found = vnLocations.find((p) => p.name === selectedProvince);
    if (!found) return [];
    const q = normalizeVN(query);
    if (!q) return found.wards;
    return found.wards.filter((name) => normalizeVN(name).includes(q));
  }

  function closeList(listEl, inputEl) {
    listEl.hidden = true;
    inputEl.setAttribute('aria-expanded', 'false');
  }

  function renderCombo(listEl, inputEl, items, currentValue, onPick) {
    if (items.length === 0) {
      listEl.innerHTML = '<li class="combo-empty">Không tìm thấy kết quả phù hợp</li>';
    } else {
      listEl.innerHTML = items
        .slice(0, 120)
        .map(
          (item) => `
            <li class="combo-option ${item === currentValue ? 'is-selected' : ''}" role="option" aria-selected="${item === currentValue}" data-value="${escapeHTML(item)}">${escapeHTML(item)}</li>
          `
        )
        .join('');
    }
    listEl.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');

    listEl.onmousedown = (e) => {
      const opt = e.target.closest('.combo-option');
      if (!opt) return;
      e.preventDefault();
      onPick(opt.dataset.value);
    };
  }

  function syncWardEnabled() {
    const enabled = Boolean(selectedProvince);
    wInput.disabled = !enabled;
    wToggle.disabled = !enabled;
    wInput.placeholder = enabled ? 'Tìm hoặc chọn xã / phường' : 'Chọn tỉnh / thành phố trước';
  }

  function selectProvince(name) {
    if (selectedProvince !== name) {
      selectedProvince = name;
      selectedWard = '';
      wInput.value = '';
    }
    pInput.value = name;
    closeList(pList, pInput);
    syncWardEnabled();
  }

  function selectWard(name) {
    selectedWard = name;
    wInput.value = name;
    closeList(wList, wInput);
  }

  async function openProvinceList(filterQuery) {
    await loadVNLocations();
    renderCombo(pList, pInput, getProvinceOptions(filterQuery), selectedProvince, selectProvince);
  }

  async function openWardList(filterQuery) {
    if (!selectedProvince) return;
    await loadVNLocations();
    renderCombo(wList, wInput, getWardOptions(filterQuery), selectedWard, selectWard);
  }

  pInput.addEventListener('focus', () => openProvinceList(''));
  pInput.addEventListener('input', () => {
    if (pInput.value !== selectedProvince) {
      selectedProvince = '';
      selectedWard = '';
      wInput.value = '';
      syncWardEnabled();
    }
    openProvinceList(pInput.value);
  });
  pInput.addEventListener('blur', () => {
    setTimeout(() => closeList(pList, pInput), 140);
  });
  pToggle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (!pList.hidden) {
      closeList(pList, pInput);
    } else {
      pInput.focus();
      openProvinceList('');
    }
  });

  wInput.addEventListener('focus', () => openWardList(''));
  wInput.addEventListener('input', () => {
    if (wInput.value !== selectedWard) {
      selectedWard = '';
    }
    openWardList(wInput.value);
  });
  wInput.addEventListener('blur', () => {
    setTimeout(() => closeList(wList, wInput), 140);
  });
  wToggle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (!selectedProvince) return;
    if (!wList.hidden) {
      closeList(wList, wInput);
    } else {
      wInput.focus();
      openWardList('');
    }
  });

  document.addEventListener('click', (e) => {
    if (!pWrap.contains(e.target)) closeList(pList, pInput);
    if (!wWrap.contains(e.target)) closeList(wList, wInput);
  });

  return {
    getValue() {
      const exactProv = vnLocations.find((p) => p.name === selectedProvince)?.name
        || vnLocations.find((p) => normalizeVN(p.name) === normalizeVN(pInput.value))?.name
        || '';
      const provObj = vnLocations.find((p) => p.name === exactProv);
      const exactWard = provObj?.wards.find((w) => w === selectedWard)
        || provObj?.wards.find((w) => normalizeVN(w) === normalizeVN(wInput.value))
        || '';
      return { province: exactProv, ward: exactWard };
    },
    setValue(province, ward) {
      selectedProvince = province || '';
      pInput.value = selectedProvince;
      syncWardEnabled();
      selectedWard = ward || '';
      wInput.value = selectedWard;
    },
    reset() {
      selectedProvince = '';
      selectedWard = '';
      pInput.value = '';
      wInput.value = '';
      closeList(pList, pInput);
      closeList(wList, wInput);
      syncWardEnabled();
    },
  };
}

const checkoutLocation = setupLocationPair('[data-combo="checkout-province"]', '[data-combo="checkout-ward"]');
const addrLocation = setupLocationPair('[data-combo="addr-province"]', '[data-combo="addr-ward"]');

function initGoogleIdentity() {
  if (!B?.isConfigured()) {
    authConfigNote.innerHTML = 'Chưa kết nối Supabase backend. Điền <code>SUPABASE_URL</code> &amp; <code>SUPABASE_ANON_KEY</code> vào <code>env.js</code> hoặc Vercel Env để bật đăng nhập Google thật.';
    return;
  }
  authConfigNote.textContent = 'Xác thực an toàn qua Supabase Auth (Google OAuth 2.0 + PostgreSQL RLS).';
}

function completeSignIn() {
  // Handled exclusively by Supabase Auth session & onAuthStateChange
}

async function signOut() {
  if (B?.isConfigured()) {
    await B.signOut().catch(() => {});
  }
  state.user = null;
  serverCartMergedForUserId = null;
  appliedCoupon = null;
  dbAddresses = [];
  dbOrders = [];
  state.selectedCheckoutAddressId = null;
  addressForm.hidden = true;
  addressForm.reset();
  renderAccount();
  renderAddresses();
  renderCheckoutAddresses();
  updateOrdersBadges();
  applyShopSettingsUI();
  showToast('Đã đăng xuất tài khoản');
}

function renderAccount() {
  const signedIn = Boolean(state.user);

  if (signedIn) {
    accountBtnIcon.hidden = true;
    accountBtnAvatar.hidden = false;
    if (state.user.picture) {
      accountBtnAvatar.innerHTML = `<img src="${escapeHTML(state.user.picture)}" alt="${escapeHTML(state.user.name)}">`;
      profileAvatar.innerHTML = `<img src="${escapeHTML(state.user.picture)}" alt="${escapeHTML(state.user.name)}">`;
    } else {
      const initials = getInitials(state.user.name);
      accountBtnAvatar.textContent = initials;
      profileAvatar.textContent = initials;
    }

    profileName.textContent = state.user.name;
    profileEmail.textContent = state.user.email;
    const manager = isShopManager(state.user);
    if (isPrimaryOwner(state.user)) {
      profileAuthBadge.textContent = 'Owner · Supabase Auth';
    } else if (manager) {
      profileAuthBadge.textContent = `${B?.ROLE_LABELS?.[state.user.role] || 'Quản lý'} · Supabase Auth`;
    } else {
      profileAuthBadge.textContent = 'Khách hàng · Đã xác thực Google';
    }
    profileAuthBadge.classList.toggle('is-manager', manager);
    const editName = document.getElementById('profileEditName');
    const editPhone = document.getElementById('profileEditPhone');
    if (editName) editName.value = state.user.name || '';
    if (editPhone) editPhone.value = state.user.phone || '';

    accountSignedOutView.hidden = true;
    accountSignedInView.hidden = false;
  } else {
    accountBtnIcon.hidden = false;
    accountBtnAvatar.hidden = true;
    accountBtnAvatar.textContent = '';
    accountSignedOutView.hidden = false;
    accountSignedInView.hidden = true;
  }
}

function saveAddressRecord({ label, fullName, phone, province, ward, detail, address, isDefault }) {
  if (!state.user) return null;
  const fullAddr = address || composeFullAddress({ detail, ward, province });
  const list = [...getAddresses()];
  const normalizedAddr = fullAddr.trim().toLowerCase();
  const normalizedPhone = phone.trim();
  const existing = list.find(
    (item) => item.address.trim().toLowerCase() === normalizedAddr && item.phone.trim() === normalizedPhone
  );

  if (existing) {
    if (province) existing.province = province;
    if (ward) existing.ward = ward;
    if (detail) existing.detail = detail;
    if (isDefault) {
      list.forEach((item) => {
        item.isDefault = item.id === existing.id;
      });
    }
    setAddresses(list);
    return existing;
  }

  const shouldBeDefault = Boolean(isDefault) || list.length === 0;
  if (shouldBeDefault) {
    list.forEach((item) => {
      item.isDefault = false;
    });
  }

  const newItem = {
    id: generateAddressId(),
    label: label || 'Nhà riêng',
    fullName: fullName.trim(),
    phone: phone.trim(),
    province: province || '',
    ward: ward || '',
    detail: detail || '',
    address: fullAddr.trim(),
    isDefault: shouldBeDefault,
  };
  list.unshift(newItem);
  setAddresses(list);
  return newItem;
}

async function setDefaultAddress(addressId) {
  if (!state.user) return;
  if (B?.isConfigured()) {
    try {
      await B.setDefaultAddress(addressId);
      await loadSupabaseState();
      showToast('Đã chọn địa chỉ nhận hàng mặc định');
    } catch (err) {
      showToast(B.friendlyError(err));
    }
    return;
  }
  const list = getAddresses().map((item) => ({
    ...item,
    isDefault: item.id === addressId,
  }));
  state.selectedCheckoutAddressId = addressId;
  setAddresses(list);
  renderAddresses();
  renderCheckoutAddresses();
  showToast('Đã chọn địa chỉ nhận hàng mặc định');
}

async function deleteAddress(addressId) {
  if (!state.user) return;
  if (B?.isConfigured()) {
    try {
      await B.deleteAddress(addressId);
      await loadSupabaseState();
      showToast('Đã xóa địa chỉ nhận hàng');
    } catch (err) {
      showToast(B.friendlyError(err));
    }
    return;
  }
  const current = getAddresses();
  const target = current.find((item) => item.id === addressId);
  if (!target) return;

  const remaining = current.filter((item) => item.id !== addressId);
  if (target.isDefault && remaining.length > 0) {
    remaining[0].isDefault = true;
  }
  if (state.selectedCheckoutAddressId === addressId) {
    state.selectedCheckoutAddressId = remaining[0]?.id || null;
  }
  setAddresses(remaining);
  renderAddresses();
  renderCheckoutAddresses();
  showToast('Đã xóa địa chỉ nhận hàng');
}

function renderAddresses() {
  if (!state.user) {
    addressCount.textContent = '0';
    toggleAddAddressBtn.hidden = true;
    addressForm.hidden = true;
    addressList.innerHTML =
      '<div class="address-empty">Vui lòng <strong>đăng nhập tài khoản Google</strong> ở phía trên để thêm, lưu và quản lý địa chỉ nhận hàng của bạn.</div>';
    return;
  }

  toggleAddAddressBtn.hidden = false;
  const list = getAddresses();
  addressCount.textContent = list.length;

  if (list.length === 0) {
    addressList.innerHTML =
      '<div class="address-empty">Tài khoản chưa có địa chỉ nhận hàng nào được lưu.<br>Bấm <strong>+ Thêm địa chỉ</strong> để lần sau đặt hàng chỉ cần chọn lại.</div>';
    return;
  }

  addressList.innerHTML = list
    .map(
      (item) => `
        <article class="address-card ${item.isDefault ? 'is-default' : ''}">
          <div class="address-card-head">
            <div class="address-tags">
              <span class="addr-label-tag">${escapeHTML(item.label)}</span>
              ${item.isDefault ? '<span class="addr-default-tag">Mặc định</span>' : ''}
            </div>
          </div>
          <div class="address-card-body">
            <strong>${escapeHTML(item.fullName)}</strong> · ${escapeHTML(item.phone)}<br>
            ${escapeHTML(item.address)}
          </div>
          <div class="address-card-actions">
            ${
              item.isDefault
                ? '<span style="font-size:12px;color:var(--accent);font-weight:600">Đang chọn mặc định</span>'
                : `<button type="button" class="link-accent-btn" data-set-default-addr="${escapeHTML(item.id)}">Chọn làm mặc định</button>`
            }
            <button type="button" class="link-danger-btn" data-delete-addr="${escapeHTML(item.id)}">Xóa</button>
          </div>
        </article>
      `
    )
    .join('');
}

function applyAddressToCheckout(addressItem) {
  if (!addressItem) return;
  checkoutForm.querySelector('input[name="fullName"]').value = addressItem.fullName;
  checkoutForm.querySelector('input[name="phone"]').value = addressItem.phone;
  if (addressItem.province || addressItem.ward) {
    checkoutLocation.setValue(addressItem.province || '', addressItem.ward || '');
    checkoutDetailInput.value = addressItem.detail || '';
  } else {
    checkoutLocation.reset();
    checkoutDetailInput.value = addressItem.address || '';
  }
  state.selectedCheckoutAddressId = addressItem.id;
  saveAddressOnCheckout.checked = false;
  ['fullName', 'phone', 'province', 'ward', 'detail'].forEach((field) => {
    const err = checkoutForm.querySelector(`[data-error="${field}"]`);
    if (err) err.textContent = '';
  });
}

function renderCheckoutAddresses() {
  if (!state.user) {
    saveAddressCheckboxWrap.hidden = true;
    saveAddressOnCheckout.checked = false;
    guestAddressHint.hidden = false;
    manageAddressesFromCheckoutBtn.textContent = 'Đăng nhập Google';
    checkoutAddressList.innerHTML =
      '<p class="saved-addr-empty">Đăng nhập tài khoản Google để chọn nhanh địa chỉ đã lưu và lưu địa chỉ mới.</p>';
    return;
  }

  saveAddressCheckboxWrap.hidden = false;
  guestAddressHint.hidden = true;
  manageAddressesFromCheckoutBtn.textContent = 'Quản lý sổ địa chỉ';

  const list = getAddresses();
  if (list.length === 0) {
    checkoutAddressList.innerHTML =
      '<p class="saved-addr-empty">Tài khoản chưa có địa chỉ đã lưu. Địa chỉ nhập bên dưới sẽ được lưu vào tài khoản của bạn.</p>';
    return;
  }

  checkoutAddressList.innerHTML = list
    .map((item) => {
      const selected = item.id === state.selectedCheckoutAddressId;
      return `
        <button type="button" class="saved-addr-option ${selected ? 'is-selected' : ''}" data-pick-checkout-addr="${escapeHTML(item.id)}">
          <strong>${escapeHTML(item.label)}</strong> · ${escapeHTML(item.fullName)} (${escapeHTML(item.phone)})<br>
          ${escapeHTML(item.address)}
        </button>
      `;
    })
    .join('');
}

function nudgeLockedCart() {
  cartDrawerPanel.classList.remove('is-nudge');
  void cartDrawerPanel.offsetWidth;
  cartDrawerPanel.classList.add('is-nudge');
}

// Event Listeners
document.getElementById('openSearchBtn').addEventListener('click', () => openOverlay('searchModal'));
document.getElementById('openOrdersBtn').addEventListener('click', () => {
  state.ordersTab = 'placed';
  openOverlay('ordersDrawer');
});
document.getElementById('openCartBtn').addEventListener('click', () => openOverlay('cartDrawer'));
document.getElementById('openAccountBtn').addEventListener('click', () => openOverlay('accountDrawer'));
document.getElementById('openMenuBtn').addEventListener('click', () => openOverlay('mobileMenu'));

document.getElementById('mobileWishlistBtn').addEventListener('click', () => {
  closeOverlay('mobileMenu');
  state.toolbarOpen = true;
  setCategory('wishlist', true);
});

document.getElementById('mobileAccountBtn').addEventListener('click', () => {
  closeOverlay('mobileMenu');
  openOverlay('accountDrawer');
});

document.getElementById('mobileOrdersBtn').addEventListener('click', () => {
  closeOverlay('mobileMenu');
  state.ordersTab = 'placed';
  openOverlay('ordersDrawer');
});

document.getElementById('mobileCartBtn').addEventListener('click', () => {
  closeOverlay('mobileMenu');
  openOverlay('cartDrawer');
});

googleSignInBtn.addEventListener('click', async () => {
  if (!B?.isConfigured()) {
    showToast('Chưa cấu hình Supabase — hãy thêm SUPABASE_URL & SUPABASE_ANON_KEY vào env.js.');
    return;
  }
  try {
    await B.signInWithGoogle();
  } catch (err) {
    showToast(B.friendlyError(err));
  }
});

// Email/Password Auth (login / signup / forgot password) + Profile Edit
const emailAuthForm = document.getElementById('emailAuthForm');
const authFullNameField = document.getElementById('authFullNameField');
const authPasswordField = document.getElementById('authPasswordField');
const emailAuthError = document.getElementById('emailAuthError');
const emailAuthSuccess = document.getElementById('emailAuthSuccess');
const emailAuthSubmitBtn = document.getElementById('emailAuthSubmitBtn');

document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentAuthMode = btn.dataset.authMode;
    document.querySelectorAll('[data-auth-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (authFullNameField) authFullNameField.hidden = currentAuthMode !== 'signup';
    if (authPasswordField) authPasswordField.hidden = currentAuthMode === 'forgot';
    if (emailAuthError) emailAuthError.textContent = '';
    if (emailAuthSuccess) emailAuthSuccess.hidden = true;
    if (emailAuthSubmitBtn) {
      emailAuthSubmitBtn.textContent =
        currentAuthMode === 'signup' ? 'Tạo tài khoản' : currentAuthMode === 'forgot' ? 'Gửi email đặt lại mật khẩu' : 'Đăng nhập';
    }
  });
});

emailAuthForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!B?.isConfigured()) {
    if (emailAuthError) emailAuthError.textContent = 'Chưa cấu hình Supabase Auth.';
    return;
  }
  const email = String(document.getElementById('authEmailInput')?.value || '').trim();
  const password = String(document.getElementById('authPasswordInput')?.value || '');
  const fullName = String(document.getElementById('authFullNameInput')?.value || '').trim();
  if (emailAuthError) emailAuthError.textContent = '';
  if (emailAuthSuccess) emailAuthSuccess.hidden = true;

  if (!email || !email.includes('@')) {
    if (emailAuthError) emailAuthError.textContent = 'Vui lòng nhập email hợp lệ.';
    return;
  }
  if (currentAuthMode === 'signup' && fullName.length < 2) {
    if (emailAuthError) emailAuthError.textContent = 'Vui lòng nhập họ và tên.';
    return;
  }
  if (currentAuthMode !== 'forgot' && password.length < 6) {
    if (emailAuthError) emailAuthError.textContent = 'Mật khẩu tối thiểu 6 ký tự.';
    return;
  }

  emailAuthSubmitBtn.disabled = true;
  try {
    if (currentAuthMode === 'signup') {
      await B.signUpWithEmail(email, password, fullName);
      if (emailAuthSuccess) {
        emailAuthSuccess.textContent = 'Đã tạo tài khoản! Vui lòng kiểm tra email để xác nhận (nếu Supabase bật xác nhận email).';
        emailAuthSuccess.hidden = false;
      }
      showToast('Đã đăng ký tài khoản!');
    } else if (currentAuthMode === 'forgot') {
      await B.resetPasswordForEmail(email);
      if (emailAuthSuccess) {
        emailAuthSuccess.textContent = 'Đã gửi link đặt lại mật khẩu tới email của bạn.';
        emailAuthSuccess.hidden = false;
      }
    } else {
      await B.signInWithEmail(email, password);
      await loadSupabaseState();
      showToast('Đăng nhập thành công!');
    }
  } catch (err) {
    if (emailAuthError) emailAuthError.textContent = B.friendlyError(err);
  } finally {
    emailAuthSubmitBtn.disabled = false;
  }
});

document.getElementById('resetPasswordForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const newPwd = String(document.getElementById('newPasswordInput')?.value || '');
  const errEl = document.getElementById('resetPasswordError');
  if (errEl) errEl.textContent = '';
  if (newPwd.length < 6) {
    if (errEl) errEl.textContent = 'Mật khẩu mới tối thiểu 6 ký tự.';
    return;
  }
  try {
    await B.updatePassword(newPwd);
    e.target.hidden = true;
    showToast('Đã cập nhật mật khẩu mới!');
    await loadSupabaseState();
  } catch (err) {
    if (errEl) errEl.textContent = B.friendlyError(err);
  }
});

document.getElementById('profileEditForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!B?.isConfigured() || !state.user) return;
  const fullName = String(document.getElementById('profileEditName')?.value || '').trim();
  const phone = String(document.getElementById('profileEditPhone')?.value || '').trim();
  if (fullName.length < 2) {
    showToast('Vui lòng nhập họ và tên hợp lệ.');
    return;
  }
  if (phone && !B.isValidVNPhone(phone)) {
    showToast('Số điện thoại Việt Nam chưa hợp lệ.');
    return;
  }
  try {
    await B.updateProfile({ fullName, phone });
    await loadSupabaseState();
    showToast('Đã cập nhật thông tin cá nhân!');
  } catch (err) {
    showToast(B.friendlyError(err));
  }
});

signOutBtn.addEventListener('click', signOut);

toggleAddAddressBtn.addEventListener('click', () => {
  if (!state.user) {
    showToast('Vui lòng đăng nhập Google để thêm địa chỉ');
    return;
  }
  const willOpen = addressForm.hidden;
  addressForm.hidden = !willOpen;
  if (willOpen) {
    loadVNLocations();
    const nameInput = addressForm.querySelector('input[name="fullName"]');
    if (!nameInput.value && state.user?.name) {
      nameInput.value = state.user.name;
    }
    nameInput.focus();
  }
});

cancelAddressFormBtn.addEventListener('click', () => {
  addressForm.hidden = true;
  addressForm.reset();
  addrLocation.reset();
  addressForm.querySelector('input[name="label"]').value = 'Nhà riêng';
  addressForm.querySelectorAll('.label-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.addrLabel === 'Nhà riêng');
  });
});

addressForm.addEventListener('click', (e) => {
  const pill = e.target.closest('[data-addr-label]');
  if (!pill) return;
  addressForm.querySelector('input[name="label"]').value = pill.dataset.addrLabel;
  addressForm.querySelectorAll('.label-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn === pill);
  });
});

addressForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.user) {
    showToast('Vui lòng đăng nhập Google để lưu địa chỉ');
    return;
  }
  await loadVNLocations();
  const data = new FormData(addressForm);
  const label = String(data.get('label') || 'Nhà riêng').trim();
  const fullName = String(data.get('fullName') || '').trim();
  const phone = String(data.get('phone') || '').trim();
  const { province, ward } = addrLocation.getValue();
  const detail = String(addrDetailInput.value || '').trim();
  const isDefault = Boolean(data.get('isDefault'));

  const errors = {
    fullName: fullName.length < 2 ? 'Vui lòng nhập họ và tên.' : '',
    phone: !B.isValidVNPhone(phone) ? 'Số điện thoại Việt Nam chưa hợp lệ (vd: 0912345678).' : '',
    province: !province ? 'Vui lòng chọn tỉnh / thành phố.' : '',
    ward: !ward ? 'Vui lòng chọn xã / phường.' : '',
    detail: detail.length < 3 ? 'Vui lòng điền số nhà, đường / vị trí gần điểm nhận hàng.' : '',
  };

  Object.entries(errors).forEach(([field, msg]) => {
    const el = addressForm.querySelector(`[data-addr-error="${field}"]`);
    if (el) el.textContent = msg;
  });

  if (Object.values(errors).some(Boolean)) return;

  const saved = B?.isConfigured()
    ? await B.saveAddress({ label, fullName, phone, province, ward, detail, isDefault }).then(async (row) => {
      await loadSupabaseState();
      return row;
    }).catch((err) => {
      showToast(B.friendlyError(err));
      return null;
    })
    : saveAddressRecord({ label, fullName, phone, province, ward, detail, isDefault });
  if (!saved) return;
  if (saved.isDefault || saved.is_default) {
    state.selectedCheckoutAddressId = saved.id;
  }
  addressForm.reset();
  addrLocation.reset();
  addressForm.querySelector('input[name="label"]').value = 'Nhà riêng';
  addressForm.querySelectorAll('.label-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.addrLabel === 'Nhà riêng');
  });
  addressForm.hidden = true;
  renderAddresses();
  renderCheckoutAddresses();
  showToast('Đã lưu địa chỉ nhận hàng');
});

addressList.addEventListener('click', (e) => {
  const defBtn = e.target.closest('[data-set-default-addr]');
  if (defBtn) {
    setDefaultAddress(defBtn.dataset.setDefaultAddr);
    return;
  }
  const delBtn = e.target.closest('[data-delete-addr]');
  if (delBtn) {
    deleteAddress(delBtn.dataset.deleteAddr);
  }
});

checkoutAddressList.addEventListener('click', (e) => {
  const pickBtn = e.target.closest('[data-pick-checkout-addr]');
  if (!pickBtn) return;
  const item = getAddresses().find((a) => a.id === pickBtn.dataset.pickCheckoutAddr);
  if (!item) return;
  applyAddressToCheckout(item);
  renderCheckoutAddresses();
});

manageAddressesFromCheckoutBtn.addEventListener('click', () => {
  openOverlay('accountDrawer');
});

viewPlacedOrdersBtn.addEventListener('click', () => {
  closeOverlay('cartDrawer');
  state.ordersTab = 'placed';
  openOverlay('ordersDrawer');
});

document.querySelectorAll('[data-orders-tab]').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    state.ordersTab = tabBtn.dataset.ordersTab;
    renderOrders();
  });
});

ordersBody.addEventListener('click', async (e) => {
  const cancelBtn = e.target.closest('[data-cancel-order-db]');
  if (cancelBtn) {
    if (!B?.isConfigured() || !state.user) {
      showToast('Vui lòng đăng nhập Supabase để hủy đơn.');
      return;
    }
    try {
      await B.cancelMyOrder(cancelBtn.dataset.cancelOrderDb, 'Khách hàng hủy đơn qua giao diện web');
      await loadSupabaseState();
      renderOrders();
      showToast('Đã hủy đơn hàng và hoàn lại tồn kho.');
    } catch (err) {
      showToast(B.friendlyError(err));
    }
    return;
  }
  const qrBtn = e.target.closest('[data-show-vietqr]');
  if (qrBtn) {
    const order = state.orders.find((o) => o.id === qrBtn.dataset.showVietqr);
    if (!order) return;
    closeOverlay('ordersDrawer');
    openOverlay('cartDrawer');
    checkoutForm.hidden = true;
    cartBody.hidden = true;
    cartFooter.hidden = true;
    document.getElementById('orderSuccessHeading').textContent = 'Thanh toán VietQR';
    orderSuccessCode.textContent = `Mã đơn: #${order.id}`;
    orderSuccessText.textContent = `Số tiền cần thanh toán: ${formatVND(order.total)}.`;
    showVietQrPanel(order.id, order.total);
    orderSuccess.hidden = false;
    return;
  }
  const reorderBtn = e.target.closest('[data-reorder-id]');
  if (reorderBtn) {
    reorderItems(reorderBtn.dataset.reorderId);
  }
});

searchInput.addEventListener('input', (e) => renderSearchResults(e.target.value));

document.querySelectorAll('.category-card').forEach((card) => {
  card.addEventListener('click', () => {
    const cat = card.dataset.category || 'all';
    window.location.href = `category.html?cat=${encodeURIComponent(cat)}`;
  });
});

document.querySelectorAll('[data-filter-chip]').forEach((chip) => {
  chip.addEventListener('click', () => setCategory(chip.dataset.filterChip, false));
});

document.querySelectorAll('.primary-nav .nav-link[data-nav="home"]').forEach((link) => {
  link.addEventListener('click', () => {
    state.category = 'all';
    clearTopicFilter();
    renderProducts();
  });
});

document.querySelectorAll('[data-mobile-nav]').forEach((link) => {
  link.addEventListener('click', (e) => {
    const key = link.dataset.mobileNav;
    closeOverlay('mobileMenu');
    if (key === 'home') {
      state.category = 'all';
      renderProducts();
      return;
    }
    e.preventDefault();
    if (key === 'all') state.toolbarOpen = true;
    setCategory(key, true);
  });
});

viewAllBtn.addEventListener('click', () => {
  window.location.href = 'category.html?cat=all';
});

document.getElementById('resetFilterBtn').addEventListener('click', () => {
  setCategory('all', false);
});

if (clearTopicBtn) {
  clearTopicBtn.addEventListener('click', () => {
    clearTopicFilter();
    renderProducts();
  });
}

// Sort dropdown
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
  sortLabel.textContent = SORT_LABELS[state.sort];
  sortMenu.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn === opt));
  });
  sortMenu.hidden = true;
  sortTrigger.setAttribute('aria-expanded', 'false');
  renderProducts();
});

document.addEventListener('click', (e) => {
  if (!sortControl.contains(e.target)) {
    sortMenu.hidden = true;
    sortTrigger.setAttribute('aria-expanded', 'false');
  }

  const closeTarget = e.target.closest('[data-close]');
  if (closeTarget) {
    closeOverlay(closeTarget.dataset.close);
    return;
  }

  if (e.target.classList.contains('overlay')) {
    if (e.target.dataset.lockBackdrop === 'true') {
      nudgeLockedCart();
      return;
    }
    closeOverlay(e.target.id);
    return;
  }

  const infoBtn = e.target.closest('[data-info]');
  if (infoBtn) {
    openInfoModal(infoBtn.dataset.info);
  }
});

productsGrid.addEventListener('click', (e) => {
  const addBtn = e.target.closest('[data-add-cart]');
  if (addBtn) {
    addToCart(addBtn.dataset.addCart, 1);
    return;
  }

  const wishBtn = e.target.closest('[data-toggle-wish]');
  if (wishBtn) {
    toggleWishlist(wishBtn.dataset.toggleWish);
    return;
  }

  const openBtn = e.target.closest('[data-open-product]');
  if (openBtn) {
    openProductModal(openBtn.dataset.openProduct);
  }
});

pmQtyMinus.addEventListener('click', () => {
  state.quickViewQty = Math.max(1, state.quickViewQty - 1);
  pmQtyValue.textContent = String(state.quickViewQty);
});

pmQtyPlus.addEventListener('click', () => {
  state.quickViewQty = Math.min(20, state.quickViewQty + 1);
  pmQtyValue.textContent = String(state.quickViewQty);
});

pmAddBtn.addEventListener('click', () => {
  if (!state.quickViewId) return;
  addToCart(state.quickViewId, state.quickViewQty);
  closeOverlay('productModal');
});

cartBody.addEventListener('click', (e) => {
  const inc = e.target.closest('[data-cart-inc]');
  if (inc) {
    const key = inc.dataset.cartInc;
    const { productId } = S.parseCartKey(key);
    if (!B?.isConfigured()) {
      state.products = S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null));
    }
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    const remaining = S.getRemainingStockForAdd(product, state.cart);
    if (remaining <= 0) {
      updateCartUI();
      showToast('Số lượng không đủ');
      return;
    }
    state.cart[key] = (Number(state.cart[key]) || 0) + 1;
    saveState();
    scheduleCartSyncToServer();
    updateCartUI();
    return;
  }
  const dec = e.target.closest('[data-cart-dec]');
  if (dec) {
    const key = dec.dataset.cartDec;
    state.cart[key] = Math.max(0, (Number(state.cart[key]) || 0) - 1);
    if (state.cart[key] === 0) delete state.cart[key];
    saveState();
    scheduleCartSyncToServer();
    updateCartUI();
    return;
  }
  const rem = e.target.closest('[data-remove-cart]');
  if (rem) {
    delete state.cart[rem.dataset.removeCart];
    saveState();
    scheduleCartSyncToServer();
    updateCartUI();
  }
});

async function applyCouponCode(rawCode, feedbackEl) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    appliedCoupon = null;
    if (feedbackEl) {
      feedbackEl.textContent = 'Đã bỏ mã giảm giá.';
      feedbackEl.style.color = '';
      feedbackEl.hidden = false;
    }
    updateCartUI();
    return null;
  }
  if (!B?.isConfigured()) {
    if (feedbackEl) {
      feedbackEl.textContent = 'Cần kết nối Supabase để xác minh mã giảm giá.';
      feedbackEl.style.color = '#c81e3a';
      feedbackEl.hidden = false;
    }
    return null;
  }
  const subtotal = getCartEntries().reduce((s, it) => s + it.product.price * it.qty, 0);
  try {
    const res = await B.validateCoupon(code, subtotal);
    if (!res?.valid) {
      appliedCoupon = null;
      if (feedbackEl) {
        feedbackEl.textContent = res?.message || 'Mã giảm giá không hợp lệ.';
        feedbackEl.style.color = '#c81e3a';
        feedbackEl.hidden = false;
      }
      updateCartUI();
      return null;
    }
    appliedCoupon = res;
    const ckInput = document.getElementById('checkoutCouponInput');
    const cInput = document.getElementById('cartCouponInput');
    if (ckInput) ckInput.value = res.code;
    if (cInput) cInput.value = res.code;
    if (feedbackEl) {
      feedbackEl.textContent = `Đã áp dụng ${res.code} (-${formatVND(res.discount_amount)}).`;
      feedbackEl.style.color = '#0a7c3a';
      feedbackEl.hidden = false;
    }
    updateCartUI();
    return res;
  } catch (err) {
    appliedCoupon = null;
    if (feedbackEl) {
      feedbackEl.textContent = B.friendlyError(err);
      feedbackEl.style.color = '#c81e3a';
      feedbackEl.hidden = false;
    }
    updateCartUI();
    return null;
  }
}

document.getElementById('cartApplyCouponBtn')?.addEventListener('click', () => {
  applyCouponCode(document.getElementById('cartCouponInput')?.value, document.getElementById('cartCouponStatus'));
});
document.getElementById('ckApplyCouponBtn')?.addEventListener('click', () => {
  applyCouponCode(document.getElementById('checkoutCouponInput')?.value, document.getElementById('ckCouponFeedback'));
});

function goCheckoutStep(step) {
  currentCheckoutStep = step;
  checkoutForm.querySelectorAll('[data-ck-panel]').forEach((panel) => {
    panel.hidden = Number(panel.dataset.ckPanel) !== step;
  });
  checkoutForm.querySelectorAll('[data-ck-ind]').forEach((ind) => {
    const n = Number(ind.dataset.ckInd);
    ind.classList.toggle('is-active', n === step);
    ind.classList.toggle('is-done', n < step);
  });
}

function validateCheckoutRecipient() {
  const data = new FormData(checkoutForm);
  const fullName = String(data.get('fullName') || '').trim();
  const phone = String(data.get('phone') || '').trim();
  const errors = {
    fullName: fullName.length < 2 ? 'Vui lòng nhập họ và tên.' : '',
    phone: !B.isValidVNPhone(phone) ? 'Số điện thoại Việt Nam chưa hợp lệ (vd: 0912345678).' : '',
  };
  Object.entries(errors).forEach(([field, msg]) => {
    const el = checkoutForm.querySelector(`[data-error="${field}"]`);
    if (el) el.textContent = msg;
  });
  return !Object.values(errors).some(Boolean);
}

function validateCheckoutAddress() {
  const { province, ward } = checkoutLocation.getValue();
  const detail = String(checkoutDetailInput.value || '').trim();
  const errors = {
    province: !province ? 'Vui lòng chọn tỉnh / thành phố.' : '',
    ward: !ward ? 'Vui lòng chọn xã / phường.' : '',
    detail: detail.length < 3 ? 'Vui lòng điền số nhà, đường / vị trí gần điểm nhận hàng.' : '',
  };
  Object.entries(errors).forEach(([field, msg]) => {
    const el = checkoutForm.querySelector(`[data-error="${field}"]`);
    if (el) el.textContent = msg;
  });
  return !Object.values(errors).some(Boolean);
}

function validateCheckoutStep1() {
  return validateCheckoutRecipient() && validateCheckoutAddress();
}

function renderCheckoutReview() {
  const box = document.getElementById('ckReviewBox');
  if (!box) return;
  const data = new FormData(checkoutForm);
  const fullName = String(data.get('fullName') || '').trim();
  const phone = String(data.get('phone') || '').trim();
  const { province, ward } = checkoutLocation.getValue();
  const detail = String(checkoutDetailInput.value || '').trim();
  const shippingMethod = data.get('shippingMethod') === 'express' ? 'express' : 'standard';
  const paymentMethod = data.get('paymentMethod') === 'vietqr' ? 'vietqr' : 'cod';
  const couponCode = String(data.get('couponCode') || '').trim().toUpperCase();
  const entries = getCartEntries();
  const subtotal = entries.reduce((sum, it) => sum + it.product.price * it.qty, 0);
  const shipping = shippingMethod === 'express'
    ? getExpressShippingFee()
    : (subtotal >= getFreeShipThreshold() ? 0 : getShippingFee());
  const discount = appliedCoupon?.code === couponCode ? Math.min(subtotal, Number(appliedCoupon.discount_amount) || 0) : 0;
  const estTotal = Math.max(0, subtotal + shipping - discount);

  const itemsHTML = entries.map((it) => `
    <div class="ck-rev-line">
      <span>${escapeHTML(it.product.name)}${it.color ? ` (${escapeHTML(it.color)})` : ''} × ${it.qty}</span>
      <strong>${formatVND(it.product.price * it.qty)}</strong>
    </div>
  `).join('');

  box.innerHTML = `
    <div class="ck-rev-sec">
      <strong>Người nhận:</strong> ${escapeHTML(fullName)} · ${escapeHTML(phone)}<br>
      <strong>Địa chỉ:</strong> ${escapeHTML(composeFullAddress({ detail, ward, province }))}<br>
      <strong>Vận chuyển:</strong> ${shippingMethod === 'express' ? 'Giao nhanh ưu tiên' : 'Giao hàng tiêu chuẩn'}<br>
      <strong>Thanh toán:</strong> ${paymentMethod === 'vietqr' ? 'Chuyển khoản ngân hàng (VietQR)' : 'Thanh toán khi nhận hàng (COD)'}
      ${couponCode ? `<br><strong>Mã giảm giá:</strong> ${escapeHTML(couponCode)}${discount > 0 ? ` (-${formatVND(discount)})` : ' (server sẽ kiểm tra)'}` : ''}
    </div>
    <div class="ck-rev-items">${itemsHTML}</div>
    <div class="ck-rev-line"><span>Tạm tính</span><strong>${formatVND(subtotal)}</strong></div>
    <div class="ck-rev-line"><span>Phí ship (dự kiến)</span><span>${shipping === 0 ? 'Miễn phí' : formatVND(shipping)}</span></div>
    ${discount > 0 ? `<div class="ck-rev-line"><span>Giảm giá (${escapeHTML(couponCode)})</span><strong style="color:#0a7c3a;">-${formatVND(discount)}</strong></div>` : ''}
    <div class="ck-rev-line grand"><span>Tổng tạm tính</span><strong>${formatVND(estTotal)}</strong></div>
  `;
}

document.getElementById('ckNextToAddrBtn')?.addEventListener('click', () => {
  if (!validateCheckoutRecipient()) return;
  loadVNLocations();
  goCheckoutStep(2);
});
document.getElementById('ckBackToRecipBtn')?.addEventListener('click', () => goCheckoutStep(1));
document.getElementById('ckNextToShipBtn')?.addEventListener('click', async () => {
  await loadVNLocations();
  if (!validateCheckoutAddress()) return;
  const stdLabel = document.getElementById('ckStdFeeLabel');
  const expLabel = document.getElementById('ckExpFeeLabel');
  if (stdLabel) stdLabel.textContent = formatVND(getShippingFee());
  if (expLabel) expLabel.textContent = formatVND(getExpressShippingFee());
  goCheckoutStep(3);
});
document.getElementById('ckBackToAddrBtn')?.addEventListener('click', () => goCheckoutStep(2));
document.getElementById('ckNextToPayBtn')?.addEventListener('click', () => goCheckoutStep(4));
document.getElementById('ckBackToShipBtn')?.addEventListener('click', () => goCheckoutStep(3));
document.getElementById('ckNextToReviewBtn')?.addEventListener('click', () => {
  renderCheckoutReview();
  const errEl = document.getElementById('ckSubmitError');
  if (errEl) errEl.hidden = true;
  goCheckoutStep(5);
});
document.getElementById('ckBackToPayBtn')?.addEventListener('click', () => goCheckoutStep(4));

checkoutForm.addEventListener('change', (e) => {
  if (e.target.name === 'paymentMethod' || e.target.name === 'shippingMethod') {
    const group = e.target.closest('.pay-method-group');
    group?.querySelectorAll('.pay-option').forEach((opt) => {
      const radio = opt.querySelector('input[type="radio"]');
      opt.classList.toggle('is-selected', Boolean(radio?.checked));
    });
  }
});

checkoutBtn.addEventListener('click', () => {
  cartBody.hidden = true;
  cartFooter.hidden = true;
  checkoutForm.hidden = false;
  currentIdempotencyKey = B.makeIdempotencyKey();
  goCheckoutStep(1);
  loadVNLocations();

  const list = getAddresses();
  const preferred =
    list.find((a) => a.id === state.selectedCheckoutAddressId) ||
    list.find((a) => a.isDefault) ||
    list[0] ||
    null;

  if (preferred) {
    applyAddressToCheckout(preferred);
  } else {
    saveAddressOnCheckout.checked = Boolean(state.user);
    const nameInput = checkoutForm.querySelector('input[name="fullName"]');
    if (!nameInput.value && state.user?.name) {
      nameInput.value = state.user.name;
    }
  }
  renderCheckoutAddresses();
  checkoutForm.querySelector('input[name="fullName"]').focus();
});

backToCartBtn.addEventListener('click', () => {
  checkoutForm.hidden = true;
  cartBody.hidden = false;
  cartFooter.hidden = false;
});

function showVietQrPanel(orderCode, amount) {
  const qrBox = document.getElementById('vietQrBox');
  const qrImg = document.getElementById('vietQrImg');
  const qrInfo = document.getElementById('vietQrInfo');
  if (!qrBox || !qrImg || !qrInfo) return;

  const url = B.buildVietQrUrl(dbRawSettings, amount, orderCode);
  qrBox.hidden = false;
  if (url) {
    qrImg.src = url;
    qrImg.hidden = false;
    qrInfo.innerHTML = `
      <div><strong>Ngân hàng:</strong> ${escapeHTML(dbRawSettings.vietqr_bank_name || dbRawSettings.vietqr_bank_id)}</div>
      <div class="copy-row"><span><strong>Số tài khoản:</strong> <code id="qrAccVal">${escapeHTML(dbRawSettings.vietqr_account_no)}</code></span> <button type="button" class="btn-outline btn-xs" data-copy-text="${escapeHTML(dbRawSettings.vietqr_account_no)}">Copy</button></div>
      <div><strong>Chủ tài khoản:</strong> ${escapeHTML(dbRawSettings.vietqr_account_name || 'Chưa cập nhật')}</div>
      <div><strong>Số tiền:</strong> ${formatVND(amount)}</div>
      <div class="copy-row"><span><strong>Nội dung CK:</strong> <code>${escapeHTML(orderCode)}</code></span> <button type="button" class="btn-outline btn-xs" data-copy-text="${escapeHTML(orderCode)}">Copy</button></div>
    `;
  } else {
    qrImg.hidden = true;
    qrInfo.innerHTML = `
      <div class="copy-row"><span><strong>Nội dung CK:</strong> <code>${escapeHTML(orderCode)}</code></span> <button type="button" class="btn-outline btn-xs" data-copy-text="${escapeHTML(orderCode)}">Copy</button></div>
      <div><strong>Số tiền:</strong> ${formatVND(amount)}</div>
      <div style="color:#c81e3a;">Cửa hàng chưa điền thông tin tài khoản VietQR trong <em>Admin → Cài đặt</em>. Vui lòng liên hệ shop để hoàn tất chuyển khoản.</div>
    `;
  }
  qrInfo.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard?.writeText(btn.dataset.copyText).then(
        () => showToast(`Đã copy: ${btn.dataset.copyText}`),
        () => showToast('Không thể copy tự động, hãy chọn và copy thủ công.')
      );
    });
  });
}

checkoutForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  await loadVNLocations();
  if (!validateCheckoutStep1()) {
    goCheckoutStep(1);
    return;
  }

  const errEl = document.getElementById('ckSubmitError');
  const submitBtn = document.getElementById('ckSubmitOrderBtn');
  const setErr = (msg) => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.hidden = !msg;
    }
    if (msg) showToast(msg);
  };
  setErr('');

  if (!B?.isConfigured()) {
    setErr('Chưa kết nối Supabase backend nên chưa thể tạo đơn hàng thật. Vui lòng cấu hình SUPABASE_URL & SUPABASE_ANON_KEY.');
    return;
  }
  if (!state.user) {
    setErr('Vui lòng đăng nhập tài khoản Google trước khi đặt hàng.');
    openOverlay('accountDrawer');
    return;
  }

  const entries = getCartEntries();
  if (entries.length === 0) {
    setErr('Giỏ hàng đang trống.');
    return;
  }

  const data = new FormData(checkoutForm);
  const fullName = String(data.get('fullName') || '').trim();
  const phone = String(data.get('phone') || '').trim();
  const { province, ward } = checkoutLocation.getValue();
  const detail = String(checkoutDetailInput.value || '').trim();
  const address = composeFullAddress({ detail, ward, province });
  const shippingMethod = data.get('shippingMethod') === 'express' ? 'express' : 'standard';
  const paymentMethod = data.get('paymentMethod') === 'vietqr' ? 'vietqr' : 'cod';
  const couponCode = String(data.get('couponCode') || '').trim().toUpperCase();
  const note = String(data.get('orderNote') || '').trim();

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xử lý...';
  }

  try {
    if (saveAddressOnCheckout.checked) {
      await B.saveAddress({ label: 'Nhà riêng', fullName, phone, province, ward, detail, isDefault: dbAddresses.length === 0 }).catch(() => {});
    }

    const result = await B.createOrder({
      items: entries.map((it) => {
        const variant = it.color && Array.isArray(it.product.variants)
          ? it.product.variants.find((v) => v.name === it.color)
          : null;
        return {
          productId: it.product.id,
          variantId: variant?.id || null,
          quantity: it.qty,
        };
      }),
      recipientName: fullName,
      recipientPhone: phone,
      shippingAddress: address,
      shippingMethod,
      paymentMethod,
      couponCode,
      note,
      idempotencyKey: currentIdempotencyKey,
    });

    state.cart = {};
    appliedCoupon = null;
    S.saveJSON(STORAGE_CART, state.cart);
    await loadSupabaseState();

    checkoutForm.reset();
    checkoutLocation.reset();
    checkoutForm.hidden = true;
    cartFooter.hidden = true;
    cartBody.hidden = true;

    const qrBox = document.getElementById('vietQrBox');
    if (qrBox) qrBox.hidden = true;
    document.getElementById('orderSuccessHeading').textContent =
      paymentMethod === 'vietqr' ? 'Đơn hàng đang chờ thanh toán' : 'Đã tạo đơn hàng COD';
    orderSuccessCode.textContent = `Mã đơn: #${result.order_code}`;
    orderSuccessText.textContent = `Cảm ơn ${fullName}! Tổng tiền được server xác nhận là ${formatVND(result.total_amount)}.`;
    if (paymentMethod === 'vietqr') {
      showVietQrPanel(result.order_code, result.total_amount);
    }
    orderSuccess.hidden = false;
  } catch (err) {
    setErr(B.friendlyError(err));
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Xác nhận đặt hàng';
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  sortMenu.hidden = true;
  sortTrigger.setAttribute('aria-expanded', 'false');
  const cartOverlay = document.getElementById('cartDrawer');
  if (cartOverlay && !cartOverlay.hidden) {
    nudgeLockedCart();
    return;
  }
  ['productModal', 'searchModal', 'ordersDrawer', 'accountDrawer', 'infoModal', 'mobileMenu'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && !el.hidden) closeOverlay(id);
  });
});

// Sync live edits from admin.html / product.html in another tab
window.addEventListener('storage', () => {
  state.cart = loadJSON(STORAGE_CART, {});
  state.wishlist = loadJSON(STORAGE_WISH, []);
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null));
    state.shopSettings = { ...DEFAULT_SETTINGS, ...loadJSON(STORAGE_SETTINGS, {}) };
    state.orders = loadJSON(STORAGE_ORDERS, []);
    state.user = loadJSON(STORAGE_USER, null);
  }
  applyShopSettingsUI();
  renderProducts();
  updateCartUI();
  updateOrdersBadges();
  renderAccount();
  renderAddresses();
  renderCheckoutAddresses();
});

async function loadSupabaseState() {
  const notice = document.getElementById('backendNotice');
  if (!B?.isConfigured()) {
    if (notice) notice.hidden = false;
    return;
  }
  if (notice) notice.hidden = true;

  try {
    const [settings, prodRes, userCtx] = await Promise.all([
      B.fetchStoreSettings().catch(() => null),
      B.fetchProducts({ sort: 'newest' }),
      B.getCurrentUserContext().catch(() => null),
    ]);

    if (settings) {
      dbRawSettings = settings;
      state.shopSettings = {
        announcement: settings.announcement || DEFAULT_SETTINGS.announcement,
        shippingFee: Number(settings.shipping_fee) || 25000,
        expressShippingFee: Number(settings.express_shipping_fee) || 40000,
        freeShipThreshold: Number(settings.free_ship_threshold) || 250000,
      };
    }

    if (Array.isArray(prodRes?.items) && prodRes.items.length > 0) {
      state.products = prodRes.items;
    }

    state.user = userCtx;
    if (userCtx) {
      // Merge server cart_items once per session login
      if (serverCartMergedForUserId !== userCtx.id) {
        serverCartMergedForUserId = userCtx.id;
        const serverRows = await B.fetchServerCart().catch(() => []);
        if (serverRows.length > 0) {
          serverRows.forEach((row) => {
            const color = row.product_variants?.variant_value || '';
            const k = S.makeCartKey(row.product_id, color);
            const cur = Number(state.cart[k]) || 0;
            state.cart[k] = Math.max(cur, Number(row.quantity) || 0);
          });
          S.saveJSON(STORAGE_CART, state.cart);
        }
        if (Object.keys(state.cart || {}).length > 0) {
          scheduleCartSyncToServer();
        }
      }

      const [addrs, orders] = await Promise.all([
        B.fetchAddresses().catch(() => []),
        B.fetchMyOrders().catch(() => []),
      ]);
      dbAddresses = addrs.map((a) => ({
        id: a.id,
        label: a.label || 'Nhà riêng',
        fullName: a.recipient_name,
        phone: a.phone,
        province: a.province,
        ward: a.ward,
        detail: a.detail,
        address: composeFullAddress({ detail: a.detail, ward: a.ward, province: a.province }),
        isDefault: Boolean(a.is_default),
      }));
      dbOrders = orders.map((o) => ({
        id: o.order_code,
        dbId: o.id,
        createdAt: o.created_at,
        updatedAt: o.updated_at,
        customer: { fullName: o.recipient_name, phone: o.recipient_phone, address: o.shipping_address },
        items: (o.order_items || []).map((it) => ({
          id: it.product_id,
          name: it.product_name_snapshot,
          color: it.variant_snapshot || '',
          image: it.image_snapshot || 'assets/illustrations/gallery/spec-acrylic.svg',
          bg: '#FFF8E7',
          price: Number(it.unit_price),
          qty: Number(it.quantity),
        })),
        subtotal: Number(o.subtotal),
        shipping: Number(o.shipping_fee),
        total: Number(o.total_amount),
        paymentMethod: o.payment_method,
        paymentStatus: o.payment_status,
        status: o.order_status,
        history: (o.order_status_history || []).map((h) => ({
          status: h.new_status,
          label: ORDER_STATUS_META[h.new_status]?.label || h.new_status,
          note: h.note || '',
          at: h.created_at,
        })),
      }));
      state.orders = dbOrders;
      if (state.user) {
        const key = getAccountKey();
        if (key) state.addressesByUser[key] = dbAddresses;
      }
    } else {
      dbAddresses = [];
      dbOrders = [];
      state.orders = [];
    }
  } catch (err) {
    showToast(B.friendlyError(err));
  }

  applyShopSettingsUI();
  renderProducts();
  updateCartUI();
  updateOrdersBadges();
  renderAccount();
  renderAddresses();
  renderCheckoutAddresses();
}

// Handle deep-link query params (?open=cart|checkout|orders|account|search)
(function handleQueryParams() {
  const qp = new URLSearchParams(window.location.search);
  const cat = qp.get('cat');
  const tag = qp.get('tag');
  const series = qp.get('series');
  const badge = qp.get('badge');
  const sort = qp.get('sort');
  const open = qp.get('open');
  if (tag || series || badge) {
    const next = new URLSearchParams();
    if (cat) next.set('cat', cat);
    if (tag) next.set('tag', tag);
    if (series) next.set('series', series);
    if (badge) next.set('badge', badge);
    if (sort) next.set('sort', sort);
    window.location.replace(`category.html?${next.toString()}`);
    return;
  }
  if (cat && !open) {
    window.location.replace(`category.html?cat=${encodeURIComponent(cat)}`);
    return;
  }

  applyShopSettingsUI();
  renderProducts();
  updateCartUI();
  updateOrdersBadges();
  renderAccount();
  renderAddresses();
  loadVNLocations();
  loadSupabaseState();

  if (B?.isConfigured()) {
    B.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        openOverlay('accountDrawer');
        const rp = document.getElementById('resetPasswordForm');
        if (rp) rp.hidden = false;
        accountSignedOutView.hidden = true;
        return;
      }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
        loadSupabaseState();
      }
    });
  }

  if (open === 'cart') {
    openOverlay('cartDrawer');
  } else if (open === 'checkout') {
    openOverlay('cartDrawer');
    if (getCartEntries().length > 0) {
      checkoutBtn.click();
    }
  } else if (open === 'orders') {
    state.ordersTab = 'placed';
    openOverlay('ordersDrawer');
  } else if (open === 'account' || open === 'reset-password') {
    openOverlay('accountDrawer');
  } else if (open === 'search') {
    openOverlay('searchModal');
  }

  if (open || cat || tag || series || badge || sort) {
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, '', cleanUrl);
  }
})();
