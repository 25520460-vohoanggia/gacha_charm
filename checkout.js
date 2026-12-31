// Gacha Charm — Compact 4-Step Two-Column Checkout Page (checkout.js)
// Step 1: Recipient Info (compact 1-screen Desktop)
// Step 2: Shipping Method
// Step 3: Payment Method (COD / VietQR)
// Step 4: Payment Review Screen -> "Xác nhận thanh toán" -> order-confirmation.html
const S = window.GCShared;
const B = window.GCBackend;

const state = {
  step: 1,
  products: S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null)),
  shopSettings: { ...S.DEFAULT_SETTINGS, ...S.loadJSON(S.STORAGE_SETTINGS, {}) },
  rawSettings: null,
  cart: S.loadJSON(S.STORAGE_CART, {}),
  user: null,
  addresses: [],
  selectedAddrId: null,
  shippingMethod: 'standard',
  paymentMethod: 'cod',
  appliedCoupon: null,
  idempotencyKey: B?.makeIdempotencyKey ? B.makeIdempotencyKey() : '',
  isDirty: false,
  isSubmitting: false,
  vnLocations: [],
  vnPromise: null,
};

const toastRegion = document.getElementById('toastRegion');
function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = isError ? 'toast toast-error' : 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), isError ? 3400 : 2500);
}

// DOM Refs
const coLoading = document.getElementById('coLoading');
const coEmpty = document.getElementById('coEmpty');
const coForm = document.getElementById('coForm');
const coAuthBanner = document.getElementById('coAuthBanner');
const coSavedAddrWrap = document.getElementById('coSavedAddrWrap');
const coSavedAddrList = document.getElementById('coSavedAddrList');
const coSaveAddrCheckWrap = document.getElementById('coSaveAddrCheckWrap');
const coSaveAddrCheck = document.getElementById('coSaveAddrCheck');

const coFullName = document.getElementById('coFullName');
const coPhone = document.getElementById('coPhone');
const coEmail = document.getElementById('coEmail');
const coDistrict = document.getElementById('coDistrict');
const coDetail = document.getElementById('coDetail');
const coNote = document.getElementById('coNote');
const coProvinceInput = document.getElementById('coProvinceInput');
const coWardInput = document.getElementById('coWardInput');

const coStdFee = document.getElementById('coStdFee');
const coExpFee = document.getElementById('coExpFee');
const coCodInfo = document.getElementById('coCodInfo');
const coCodTotal = document.getElementById('coCodTotal');
const coVietQrPreview = document.getElementById('coVietQrPreview');
const coBankReadyNote = document.getElementById('coBankReadyNote');
const coReviewSummary = document.getElementById('coReviewSummary');

const coSummaryToggle = document.getElementById('coSummaryToggle');
const coSummaryBody = document.getElementById('coSummaryBody');
const coItemCount = document.getElementById('coItemCount');
const coSummaryToggleTotal = document.getElementById('coSummaryToggleTotal');
const coItemsList = document.getElementById('coItemsList');
const coStockWarn = document.getElementById('coStockWarn');
const coCouponInput = document.getElementById('coCouponInput');
const coApplyCouponBtn = document.getElementById('coApplyCouponBtn');
const coCouponMsg = document.getElementById('coCouponMsg');
const coSubtotal = document.getElementById('coSubtotal');
const coShipping = document.getElementById('coShipping');
const coDiscountRow = document.getElementById('coDiscountRow');
const coDiscountCode = document.getElementById('coDiscountCode');
const coDiscountAmt = document.getElementById('coDiscountAmt');
const coGrandTotal = document.getElementById('coGrandTotal');
const coSubmitError = document.getElementById('coSubmitError');
const coConfirmPayBtn = document.getElementById('coConfirmPayBtn');
const coSideActionBtn = document.getElementById('coSideActionBtn');

const coMobileBar = document.getElementById('coMobileBar');
const coMobileTotal = document.getElementById('coMobileTotal');
const coMobileActionBtn = document.getElementById('coMobileActionBtn');

const coLeaveOverlay = document.getElementById('coLeaveOverlay');
let pendingLeaveHref = '';

