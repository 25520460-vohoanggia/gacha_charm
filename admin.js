// Gacha Charm — Private Shop Owner Admin Portal (admin.html)
const S = window.GCShared;
const GOOGLE_CONFIG = S.GOOGLE_CONFIG;
const DEFAULT_PRODUCTS = S.DEFAULT_PRODUCTS;
const DEFAULT_SETTINGS = S.DEFAULT_SETTINGS;
const PRIMARY_OWNER_EMAIL = S.PRIMARY_OWNER_EMAIL;
const STORAGE_CART = S.STORAGE_CART;
const STORAGE_ORDERS = S.STORAGE_ORDERS;
const STORAGE_USER = S.STORAGE_USER;
const STORAGE_PRODUCTS = S.STORAGE_PRODUCTS;
const STORAGE_SETTINGS = S.STORAGE_SETTINGS;
const ORDER_STATUS_META = S.ORDER_STATUS_META;
const loadJSON = S.loadJSON;
const saveJSON = S.saveJSON;
const escapeHTML = S.escapeHTML;
const formatVND = S.formatVND;
const formatDateTime = S.formatDateTime;
const normalizeEmail = S.normalizeEmail;
const isVerifiedGoogleUser = (user = state.user) => S.isVerifiedGoogleUser(user);
const isPrimaryOwner = (user = state.user) => S.isPrimaryOwner(user);
const getSecondaryOwnerEmails = () => S.getSecondaryOwnerEmails(state.shopSettings);
const isAllowedOwner = () => S.isShopManager(state.user, state.shopSettings);

const state = {
  user: loadJSON(STORAGE_USER, null),
  products: S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null)),
  orders: loadJSON(STORAGE_ORDERS, []),
  shopSettings: { ...DEFAULT_SETTINGS, ...loadJSON(STORAGE_SETTINGS, {}) },
  activeTab: 'overview',
  orderFilter: 'all',
  pendingDeleteId: null,
  pendingResetConfirm: false,
  editorGallery: [],
  editorColors: [],
};

const toastRegion = document.getElementById('toastRegion');
function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

// DOM refs
const adminTopbar = document.getElementById('adminTopbar');
const adminRolePill = document.getElementById('adminRolePill');
const adminUserPill = document.getElementById('adminUserPill');
const adminLoginGate = document.getElementById('adminLoginGate');
const adminDeniedGate = document.getElementById('adminDeniedGate');
const adminDeniedMsg = document.getElementById('adminDeniedMsg');
const adminWorkspace = document.getElementById('adminWorkspace');
const adminOutOfStockBanner = document.getElementById('adminOutOfStockBanner');
const adminOutOfStockText = document.getElementById('adminOutOfStockText');
const adminProdCount = document.getElementById('adminProdCount');
const adminOrderCount = document.getElementById('adminOrderCount');
const adminKpiGrid = document.getElementById('adminKpiGrid');
const adminStatusChips = document.getElementById('adminStatusChips');
const adminRecentOrders = document.getElementById('adminRecentOrders');
const adminProductForm = document.getElementById('adminProductForm');
const adminProductFormTitle = document.getElementById('adminProductFormTitle');
const adminProdId = document.getElementById('adminProdId');
const adminProdName = document.getElementById('adminProdName');
const adminProdSeries = document.getElementById('adminProdSeries');
const adminProdCategory = document.getElementById('adminProdCategory');
const adminProdPrice = document.getElementById('adminProdPrice');
const adminProdStock = document.getElementById('adminProdStock');
const adminProdBadge = document.getElementById('adminProdBadge');
const adminProdBg = document.getElementById('adminProdBg');
const adminProdImage = document.getElementById('adminProdImage');
const adminProdVideo = document.getElementById('adminProdVideo');
const adminVideoHint = document.getElementById('adminVideoHint');
const adminGalleryCount = document.getElementById('adminGalleryCount');
const adminGalleryList = document.getElementById('adminGalleryList');
const adminColorsList = document.getElementById('adminColorsList');
const adminTagsGrid = document.getElementById('adminTagsGrid');
const adminProdDesc = document.getElementById('adminProdDesc');
const adminProdVisible = document.getElementById('adminProdVisible');
const adminImgPreview = document.getElementById('adminImgPreview');
const adminImgPreviewEl = document.getElementById('adminImgPreviewEl');
const adminProdFile = document.getElementById('adminProdFile');
const adminProductList = document.getElementById('adminProductList');
const adminOrderList = document.getElementById('adminOrderList');
const adminSettingsForm = document.getElementById('adminSettingsForm');
const adminResetDataBtn = document.getElementById('adminResetDataBtn');

// Google OAuth 2.0 Token Client
let googleTokenClient = null;
let gisRetry = null;

