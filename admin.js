// Gacha Charm — Real 7-Tab Supabase Admin Dashboard (admin.js)
// SECURITY: Zero frontend email hardcoding. Every read/write is enforced by Supabase RLS & RPCs.
const S = window.GCShared;
const B = window.GCBackend;

const state = {
  user: null,
  activeTab: 'overview',
  categories: [],
  products: [],
  orders: [],
  inventory: [],
  inventoryLogs: [],
  customers: [],
  settings: null,
  auditLogs: [],
};

const toastRegion = document.getElementById('toastRegion');
function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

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
    customers: 'adminPaneCustomers',
    settings: 'adminPaneSettings',
    audit: 'adminPaneAudit',
  };
  Object.entries(map).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.hidden = key !== state.activeTab;
  });
}

async function loadAllAdminData() {
  try {
    const [stats, categories, prodRes, orders, inventory, invLogs, settings] = await Promise.all([
      B.getDashboardStats(),
      B.fetchCategories().catch(() => []),
      B.fetchProducts({ includeInactive: true, sort: 'newest' }),
      B.fetchAdminOrders({
        status: document.getElementById('adminOrderStatusFilter')?.value || 'all',
        search: document.getElementById('adminOrderSearch')?.value || '',
      }),
      B.fetchInventory().catch(() => []),
      B.fetchInventoryLogs(40).catch(() => []),
      B.fetchStoreSettings().catch(() => null),
    ]);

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
    renderProducts();
    renderOrders();
    renderInventory();
    renderSettings();

    if (state.user?.isManager) {
      const [customers, auditLogs] = await Promise.all([
        B.fetchCustomers().catch(() => []),
        B.fetchAuditLogs(60).catch(() => []),
      ]);
      state.customers = customers || [];
      state.auditLogs = auditLogs || [];
      renderCustomers();
      renderAuditLogs();
    }
  } catch (err) {
    showToast(B.friendlyError(err));
  }
}

function renderOutOfStockAlert() {
  const out = state.products.filter((p) => p.stock <= 0);
  if (out.length === 0) {
    adminOutOfStockBanner.hidden = true;
    return;
  }
  adminOutOfStockText.textContent = `CẢNH BÁO HẾT HÀNG (${out.length}): ${out.map((p) => p.name).join(', ')} đã hết tồn kho khả dụng!`;
  adminOutOfStockBanner.hidden = false;
}