function getShippingFee() {
  const n = Number(state.shopSettings.shippingFee);
  return Number.isFinite(n) && n >= 0 ? n : 25000;
}
function getExpressFee() {
  const n = Number(state.shopSettings.expressShippingFee);
  return Number.isFinite(n) && n >= 0 ? n : 40000;
}
function getFreeShipThreshold() {
  const n = Number(state.shopSettings.freeShipThreshold);
  return Number.isFinite(n) && n >= 0 ? n : 250000;
}

function getCartEntries() {
  return Object.entries(state.cart || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([cartKey, qty]) => {
      const { productId, color } = S.parseCartKey(cartKey);
      const product = state.products.find((p) => p.id === productId || p.slug === productId);
      return { cartKey, productId, color, product, qty: Math.floor(Number(qty)) };
    })
    .filter((it) => it.product);
}

function composeAddress({ detail, ward, district, province }) {
  return [detail, ward, district, province].map((s) => String(s || '').trim()).filter(Boolean).join(', ');
}

function normalizeVN(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
}

function loadVNLocations() {
  if (state.vnLocations.length > 0) return Promise.resolve(state.vnLocations);
  if (state.vnPromise) return state.vnPromise;
  state.vnPromise = fetch('assets/data/vn-locations.json')
    .then((r) => r.json())
    .then((data) => {
      state.vnLocations = Array.isArray(data) ? data : [];
      return state.vnLocations;
    })
    .catch(() => []);
  return state.vnPromise;
}

// Searchable Province & Ward Comboboxes
function setupLocationCombo() {
  const pWrap = document.querySelector('[data-combo="co-province"]');
  const wWrap = document.querySelector('[data-combo="co-ward"]');
  const pList = pWrap.querySelector('.combo-list');
  const pToggle = pWrap.querySelector('.combo-toggle');
  const wList = wWrap.querySelector('.combo-list');
  const wToggle = wWrap.querySelector('.combo-toggle');
  let selectedProvince = '';
  let selectedWard = '';

  const closeList = (list, inp) => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const syncWard = () => {
    const enabled = Boolean(selectedProvince);
    coWardInput.disabled = !enabled;
    wToggle.disabled = !enabled;
    coWardInput.placeholder = enabled ? 'Tìm phường / xã' : 'Chọn tỉnh trước';
  };

  function renderOptions(list, inp, items, cur, onPick) {
    list.innerHTML = items.length === 0
      ? '<li class="combo-empty">Không tìm thấy kết quả phù hợp</li>'
      : items.slice(0, 120).map((it) => `<li class="combo-option ${it === cur ? 'is-selected' : ''}" role="option" data-value="${S.escapeHTML(it)}">${S.escapeHTML(it)}</li>`).join('');
    list.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
    list.onmousedown = (e) => {
      const opt = e.target.closest('.combo-option');
      if (!opt) return;
      e.preventDefault();
      onPick(opt.dataset.value);
    };
  }

  async function openProvs(q) {
    await loadVNLocations();
    const nq = normalizeVN(q);
    const items = state.vnLocations.map((p) => p.name).filter((n) => !nq || normalizeVN(n).includes(nq));
    renderOptions(pList, coProvinceInput, items, selectedProvince, (name) => {
      if (selectedProvince !== name) { selectedProvince = name; selectedWard = ''; coWardInput.value = ''; }
      coProvinceInput.value = name;
      closeList(pList, coProvinceInput);
      syncWard();
      markDirty();
    });
  }

  async function openWards(q) {
    if (!selectedProvince) return;
    await loadVNLocations();
    const found = state.vnLocations.find((p) => p.name === selectedProvince);
    const nq = normalizeVN(q);
    const items = (found?.wards || []).filter((n) => !nq || normalizeVN(n).includes(nq));
    renderOptions(wList, coWardInput, items, selectedWard, (name) => {
      selectedWard = name;
      coWardInput.value = name;
      closeList(wList, coWardInput);
      markDirty();
    });
  }

  coProvinceInput.addEventListener('focus', () => openProvs(''));
  coProvinceInput.addEventListener('input', () => {
    if (coProvinceInput.value !== selectedProvince) { selectedProvince = ''; selectedWard = ''; coWardInput.value = ''; syncWard(); }
    openProvs(coProvinceInput.value);
  });
  coProvinceInput.addEventListener('blur', () => setTimeout(() => closeList(pList, coProvinceInput), 140));
  pToggle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (!pList.hidden) closeList(pList, coProvinceInput);
    else { coProvinceInput.focus(); openProvs(''); }
  });

  coWardInput.addEventListener('focus', () => openWards(''));
  coWardInput.addEventListener('input', () => { if (coWardInput.value !== selectedWard) selectedWard = ''; openWards(coWardInput.value); });
  coWardInput.addEventListener('blur', () => setTimeout(() => closeList(wList, coWardInput), 140));
  wToggle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (!selectedProvince) return;
    if (!wList.hidden) closeList(wList, coWardInput);
    else { coWardInput.focus(); openWards(''); }
  });

  document.addEventListener('click', (e) => {
    if (!pWrap.contains(e.target)) closeList(pList, coProvinceInput);
    if (!wWrap.contains(e.target)) closeList(wList, coWardInput);
  });

  return {
    getValue() {
      const exactProv = state.vnLocations.find((p) => p.name === selectedProvince)?.name
        || state.vnLocations.find((p) => normalizeVN(p.name) === normalizeVN(coProvinceInput.value))?.name
        || '';
      const provObj = state.vnLocations.find((p) => p.name === exactProv);
      const exactWard = provObj?.wards.find((w) => w === selectedWard)
        || provObj?.wards.find((w) => normalizeVN(w) === normalizeVN(coWardInput.value))
        || '';
      return { province: exactProv, ward: exactWard };
    },
    setValue(province, ward) {
      selectedProvince = province || '';
      coProvinceInput.value = selectedProvince;
      syncWard();
      selectedWard = ward || '';
      coWardInput.value = selectedWard;
    },
  };
}
const locationCombo = setupLocationCombo();