function initGoogle() {
  if (!window.google?.accounts?.oauth2) {
    clearTimeout(gisRetry);
    gisRetry = setTimeout(initGoogle, 400);
    return;
  }
  if (googleTokenClient) return;
  try {
    googleTokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CONFIG.clientId,
      scope: 'openid email profile',
      callback: async (tokenResponse) => {
        if (tokenResponse?.error || !tokenResponse?.access_token) {
          showToast('Đăng nhập Google chưa hoàn tất.');
          return;
        }
        try {
          const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
          });
          if (!res.ok) throw new Error('userinfo_failed');
          const info = await res.json();
          if (!info?.email) throw new Error('no_email');
          if (info.email_verified === false) {
            showToast('Email Google này chưa được xác minh.');
            return;
          }
          state.user = {
            name: info.name || info.email.split('@')[0],
            email: info.email,
            picture: info.picture || '',
            provider: 'google',
            emailVerified: info.email_verified === true,
          };
          saveJSON(STORAGE_USER, state.user);
          renderPage();
          showToast(`Đã đăng nhập: ${state.user.email}`);
        } catch {
          showToast('Không thể đọc thông tin tài khoản Google.');
        }
      },
    });
  } catch {
    googleTokenClient = null;
  }
}

function triggerGoogleSignIn() {
  initGoogle();
  if (googleTokenClient) {
    googleTokenClient.requestAccessToken({ prompt: 'select_account' });
  } else {
    showToast('Đang tải Google Sign-In, vui lòng đợi giây lát rồi bấm lại.');
  }
}

function signOut() {
  if (window.google?.accounts?.id && GOOGLE_CONFIG.clientId) {
    window.google.accounts.id.disableAutoSelect();
  }
  state.user = null;
  saveJSON(STORAGE_USER, null);
  renderPage();
  showToast('Đã đăng xuất tài khoản');
}

function persistProducts() {
  return saveJSON(STORAGE_PRODUCTS, state.products);
}

function persistOrders() {
  saveJSON(STORAGE_ORDERS, state.orders);
}

function persistSettings() {
  saveJSON(STORAGE_SETTINGS, state.shopSettings);
}

function renderOverview() {
  const delivered = state.orders.filter((o) => o.status === 'delivered');
  const active = state.orders.filter((o) => o.status !== 'delivered');
  const revenue = delivered.reduce((sum, o) => sum + (o.total || 0), 0);
  const placedCount = state.orders.filter((o) => o.status === 'placed').length;
  const shippingCount = state.orders.filter((o) => o.status === 'shipping').length;
  const returningCount = state.orders.filter((o) => o.status === 'returning').length;
  const visibleCount = state.products.filter((p) => p.visible !== false).length;
  const outCount = state.products.filter((p) => S.isOutOfStock(p)).length;

  adminKpiGrid.innerHTML = `
    <div class="kpi-card kpi-lime"><span class="kpi-label">Doanh thu đã giao</span><strong class="kpi-value">${formatVND(revenue)}</strong></div>
    <div class="kpi-card kpi-lavender"><span class="kpi-label">Đơn đang xử lý</span><strong class="kpi-value">${active.length}</strong></div>
    <div class="kpi-card kpi-mint"><span class="kpi-label">Đơn đã giao</span><strong class="kpi-value">${delivered.length}</strong></div>
    <div class="kpi-card kpi-peach"><span class="kpi-label">Sản phẩm đang bán</span><strong class="kpi-value">${visibleCount}/${state.products.length}</strong></div>
  `;

  adminStatusChips.innerHTML = `
    <span class="order-status status-placed">Đã đặt hàng: ${placedCount}</span>
    <span class="order-status status-shipping">Đang vận chuyển: ${shippingCount}</span>
    <span class="order-status status-returning">Đang trả lại kho: ${returningCount}</span>
    <span class="order-status status-delivered">Đã giao: ${delivered.length}</span>
    ${outCount > 0 ? `<span class="order-status status-returning">Hết hàng: ${outCount}</span>` : ''}
  `;

  const recent = state.orders.slice(0, 5);
  if (recent.length === 0) {
    adminRecentOrders.innerHTML = '<div class="address-empty">Chưa có đơn hàng nào từ khách.</div>';
    return;
  }

  adminRecentOrders.innerHTML = recent
    .map((o) => {
      const meta = ORDER_STATUS_META[o.status] || ORDER_STATUS_META.placed;
      return `
        <div class="admin-prod-row">
          <div class="admin-prod-info">
            <strong>#${escapeHTML(o.id)} — ${escapeHTML(o.customer.fullName)}</strong>
            <span class="admin-prod-meta">${formatDateTime(o.createdAt)} · ${o.items.reduce((s, i) => s + i.qty, 0)} sản phẩm · ${formatVND(o.total)}</span>
          </div>
          <span class="order-status ${meta.className}">${meta.label}</span>
        </div>
      `;
    })
    .join('');
}