function renderOverview(stats) {
  const grid = document.getElementById('adminKpiGrid');
  grid.innerHTML = `
    <div class="kpi-card kpi-lime"><span class="kpi-label">Doanh thu</span><strong class="kpi-value">${S.formatVND(stats?.revenue || 0)}</strong></div>
    <div class="kpi-card kpi-lavender"><span class="kpi-label">Tổng đơn hàng</span><strong class="kpi-value">${stats?.total_orders || 0}</strong></div>
    <div class="kpi-card kpi-mint"><span class="kpi-label">Chờ xác nhận</span><strong class="kpi-value">${stats?.pending_orders || 0}</strong></div>
    <div class="kpi-card kpi-peach"><span class="kpi-label">SP hết hàng</span><strong class="kpi-value">${stats?.out_of_stock_count || 0}</strong></div>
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

function renderCategoryOptions() {
  const sel = document.getElementById('adminProdCategory');
  if (!sel) return;
  sel.innerHTML = state.categories
    .map((c) => `<option value="${S.escapeHTML(c.id)}">${S.escapeHTML(c.name)}</option>`)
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

function renderProducts() {
  renderCategoryOptions();
  const host = document.getElementById('adminProductList');
  if (state.products.length === 0) {
    host.innerHTML = '<div class="address-empty">Chưa có sản phẩm nào trong database.</div>';
    return;
  }
  host.innerHTML = state.products
    .map((p) => `
      <article class="admin-prod-row ${p.stock <= 0 ? 'is-out-of-stock' : ''}">
        <div class="admin-prod-thumb" style="background:${S.escapeHTML(p.bg)}">
          <img src="${S.escapeHTML(p.image)}" width="64" height="54" alt="${S.escapeHTML(p.name)}">
        </div>
        <div class="admin-prod-info">
          <strong>${S.escapeHTML(p.name)} <span class="stock-pill ${p.stock <= 0 ? 'is-out' : 'is-ok'}">${p.stock <= 0 ? 'Hết hàng' : `Khả dụng: ${p.stock}`}</span></strong>
          <span class="admin-prod-meta">SKU: ${S.escapeHTML(p.sku)} · ${S.escapeHTML(p.series)} · ${S.formatVND(p.price)}${p.salePrice ? ` (Gốc: ${S.formatVND(p.regularPrice)})` : ''} · ${S.escapeHTML(p.status)}</span>
        </div>
        <div class="admin-prod-actions">
          <a class="btn-outline btn-sm" href="product.html?id=${encodeURIComponent(p.slug || p.id)}" target="_blank" rel="noopener">Xem ↗</a>
          ${state.user?.isManager ? `<button type="button" class="btn-outline btn-sm" data-edit-prod="${S.escapeHTML(p.id)}">Sửa</button>
          <button type="button" class="btn-danger-sm" data-del-prod="${S.escapeHTML(p.id)}">Xóa</button>` : ''}
        </div>
      </article>
    `)
    .join('');
}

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
      const itemsText = (o.order_items || [])
        .map((it) => `${S.escapeHTML(it.product_name_snapshot)}${it.variant_snapshot ? ` (${S.escapeHTML(it.variant_snapshot)})` : ''} × ${it.quantity}`)
        .join(', ');

      return `
        <article class="order-card">
          <div class="order-card-head">
            <div>
              <p class="order-code">#${S.escapeHTML(o.order_code)} — ${S.escapeHTML(o.recipient_name)}</p>
              <p class="order-date">${S.formatDateTime(o.created_at)} · ${S.escapeHTML(o.recipient_phone)} · ${o.payment_method === 'vietqr' ? 'VietQR' : 'COD'} · <span class="pay-badge ${payMeta.className}">${S.escapeHTML(payMeta.label)}</span></p>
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
            ${nextStates.map((st) => `<button type="button" class="order-action-btn ${st === 'cancelled' || st === 'returned' ? 'order-action-danger' : 'order-action-primary'}" data-transition-order="${S.escapeHTML(o.id)}" data-next-status="${S.escapeHTML(st)}">→ ${S.escapeHTML(B.ORDER_STATUS_META[st]?.label || st)}</button>`).join('')}
            ${state.user?.isManager && o.payment_status !== 'paid' && o.order_status !== 'cancelled'
              ? `<button type="button" class="order-action-btn order-action-secondary" data-confirm-pay="${S.escapeHTML(o.id)}">✓ Xác nhận đã thanh toán</button>`
              : ''}
          </div>
        </article>
      `;
    })
    .join('');
}

function renderInventory() {
  const tbody = document.getElementById('adminInventoryBody');
  tbody.innerHTML = state.inventory
    .map((row) => {
      const avail = Math.max(0, Number(row.quantity) - Number(row.reserved_quantity));
      const label = `${row.products?.name || ''}${row.product_variants?.variant_value ? ` — ${row.product_variants.variant_value}` : ''}`;
      return `
        <tr>
          <td><strong>${S.escapeHTML(label)}</strong><br><small>${S.escapeHTML(row.product_variants?.sku || row.products?.sku || '')}</small></td>
          <td>${row.quantity}</td>
          <td>${row.reserved_quantity}</td>
          <td><span class="stock-pill ${avail <= 0 ? 'is-out' : 'is-ok'}">${avail}</span></td>
          <td>
            ${state.user?.isManager ? `<div class="inv-adjust-inline">
              <input type="number" class="inv-delta-input" data-inv-delta="${S.escapeHTML(row.id)}" value="10" style="width:72px">
              <button type="button" class="btn-outline btn-sm" data-inv-apply="${S.escapeHTML(row.id)}" data-pid="${S.escapeHTML(row.product_id)}" data-vid="${S.escapeHTML(row.variant_id || '')}">Cộng/Trừ</button>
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

function renderCustomers() {
  const tbody = document.getElementById('adminCustomersBody');
  if (!tbody) return;
  tbody.innerHTML = state.customers
    .map(
      (u) => `
        <tr>
          <td><strong>${S.escapeHTML(u.full_name || '—')}</strong></td>
          <td>${S.escapeHTML(u.email)}</td>
          <td>${u.orderCount}</td>
          <td>${S.formatVND(u.totalSpent)}</td>
          <td>
            ${state.user?.isOwner
              ? `<select class="admin-select" data-role-select="${S.escapeHTML(u.id)}">
                  ${['customer', 'staff', 'manager', 'owner'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${S.escapeHTML(B.ROLE_LABELS[r])}</option>`).join('')}
                </select>`
              : `<span class="admin-role-badge">${S.escapeHTML(B.ROLE_LABELS[u.role] || u.role)}</span>`}
          </td>
        </tr>
      `
    )
    .join('');
}

