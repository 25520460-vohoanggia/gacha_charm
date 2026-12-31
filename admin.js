// Gacha Charm — Real 8-Tab Supabase Admin Dashboard (admin.js)
// SECURITY: Zero frontend email hardcoding. Every read/write is enforced by Supabase RLS & RPCs.
// UX: Uses custom Neo-Brutalism modals (no native alert/confirm/prompt).
const S = window.GCShared;
const B = window.GCBackend;

const state = {
  user: null,
  activeTab: 'overview',
  chartDays: 14,
  revenueSeries: [],
  categories: [],
  products: [],
  productSearch: '',
  editorVariants: [],
  orders: [],
  inventory: [],
  inventoryLogs: [],
  coupons: [],
  customers: [],
  settings: null,
  auditLogs: [],
  auditFilter: 'all',
};

const toastRegion = document.getElementById('toastRegion');
function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = isError ? 'toast toast-error' : 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), isError ? 3400 : 2500);
}

// ==================== Custom Neo-Brutalism Modal Dialog ====================
const dialogOverlay = document.getElementById('adminDialogOverlay');
const dialogTitle = document.getElementById('adminDialogTitle');
const dialogMsg = document.getElementById('adminDialogMsg');
const dialogInputWrap = document.getElementById('adminDialogInputWrap');
const dialogInputLabel = document.getElementById('adminDialogInputLabel');
const dialogInput = document.getElementById('adminDialogInput');
const dialogSelectWrap = document.getElementById('adminDialogSelectWrap');
const dialogSelectLabel = document.getElementById('adminDialogSelectLabel');
const dialogSelect = document.getElementById('adminDialogSelect');
const dialogConfirm = document.getElementById('adminDialogConfirm');
const dialogForm = document.getElementById('adminDialogForm');
let activeDialogResolve = null;

function openCustomDialog({ title, message, confirmLabel = 'Xác nhận', danger = false, inputLabel = '', inputPlaceholder = '', inputValue = '', selectLabel = '', selectOptions = null }) {
  return new Promise((resolve) => {
    activeDialogResolve = resolve;
    dialogTitle.textContent = title || 'Xác nhận';
    dialogMsg.textContent = message || '';
    dialogConfirm.textContent = confirmLabel;
    dialogConfirm.className = danger ? 'btn-danger-solid' : 'btn-lime';

    if (inputLabel) {
      dialogInputWrap.hidden = false;
      dialogInputLabel.textContent = inputLabel;
      dialogInput.placeholder = inputPlaceholder;
      dialogInput.value = inputValue;
    } else {
      dialogInputWrap.hidden = true;
      dialogInput.value = '';
    }

    if (Array.isArray(selectOptions) && selectOptions.length > 0) {
      dialogSelectWrap.hidden = false;
      dialogSelectLabel.textContent = selectLabel || 'Chọn';
      dialogSelect.innerHTML = selectOptions
        .map((opt) => `<option value="${S.escapeHTML(opt.value)}">${S.escapeHTML(opt.label)}</option>`)
        .join('');
    } else {
      dialogSelectWrap.hidden = true;
    }

    dialogOverlay.hidden = false;
    if (inputLabel) setTimeout(() => dialogInput.focus(), 40);
  });
}

function closeCustomDialog(result) {
  dialogOverlay.hidden = true;
  if (activeDialogResolve) {
    const fn = activeDialogResolve;
    activeDialogResolve = null;
    fn(result);
  }
}

document.getElementById('adminDialogClose').addEventListener('click', () => closeCustomDialog(null));
document.getElementById('adminDialogCancel').addEventListener('click', () => closeCustomDialog(null));
dialogOverlay.addEventListener('click', (e) => {
  if (e.target === dialogOverlay) closeCustomDialog(null);
});
dialogForm.addEventListener('submit', (e) => {
  e.preventDefault();
  closeCustomDialog({
    confirmed: true,
    value: dialogInput.value.trim(),
    selected: dialogSelectWrap.hidden ? '' : dialogSelect.value,
  });
});

// Detail Modal
const detailOverlay = document.getElementById('adminDetailOverlay');
const detailTitle = document.getElementById('adminDetailTitle');
const detailBody = document.getElementById('adminDetailBody');
function openDetailModal(title, html) {
  detailTitle.textContent = title;
  detailBody.innerHTML = html;
  detailOverlay.hidden = false;
}
document.getElementById('adminDetailClose').addEventListener('click', () => { detailOverlay.hidden = true; });
detailOverlay.addEventListener('click', (e) => {
  if (e.target === detailOverlay) detailOverlay.hidden = true;
});

// ==================== Gates & Tabs ====================
const adminTopbar = document.getElementById('adminTopbar');
const adminUnconfiguredGate = document.getElementById('adminUnconfiguredGate');
const adminLoginGate = document.getElementById('adminLoginGate');
const adminDeniedGate = document.getElementById('adminDeniedGate');
const adminDeniedMsg = document.getElementById('adminDeniedMsg');
const adminWorkspace = document.getElementById('adminWorkspace');
const adminRolePill = document.getElementById('adminRolePill');
const adminUserPill = document.getElementById('adminUserPill');
const adminOutOfStockBanner = document.getElementById('adminOutOfStockBanner');
const adminOutOfStockText = document.getElementById('adminOutOfStockText');

function renderGate(mode, message = '') {
  adminTopbar.hidden = mode !== 'workspace';
  adminUnconfiguredGate.hidden = mode !== 'unconfigured';
  adminLoginGate.hidden = mode !== 'login';
  adminDeniedGate.hidden = mode !== 'denied';
  adminWorkspace.hidden = mode !== 'workspace';
  if (mode === 'denied' && adminDeniedMsg) adminDeniedMsg.textContent = message;
}

function renderTabs() {
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.adminTab === state.activeTab);
  });
  const map = {
    overview: 'adminPaneOverview',
    products: 'adminPaneProducts',
    orders: 'adminPaneOrders',
    inventory: 'adminPaneInventory',
    coupons: 'adminPaneCoupons',
    customers: 'adminPaneCustomers',
    settings: 'adminPaneSettings',
    audit: 'adminPaneAudit',
  };
  Object.entries(map).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.hidden = key !== state.activeTab;
  });
}