function renderProducts() {
  if (state.products.length === 0) {
    adminProductList.innerHTML = '<div class="address-empty">Chưa có sản phẩm nào.</div>';
    return;
  }
  adminProductList.innerHTML = state.products
    .map((p) => {
      const hidden = p.visible === false;
      const stock = S.getProductStock(p);
      const out = stock === 0;
      const confirmDel = state.pendingDeleteId === p.id;
      const cat = p.category === 'hero' ? 'Siêu nhân' : 'Game Gacha';
      const imgCount = S.getProductGallery(p).length;
      const hasVideo = Boolean(S.parseVideoEmbed(p.videoUrl));
      const colorCount = S.getProductColors(p).length;
      const stockTag = out
        ? '<span class="stock-pill is-out">Hết hàng (0)</span>'
        : `<span class="stock-pill ${stock <= 3 ? 'is-low' : 'is-ok'}">Tồn kho: ${stock}</span>`;
      const mediaMeta = `${imgCount} ảnh${hasVideo ? ' · Video' : ''}${colorCount >= 2 ? ` · ${colorCount} màu` : ''}`;
      return `
        <article class="admin-prod-row ${hidden ? 'is-hidden' : ''} ${out ? 'is-out-of-stock' : ''}">
          <div class="admin-prod-thumb" style="background:${escapeHTML(p.bg)}">
            <img src="${escapeHTML(p.image)}" width="68" height="56" alt="${escapeHTML(p.name)}">
          </div>
          <div class="admin-prod-info">
            <strong>${escapeHTML(p.name)} ${stockTag} ${hidden ? '<span class="addr-label-tag">Đang ẩn</span>' : ''}</strong>
            <span class="admin-prod-meta">${escapeHTML(p.series)} · ${cat} · ${formatVND(p.price)} · ${mediaMeta}${p.badge ? ` · ${escapeHTML(p.badge)}` : ''}</span>
          </div>
          <div class="admin-prod-actions">
            <a class="btn-outline btn-sm" href="product.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Xem ↗</a>
            <button type="button" class="btn-outline btn-sm" data-edit="${escapeHTML(p.id)}">Sửa</button>
            <button type="button" class="btn-outline btn-sm" data-toggle="${escapeHTML(p.id)}">${hidden ? 'Hiện bán' : 'Ẩn'}</button>
            <button type="button" class="btn-danger-sm ${confirmDel ? 'is-confirm' : ''}" data-del="${escapeHTML(p.id)}">${confirmDel ? 'Chắc chắn xóa?' : 'Xóa'}</button>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderOrders() {
  document.querySelectorAll('[data-admin-order-filter]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.adminOrderFilter === state.orderFilter);
  });

  const list = state.orderFilter === 'all'
    ? state.orders
    : state.orders.filter((o) => o.status === state.orderFilter);

  if (list.length === 0) {
    adminOrderList.innerHTML = '<div class="address-empty">Không có đơn hàng nào ở trạng thái này.</div>';
    return;
  }

  adminOrderList.innerHTML = list
    .map((order) => {
      const meta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.placed;
      let actions = '';
      if (order.status === 'placed') {
        actions = `
          <button type="button" class="order-action-btn order-action-primary" data-order-act="shipping" data-order-id="${escapeHTML(order.id)}">Bàn giao vận chuyển</button>
          <button type="button" class="order-action-btn order-action-danger" data-order-act="returning" data-order-id="${escapeHTML(order.id)}">Trả lại kho</button>
        `;
      } else if (order.status === 'shipping') {
        actions = `
          <button type="button" class="order-action-btn order-action-primary" data-order-act="delivered" data-order-id="${escapeHTML(order.id)}">Đã giao thành công</button>
          <button type="button" class="order-action-btn order-action-danger" data-order-act="returning" data-order-id="${escapeHTML(order.id)}">Bị trả hàng</button>
        `;
      } else if (order.status === 'returning') {
        actions = `
          <button type="button" class="order-action-btn order-action-secondary" data-order-act="shipping" data-order-id="${escapeHTML(order.id)}">Giao lại đơn hàng</button>
        `;
      }
      const itemsText = order.items
        .map((it) => `${escapeHTML(it.name)}${it.color ? ` (${escapeHTML(it.color)})` : ''} × ${it.qty}`)
        .join(', ');
      return `
        <article class="order-card">
          <div class="order-card-head">
            <div>
              <p class="order-code">#${escapeHTML(order.id)} — ${escapeHTML(order.customer.fullName)}</p>
              <p class="order-date">${formatDateTime(order.createdAt)} · ${escapeHTML(order.customer.phone)}</p>
            </div>
            <span class="order-status ${meta.className}">${meta.label}</span>
          </div>
          <div class="order-recipient">
            ${escapeHTML(order.customer.address)}<br>
            <strong>Sản phẩm:</strong> ${itemsText}
          </div>
          <div class="order-total-line">
            <span>Tổng thu (gồm ship ${formatVND(order.shipping || 0)})</span>
            <strong>${formatVND(order.total)}</strong>
          </div>
          ${actions ? `<div class="order-actions">${actions}</div>` : ''}
        </article>
      `;
    })
    .join('');
}

function renderSettings() {
  document.getElementById('settingAnnouncement').value = state.shopSettings.announcement || DEFAULT_SETTINGS.announcement;
  document.getElementById('settingShippingFee').value = state.shopSettings.shippingFee ?? DEFAULT_SETTINGS.shippingFee;
  document.getElementById('settingFreeShip').value = state.shopSettings.freeShipThreshold ?? DEFAULT_SETTINGS.freeShipThreshold;
  const primaryDisplay = document.getElementById('primaryOwnerDisplay');
  if (primaryDisplay) primaryDisplay.textContent = PRIMARY_OWNER_EMAIL;
  document.getElementById('settingOwnerEmails').value = getSecondaryOwnerEmails().join(', ');
  adminResetDataBtn.textContent = state.pendingResetConfirm ? 'Bấm lại để xác nhận khôi phục' : 'Khôi phục dữ liệu mẫu';
}

function renderOutOfStockBanner() {
  const outProducts = state.products.filter((p) => S.isOutOfStock(p));
  if (outProducts.length === 0) {
    adminOutOfStockBanner.hidden = true;
    return;
  }
  const names = outProducts.map((p) => p.name).join(', ');
  adminOutOfStockText.textContent = `CẢNH BÁO HẾT HÀNG (${outProducts.length}): ${names} đã hết hàng (số lượng = 0). Vui lòng nhập thêm số lượng để mở bán lại!`;
  adminOutOfStockBanner.hidden = false;
}

function renderGalleryEditor() {
  const totalCount = 1 + state.editorGallery.length;
  adminGalleryCount.textContent = String(totalCount);
  const addBtn = document.getElementById('adminAddGalleryBtn');
  if (addBtn) addBtn.disabled = totalCount >= S.MAX_GALLERY_IMAGES;

  if (state.editorGallery.length === 0) {
    adminGalleryList.innerHTML = '<p class="admin-sub-note">Chưa có ảnh phụ. Bấm <strong>+ Thêm ảnh</strong> để gắn thêm 2–4 tấm hình xem trước.</p>';
    return;
  }

  adminGalleryList.innerHTML = state.editorGallery
    .map((url, idx) => `
      <div class="admin-gallery-row" data-gal-idx="${idx}">
        <div class="admin-mini-thumb">
          <img src="${escapeHTML(url || 'assets/illustrations/gallery/spec-acrylic.svg')}" alt="Ảnh phụ ${idx + 2}">
        </div>
        <input type="text" class="admin-gal-input" data-gal-input="${idx}" value="${escapeHTML(url)}" placeholder="assets/illustrations/... hoặc https://...">
        <label class="chip upload-chip" title="Tải ảnh phụ từ máy">
          <span>Tải</span>
          <input type="file" data-gal-file="${idx}" accept="image/*" hidden>
        </label>
        <button type="button" class="btn-outline btn-sm" data-gal-cover="${idx}" title="Đặt làm ảnh chính">Bìa</button>
        <button type="button" class="btn-outline btn-sm" data-gal-move="up" data-gal-idx="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Đưa ảnh lên">↑</button>
        <button type="button" class="btn-outline btn-sm" data-gal-move="down" data-gal-idx="${idx}" ${idx === state.editorGallery.length - 1 ? 'disabled' : ''} aria-label="Đưa ảnh xuống">↓</button>
        <button type="button" class="btn-danger-sm" data-gal-remove="${idx}" aria-label="Xóa ảnh phụ">Xóa</button>
      </div>
    `)
    .join('');
}

function renderColorsEditor() {
  if (state.editorColors.length === 0) {
    adminColorsList.innerHTML = '<p class="admin-sub-note">Chưa cấu hình màu sắc (ô chọn màu đang ẩn trên trang sản phẩm).</p>';
    return;
  }
  const slideTotal = 1 + state.editorGallery.length;
  adminColorsList.innerHTML = state.editorColors
    .map((c, idx) => {
      const options = [`<option value="">Không đổi ảnh</option>`];
      for (let i = 0; i < slideTotal; i += 1) {
        options.push(`<option value="${i}" ${c.imageIndex === i ? 'selected' : ''}>Nhảy tới ảnh ${i + 1}</option>`);
      }
      return `
        <div class="admin-color-row" data-color-idx="${idx}">
          <input type="color" data-color-hex="${idx}" value="${escapeHTML(c.hex || '#CBD5E1')}" aria-label="Chọn mã màu">
          <input type="text" data-color-name="${idx}" value="${escapeHTML(c.name || '')}" placeholder="Tên màu (vd: Bạc, Vàng...)">
          <select class="admin-select admin-color-slide" data-color-slide="${idx}" aria-label="Liên kết ảnh">
            ${options.join('')}
          </select>
          <button type="button" class="btn-danger-sm" data-color-remove="${idx}">Xóa</button>
        </div>
      `;
    })
    .join('');
}

function renderTagsEditor(selectedTags = []) {
  if (!adminTagsGrid) return;
  const active = new Set(selectedTags);
  adminTagsGrid.innerHTML = S.PRODUCT_TAG_OPTIONS.map(
    (opt) => `
      <label class="admin-tag-check">
        <input type="checkbox" name="tags" value="${escapeHTML(opt.key)}" ${active.has(opt.key) ? 'checked' : ''}>
        <span>${escapeHTML(opt.label)}</span>
      </label>
    `
  ).join('');
}

function updateVideoHint() {
  const val = adminProdVideo.value.trim();
  const errEl = adminProductForm.querySelector('[data-prod-error="videoUrl"]');
  if (!val) {
    adminVideoHint.textContent = 'Mẹo: video 15–30s nên nén MP4 (H.264, 720p, ~2–5MB) hoặc đăng YouTube Unlisted/Shorts rồi dán link.';
    if (errEl) errEl.textContent = '';
    return;
  }
  const parsed = S.parseVideoEmbed(val);
  if (parsed) {
    adminVideoHint.textContent = `Đã nhận diện hợp lệ: ${parsed.label}.`;
    if (errEl) errEl.textContent = '';
  } else {
    adminVideoHint.textContent = 'Chưa nhận diện được link video.';
    if (errEl) errEl.textContent = 'Chỉ hỗ trợ link YouTube / Shorts hoặc file .mp4 / .webm.';
  }
}

function renderPage() {
  // Always sync latest data from localStorage
  state.user = loadJSON(STORAGE_USER, null);
  state.orders = loadJSON(STORAGE_ORDERS, []);
  state.products = S.sanitizeProducts(loadJSON(STORAGE_PRODUCTS, null));
  state.shopSettings = { ...DEFAULT_SETTINGS, ...loadJSON(STORAGE_SETTINGS, {}) };

  if (!state.user) {
    adminTopbar.hidden = true;
    adminLoginGate.hidden = false;
    adminDeniedGate.hidden = true;
    adminWorkspace.hidden = true;
    initGoogle();
    return;
  }

  if (!isAllowedOwner()) {
    adminTopbar.hidden = true;
    adminLoginGate.hidden = true;
    adminDeniedGate.hidden = false;
    adminWorkspace.hidden = true;
    if (!isVerifiedGoogleUser(state.user)) {
      adminDeniedMsg.textContent = `Phiên đăng nhập hiện tại (${state.user.email || 'chưa xác thực'}) chưa được xác thực qua Google OAuth. Vui lòng đăng nhập lại bằng Google (${PRIMARY_OWNER_EMAIL}).`;
    } else {
      adminDeniedMsg.textContent = `Tài khoản ${state.user.email} không có quyền quản lý cửa hàng. Vui lòng đăng nhập bằng tài khoản quản lý chính (${PRIMARY_OWNER_EMAIL}) hoặc email quản lý phụ đã được cấp phép.`;
    }
    return;
  }

  adminTopbar.hidden = false;
  adminLoginGate.hidden = true;
  adminDeniedGate.hidden = true;
  adminWorkspace.hidden = false;
  adminUserPill.textContent = state.user.email;
  adminRolePill.hidden = false;
  adminRolePill.textContent = isPrimaryOwner(state.user) ? 'Quản lý chính' : 'Quản lý phụ';

  renderOutOfStockBanner();

  adminProdCount.textContent = state.products.length;
  adminOrderCount.textContent = state.orders.length;

  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const active = btn.dataset.adminTab === state.activeTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const panes = {
    overview: document.getElementById('adminPaneOverview'),
    products: document.getElementById('adminPaneProducts'),
    orders: document.getElementById('adminPaneOrders'),
    settings: document.getElementById('adminPaneSettings'),
  };
  Object.entries(panes).forEach(([k, el]) => {
    el.hidden = k !== state.activeTab;
  });

  if (state.activeTab === 'overview') renderOverview();
  if (state.activeTab === 'products') renderProducts();
  if (state.activeTab === 'orders') renderOrders();
  if (state.activeTab === 'settings') renderSettings();
}

function updatePreview() {
  adminImgPreviewEl.src = adminProdImage.value.trim() || 'assets/illustrations/furina.svg';
  adminImgPreview.style.background = adminProdBg.value || '#CAC4FA';
}

function openProductEditor(product = null) {
  adminProductForm.hidden = false;
  ['name', 'series', 'price', 'stock', 'image', 'videoUrl'].forEach((k) => {
    const el = adminProductForm.querySelector(`[data-prod-error="${k}"]`);
    if (el) el.textContent = '';
  });

  if (product) {
    adminProductFormTitle.textContent = `Sửa sản phẩm: ${product.name}`;
    adminProdId.value = product.id;
    adminProdName.value = product.name;
    adminProdSeries.value = product.series;
    adminProdCategory.value = product.category;
    adminProdPrice.value = product.price;
    adminProdStock.value = S.getProductStock(product);
    adminProdBadge.value = product.badge || '';
    adminProdBg.value = product.bg || '#CAC4FA';
    const fullGallery = S.getProductGallery(product);
    adminProdImage.value = product.image || fullGallery[0] || '';
    state.editorGallery = fullGallery.filter((u) => u !== adminProdImage.value.trim()).slice(0, S.MAX_GALLERY_IMAGES - 1);
    adminProdVideo.value = product.videoUrl || '';
    state.editorColors = S.getProductColors(product).map((c) => ({ ...c }));
    renderTagsEditor(S.getProductTags(product));
    adminProdDesc.value = product.description || '';
    adminProdVisible.checked = product.visible !== false;
  } else {
    adminProductFormTitle.textContent = 'Thêm sản phẩm mới';
    adminProdId.value = '';
    adminProductForm.reset();
    adminProdCategory.value = 'gacha';
    adminProdPrice.value = 25000;
    adminProdStock.value = S.DEFAULT_SAMPLE_STOCK;
    adminProdBg.value = '#CAC4FA';
    adminProdImage.value = 'assets/illustrations/furina.svg';
    state.editorGallery = [...S.SAMPLE_GALLERY_EXTRAS];
    adminProdVideo.value = '';
    state.editorColors = [];
    renderTagsEditor(['moc-cap', 'moc-chia-khoa']);
    adminProdVisible.checked = true;
  }
  updatePreview();
  updateVideoHint();
  renderGalleryEditor();
  renderColorsEditor();
  adminProdName.focus();
}

// Listeners
document.getElementById('gateGoogleBtn').addEventListener('click', triggerGoogleSignIn);
document.getElementById('deniedSwitchAccountBtn').addEventListener('click', triggerGoogleSignIn);
document.getElementById('adminSignOutBtn').addEventListener('click', signOut);

document.getElementById('adminAlertGoProductsBtn').addEventListener('click', () => {
  state.activeTab = 'products';
  renderPage();
});

document.getElementById('adminGoOrdersBtn').addEventListener('click', () => {
  state.activeTab = 'orders';
  renderPage();
});

document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.dataset.adminTab;
    state.pendingDeleteId = null;
    state.pendingResetConfirm = false;
    renderPage();
  });
});

document.getElementById('adminNewProductBtn').addEventListener('click', () => openProductEditor(null));
document.getElementById('adminCancelProductBtn').addEventListener('click', () => {
  adminProductForm.hidden = true;
});

adminProdBg.addEventListener('input', updatePreview);
adminProdImage.addEventListener('input', updatePreview);
adminProdVideo.addEventListener('input', updateVideoHint);

document.getElementById('adminAddGalleryBtn').addEventListener('click', () => {
  if (1 + state.editorGallery.length >= S.MAX_GALLERY_IMAGES) {
    showToast(`Tối đa ${S.MAX_GALLERY_IMAGES} ảnh cho mỗi sản phẩm`);
    return;
  }
  state.editorGallery.push('');
  renderGalleryEditor();
  renderColorsEditor();
});

adminGalleryList.addEventListener('input', (e) => {
  const inp = e.target.closest('[data-gal-input]');
  if (!inp) return;
  const idx = Number(inp.dataset.galInput);
  state.editorGallery[idx] = inp.value;
  const row = inp.closest('.admin-gallery-row');
  const img = row?.querySelector('img');
  if (img && inp.value.trim()) img.src = inp.value.trim();
});

adminGalleryList.addEventListener('change', (e) => {
  const fileInput = e.target.closest('[data-gal-file]');
  if (!fileInput) return;
  const file = fileInput.files?.[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    showToast('Ảnh quá lớn (chọn ảnh dưới 1MB để không đầy localStorage)');
    return;
  }
  const idx = Number(fileInput.dataset.galFile);
  const reader = new FileReader();
  reader.onload = () => {
    state.editorGallery[idx] = String(reader.result || '');
    renderGalleryEditor();
    showToast('Đã tải ảnh phụ');
  };
  reader.readAsDataURL(file);
});

adminGalleryList.addEventListener('click', (e) => {
  const rem = e.target.closest('[data-gal-remove]');
  if (rem) {
    state.editorGallery.splice(Number(rem.dataset.galRemove), 1);
    renderGalleryEditor();
    renderColorsEditor();
    return;
  }
  const cov = e.target.closest('[data-gal-cover]');
  if (cov) {
    const idx = Number(cov.dataset.galCover);
    const chosen = (state.editorGallery[idx] || '').trim();
    if (!chosen) return;
    const oldCover = adminProdImage.value.trim();
    adminProdImage.value = chosen;
    state.editorGallery[idx] = oldCover;
    updatePreview();
    renderGalleryEditor();
    return;
  }
  const mov = e.target.closest('[data-gal-move]');
  if (mov) {
    const idx = Number(mov.dataset.galIdx);
    const swap = mov.dataset.galMove === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= state.editorGallery.length) return;
    const tmp = state.editorGallery[idx];
    state.editorGallery[idx] = state.editorGallery[swap];
    state.editorGallery[swap] = tmp;
    renderGalleryEditor();
  }
});

document.getElementById('adminAddColorBtn').addEventListener('click', () => {
  state.editorColors.push({ name: '', hex: '#CBD5E1', imageIndex: null });
  renderColorsEditor();
});

adminColorsList.addEventListener('input', (e) => {
  const nameInp = e.target.closest('[data-color-name]');
  if (nameInp) {
    state.editorColors[Number(nameInp.dataset.colorName)].name = nameInp.value;
    return;
  }
  const hexInp = e.target.closest('[data-color-hex]');
  if (hexInp) {
    state.editorColors[Number(hexInp.dataset.colorHex)].hex = hexInp.value;
  }
});

adminColorsList.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-color-slide]');
  if (!sel) return;
  const val = sel.value;
  state.editorColors[Number(sel.dataset.colorSlide)].imageIndex = val === '' ? null : Number(val);
});

adminColorsList.addEventListener('click', (e) => {
  const rem = e.target.closest('[data-color-remove]');
  if (!rem) return;
  state.editorColors.splice(Number(rem.dataset.colorRemove), 1);
  renderColorsEditor();
});

adminProductForm.addEventListener('click', (e) => {
  const sw = e.target.closest('[data-swatch]');
  if (sw) {
    adminProdBg.value = sw.dataset.swatch;
    updatePreview();
    return;
  }
  const preset = e.target.closest('[data-preset-img]');
  if (preset) {
    adminProdImage.value = preset.dataset.presetImg;
    adminProdBg.value = preset.dataset.presetBg;
    updatePreview();
    return;
  }
  const presetColor = e.target.closest('[data-preset-color-name]');
  if (presetColor) {
    const name = presetColor.dataset.presetColorName;
    const hex = presetColor.dataset.presetColorHex;
    if (!state.editorColors.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
      state.editorColors.push({ name, hex, imageIndex: null });
      renderColorsEditor();
    }
  }
});

adminProdFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (file.size > 1.5 * 1024 * 1024) {
    showToast('Ảnh quá lớn (chọn ảnh dưới 1.5MB)');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    adminProdImage.value = String(reader.result || '');
    updatePreview();
    showToast('Đã tải ảnh sản phẩm');
  };
  reader.readAsDataURL(file);
});

adminProductForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = adminProdId.value.trim();
  const name = adminProdName.value.trim();
  const series = adminProdSeries.value.trim();
  const category = adminProdCategory.value;
  const price = Math.round(Number(adminProdPrice.value));
  const stockRaw = Number(adminProdStock.value);
  const stock = Number.isFinite(stockRaw) ? Math.floor(stockRaw) : NaN;
  const badge = adminProdBadge.value || null;
  const bg = adminProdBg.value || '#CAC4FA';
  const image = adminProdImage.value.trim();
  const videoUrl = adminProdVideo.value.trim();
  const description = adminProdDesc.value.trim();
  const visible = adminProdVisible.checked;

  const errors = {
    name: name.length < 2 ? 'Vui lòng nhập tên sản phẩm.' : '',
    series: series.length < 2 ? 'Vui lòng nhập series.' : '',
    price: !Number.isFinite(price) || price < 1000 ? 'Giá bán từ 1.000₫ trở lên.' : '',
    stock: !Number.isFinite(stock) || stock < 0 ? 'Số lượng tồn kho phải là số nguyên >= 0.' : '',
    image: !image ? 'Vui lòng chọn hoặc nhập ảnh.' : '',
    videoUrl: videoUrl && !S.parseVideoEmbed(videoUrl) ? 'Chỉ hỗ trợ link YouTube / Shorts hoặc file .mp4 / .webm.' : '',
  };

  Object.entries(errors).forEach(([k, msg]) => {
    const el = adminProductForm.querySelector(`[data-prod-error="${k}"]`);
    if (el) el.textContent = msg;
  });
  if (Object.values(errors).some(Boolean)) return;

  const gallery = [image, ...state.editorGallery.map((u) => String(u || '').trim()).filter(Boolean)]
    .filter((u, idx, arr) => S.isSafeMediaUrl(u) && arr.indexOf(u) === idx)
    .slice(0, S.MAX_GALLERY_IMAGES);
  const colors = state.editorColors
    .map((c) => ({
      name: String(c.name || '').trim(),
      hex: c.hex || '#CBD5E1',
      imageIndex: c.imageIndex !== null && Number.isInteger(Number(c.imageIndex)) ? Number(c.imageIndex) : null,
    }))
    .filter((c) => c.name);
  const tags = adminTagsGrid
    ? Array.from(adminTagsGrid.querySelectorAll('input[name="tags"]:checked')).map((el) => el.value)
    : [];

  if (id) {
    const target = state.products.find((p) => p.id === id);
    if (target) Object.assign(target, { name, series, category, price, stock, badge, bg, image, gallery, videoUrl, colors, tags, description, visible });
    showToast(`Đã cập nhật "${name}" (tồn kho: ${stock})`);
  } else {
    state.products.unshift({
      id: `prod_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name,
      series,
      category,
      price,
      stock,
      badge,
      bg,
      image,
      gallery,
      videoUrl,
      colors,
      tags,
      visible,
      featuredRank: 0,
      newestRank: 0,
      description: description || 'Móc khóa acrylic sưu tầm chính hãng Gacha Charm.',
      specs: ['Chất liệu: Acrylic trong suốt dày 3mm, in 2 mặt', 'Khoen tròn hợp kim không gỉ chắc chắn'],
    });
    showToast(`Đã thêm "${name}"`);
  }

  adminProductForm.hidden = true;
  if (!persistProducts()) {
    showToast('Bộ nhớ trình duyệt gần đầy — vui lòng dùng link ảnh thay vì tải ảnh nặng.');
  }
  renderPage();
});