function renderSettings() {
  const s = state.settings;
  if (!s) return;
  document.getElementById('settingAnnouncement').value = s.announcement || '';
  document.getElementById('settingShippingFee').value = s.shipping_fee ?? 25000;
  document.getElementById('settingFreeShip').value = s.free_ship_threshold ?? 250000;
  document.getElementById('settingBankId').value = s.vietqr_bank_id || '';
  document.getElementById('settingBankName').value = s.vietqr_bank_name || '';
  document.getElementById('settingAccountNo').value = s.vietqr_account_no || '';
  document.getElementById('settingAccountName').value = s.vietqr_account_name || '';
  document.getElementById('settingContactEmail').value = s.contact_email || '';
  document.getElementById('settingPolicy').value = s.shipping_policy || '';
}

function renderAuditLogs() {
  const host = document.getElementById('adminAuditLogs');
  if (!host) return;
  host.innerHTML = state.auditLogs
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

// Event Listeners
document.getElementById('gateGoogleBtn').addEventListener('click', () => B.signInWithGoogle().catch((e) => showToast(B.friendlyError(e))));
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
    showToast(B.friendlyError(err));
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
  try {
    await B.saveAdminProduct({
      id,
      product: payload,
      gallery,
      videoUrl: document.getElementById('adminProdVideo').value.trim(),
      initialStock: document.getElementById('adminProdStock').value,
    });
    document.getElementById('adminProductForm').hidden = true;
    showToast('Đã lưu sản phẩm lên Supabase!');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err));
  }
});

document.getElementById('adminProductList').addEventListener('click', async (e) => {
  const edit = e.target.closest('[data-edit-prod]');
  if (edit) {
    const p = state.products.find((x) => x.id === edit.dataset.editProd);
    if (p) openProductEditor(p);
    return;
  }
  const del = e.target.closest('[data-del-prod]');
  if (del && window.confirm('Chắc chắn xóa sản phẩm này khỏi database?')) {
    try {
      await B.deleteAdminProduct(del.dataset.delProd);
      showToast('Đã xóa sản phẩm.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err));
    }
  }
});

document.getElementById('adminOrderSearch').addEventListener('input', loadAllAdminData);
document.getElementById('adminOrderStatusFilter').addEventListener('change', loadAllAdminData);

document.getElementById('adminOrderList').addEventListener('click', async (e) => {
  const tr = e.target.closest('[data-transition-order]');
  if (tr) {
    const note = window.prompt('Ghi chú cập nhật trạng thái (tùy chọn):', '') || '';
    try {
      await B.adminUpdateOrderStatus(tr.dataset.transitionOrder, tr.dataset.nextStatus, note);
      showToast('Đã cập nhật trạng thái đơn hàng.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err));
    }
    return;
  }
  const pay = e.target.closest('[data-confirm-pay]');
  if (pay) {
    const txCode = window.prompt('Nhập mã giao dịch ngân hàng (tùy chọn):', '') || '';
    try {
      await B.adminConfirmPayment(pay.dataset.confirmPay, txCode, 'Xác nhận thủ công bởi quản trị viên');
      showToast('Đã xác nhận thanh toán.');
      await loadAllAdminData();
    } catch (err) {
      showToast(B.friendlyError(err));
    }
  }
});

document.getElementById('adminInventoryBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-inv-apply]');
  if (!btn) return;
  const input = document.querySelector(`[data-inv-delta="${btn.dataset.invApply}"]`);
  const delta = Math.floor(Number(input?.value));
  if (!Number.isFinite(delta) || delta === 0) {
    showToast('Nhập số lượng khác 0 (dương để nhập thêm, âm để trừ).');
    return;
  }
  const note = window.prompt('Lý do điều chỉnh kho:', delta > 0 ? 'Nhập thêm hàng' : 'Điều chỉnh kiểm kê') || '';
  try {
    await B.adjustInventory(btn.dataset.pid, btn.dataset.vid || null, delta, delta > 0 ? 'restock' : 'adjustment', note);
    showToast('Đã cập nhật tồn kho.');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err));
  }
});

document.getElementById('adminCustomersBody').addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-role-select]');
  if (!sel) return;
  try {
    await B.setUserRole(sel.dataset.roleSelect, sel.value);
    showToast('Đã cập nhật vai trò người dùng.');
    await loadAllAdminData();
  } catch (err) {
    showToast(B.friendlyError(err));
  }
});

document.getElementById('adminSettingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await B.updateStoreSettings({
      announcement: document.getElementById('settingAnnouncement').value.trim(),
      shipping_fee: Number(document.getElementById('settingShippingFee').value) || 0,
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
    showToast(B.friendlyError(err));
  }
});

initAdmin();
if (B?.isConfigured()) {
  B.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') initAdmin();
  });
}