function markDirty() { state.isDirty = true; }
function setFieldError(name, msg) {
  const el = document.querySelector(`[data-co-error="${name}"]`);
  if (el) el.textContent = msg || '';
}

function validateStep1() {
  ['fullName', 'phone', 'email', 'province', 'ward', 'detail'].forEach((f) => setFieldError(f, ''));
  const fullName = coFullName.value.trim();
  const phone = coPhone.value.trim();
  const email = coEmail.value.trim();
  const { province, ward } = locationCombo.getValue();
  const detail = coDetail.value.trim();

  const errs = {
    fullName: fullName.length < 2 ? 'Vui lòng nhập họ tên.' : '',
    phone: !B.isValidVNPhone(phone) ? 'SĐT VN chưa hợp lệ.' : '',
    email: email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Email chưa đúng.' : '',
    province: !province ? 'Chọn tỉnh / TP.' : '',
    ward: !ward ? 'Chọn phường / xã.' : '',
    detail: detail.length < 3 ? 'Nhập số nhà, đường.' : '',
  };

  Object.entries(errs).forEach(([k, v]) => setFieldError(k, v));
  const firstBad = Object.entries(errs).find(([, v]) => Boolean(v));
  if (firstBad) {
    const map = { fullName: coFullName, phone: coPhone, email: coEmail, province: coProvinceInput, ward: coWardInput, detail: coDetail };
    map[firstBad[0]]?.focus?.();
    return false;
  }
  return true;
}

function renderReviewSummary() {
  const { province, ward } = locationCombo.getValue();
  const addr = composeAddress({ detail: coDetail.value.trim(), ward, district: coDistrict.value.trim(), province });
  const shipText = state.shippingMethod === 'express' ? 'Giao nhanh ưu tiên (1–2 ngày)' : 'Giao hàng tiêu chuẩn (2–5 ngày)';
  const payText = state.paymentMethod === 'vietqr' ? 'Chuyển khoản ngân hàng (VietQR)' : 'Thanh toán khi nhận hàng (COD)';
  coReviewSummary.innerHTML = `
    <div class="co-rev-card">
      <h4>Người nhận &amp; địa chỉ</h4>
      <p><strong>${S.escapeHTML(coFullName.value.trim())}</strong> · ${S.escapeHTML(coPhone.value.trim())}${coEmail.value.trim() ? ` · ${S.escapeHTML(coEmail.value.trim())}` : ''}</p>
      <p>${S.escapeHTML(addr)}${coNote.value.trim() ? `<br><small>Ghi chú: ${S.escapeHTML(coNote.value.trim())}</small>` : ''}</p>
    </div>
    <div class="co-rev-card">
      <h4>Vận chuyển &amp; thanh toán</h4>
      <p><strong>Vận chuyển:</strong> ${shipText}</p>
      <p><strong>Thanh toán:</strong> ${payText}</p>
    </div>
  `;
}