adminProductList.addEventListener('click', (e) => {
  const editBtn = e.target.closest('[data-edit]');
  if (editBtn) {
    const prod = state.products.find((p) => p.id === editBtn.dataset.edit);
    if (prod) openProductEditor(prod);
    return;
  }
  const toggleBtn = e.target.closest('[data-toggle]');
  if (toggleBtn) {
    const prod = state.products.find((p) => p.id === toggleBtn.dataset.toggle);
    if (!prod) return;
    prod.visible = prod.visible === false;
    persistProducts();
    renderPage();
    showToast(prod.visible ? `Đã hiện bán "${prod.name}"` : `Đã ẩn "${prod.name}"`);
    return;
  }
  const delBtn = e.target.closest('[data-del]');
  if (delBtn) {
    const pid = delBtn.dataset.del;
    if (state.pendingDeleteId !== pid) {
      state.pendingDeleteId = pid;
      renderProducts();
      return;
    }
    const target = state.products.find((p) => p.id === pid);
    state.products = state.products.filter((p) => p.id !== pid);
    const cart = loadJSON(STORAGE_CART, {});
    Object.keys(cart).forEach((k) => {
      if (S.parseCartKey(k).productId === pid) delete cart[k];
    });
    saveJSON(STORAGE_CART, cart);
    state.pendingDeleteId = null;
    persistProducts();
    renderPage();
    showToast(`Đã xóa "${target?.name || 'sản phẩm'}"`);
  }
});