// ==================== Data Loading ====================
async function loadAllAdminData() {
  try {
    const [stats, revSeries, categories, prodRes, orders, inventory, invLogs, settings] = await Promise.all([
      B.getDashboardStats(),
      B.fetchRevenueSeries(state.chartDays).catch(() => []),
      B.fetchAllCategoriesAdmin().catch(() => B.fetchCategories().catch(() => [])),
      B.fetchProducts({ includeInactive: true, sort: 'newest' }),
      B.fetchAdminOrders({
        status: document.getElementById('adminOrderStatusFilter')?.value || 'all',
        search: document.getElementById('adminOrderSearch')?.value || '',
      }),
      B.fetchInventory().catch(() => []),
      B.fetchInventoryLogs(40).catch(() => []),
      B.fetchStoreSettings().catch(() => null),
    ]);

    state.revenueSeries = revSeries || [];
    state.categories = categories || [];
    state.products = prodRes?.items || [];
    state.orders = orders || [];
    state.inventory = inventory || [];
    state.inventoryLogs = invLogs || [];
    state.settings = settings;

    document.getElementById('adminProdCount').textContent = state.products.length;
    document.getElementById('adminOrderCount').textContent = state.orders.length;

    renderOutOfStockAlert();
    renderOverview(stats);
    renderRevenueChart();
    renderCategories();
    renderProducts();
    renderOrders();
    renderInventory();
    renderSettings();

    if (state.user?.isManager) {
      const [coupons, customers, auditLogs] = await Promise.all([
        B.fetchCoupons().catch(() => []),
        B.fetchCustomers().catch(() => []),
        B.fetchAuditLogs(80).catch(() => []),
      ]);
      state.coupons = coupons || [];
      state.customers = customers || [];
      state.auditLogs = auditLogs || [];
      renderCoupons();
      renderCustomers();
      renderAuditLogs();
    }
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
}

// ==================== Tab 1: Overview & SVG Revenue Chart ====================
function renderOutOfStockAlert() {
  const out = state.products.filter((p) => p.stock <= 0);
  const low = state.products.filter((p) => p.stock > 0 && p.stock <= (p.lowStockThreshold || 5));
  if (out.length === 0 && low.length === 0) {
    adminOutOfStockBanner.hidden = true;
    return;
  }
  const parts = [];
  if (out.length > 0) parts.push(`HẾT HÀNG (${out.length}): ${out.map((p) => p.name).join(', ')}`);
  if (low.length > 0) parts.push(`SẮP HẾT (${low.length}): ${low.map((p) => `${p.name} (${p.stock})`).join(', ')}`);
  adminOutOfStockText.textContent = parts.join(' · ');
  adminOutOfStockBanner.hidden = false;
}

function renderOverview(stats) {
  const gross = stats?.gross_revenue ?? stats?.revenue ?? 0;
  const collected = stats?.collected_revenue ?? 0;
  const lowCount = Number(stats?.low_stock_count || 0) + Number(stats?.out_of_stock_count || 0);
  const grid = document.getElementById('adminKpiGrid');
  grid.innerHTML = `
    <div class="kpi-card kpi-lavender"><span class="kpi-label">Tổng đơn hàng</span><strong class="kpi-value">${stats?.total_orders || 0}</strong></div>
    <div class="kpi-card kpi-lime"><span class="kpi-label">Đơn mới (chờ XN)</span><strong class="kpi-value">${stats?.pending_orders || 0}</strong></div>
    <div class="kpi-card kpi-mint"><span class="kpi-label">Đang xử lý / giao</span><strong class="kpi-value">${stats?.processing_orders || 0}</strong></div>
    <div class="kpi-card kpi-lime"><span class="kpi-label">Tổng doanh thu</span><strong class="kpi-value">${S.formatVND(gross)}</strong></div>
    <div class="kpi-card kpi-mint"><span class="kpi-label">Thực thu (đã trả)</span><strong class="kpi-value">${S.formatVND(collected)}</strong></div>
    <div class="kpi-card kpi-peach"><span class="kpi-label">Hết / sắp hết hàng</span><strong class="kpi-value">${lowCount}</strong></div>
  `;

  const top = Array.isArray(stats?.top_products) ? stats.top_products : [];
  const host = document.getElementById('adminTopProducts');
  if (top.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có dữ liệu đơn hàng bán chạy.</div>';
    return;
  }
  host.innerHTML = top
    .map(
      (item) => `
        <div class="admin-prod-row">
          <div class="admin-prod-info">
            <strong>${S.escapeHTML(item.name)}</strong>
            <span class="admin-prod-meta">Đã bán: ${item.sold_qty} · Doanh thu: ${S.formatVND(item.revenue)}</span>
          </div>
        </div>
      `
    )
    .join('');
}

function renderRevenueChart() {
  const host = document.getElementById('adminRevenueChart');
  if (!host) return;
  const rows = state.revenueSeries;
  if (!Array.isArray(rows) || rows.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có dữ liệu biểu đồ (chạy migration <code>004_p0_enhancements.sql</code> nếu chưa chạy).</div>';
    return;
  }

  const maxVal = Math.max(100000, ...rows.map((r) => Math.max(Number(r.gross_revenue) || 0, Number(r.collected_revenue) || 0)));
  const W = 720;
  const H = 220;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const step = innerW / rows.length;
  const barW = Math.max(4, Math.min(18, step * 0.36));

  const gridLines = [0, 0.5, 1]
    .map((ratio) => {
      const y = padT + innerH * (1 - ratio);
      const val = Math.round(maxVal * ratio / 1000);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(17,17,17,0.12)" stroke-dasharray="4 4"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" font-weight="700" fill="#3d3b34">${val}k</text>`;
    })
    .join('');

  const labelEvery = rows.length > 20 ? 5 : rows.length > 10 ? 2 : 1;
  const bars = rows
    .map((r, i) => {
      const cx = padL + i * step + step / 2;
      const gVal = Number(r.gross_revenue) || 0;
      const cVal = Number(r.collected_revenue) || 0;
      const gH = Math.max(0, (gVal / maxVal) * innerH);
      const cH = Math.max(0, (cVal / maxVal) * innerH);
      const label = String(r.day || '').slice(5); // MM-DD
      const showLbl = i % labelEvery === 0 || i === rows.length - 1;
      const tip = `${r.day}: ${r.orders_count} đơn · Tổng ${S.formatVND(gVal)} · Thực thu ${S.formatVND(cVal)}`;
      return `
        <g>
          <title>${S.escapeHTML(tip)}</title>
          <rect x="${cx - barW - 1}" y="${padT + innerH - gH}" width="${barW}" height="${gH}" rx="3" fill="#b89cf6" stroke="#111" stroke-width="1.2"/>
          <rect x="${cx + 1}" y="${padT + innerH - cH}" width="${barW}" height="${cH}" rx="3" fill="#d9f93b" stroke="#111" stroke-width="1.2"/>
          ${showLbl ? `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="10" font-weight="700" fill="#111">${S.escapeHTML(label)}</text>` : ''}
        </g>
      `;
    })
    .join('');

  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="revenue-svg" role="img" aria-label="Biểu đồ doanh thu ${state.chartDays} ngày">${gridLines}${bars}</svg>`;
}

// ==================== Tab 2: Categories, Products & Variants ====================
function renderCategoryOptions() {
  const sel = document.getElementById('adminProdCategory');
  if (!sel) return;
  sel.innerHTML = state.categories
    .map((c) => `<option value="${S.escapeHTML(c.id)}">${S.escapeHTML(c.name)}</option>`)
    .join('');
}

function renderCategories() {
  renderCategoryOptions();
  const host = document.getElementById('adminCategoryList');
  if (!host) return;
  if (state.categories.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có danh mục nào.</div>';
    return;
  }
  host.innerHTML = state.categories
    .map(
      (c) => `
        <div class="admin-prod-row">
          <div class="admin-prod-info">
            <strong>${S.escapeHTML(c.name)} <span class="stock-pill ${c.is_active === false ? 'is-out' : 'is-ok'}">${c.is_active === false ? 'Đang ẩn' : 'Đang hiện'}</span></strong>
            <span class="admin-prod-meta">slug: <code>${S.escapeHTML(c.slug)}</code> · Thứ tự: ${c.sort_order ?? 0}</span>
          </div>
          ${state.user?.isManager ? `<div class="admin-prod-actions">
            <button type="button" class="btn-outline btn-sm" data-edit-cat="${S.escapeHTML(c.id)}">Sửa</button>
            <button type="button" class="btn-danger-sm" data-del-cat="${S.escapeHTML(c.id)}">Xóa</button>
          </div>` : ''}
        </div>
      `
    )
    .join('');
}

function renderTagsCheckboxes(selected = []) {
  const host = document.getElementById('adminTagsGrid');
  if (!host) return;
  const set = new Set(selected);
  host.innerHTML = S.PRODUCT_TAG_OPTIONS.map(
    (opt) => `
      <label class="admin-tag-check">
        <input type="checkbox" name="tags" value="${S.escapeHTML(opt.key)}" ${set.has(opt.key) ? 'checked' : ''}>
        <span>${S.escapeHTML(opt.label)}</span>
      </label>
    `
  ).join('');
}

function renderVariantsEditor() {
  const host = document.getElementById('adminVariantsList');
  if (!host) return;
  if (state.editorVariants.length === 0) {
    host.innerHTML = '<div class="address-empty" style="padding:10px;">Chưa có biến thể nào. Sản phẩm dùng tồn kho chung.</div>';
    return;
  }
  host.innerHTML = state.editorVariants
    .map(
      (v, idx) => `
        <div class="admin-variant-row" data-var-idx="${idx}">
          <input type="text" placeholder="Tên màu (vd: Bạc)" value="${S.escapeHTML(v.name || '')}" data-var-field="name">
          <input type="color" value="${S.escapeHTML(v.hex || '#CBD5E1')}" data-var-field="hex" aria-label="Mã màu">
          <input type="text" placeholder="SKU riêng" value="${S.escapeHTML(v.sku || '')}" data-var-field="sku">
          <input type="number" placeholder="+/- giá" value="${Number(v.priceAdjustment) || 0}" data-var-field="priceAdjustment" step="1000">
          <input type="number" placeholder="Tồn" min="0" value="${Number(v.stock) || 0}" data-var-field="stock" ${v.id ? 'disabled title="Sửa tồn ở tab Kho hàng"' : ''}>
          <button type="button" class="btn-danger-sm" data-remove-var="${idx}">Xóa</button>
        </div>
      `
    )
    .join('');
}

function renderProducts() {
  const host = document.getElementById('adminProductList');
  const q = state.productSearch.toLowerCase();
  const list = q
    ? state.products.filter((p) => p.name.toLowerCase().includes(q) || String(p.sku || '').toLowerCase().includes(q) || String(p.series || '').toLowerCase().includes(q))
    : state.products;
  if (list.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có sản phẩm nào khớp tìm kiếm.</div>';
    return;
  }
  host.innerHTML = list
    .map((p) => `
      <article class="admin-prod-row ${p.stock <= 0 ? 'is-out-of-stock' : ''}">
        <div class="admin-prod-thumb" style="background:${S.escapeHTML(p.bg)}">
          <img src="${S.escapeHTML(p.image)}" width="64" height="54" alt="${S.escapeHTML(p.name)}">
        </div>
        <div class="admin-prod-info">
          <strong>${S.escapeHTML(p.name)}
            <span class="stock-pill ${p.stock <= 0 ? 'is-out' : p.stock <= (p.lowStockThreshold || 5) ? 'is-low' : 'is-ok'}">${p.stock <= 0 ? 'Hết hàng' : `Khả dụng: ${p.stock}`}</span>
            ${p.status !== 'active' ? `<span class="stock-pill is-low">${S.escapeHTML(p.status)}</span>` : ''}
          </strong>
          <span class="admin-prod-meta">SKU: ${S.escapeHTML(p.sku)} · ${S.escapeHTML(p.series)} · ${S.formatVND(p.price)}${p.salePrice ? ` (Gốc: ${S.formatVND(p.regularPrice)})` : ''}${p.variants?.length ? ` · ${p.variants.length} màu` : ''}</span>
        </div>
        <div class="admin-prod-actions">
          <a class="btn-outline btn-sm" href="product.html?id=${encodeURIComponent(p.slug || p.id)}" target="_blank" rel="noopener">Xem ↗</a>
          ${state.user?.isManager ? `
            <button type="button" class="btn-outline btn-sm" data-toggle-prod="${S.escapeHTML(p.id)}" data-cur-status="${S.escapeHTML(p.status)}">${p.status === 'active' ? 'Ẩn' : 'Hiện'}</button>
            <button type="button" class="btn-outline btn-sm" data-edit-prod="${S.escapeHTML(p.id)}">Sửa</button>
            <button type="button" class="btn-danger-sm" data-del-prod="${S.escapeHTML(p.id)}">Xóa mềm</button>
          ` : ''}
        </div>
      </article>
    `)
    .join('');
}

// ==================== Tab 3: Orders ====================
function renderOrders() {
  const host = document.getElementById('adminOrderList');
  if (state.orders.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có đơn hàng nào khớp bộ lọc.</div>';
    return;
  }
  host.innerHTML = state.orders
    .map((o) => {
      const meta = B.ORDER_STATUS_META[o.order_status] || { label: o.order_status, className: 'status-placed' };
      const payMeta = B.PAYMENT_STATUS_META[o.payment_status] || { label: o.payment_status, className: 'pay-unpaid' };
      const nextStates = B.VALID_ORDER_TRANSITIONS[o.order_status] || [];
      const shipLabel = o.shipping_method === 'express' ? 'Giao nhanh' : 'Tiêu chuẩn';
      const itemsText = (o.order_items || [])
        .map((it) => `${S.escapeHTML(it.product_name_snapshot)}${it.variant_snapshot ? ` (${S.escapeHTML(it.variant_snapshot)})` : ''} × ${it.quantity}`)
        .join(', ');

      return `
        <article class="order-card">
          <div class="order-card-head">
            <div>
              <p class="order-code">#${S.escapeHTML(o.order_code)} — ${S.escapeHTML(o.recipient_name)}</p>
              <p class="order-date">${S.formatDateTime(o.created_at)} · ${S.escapeHTML(o.recipient_phone)} · ${shipLabel} · ${o.payment_method === 'vietqr' ? 'VietQR' : 'COD'} · <span class="pay-badge ${payMeta.className}">${S.escapeHTML(payMeta.label)}</span></p>
            </div>
            <span class="order-status ${meta.className}">${S.escapeHTML(meta.label)}</span>
          </div>
          <div class="order-recipient">
            ${S.escapeHTML(o.shipping_address)}<br>
            <strong>Sản phẩm:</strong> ${itemsText}
          </div>
          <div class="order-total-line">
            <span>Tổng thu (ship ${S.formatVND(o.shipping_fee)}, giảm ${S.formatVND(o.discount_amount)})</span>
            <strong>${S.formatVND(o.total_amount)}</strong>
          </div>
          <div class="order-actions">
            <button type="button" class="order-action-btn order-action-secondary" data-view-order="${S.escapeHTML(o.id)}">Chi tiết &amp; lịch sử</button>
            ${nextStates
              .filter((st) => st !== 'refunded' || state.user?.isManager)
              .map((st) => `<button type="button" class="order-action-btn ${st === 'cancelled' || st === 'returned' || st === 'refunded' ? 'order-action-danger' : 'order-action-primary'}" data-transition-order="${S.escapeHTML(o.id)}" data-next-status="${S.escapeHTML(st)}">→ ${S.escapeHTML(B.ORDER_STATUS_META[st]?.label || st)}</button>`)
              .join('')}
            ${state.user?.isManager && o.payment_status !== 'paid' && o.order_status !== 'cancelled' && o.order_status !== 'refunded'
              ? `<button type="button" class="order-action-btn order-action-secondary" data-pay-action="${S.escapeHTML(o.id)}" data-pay-status="paid">✓ Đã thanh toán</button>
                 <button type="button" class="order-action-btn order-action-danger" data-pay-action="${S.escapeHTML(o.id)}" data-pay-status="failed">Thanh toán lỗi</button>`
              : ''}
            ${state.user?.isManager && o.payment_status === 'paid' && (o.order_status === 'returned' || o.order_status === 'cancelled')
              ? `<button type="button" class="order-action-btn order-action-danger" data-pay-action="${S.escapeHTML(o.id)}" data-pay-status="refunded">Ghi nhận hoàn tiền</button>`
              : ''}
          </div>
        </article>
      `;
    })
    .join('');
}

// ==================== Tab 4: Inventory ====================
function renderInventory() {
  const tbody = document.getElementById('adminInventoryBody');
  tbody.innerHTML = state.inventory
    .map((row) => {
      const avail = Math.max(0, Number(row.quantity) - Number(row.reserved_quantity));
      const threshold = Number(row.low_stock_threshold ?? 5);
      const pillClass = avail <= 0 ? 'is-out' : avail <= threshold ? 'is-low' : 'is-ok';
      const label = `${row.products?.name || ''}${row.product_variants?.variant_value ? ` — ${row.product_variants.variant_value}` : ''}`;
      return `
        <tr>
          <td><strong>${S.escapeHTML(label)}</strong><br><small>${S.escapeHTML(row.product_variants?.sku || row.products?.sku || '')}</small></td>
          <td>${row.quantity}</td>
          <td>${row.reserved_quantity}</td>
          <td><span class="stock-pill ${pillClass}">${avail}${avail > 0 && avail <= threshold ? ' (Sắp hết)' : ''}</span></td>
          <td>
            ${state.user?.isManager
              ? `<div class="inv-adjust-inline">
                   <input type="number" min="0" class="inv-delta-input" data-inv-thr="${S.escapeHTML(row.id)}" value="${threshold}" style="width:58px">
                   <button type="button" class="btn-outline btn-xs" data-inv-thr-save="${S.escapeHTML(row.id)}">Lưu</button>
                 </div>`
              : threshold}
          </td>
          <td>
            ${state.user?.isManager ? `<div class="inv-adjust-inline">
              <input type="number" class="inv-delta-input" data-inv-delta="${S.escapeHTML(row.id)}" value="10" style="width:68px">
              <button type="button" class="btn-outline btn-sm" data-inv-apply="${S.escapeHTML(row.id)}" data-pid="${S.escapeHTML(row.product_id)}" data-vid="${S.escapeHTML(row.variant_id || '')}">Điều chỉnh</button>
            </div>` : 'Chỉ xem'}
          </td>
        </tr>
      `;
    })
    .join('');

  const logsHost = document.getElementById('adminInventoryLogs');
  logsHost.innerHTML = state.inventoryLogs
    .map(
      (l) => `
        <div class="admin-prod-row">
          <div class="admin-prod-info">
            <strong>${S.escapeHTML(l.products?.name || '')} · ${S.escapeHTML(l.change_type)} (${l.quantity_delta > 0 ? `+${l.quantity_delta}` : l.quantity_delta})</strong>
            <span class="admin-prod-meta">${l.quantity_before} → ${l.quantity_after} · ${S.formatDateTime(l.created_at)} · ${S.escapeHTML(l.profiles?.email || 'system')} · ${S.escapeHTML(l.note || '')}</span>
          </div>
        </div>
      `
    )
    .join('') || '<div class="address-empty">Chưa có lịch sử kho.</div>';
}

// ==================== Tab 5: Coupons ====================
function renderCoupons() {
  const tbody = document.getElementById('adminCouponsBody');
  if (!tbody) return;
  if (state.coupons.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;">Chưa có mã giảm giá nào.</td></tr>';
    return;
  }
  tbody.innerHTML = state.coupons
    .map((c) => `
      <tr>
        <td><code><strong>${S.escapeHTML(c.code)}</strong></code></td>
        <td>${c.discount_type === 'percent' ? `${c.discount_value}%${c.max_discount_amount ? ` (tối đa ${S.formatVND(c.max_discount_amount)})` : ''}` : S.formatVND(c.discount_value)}</td>
        <td>${S.formatVND(c.min_order_amount)}</td>
        <td>${c.used_count || 0}${c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
        <td><span class="stock-pill ${c.is_active ? 'is-ok' : 'is-out'}">${c.is_active ? 'Đang bật' : 'Đã tắt'}</span></td>
        <td>
          <div class="admin-prod-actions">
            <button type="button" class="btn-outline btn-xs" data-edit-coupon="${S.escapeHTML(c.id)}">Sửa</button>
            <button type="button" class="btn-danger-sm" data-del-coupon="${S.escapeHTML(c.id)}">Xóa</button>
          </div>
        </td>
      </tr>
    `)
    .join('');
}

// ==================== Tab 6: Customers ====================
function renderCustomers() {
  const tbody = document.getElementById('adminCustomersBody');
  if (!tbody) return;
  tbody.innerHTML = state.customers
    .map(
      (u) => `
        <tr>
          <td><strong>${S.escapeHTML(u.full_name || '—')}</strong></td>
          <td>${S.escapeHTML(u.email)}</td>
          <td><span class="stock-pill ${u.status === 'disabled' ? 'is-out' : 'is-ok'}">${u.status === 'disabled' ? 'Tạm khóa' : 'Hoạt động'}</span></td>
          <td>${u.orderCount}</td>
          <td>${S.formatVND(u.totalSpent)}</td>
          <td>
            ${state.user?.isOwner
              ? `<select class="admin-select" data-role-select="${S.escapeHTML(u.id)}">
                  ${['customer', 'staff', 'manager', 'owner'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${S.escapeHTML(B.ROLE_LABELS[r])}</option>`).join('')}
                </select>`
              : `<span class="admin-role-badge">${S.escapeHTML(B.ROLE_LABELS[u.role] || u.role)}</span>`}
          </td>
          <td><button type="button" class="btn-outline btn-xs" data-view-customer="${S.escapeHTML(u.id)}">Đơn hàng</button></td>
        </tr>
      `
    )
    .join('');
}

// ==================== Tab 7: Settings ====================
function renderSettings() {
  const s = state.settings;
  if (!s) return;
  document.getElementById('settingAnnouncement').value = s.announcement || '';
  document.getElementById('settingShippingFee').value = s.shipping_fee ?? 25000;
  document.getElementById('settingExpressFee').value = s.express_shipping_fee ?? 40000;
  document.getElementById('settingFreeShip').value = s.free_ship_threshold ?? 250000;
  document.getElementById('settingBankId').value = s.vietqr_bank_id || '';
  document.getElementById('settingBankName').value = s.vietqr_bank_name || '';
  document.getElementById('settingAccountNo').value = s.vietqr_account_no || '';
  document.getElementById('settingAccountName').value = s.vietqr_account_name || '';
  document.getElementById('settingContactEmail').value = s.contact_email || '';
  document.getElementById('settingPolicy').value = s.shipping_policy || '';
}

// ==================== Tab 8: Audit Log ====================
function renderAuditLogs() {
  const host = document.getElementById('adminAuditLogs');
  if (!host) return;
  const f = state.auditFilter;
  const list = f === 'all' ? state.auditLogs : state.auditLogs.filter((a) => String(a.action || '').startsWith(f) || a.entity_type === f);
  host.innerHTML = list
    .map(
      (a) => `
        <div class="admin-prod-row">
          <div class="admin-prod-info">
            <strong>${S.escapeHTML(a.action)} · ${S.escapeHTML(a.entity_type)}</strong>
            <span class="admin-prod-meta">${S.escapeHTML(a.actor_email || 'system')} · ${S.formatDateTime(a.created_at)} · <code>${S.escapeHTML(JSON.stringify(a.changes || {}))}</code></span>
          </div>
        </div>
      `
    )
    .join('') || '<div class="address-empty">Chưa có bản ghi audit log.</div>';
}

function openProductEditor(product = null) {
  const form = document.getElementById('adminProductForm');
  form.hidden = false;
  document.getElementById('adminProductFormTitle').textContent = product ? `Sửa: ${product.name}` : 'Thêm sản phẩm mới';
  document.getElementById('adminProdId').value = product?.id || '';
  document.getElementById('adminProdSku').value = product?.sku || '';
  document.getElementById('adminProdSlug').value = product?.slug || '';
  document.getElementById('adminProdName').value = product?.name || '';
  document.getElementById('adminProdSeries').value = product?.series || '';
  document.getElementById('adminProdCategory').value = product?.categoryId || state.categories[0]?.id || '';
  document.getElementById('adminProdStatus').value = product?.status || 'active';
  document.getElementById('adminProdPrice').value = product?.regularPrice ?? 25000;
  document.getElementById('adminProdSalePrice').value = product?.salePrice ?? '';
  document.getElementById('adminProdStock').value = product?.physicalStock ?? 10;
  document.getElementById('adminProdBadge').value = product?.badge || '';
  document.getElementById('adminProdBg').value = product?.bg || '#CAC4FA';
  document.getElementById('adminProdGallery').value = (product?.gallery || []).join('\n');
  document.getElementById('adminProdVideo').value = product?.videoUrl || '';
  document.getElementById('adminProdDesc').value = product?.description || '';
  state.editorVariants = Array.isArray(product?.variants)
    ? product.variants.map((v) => ({ ...v }))
    : [];
  renderVariantsEditor();
  renderTagsCheckboxes(product?.tags || []);
}

async function initAdmin() {
  if (!B?.isConfigured()) {
    renderGate('unconfigured');
    return;
  }

  const userCtx = await B.getCurrentUserContext().catch(() => null);
  state.user = userCtx;

  if (!userCtx) {
    renderGate('login');
    return;
  }

  if (!userCtx.isStaff) {
    renderGate('denied', `Tài khoản ${userCtx.email} hiện có vai trò "${B.ROLE_LABELS[userCtx.role] || userCtx.role}" và không có quyền truy cập trang quản trị.`);
    return;
  }

  adminRolePill.textContent = B.ROLE_LABELS[userCtx.role] || userCtx.role;
  adminUserPill.textContent = userCtx.email;
  renderGate('workspace');
  renderTabs();
  await loadAllAdminData();
}

// ==================== Event Listeners ====================
document.getElementById('gateGoogleBtn').addEventListener('click', () => B.signInWithGoogle().catch((e) => showToast(B.friendlyError(e), true)));
document.getElementById('deniedSwitchAccountBtn').addEventListener('click', async () => {
  await B.signOut().catch(() => {});
  renderGate('login');
});
document.getElementById('adminSignOutBtn').addEventListener('click', async () => {
  await B.signOut().catch(() => {});
  renderGate('login');
});
document.getElementById('adminRefreshBtn').addEventListener('click', loadAllAdminData);
document.getElementById('adminAlertGoInventoryBtn').addEventListener('click', () => {
  state.activeTab = 'inventory';
  renderTabs();
});

document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.dataset.adminTab;
    renderTabs();
  });
});

document.querySelectorAll('[data-chart-days]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    state.chartDays = Number(btn.dataset.chartDays) || 14;
    document.querySelectorAll('[data-chart-days]').forEach((b) => b.classList.toggle('is-active', b === btn));
    state.revenueSeries = await B.fetchRevenueSeries(state.chartDays).catch(() => []);
    renderRevenueChart();
  });
});

// Product search & Categories toggle
document.getElementById('adminProductSearch')?.addEventListener('input', (e) => {
  state.productSearch = String(e.target.value || '').trim();
  renderProducts();
});
document.getElementById('adminToggleCategoriesBtn')?.addEventListener('click', () => {
  const p = document.getElementById('adminCategoriesPanel');
  if (p) p.hidden = !p.hidden;
});
document.getElementById('adminCloseCategoriesBtn')?.addEventListener('click', () => {
  document.getElementById('adminCategoriesPanel').hidden = true;
});

document.getElementById('adminCategoryForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await B.saveCategory({
      id: document.getElementById('adminCatId').value.trim() || null,
      name: document.getElementById('adminCatName').value.trim(),
      slug: document.getElementById('adminCatSlug').value.trim(),
      sort_order: document.getElementById('adminCatSort').value,
      is_active: true,
    });
    e.target.reset();
    document.getElementById('adminCatId').value = '';
    showToast('Đã lưu danh mục!');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

document.getElementById('adminCategoryList')?.addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-edit-cat]');
  if (ed) {
    const c = state.categories.find((x) => x.id === ed.dataset.editCat);
    if (!c) return;
    document.getElementById('adminCatId').value = c.id;
    document.getElementById('adminCatName').value = c.name;
    document.getElementById('adminCatSlug').value = c.slug;
    document.getElementById('adminCatSort').value = c.sort_order ?? 0;
    return;
  }
  const del = e.target.closest('[data-del-cat]');
  if (del) {
    const ans = await openCustomDialog({ title: 'Xóa danh mục', message: 'Bạn chắc chắn muốn xóa danh mục này?', confirmLabel: 'Xóa', danger: true });
    if (!ans?.confirmed) return;
    try {
      await B.deleteCategory(del.dataset.delCat);
      showToast('Đã xóa danh mục.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
  }
});

// Variants Editor
document.getElementById('adminAddVariantBtn')?.addEventListener('click', () => {
  state.editorVariants.push({ name: '', hex: '#B89CF6', sku: '', priceAdjustment: 0, stock: 5 });
  renderVariantsEditor();
});
document.getElementById('adminVariantsList')?.addEventListener('input', (e) => {
  const row = e.target.closest('[data-var-idx]');
  if (!row) return;
  const idx = Number(row.dataset.varIdx);
  const field = e.target.dataset.varField;
  if (field && state.editorVariants[idx]) {
    state.editorVariants[idx][field] = e.target.value;
  }
});
document.getElementById('adminVariantsList')?.addEventListener('click', async (e) => {
  const rem = e.target.closest('[data-remove-var]');
  if (!rem) return;
  const idx = Number(rem.dataset.removeVar);
  const v = state.editorVariants[idx];
  if (v?.id) {
    const ans = await openCustomDialog({ title: 'Ngưng bán biến thể', message: `Ngưng bán màu "${v.name}"?`, confirmLabel: 'Đồng ý', danger: true });
    if (!ans?.confirmed) return;
    await B.deleteProductVariant(v.id).catch(() => {});
  }
  state.editorVariants.splice(idx, 1);
  renderVariantsEditor();
});

document.getElementById('adminNewProductBtn').addEventListener('click', () => openProductEditor(null));
document.getElementById('adminCancelProductBtn').addEventListener('click', () => {
  document.getElementById('adminProductForm').hidden = true;
});

document.getElementById('adminStorageUpload').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    showToast('Đang tải ảnh lên Supabase Storage...');
    const url = await B.uploadProductMedia(file);
    const box = document.getElementById('adminProdGallery');
    box.value = [box.value.trim(), url].filter(Boolean).join('\n');
    showToast('Tải ảnh thành công!');
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

document.getElementById('adminProductForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('adminProdId').value.trim();
  const gallery = document.getElementById('adminProdGallery').value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5);
  const tags = Array.from(document.querySelectorAll('#adminTagsGrid input[name="tags"]:checked')).map((el) => el.value);
  const saleRaw = document.getElementById('adminProdSalePrice').value.trim();
  const payload = {
    sku: document.getElementById('adminProdSku').value.trim(),
    slug: document.getElementById('adminProdSlug').value.trim().toLowerCase(),
    name: document.getElementById('adminProdName').value.trim(),
    series: document.getElementById('adminProdSeries').value.trim(),
    category_id: document.getElementById('adminProdCategory').value || null,
    status: document.getElementById('adminProdStatus').value,
    price: Number(document.getElementById('adminProdPrice').value) || 0,
    sale_price: saleRaw === '' ? null : Number(saleRaw),
    badge: document.getElementById('adminProdBadge').value || null,
    bg_color: document.getElementById('adminProdBg').value || '#CAC4FA',
    tags,
    description: document.getElementById('adminProdDesc').value.trim(),
  };
  const variants = state.editorVariants.filter((v) => String(v.name || '').trim() !== '');
  try {
    await B.saveAdminProduct({
      id,
      product: payload,
      gallery,
      videoUrl: document.getElementById('adminProdVideo').value.trim(),
      variants,
      initialStock: document.getElementById('adminProdStock').value,
    });
    document.getElementById('adminProductForm').hidden = true;
    showToast('Đã lưu sản phẩm lên Supabase!');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

document.getElementById('adminProductList').addEventListener('click', async (e) => {
  const tog = e.target.closest('[data-toggle-prod]');
  if (tog) {
    const next = tog.dataset.curStatus === 'active' ? 'archived' : 'active';
    try {
      await B.toggleAdminProductStatus(tog.dataset.toggleProd, next);
      showToast(next === 'active' ? 'Đã hiện sản phẩm.' : 'Đã ẩn sản phẩm.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
    return;
  }
  const edit = e.target.closest('[data-edit-prod]');
  if (edit) {
    const p = state.products.find((x) => x.id === edit.dataset.editProd);
    if (p) openProductEditor(p);
    return;
  }
  const del = e.target.closest('[data-del-prod]');
  if (del) {
    const ans = await openCustomDialog({
      title: 'Xóa mềm sản phẩm',
      message: 'Sản phẩm sẽ bị ẩn khỏi cửa hàng nhưng vẫn giữ nguyên dữ liệu lịch sử đơn hàng.',
      confirmLabel: 'Xóa mềm',
      danger: true,
    });
    if (!ans?.confirmed) return;
    try {
      await B.deleteAdminProduct(del.dataset.delProd);
      showToast('Đã xóa mềm sản phẩm.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
  }
});

document.getElementById('adminOrderSearch').addEventListener('input', loadAllAdminData);
document.getElementById('adminOrderStatusFilter').addEventListener('change', loadAllAdminData);

document.getElementById('adminOrderList').addEventListener('click', async (e) => {
  const view = e.target.closest('[data-view-order]');
  if (view) {
    const o = state.orders.find((x) => x.id === view.dataset.viewOrder);
    if (!o) return;
    const historyHTML = (o.order_status_history || [])
      .map((h) => `<li class="history-item"><strong>${S.escapeHTML(B.ORDER_STATUS_META[h.new_status]?.label || h.new_status)}</strong> · ${S.formatDateTime(h.created_at)}${h.note ? `<br>${S.escapeHTML(h.note)}` : ''}</li>`)
      .join('');
    const payHTML = (o.payments || [])
      .map((p) => `<li class="history-item"><strong>${S.escapeHTML(B.PAYMENT_STATUS_META[p.status]?.label || p.status)}</strong> · ${S.formatVND(p.amount)}${p.transaction_code ? ` · Mã GD: <code>${S.escapeHTML(p.transaction_code)}</code>` : ''} · ${S.formatDateTime(p.created_at)}</li>`)
      .join('');
    const itemsHTML = (o.order_items || [])
      .map((it) => `<div class="ck-rev-line"><span>${S.escapeHTML(it.product_name_snapshot)}${it.variant_snapshot ? ` (${S.escapeHTML(it.variant_snapshot)})` : ''} × ${it.quantity}</span><strong>${S.formatVND(it.line_total)}</strong></div>`)
      .join('');
    openDetailModal(`Chi tiết đơn #${o.order_code}`, `
      <div class="ck-rev-sec">
        <strong>Khách:</strong> ${S.escapeHTML(o.recipient_name)} · ${S.escapeHTML(o.recipient_phone)}<br>
        <strong>Địa chỉ:</strong> ${S.escapeHTML(o.shipping_address)}<br>
        <strong>Vận chuyển:</strong> ${o.shipping_method === 'express' ? 'Giao nhanh' : 'Tiêu chuẩn'} (${S.formatVND(o.shipping_fee)})<br>
        ${o.note ? `<strong>Ghi chú:</strong> ${S.escapeHTML(o.note)}` : ''}
      </div>
      <h4>Sản phẩm</h4>
      ${itemsHTML}
      <div class="ck-rev-line grand"><span>Tổng cộng</span><strong>${S.formatVND(o.total_amount)}</strong></div>
      <h4>Lịch sử thanh toán</h4>
      <ul class="history-list">${payHTML || '<li>Chưa có bản ghi thanh toán.</li>'}</ul>
      <h4>Lịch sử trạng thái</h4>
      <ul class="history-list">${historyHTML || '<li>Chưa có lịch sử.</li>'}</ul>
    `);
    return;
  }

  const tr = e.target.closest('[data-transition-order]');
  if (tr) {
    const label = B.ORDER_STATUS_META[tr.dataset.nextStatus]?.label || tr.dataset.nextStatus;
    const ans = await openCustomDialog({
      title: `Chuyển sang: ${label}`,
      message: 'Thay đổi sẽ được lưu vào lịch sử đơn hàng & Audit Log.',
      inputLabel: 'Ghi chú (tùy chọn)',
      inputPlaceholder: 'vd: Đã giao cho đơn vị vận chuyển...',
      confirmLabel: 'Cập nhật',
      danger: ['cancelled', 'returned', 'refunded'].includes(tr.dataset.nextStatus),
    });
    if (!ans?.confirmed) return;
    try {
      await B.adminUpdateOrderStatus(tr.dataset.transitionOrder, tr.dataset.nextStatus, ans.value);
      showToast(`Đã chuyển trạng thái → ${label}.`);
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
    return;
  }

  const pay = e.target.closest('[data-pay-action]');
  if (pay) {
    const status = pay.dataset.payStatus;
    const label = B.PAYMENT_STATUS_META[status]?.label || status;
    const ans = await openCustomDialog({
      title: `Thanh toán: ${label}`,
      message: 'Xác nhận cập nhật trạng thái thanh toán trên hệ thống.',
      inputLabel: 'Mã giao dịch ngân hàng (tùy chọn)',
      inputPlaceholder: 'vd: FT2612345678',
      confirmLabel: 'Lưu trạng thái',
      danger: status === 'failed' || status === 'refunded',
    });
    if (!ans?.confirmed) return;
    try {
      await B.adminUpdatePaymentStatus(pay.dataset.payAction, status, ans.value, `Cập nhật bởi ${state.user?.email || 'admin'}`);
      showToast(`Đã cập nhật thanh toán → ${label}.`);
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
  }
});

document.getElementById('adminInventoryBody').addEventListener('click', async (e) => {
  const thrBtn = e.target.closest('[data-inv-thr-save]');
  if (thrBtn) {
    const input = document.querySelector(`[data-inv-thr="${thrBtn.dataset.invThrSave}"]`);
    try {
      await B.updateInventoryThreshold(thrBtn.dataset.invThrSave, input?.value);
      showToast('Đã lưu ngưỡng cảnh báo tồn kho.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
    return;
  }

  const btn = e.target.closest('[data-inv-apply]');
  if (!btn) return;
  const input = document.querySelector(`[data-inv-delta="${btn.dataset.invApply}"]`);
  const delta = Math.floor(Number(input?.value));
  if (!Number.isFinite(delta) || delta === 0) {
    showToast('Nhập số lượng khác 0 (dương để nhập thêm, âm để trừ).', true);
    return;
  }
  const ans = await openCustomDialog({
    title: `Điều chỉnh kho (${delta > 0 ? `+${delta}` : delta})`,
    message: 'Hệ thống sẽ ghi nhận vào lịch sử tồn kho và không cho phép tồn kho âm.',
    selectLabel: 'Loại phiếu kho',
    selectOptions: delta > 0
      ? [{ value: 'restock', label: 'Nhập kho mới' }, { value: 'adjustment', label: 'Điều chỉnh kiểm kê' }]
      : [{ value: 'adjustment', label: 'Điều chỉnh giảm' }, { value: 'order_deduct', label: 'Xuất kho thủ công' }],
    inputLabel: 'Lý do điều chỉnh',
    inputValue: delta > 0 ? 'Nhập thêm hàng' : 'Điều chỉnh kiểm kê',
    confirmLabel: 'Xác nhận phiếu',
  });
  if (!ans?.confirmed) return;
  try {
    await B.adjustInventory(btn.dataset.pid, btn.dataset.vid || null, delta, ans.selected || 'adjustment', ans.value);
    showToast('Đã cập nhật tồn kho.');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

// Coupons CRUD
document.getElementById('adminNewCouponBtn')?.addEventListener('click', () => {
  const form = document.getElementById('adminCouponForm');
  form.reset();
  document.getElementById('adminCouponId').value = '';
  form.hidden = false;
});
document.getElementById('adminCancelCouponBtn')?.addEventListener('click', () => {
  document.getElementById('adminCouponForm').hidden = true;
});
document.getElementById('adminCouponForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await B.saveCoupon({
      id: document.getElementById('adminCouponId').value.trim() || null,
      code: document.getElementById('couponCodeInput').value.trim(),
      discount_type: document.getElementById('couponTypeSelect').value,
      discount_value: document.getElementById('couponValueInput').value,
      min_order_amount: document.getElementById('couponMinOrderInput').value,
      max_discount_amount: document.getElementById('couponMaxInput').value,
      usage_limit: document.getElementById('couponLimitInput').value,
      expires_at: document.getElementById('couponExpiryInput').value,
      is_active: document.getElementById('couponActiveInput').checked,
    });
    e.target.hidden = true;
    showToast('Đã lưu mã giảm giá!');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});
document.getElementById('adminCouponsBody')?.addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-edit-coupon]');
  if (ed) {
    const c = state.coupons.find((x) => x.id === ed.dataset.editCoupon);
    if (!c) return;
    document.getElementById('adminCouponForm').hidden = false;
    document.getElementById('adminCouponId').value = c.id;
    document.getElementById('couponCodeInput').value = c.code;
    document.getElementById('couponTypeSelect').value = c.discount_type;
    document.getElementById('couponValueInput').value = c.discount_value;
    document.getElementById('couponMinOrderInput').value = c.min_order_amount;
    document.getElementById('couponMaxInput').value = c.max_discount_amount ?? '';
    document.getElementById('couponLimitInput').value = c.usage_limit ?? '';
    document.getElementById('couponExpiryInput').value = c.expires_at ? c.expires_at.slice(0, 10) : '';
    document.getElementById('couponActiveInput').checked = Boolean(c.is_active);
    return;
  }
  const del = e.target.closest('[data-del-coupon]');
  if (del) {
    const ans = await openCustomDialog({ title: 'Xóa mã giảm giá', message: 'Chắc chắn xóa mã giảm giá này?', confirmLabel: 'Xóa', danger: true });
    if (!ans?.confirmed) return;
    try {
      await B.deleteCoupon(del.dataset.delCoupon);
      showToast('Đã xóa mã giảm giá.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
  }
});

// Customers & Roles
document.getElementById('adminCustomersBody').addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-role-select]');
  if (!sel) return;
  try {
    await B.setUserRole(sel.dataset.roleSelect, sel.value);
    showToast('Đã cập nhật vai trò người dùng.');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

document.getElementById('adminCustomersBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-view-customer]');
  if (!btn) return;
  const u = state.customers.find((x) => x.id === btn.dataset.viewCustomer);
  if (!u) return;
  const orders = await B.fetchCustomerOrders(u.id).catch(() => []);
  const html = orders.length > 0
    ? orders.map((o) => `<div class="ck-rev-line"><span><strong>#${S.escapeHTML(o.order_code)}</strong> · ${S.formatDateTime(o.created_at)} · ${S.escapeHTML(B.ORDER_STATUS_META[o.order_status]?.label || o.order_status)}</span><strong>${S.formatVND(o.total_amount)}</strong></div>`).join('')
    : '<p>Khách hàng chưa có đơn hàng nào.</p>';
  openDetailModal(`Lịch sử mua: ${u.full_name || u.email}`, `<p><strong>Email:</strong> ${S.escapeHTML(u.email)} · <strong>Tổng chi:</strong> ${S.formatVND(u.totalSpent)}</p>${html}`);
});

document.getElementById('adminAuditFilter')?.addEventListener('change', (e) => {
  state.auditFilter = e.target.value;
  renderAuditLogs();
});

document.getElementById('adminSettingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await B.updateStoreSettings({
      announcement: document.getElementById('settingAnnouncement').value.trim(),
      shipping_fee: Number(document.getElementById('settingShippingFee').value) || 0,
      express_shipping_fee: Number(document.getElementById('settingExpressFee').value) || 0,
      free_ship_threshold: Number(document.getElementById('settingFreeShip').value) || 0,
      vietqr_bank_id: document.getElementById('settingBankId').value.trim(),
      vietqr_bank_name: document.getElementById('settingBankName').value.trim(),
      vietqr_account_no: document.getElementById('settingAccountNo').value.trim(),
      vietqr_account_name: document.getElementById('settingAccountName').value.trim().toUpperCase(),
      contact_email: document.getElementById('settingContactEmail').value.trim(),
      shipping_policy: document.getElementById('settingPolicy').value.trim(),
    });
    showToast('Đã lưu cài đặt cửa hàng!');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err), true);
  }
});

initAdmin();
if (B?.isConfigured()) {
  B.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') initAdmin();
  });
}