const CO_STEP_LABELS = {
  1: 'Thông tin',
  2: 'Vận chuyển',
  3: 'Thanh toán',
  4: 'Xác nhận',
};

function goToStep(nextStep) {
  state.step = Math.max(1, Math.min(4, Number(nextStep) || 1));

  // Toggle visible step card on left
  document.querySelectorAll('[data-co-step]').forEach((sec) => {
    sec.hidden = Number(sec.dataset.coStep) !== state.step;
  });

  // Update horizontal progress bar
  const pct = state.step * 25;
  const label = CO_STEP_LABELS[state.step] || '';
  const currentTextEl = document.getElementById('coProgCurrentText');
  const pctEl = document.getElementById('coProgPercent');
  const fillEl = document.getElementById('coProgFill');
  const trackEl = document.getElementById('coProgTrack');

  if (currentTextEl) currentTextEl.textContent = `Bước ${state.step}/4 · ${label}`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fillEl) {
    fillEl.style.width = `${pct}%`;
    fillEl.classList.toggle('is-complete', state.step === 4);
  }
  if (trackEl) {
    trackEl.setAttribute('aria-valuenow', String(state.step));
    trackEl.setAttribute('aria-valuetext', `Bước ${state.step} trên 4: ${label}`);
  }

  document.querySelectorAll('[data-prog-step]').forEach((li) => {
    const n = Number(li.dataset.progStep);
    li.classList.toggle('is-done', n < state.step);
    li.classList.toggle('is-active', n === state.step);
    if (n === state.step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });

  if (state.step === 4) {
    renderReviewSummary();
  }
  renderSummary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function advanceStep() {
  if (state.step === 1) {
    loadVNLocations().then(() => {
      if (validateStep1()) goToStep(2);
    });
    return;
  }
  if (state.step === 2) { goToStep(3); return; }
  if (state.step === 3) { goToStep(4); return; }
  if (state.step === 4) { coForm.requestSubmit(); }
}

function renderSavedAddresses() {
  if (!state.user || state.addresses.length === 0) {
    coSavedAddrWrap.hidden = true;
    return;
  }
  coSavedAddrWrap.hidden = false;
  coSavedAddrList.innerHTML = state.addresses
    .slice(0, 3)
    .map((a) => {
      const active = a.id === state.selectedAddrId;
      return `
        <button type="button" class="saved-addr-option ${active ? 'is-selected' : ''}" data-pick-addr="${S.escapeHTML(a.id)}">
          <strong>${S.escapeHTML(a.label || 'Nhà riêng')}</strong> · ${S.escapeHTML(a.recipient_name)}<br>
          ${S.escapeHTML(a.ward || '')}, ${S.escapeHTML(a.province || '')}
        </button>
      `;
    })
    .join('');
}

function applyAddress(a) {
  if (!a) return;
  state.selectedAddrId = a.id;
  coFullName.value = a.recipient_name || '';
  coPhone.value = a.phone || '';
  locationCombo.setValue(a.province || '', a.ward || '');
  coDetail.value = a.detail || '';
  coSaveAddrCheck.checked = false;
  renderSavedAddresses();
}

function renderSummary() {
  const entries = getCartEntries();
  if (entries.length === 0) {
    coForm.hidden = true;
    coMobileBar.hidden = true;
    coEmpty.hidden = false;
    return;
  }
  coEmpty.hidden = true;
  coForm.hidden = false;
  coMobileBar.hidden = false;

  const totalQty = entries.reduce((s, it) => s + it.qty, 0);
  const subtotal = entries.reduce((s, it) => s + it.product.price * it.qty, 0);
  const stdShip = subtotal >= getFreeShipThreshold() ? 0 : getShippingFee();
  const expShip = getExpressFee();
  const shipping = state.shippingMethod === 'express' ? expShip : stdShip;
  const discount = state.appliedCoupon?.code
    ? Math.min(subtotal, Math.max(0, Number(state.appliedCoupon.discount_amount) || 0))
    : 0;
  const grandTotal = Math.max(0, subtotal + shipping - discount);

  coStdFee.textContent = stdShip === 0 ? 'Miễn phí' : S.formatVND(stdShip);
  coExpFee.textContent = S.formatVND(expShip);

  coItemCount.textContent = `${totalQty} sản phẩm`;
  coSubtotal.textContent = S.formatVND(subtotal);
  coShipping.textContent = shipping === 0 ? 'Miễn phí' : S.formatVND(shipping);
  coGrandTotal.textContent = S.formatVND(grandTotal);
  coSummaryToggleTotal.textContent = S.formatVND(grandTotal);
  coMobileTotal.textContent = S.formatVND(grandTotal);
  coCodTotal.textContent = S.formatVND(grandTotal);

  if (discount > 0 && state.appliedCoupon?.code) {
    coDiscountRow.hidden = false;
    coDiscountCode.textContent = state.appliedCoupon.code;
    coDiscountAmt.textContent = `-${S.formatVND(discount)}`;
  } else {
    coDiscountRow.hidden = true;
  }

  coItemsList.innerHTML = entries
    .map(({ product, color, qty }) => {
      const stock = S.getProductStock(product);
      const invalid = stock === 0 || S.getProductQtyInCart(state.cart, product.id) > stock;
      return `
        <div class="co-item-row ${invalid ? 'is-invalid' : ''}">
          <div class="co-item-thumb" style="background:${S.escapeHTML(product.bg)}">
            <img src="${S.escapeHTML(product.image)}" width="56" height="56" alt="${S.escapeHTML(product.name)}">
            <span class="co-item-qty-pill">${qty}</span>
          </div>
          <div class="co-item-meta">
            <strong>${S.escapeHTML(product.name)}</strong>
            <span>${S.formatVND(product.price)} / cái${color ? ` · Màu: ${S.escapeHTML(color)}` : ''}</span>
            ${invalid ? `<small class="co-item-err">${stock === 0 ? 'Đã hết hàng' : `Chỉ còn ${stock} SP`}</small>` : ''}
          </div>
          <strong class="co-item-line-total">${S.formatVND(product.price * qty)}</strong>
        </div>
      `;
    })
    .join('');

  const hasStockIssue = entries.some(({ product }) => {
    const stock = S.getProductStock(product);
    return stock === 0 || S.getProductQtyInCart(state.cart, product.id) > stock;
  });
  if (hasStockIssue) {
    coStockWarn.textContent = 'Có sản phẩm hết hàng hoặc vượt tồn kho. Vui lòng quay lại giỏ hàng điều chỉnh.';
    coStockWarn.hidden = false;
  } else {
    coStockWarn.hidden = true;
  }

  const sideLabel = state.isSubmitting
    ? 'Đang xử lý...'
    : state.step === 4
      ? 'Xác nhận thanh toán'
      : 'Tiếp tục →';

  coSideActionBtn.textContent = sideLabel;
  coSideActionBtn.disabled = hasStockIssue || state.isSubmitting;
  coMobileActionBtn.textContent = sideLabel;
  coMobileActionBtn.disabled = hasStockIssue || state.isSubmitting;
  coConfirmPayBtn.textContent = state.isSubmitting ? 'Đang xử lý...' : 'Xác nhận thanh toán';
  coConfirmPayBtn.disabled = hasStockIssue || state.isSubmitting;

  coCodInfo.hidden = state.paymentMethod !== 'cod';
  coVietQrPreview.hidden = state.paymentMethod !== 'vietqr';
  const hasBank = Boolean(state.rawSettings?.vietqr_bank_id && state.rawSettings?.vietqr_account_no);
  coBankReadyNote.textContent = hasBank
    ? `Ngân hàng nhận: ${state.rawSettings.vietqr_bank_name || state.rawSettings.vietqr_bank_id} · Sẽ hiển thị mã QR thật ngay sau khi bấm xác nhận.`
    : 'Lưu ý: Cửa hàng chưa cấu hình số tài khoản VietQR trong Admin → Cài đặt.';
}

async function applyCoupon() {
  const code = coCouponInput.value.trim().toUpperCase();
  if (!code) {
    state.appliedCoupon = null;
    coCouponMsg.textContent = 'Đã bỏ mã giảm giá.';
    coCouponMsg.style.color = '';
    coCouponMsg.hidden = false;
    renderSummary();
    return;
  }
  if (!B?.isConfigured()) {
    coCouponMsg.textContent = 'Chưa kết nối Supabase để kiểm tra mã giảm giá.';
    coCouponMsg.style.color = '#c81e3a';
    coCouponMsg.hidden = false;
    return;
  }
  const subtotal = getCartEntries().reduce((s, it) => s + it.product.price * it.qty, 0);
  try {
    const res = await B.validateCoupon(code, subtotal);
    if (!res?.valid) {
      state.appliedCoupon = null;
      coCouponMsg.textContent = res?.message || 'Mã giảm giá không hợp lệ.';
      coCouponMsg.style.color = '#c81e3a';
      coCouponMsg.hidden = false;
    } else {
      state.appliedCoupon = res;
      coCouponInput.value = res.code;
      coCouponMsg.textContent = `Đã áp dụng ${res.code} (-${S.formatVND(res.discount_amount)}).`;
      coCouponMsg.style.color = '#0a7c3a';
      coCouponMsg.hidden = false;
    }
  } catch (err) {
    coCouponMsg.textContent = B.friendlyError(err);
    coCouponMsg.style.color = '#c81e3a';
    coCouponMsg.hidden = false;
  }
  renderSummary();
}

async function handleSubmit(e) {
  e.preventDefault();
  if (state.isSubmitting) return;
  if (state.step < 4) { advanceStep(); return; }

  await loadVNLocations();
  if (!validateStep1()) { goToStep(1); return; }

  if (!B?.isConfigured()) {
    coSubmitError.textContent = 'Chưa cấu hình Supabase backend. Không thể tạo đơn hàng thật.';
    coSubmitError.hidden = false;
    return;
  }
  if (!state.user) {
    coSubmitError.textContent = 'Vui lòng đăng nhập tài khoản trước khi xác nhận thanh toán.';
    coSubmitError.hidden = false;
    coAuthBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const entries = getCartEntries();
  if (entries.length === 0) { renderSummary(); return; }

  state.isSubmitting = true;
  renderSummary();
  coSubmitError.hidden = true;

  const fullName = coFullName.value.trim();
  const phone = coPhone.value.trim();
  const { province, ward } = locationCombo.getValue();
  const district = coDistrict.value.trim();
  const detail = coDetail.value.trim();
  const shippingAddress = composeAddress({ detail, ward, district, province });
  const couponCode = state.appliedCoupon?.code || coCouponInput.value.trim().toUpperCase();
  const note = coNote.value.trim();

  try {
    if (coSaveAddrCheck.checked) {
      await B.saveAddress({
        label: 'Nhà riêng',
        fullName,
        phone,
        province,
        ward,
        detail: [detail, district].filter(Boolean).join(', '),
        isDefault: state.addresses.length === 0,
      }).catch(() => {});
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
      shippingAddress,
      shippingMethod: state.shippingMethod,
      paymentMethod: state.paymentMethod,
      couponCode,
      note,
      idempotencyKey: state.idempotencyKey,
    });

    state.isDirty = false;
    state.cart = {};
    S.saveJSON(S.STORAGE_CART, state.cart);
    window.location.href = `order-confirmation.html?code=${encodeURIComponent(result.order_code)}`;
  } catch (err) {
    coSubmitError.textContent = B.friendlyError(err);
    coSubmitError.hidden = false;
    showToast(B.friendlyError(err), true);
  } finally {
    state.isSubmitting = false;
    renderSummary();
  }
}

async function bootstrap() {
  loadVNLocations();
  if (B?.isConfigured()) {
    try {
      const [settings, prodRes, userCtx] = await Promise.all([
        B.fetchStoreSettings().catch(() => null),
        B.fetchProducts({ sort: 'newest' }),
        B.getCurrentUserContext().catch(() => null),
      ]);
      if (settings) {
        state.rawSettings = settings;
        state.shopSettings = {
          announcement: settings.announcement || S.DEFAULT_SETTINGS.announcement,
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
        coAuthBanner.hidden = true;
        coSaveAddrCheckWrap.hidden = false;
        if (!coFullName.value && userCtx.name) coFullName.value = userCtx.name;
        if (!coPhone.value && userCtx.phone) coPhone.value = userCtx.phone;
        if (!coEmail.value && userCtx.email) coEmail.value = userCtx.email;

        const addrs = await B.fetchAddresses().catch(() => []);
        state.addresses = addrs;
        const def = addrs.find((a) => a.is_default) || addrs[0];
        if (def) applyAddress(def);
      } else {
        coAuthBanner.hidden = false;
        coSaveAddrCheckWrap.hidden = true;
      }
    } catch (err) {
      showToast(B.friendlyError(err), true);
    }
  } else {
    coAuthBanner.hidden = false;
  }

  if (window.matchMedia('(max-width: 960px)').matches) {
    coSummaryBody.hidden = true;
    coSummaryToggle.setAttribute('aria-expanded', 'false');
  }

  coLoading.hidden = true;
  goToStep(1);
}

// Event Listeners
coForm.addEventListener('submit', handleSubmit);
coSideActionBtn.addEventListener('click', advanceStep);
coMobileActionBtn.addEventListener('click', advanceStep);

coForm.addEventListener('click', (e) => {
  const next = e.target.closest('[data-next-step]');
  if (next) {
    const target = Number(next.dataset.nextStep);
    if (state.step === 1) {
      loadVNLocations().then(() => { if (validateStep1()) goToStep(target); });
    } else {
      goToStep(target);
    }
    return;
  }
  const prev = e.target.closest('[data-prev-step]');
  if (prev) goToStep(Number(prev.dataset.prevStep));
});

coApplyCouponBtn.addEventListener('click', applyCoupon);
coCouponInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); }
});

