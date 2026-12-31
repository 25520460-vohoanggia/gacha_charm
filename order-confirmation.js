// Gacha Charm — Order Confirmation & VietQR Payment Page (order-confirmation.js)
const S = window.GCShared;
const B = window.GCBackend;

const params = new URLSearchParams(window.location.search);
const orderCode = String(params.get('code') || '').trim().toUpperCase();

const toastRegion = document.getElementById('toastRegion');
function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = isError ? 'toast toast-error' : 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function copyText(value, label) {
  navigator.clipboard?.writeText(String(value || '')).then(
    () => showToast(`Đã sao chép ${label}: ${value}`),
    () => showToast('Không thể sao chép tự động, vui lòng bôi đen để copy.', true)
  );
}

const ocLoading = document.getElementById('ocLoading');
const ocError = document.getElementById('ocError');
const ocErrorTitle = document.getElementById('ocErrorTitle');
const ocErrorMsg = document.getElementById('ocErrorMsg');
const ocContent = document.getElementById('ocContent');

function showError(title, msg) {
  ocLoading.hidden = true;
  ocContent.hidden = true;
  ocErrorTitle.textContent = title;
  ocErrorMsg.textContent = msg;
  ocError.hidden = false;
}

function renderOrder(order, settings) {
  const statusMeta = B.ORDER_STATUS_META[order.order_status] || { label: order.order_status, className: 'status-placed' };
  const payMeta = B.PAYMENT_STATUS_META[order.payment_status] || { label: order.payment_status, className: 'pay-unpaid' };
  const isWaitingVietQr = order.payment_method === 'vietqr' && order.payment_status !== 'paid' && order.order_status !== 'cancelled' && order.order_status !== 'refunded';

  const progPay = document.getElementById('ocProgPay');
  const progDone = document.getElementById('ocProgDone');
  if (isWaitingVietQr) {
    progPay.className = 'co-prog-step is-active';
    progDone.className = 'co-prog-step';
  } else {
    progPay.className = 'co-prog-step is-done';
    progPay.querySelector('.co-prog-num').textContent = '✓';
    progDone.className = 'co-prog-step is-active';
  }

  const icon = document.getElementById('ocIcon');
  icon.textContent = '✓';
  icon.className = isWaitingVietQr ? 'oc-icon is-pending' : 'oc-icon is-success';

  const badge = document.getElementById('ocStatusBadge');
  badge.textContent = isWaitingVietQr ? `${statusMeta.label} · ${payMeta.label}` : statusMeta.label;
  badge.className = `order-status ${statusMeta.className}`;

  document.getElementById('ocTitle').textContent = 'Đặt hàng thành công, cảm ơn quý khách!';
  document.getElementById('ocSubtitle').textContent = isWaitingVietQr
    ? `Quý khách vui lòng quét mã VietQR bên dưới để chuyển khoản cho đơn #${order.order_code}. Trạng thái thanh toán giữ "Chờ thanh toán" đến khi cửa hàng xác nhận.`
    : `Cảm ơn ${order.recipient_name}! Gacha Charm sẽ sớm đóng gói và giao hàng tới quý khách.`;

  document.getElementById('ocOrderCode').textContent = `#${order.order_code}`;
  document.getElementById('ocCopyCodeBtn').onclick = () => copyText(order.order_code, 'mã đơn');

  // VietQR payment panel
  const qrPanel = document.getElementById('ocVietQrPanel');
  if (isWaitingVietQr) {
    qrPanel.hidden = false;
    const payBadge = document.getElementById('ocPayBadge');
    payBadge.textContent = payMeta.label;
    payBadge.className = `pay-badge ${payMeta.className}`;

    const qrUrl = B.buildVietQrUrl(settings, order.total_amount, order.order_code);
    const qrImg = document.getElementById('ocQrImg');
    const qrMissing = document.getElementById('ocQrMissing');
    if (qrUrl) {
      qrImg.src = qrUrl;
      qrImg.hidden = false;
      qrMissing.hidden = true;
    } else {
      qrImg.hidden = true;
      qrMissing.hidden = false;
    }

    const bankDetails = document.getElementById('ocBankDetails');
    const accNo = settings?.vietqr_account_no || '';
    bankDetails.innerHTML = `
      <div class="oc-bank-row"><span>Ngân hàng</span><strong>${S.escapeHTML(settings?.vietqr_bank_name || settings?.vietqr_bank_id || 'Chưa cấu hình')}</strong></div>
      <div class="oc-bank-row"><span>Chủ tài khoản</span><strong>${S.escapeHTML(settings?.vietqr_account_name || 'Chưa cấu hình')}</strong></div>
      <div class="oc-bank-row"><span>Số tài khoản</span><div class="copy-row"><strong><code>${S.escapeHTML(accNo || '—')}</code></strong>${accNo ? `<button type="button" class="btn-outline btn-xs" data-copy="${S.escapeHTML(accNo)}" data-copy-lbl="STK">Copy</button>` : ''}</div></div>
      <div class="oc-bank-row"><span>Số tiền</span><div class="copy-row"><strong>${S.formatVND(order.total_amount)}</strong><button type="button" class="btn-outline btn-xs" data-copy="${S.escapeHTML(String(Math.round(Number(order.total_amount) || 0)))}" data-copy-lbl="số tiền">Copy</button></div></div>
      <div class="oc-bank-row"><span>Nội dung CK</span><div class="copy-row"><strong><code>${S.escapeHTML(order.order_code)}</code></strong><button type="button" class="btn-outline btn-xs" data-copy="${S.escapeHTML(order.order_code)}" data-copy-lbl="nội dung CK">Copy</button></div></div>
    `;
    bankDetails.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.dataset.copy, btn.dataset.copyLbl));
    });
  } else {
    qrPanel.hidden = true;
  }

  document.getElementById('ocRecipient').innerHTML = `
    <strong>${S.escapeHTML(order.recipient_name)}</strong><br>
    ${S.escapeHTML(order.recipient_phone)}<br>
    ${S.escapeHTML(order.shipping_address)}
    ${order.note ? `<br><small>Ghi chú: ${S.escapeHTML(order.note)}</small>` : ''}
  `;

  document.getElementById('ocPaymentMeta').innerHTML = `
    <div><strong>Phương thức:</strong> ${order.payment_method === 'vietqr' ? 'Chuyển khoản ngân hàng (VietQR)' : 'Thanh toán khi nhận hàng (COD)'}</div>
    <div><strong>Trạng thái thanh toán:</strong> <span class="pay-badge ${payMeta.className}">${S.escapeHTML(payMeta.label)}</span></div>
    <div><strong>Vận chuyển:</strong> ${order.shipping_method === 'express' ? 'Giao nhanh ưu tiên' : 'Giao hàng tiêu chuẩn'}</div>
    <div><strong>Thời gian đặt:</strong> ${S.formatDateTime(order.created_at)}</div>
  `;

  document.getElementById('ocItems').innerHTML = (order.order_items || [])
    .map((it) => `
      <div class="co-item-row">
        <div class="co-item-thumb" style="background:#FFF8E7">
          <img src="${S.escapeHTML(it.image_snapshot || 'assets/illustrations/gallery/spec-acrylic.svg')}" width="56" height="56" alt="${S.escapeHTML(it.product_name_snapshot)}">
          <span class="co-item-qty-pill">${it.quantity}</span>
        </div>
        <div class="co-item-meta">
          <strong>${S.escapeHTML(it.product_name_snapshot)}</strong>
          <span>${S.formatVND(it.unit_price)} / cái${it.variant_snapshot ? ` · ${S.escapeHTML(it.variant_snapshot)}` : ''}</span>
        </div>
        <strong class="co-item-line-total">${S.formatVND(it.line_total)}</strong>
      </div>
    `)
    .join('');

  document.getElementById('ocSubtotal').textContent = S.formatVND(order.subtotal);
  document.getElementById('ocShipping').textContent = Number(order.shipping_fee) === 0 ? 'Miễn phí' : S.formatVND(order.shipping_fee);
  if (Number(order.discount_amount) > 0) {
    document.getElementById('ocDiscountRow').hidden = false;
    document.getElementById('ocDiscount').textContent = `-${S.formatVND(order.discount_amount)}`;
  } else {
    document.getElementById('ocDiscountRow').hidden = true;
  }
  document.getElementById('ocTotal').textContent = S.formatVND(order.total_amount);

  ocLoading.hidden = true;
  ocError.hidden = true;
  ocContent.hidden = false;
}

async function loadConfirmation() {
  if (!orderCode) {
    showError('Thiếu mã đơn hàng', 'Đường dẫn xác nhận cần có mã đơn hàng hợp lệ (?code=GC-...).');
    return;
  }
  if (!B?.isConfigured()) {
    showError('Chưa kết nối backend', 'Không thể xác minh đơn hàng khi chưa cấu hình Supabase.');
    return;
  }

  try {
    const [settings, orders] = await Promise.all([
      B.fetchStoreSettings().catch(() => null),
      B.fetchMyOrders(),
    ]);
    const match = (orders || []).find((o) => String(o.order_code || '').toUpperCase() === orderCode);
    if (!match) {
      showError('Không tìm thấy đơn hàng', `Không tìm thấy mã đơn #${orderCode} trong tài khoản hiện tại. Vui lòng đăng nhập đúng tài khoản đặt hàng.`);
      return;
    }
    renderOrder(match, settings);
  } catch (err) {
    showError('Không thể tải đơn hàng', B.friendlyError(err));
  }
}

document.getElementById('ocCheckPayBtn')?.addEventListener('click', async () => {
  showToast('Đang kiểm tra trạng thái từ hệ thống...');
  await loadConfirmation();
});

loadConfirmation();