document.getElementById('adminOrderFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-admin-order-filter]');
  if (!btn) return;
  state.orderFilter = btn.dataset.adminOrderFilter;
  renderOrders();
});

adminOrderList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-order-act]');
  if (!btn) return;
  const order = state.orders.find((o) => o.id === btn.dataset.orderId);
  if (!order) return;
  const next = btn.dataset.orderAct;
  const notes = {
    shipping: order.status === 'returning' ? 'Kho đã đóng gói lại và bàn giao vận chuyển.' : 'Shop đã bàn giao cho đơn vị vận chuyển.',
    returning: 'Đơn hàng bị trả và đang được chuyển về kho.',
    delivered: 'Chủ shop xác nhận đã giao thành công.',
  };
  const now = new Date().toISOString();
  order.status = next;
  order.updatedAt = now;
  order.history = [{ status: next, label: ORDER_STATUS_META[next]?.label || next, note: notes[next] || '', at: now }, ...(order.history || [])];
  persistOrders();
  renderPage();
  showToast(`Đơn #${order.id}: ${ORDER_STATUS_META[next]?.label || next}`);
});

adminSettingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const announcement = document.getElementById('settingAnnouncement').value.trim() || DEFAULT_SETTINGS.announcement;
  const shippingFee = Math.max(0, Math.round(Number(document.getElementById('settingShippingFee').value) || 0));
  const freeShipThreshold = Math.max(0, Math.round(Number(document.getElementById('settingFreeShip').value) || 0));
  const ownerEmails = [...new Set(
    document.getElementById('settingOwnerEmails').value
      .split(',')
      .map(normalizeEmail)
      .filter((email) => email && email !== PRIMARY_OWNER_EMAIL)
  )];
  state.shopSettings = { announcement, shippingFee, freeShipThreshold, ownerEmails };
  persistSettings();
  renderPage();
  showToast('Đã lưu cài đặt cửa hàng');
});

adminResetDataBtn.addEventListener('click', () => {
  if (!state.pendingResetConfirm) {
    state.pendingResetConfirm = true;
    renderSettings();
    return;
  }
  state.pendingResetConfirm = false;
  state.products = structuredClone(DEFAULT_PRODUCTS);
  state.shopSettings = { ...DEFAULT_SETTINGS, ownerEmails: getSecondaryOwnerEmails() };
  persistProducts();
  persistSettings();
  renderPage();
  showToast('Đã khôi phục dữ liệu mẫu');
});

window.addEventListener('storage', renderPage);
renderPage();