[coFullName, coPhone, coEmail, coDistrict, coDetail, coNote].forEach((el) => {
  el.addEventListener('input', markDirty);
});

coForm.addEventListener('change', (e) => {
  if (e.target.name === 'shippingMethod') {
    state.shippingMethod = e.target.value === 'express' ? 'express' : 'standard';
    document.querySelectorAll('[data-ship-card]').forEach((c) => c.classList.toggle('is-selected', c.dataset.shipCard === state.shippingMethod));
    renderSummary();
  }
  if (e.target.name === 'paymentMethod') {
    state.paymentMethod = e.target.value === 'vietqr' ? 'vietqr' : 'cod';
    document.querySelectorAll('[data-pay-card]').forEach((c) => c.classList.toggle('is-selected', c.dataset.payCard === state.paymentMethod));
    renderSummary();
  }
});

coSavedAddrList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick-addr]');
  if (!btn) return;
  const found = state.addresses.find((a) => a.id === btn.dataset.pickAddr);
  if (found) applyAddress(found);
});

coSummaryToggle.addEventListener('click', () => {
  const willOpen = coSummaryBody.hidden;
  coSummaryBody.hidden = !willOpen;
  coSummaryToggle.setAttribute('aria-expanded', String(willOpen));
});

document.getElementById('coGoogleSignInBtn').addEventListener('click', () => {
  if (!B?.isConfigured()) { showToast('Chưa kết nối Supabase backend.', true); return; }
  B.signInWithGoogle(window.location.href).catch((e) => showToast(B.friendlyError(e), true));
});

// Unsaved-changes guard
window.addEventListener('beforeunload', (e) => {
  if (state.isDirty && !state.isSubmitting) { e.preventDefault(); e.returnValue = ''; }
});
document.querySelectorAll('[data-leave-guard]').forEach((link) => {
  link.addEventListener('click', (e) => {
    if (!state.isDirty || state.isSubmitting) return;
    e.preventDefault();
    pendingLeaveHref = link.getAttribute('href');
    coLeaveOverlay.hidden = false;
  });
});
document.getElementById('coLeaveCloseBtn').addEventListener('click', () => { coLeaveOverlay.hidden = true; });
document.getElementById('coLeaveStayBtn').addEventListener('click', () => { coLeaveOverlay.hidden = true; });
document.getElementById('coLeaveConfirmBtn').addEventListener('click', () => {
  state.isDirty = false;
  window.location.href = pendingLeaveHref || 'index.html';
});

bootstrap();
