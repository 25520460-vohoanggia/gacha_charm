// Gacha Charm — Dedicated Product Detail Page (product.html)
const S = window.GCShared;
const B = window.GCBackend;

const params = new URLSearchParams(window.location.search);
const productId = String(params.get('id') || '').trim();

const state = {
  products: S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null)),
  shopSettings: { ...S.DEFAULT_SETTINGS, ...S.loadJSON(S.STORAGE_SETTINGS, {}) },
  cart: S.loadJSON(S.STORAGE_CART, {}),
  wishlist: S.loadJSON(S.STORAGE_WISH, []),
  orders: S.loadJSON(S.STORAGE_ORDERS, []),
  user: S.loadJSON(S.STORAGE_USER, null),
  product: null,
  slides: [], // [{ type: 'image', src, alt } | { type: 'youtube'|'video', src, thumb?, label }]
  slideIndex: 0,
  selectedColor: '',
  qty: 1,
};

// DOM refs
const announcementText = document.getElementById('announcementText');
const cartBadge = document.getElementById('cartBadge');
const ordersBadge = document.getElementById('ordersBadge');
const accountBtnIcon = document.getElementById('accountBtnIcon');
const accountBtnAvatar = document.getElementById('accountBtnAvatar');
const openAdminHeaderBtn = document.getElementById('openAdminHeaderBtn');

const pdBreadcrumbCat = document.getElementById('pdBreadcrumbCat');
const pdBreadcrumbName = document.getElementById('pdBreadcrumbName');
const pdLoading = document.getElementById('pdLoading');
const pdNotFound = document.getElementById('pdNotFound');
const pdLayout = document.getElementById('pdLayout');
const pdStage = document.getElementById('pdStage');
const pdStageContent = document.getElementById('pdStageContent');
const pdStageBadge = document.getElementById('pdStageBadge');
const pdCounter = document.getElementById('pdCounter');
const pdZoomBtn = document.getElementById('pdZoomBtn');
const pdPrevBtn = document.getElementById('pdPrevBtn');
const pdNextBtn = document.getElementById('pdNextBtn');
const pdThumbs = document.getElementById('pdThumbs');
const pdGalleryHint = document.getElementById('pdGalleryHint');

const pdSeries = document.getElementById('pdSeries');
const pdWishBtn = document.getElementById('pdWishBtn');
const pdTitle = document.getElementById('pdTitle');
const pdPrice = document.getElementById('pdPrice');
const pdStockPill = document.getElementById('pdStockPill');
const pdDesc = document.getElementById('pdDesc');
const pdColorBlock = document.getElementById('pdColorBlock');
const pdSelectedColorLabel = document.getElementById('pdSelectedColorLabel');
const pdColorGrid = document.getElementById('pdColorGrid');
const pdInCartNote = document.getElementById('pdInCartNote');
const pdQtyMinus = document.getElementById('pdQtyMinus');
const pdQtyInput = document.getElementById('pdQtyInput');
const pdQtyPlus = document.getElementById('pdQtyPlus');
const pdSubtotal = document.getElementById('pdSubtotal');
const pdStockAlert = document.getElementById('pdStockAlert');
const pdAddBtn = document.getElementById('pdAddBtn');
const pdBuyNowBtn = document.getElementById('pdBuyNowBtn');
const pdSpecs = document.getElementById('pdSpecs');
const pdShippingInfo = document.getElementById('pdShippingInfo');
const pdRelatedSection = document.getElementById('pdRelatedSection');
const pdRelatedGrid = document.getElementById('pdRelatedGrid');

const pdLightbox = document.getElementById('pdLightbox');
const pdLightboxImg = document.getElementById('pdLightboxImg');
const pdLightboxStage = document.getElementById('pdLightboxStage');
const pdLightboxCounter = document.getElementById('pdLightboxCounter');
const pdLightboxPrev = document.getElementById('pdLightboxPrev');
const pdLightboxNext = document.getElementById('pdLightboxNext');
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
  }, actionHref ? 3400 : 2400);
}

function getVisibleProducts() {
  return state.products.filter((p) => p.visible !== false);
}

function syncHeaderUI() {
  if (announcementText) {
    announcementText.textContent = state.shopSettings.announcement || S.DEFAULT_SETTINGS.announcement;
  }

  // Cart total count
  const cartCount = Object.values(state.cart || {}).reduce((sum, q) => sum + (Number(q) > 0 ? Math.floor(Number(q)) : 0), 0);
  cartBadge.textContent = cartCount;
  cartBadge.hidden = cartCount === 0;

  // Active orders count
  const activeOrders = state.orders.filter((o) => o.status !== 'delivered').length;
  ordersBadge.textContent = activeOrders;
  ordersBadge.hidden = activeOrders === 0;

  // Account icon / avatar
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

  // Manager button (only for verified Google primary/secondary manager)
  if (openAdminHeaderBtn) {
    openAdminHeaderBtn.hidden = !S.isShopManager(state.user, state.shopSettings);
  }
}

function buildSlides(product) {
  const gallery = S.getProductGallery(product);
  const slides = gallery.map((src, i) => ({
    type: 'image',
    src,
    alt: `${product.name} — Ảnh ${i + 1}`,
  }));
  const video = S.parseVideoEmbed(product.videoUrl);
  if (video) {
    slides.push({
      type: video.type,
      src: video.src,
      thumb: video.thumb || '',
      label: video.label || 'Video',
    });
  }
  return slides;
}

function renderStage() {
  const product = state.product;
  if (!product || state.slides.length === 0) return;

  const slide = state.slides[state.slideIndex] || state.slides[0];
  const out = S.isOutOfStock(product);
  pdStage.style.background = product.bg || '#CAC4FA';
  pdStage.classList.toggle('is-out-of-stock', out);

  // Clear previous slide (also stops playing YouTube iframe / video immediately)
  pdStageContent.innerHTML = '';

  if (slide.type === 'youtube') {
    pdStageContent.classList.remove('is-flush');
    const iframe = document.createElement('iframe');
    iframe.className = 'pd-video-frame';
    iframe.src = slide.src;
    iframe.title = `${product.name} — Video xem trước`;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.loading = 'lazy';
    pdStageContent.appendChild(iframe);
    pdZoomBtn.hidden = true;
    pdCounter.textContent = `Video · ${state.slideIndex + 1}/${state.slides.length}`;
  } else if (slide.type === 'video') {
    pdStageContent.classList.remove('is-flush');
    const video = document.createElement('video');
    video.className = 'pd-video-el';
    video.src = slide.src;
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    pdStageContent.appendChild(video);
    pdZoomBtn.hidden = true;
    pdCounter.textContent = `Video · ${state.slideIndex + 1}/${state.slides.length}`;
  } else {
    const img = document.createElement('img');
    const isSpecCard = /\/gallery\/spec-/.test(slide.src);
    img.className = isSpecCard ? 'pd-stage-img is-spec-card' : 'pd-stage-img';
    img.src = slide.src;
    img.alt = slide.alt;
    img.addEventListener('click', openLightbox);
    pdStageContent.classList.toggle('is-flush', isSpecCard);
    pdStageContent.appendChild(img);
    pdZoomBtn.hidden = false;
    pdCounter.textContent = `${state.slideIndex + 1} / ${state.slides.length}`;
  }

  // Stage badge (always show HẾT HÀNG when out; show promo badge only on slide 1 to avoid overlapping detail photos)
  if (out) {
    pdStageBadge.textContent = 'HẾT HÀNG';
    pdStageBadge.className = 'product-badge pd-stage-badge badge-out-of-stock';
    pdStageBadge.hidden = false;
  } else if (product.badge && state.slideIndex === 0) {
    pdStageBadge.textContent = product.badge;
    pdStageBadge.className = 'product-badge pd-stage-badge';
    pdStageBadge.hidden = false;
  } else {
    pdStageBadge.hidden = true;
  }

  // Prev/next controls
  const singleSlide = state.slides.length <= 1;
  pdPrevBtn.hidden = singleSlide;
  pdNextBtn.hidden = singleSlide;
  pdGalleryHint.hidden = singleSlide;

  // Thumbs
  pdThumbs.hidden = singleSlide;
  pdThumbs.innerHTML = state.slides
    .map((item, idx) => {
      const active = idx === state.slideIndex;
      if (item.type === 'youtube' || item.type === 'video') {
        return `
          <button type="button" class="pd-thumb pd-thumb-video ${active ? 'is-active' : ''}" role="tab" aria-selected="${active}" data-slide-idx="${idx}" aria-label="Xem video sản phẩm">
            ${item.thumb ? `<img src="${S.escapeHTML(item.thumb)}" alt="Video xem trước">` : `<span class="pd-video-placeholder">MP4</span>`}
            <span class="pd-thumb-play" aria-hidden="true">▶</span>
          </button>
        `;
      }
      return `
        <button type="button" class="pd-thumb ${active ? 'is-active' : ''}" role="tab" aria-selected="${active}" data-slide-idx="${idx}" style="background:${S.escapeHTML(product.bg || '#FFF8E7')}" aria-label="Xem ảnh ${idx + 1}">
          <img src="${S.escapeHTML(item.src)}" alt="${S.escapeHTML(item.alt)}">
        </button>
      `;
    })
    .join('');
}

function goToSlide(nextIndex) {
  if (state.slides.length === 0) return;
  const len = state.slides.length;
  state.slideIndex = ((nextIndex % len) + len) % len;
  renderStage();
}

function setStockAlert(message) {
  if (!message) {
    pdStockAlert.hidden = true;
    pdStockAlert.textContent = '';
    return;
  }
  pdStockAlert.textContent = message;
  pdStockAlert.hidden = false;
}

function updateStockAndQtyUI() {
  const product = state.product;
  if (!product) return;

  const stock = S.getProductStock(product);
  const inCart = S.getProductQtyInCart(state.cart, product.id);
  const remaining = Math.max(0, stock - inCart);

  if (stock === 0) {
    pdStockPill.textContent = 'Hết hàng';
    pdStockPill.className = 'pd-stock-pill is-out';
    pdInCartNote.hidden = true;
    state.qty = 0;
    pdQtyInput.value = '0';
    pdQtyInput.disabled = true;
    pdQtyMinus.disabled = true;
    pdQtyPlus.disabled = true;
    pdSubtotal.textContent = S.formatVND(0);
    pdAddBtn.disabled = true;
    pdAddBtn.textContent = 'Hết hàng';
    pdBuyNowBtn.disabled = true;
    pdBuyNowBtn.textContent = 'Hết hàng';
    setStockAlert('Sản phẩm hiện đã hết hàng. Vui lòng quay lại sau!');
    return;
  }

  pdStockPill.textContent = `Còn ${stock} sản phẩm`;
  pdStockPill.className = stock <= 3 ? 'pd-stock-pill is-low' : 'pd-stock-pill is-ok';

  if (inCart > 0) {
    pdInCartNote.textContent = `Đã có ${inCart} trong giỏ`;
    pdInCartNote.hidden = false;
  } else {
    pdInCartNote.hidden = true;
  }

  const maxAllowed = remaining > 0 ? remaining : 0;

  if (maxAllowed === 0) {
    state.qty = 0;
    pdQtyInput.value = '0';
    pdQtyInput.disabled = true;
    pdQtyMinus.disabled = true;
    pdQtyPlus.disabled = true;
    pdSubtotal.textContent = S.formatVND(0);
    pdAddBtn.disabled = true;
    pdAddBtn.textContent = 'Đã đạt tối đa tồn kho';
    pdBuyNowBtn.disabled = false;
    pdBuyNowBtn.textContent = 'Tới giỏ hàng';
    setStockAlert(`Số lượng không đủ (bạn đã thêm đủ ${stock} sản phẩm hiện có vào giỏ hàng).`);
    return;
  }

  if (state.qty < 1) state.qty = 1;
  if (state.qty > maxAllowed) state.qty = maxAllowed;

  pdQtyInput.disabled = false;
  pdQtyInput.min = '1';
  pdQtyInput.max = String(maxAllowed);
  pdQtyInput.value = String(state.qty);
  pdQtyMinus.disabled = state.qty <= 1;
  pdQtyPlus.disabled = false;
  pdSubtotal.textContent = S.formatVND(product.price * state.qty);
  pdAddBtn.disabled = false;
  pdAddBtn.textContent = 'Thêm vào giỏ hàng';
  pdBuyNowBtn.disabled = false;
  pdBuyNowBtn.textContent = 'Mua ngay';
}

function renderColors() {
  const product = state.product;
  const showColors = S.shouldShowColorSelector(product);
  if (!showColors) {
    pdColorBlock.hidden = true;
    state.selectedColor = '';
    return;
  }

  const colors = S.getProductColors(product);
  if (!state.selectedColor || !colors.some((c) => c.name === state.selectedColor)) {
    state.selectedColor = colors[0].name;
  }

  pdColorBlock.hidden = false;
  pdSelectedColorLabel.textContent = state.selectedColor;
  pdColorGrid.innerHTML = colors
    .map((c) => {
      const active = c.name === state.selectedColor;
      return `
        <button type="button" class="pd-color-chip ${active ? 'is-active' : ''}" role="radio" aria-checked="${active}" data-color-name="${S.escapeHTML(c.name)}">
          <span class="pd-color-dot" style="background:${S.escapeHTML(c.hex)}" aria-hidden="true"></span>
          <span>${S.escapeHTML(c.name)}</span>
        </button>
      `;
    })
    .join('');
}

function renderRelated() {
  const related = getVisibleProducts().filter((p) => p.id !== state.product?.id).slice(0, 3);
  if (related.length === 0) {
    pdRelatedSection.hidden = true;
    return;
  }
  pdRelatedSection.hidden = false;
  pdRelatedGrid.innerHTML = related
    .map((p) => {
      const out = S.isOutOfStock(p);
      const badgeHTML = out
        ? '<span class="product-badge badge-out-of-stock">HẾT HÀNG</span>'
        : p.badge
          ? `<span class="product-badge">${S.escapeHTML(p.badge)}</span>`
          : '';
      return `
        <article class="product-card ${out ? 'is-out-of-stock' : ''}">
          <div class="product-media" style="background:${S.escapeHTML(p.bg)}">
            <a class="product-media-btn" href="product.html?id=${encodeURIComponent(p.id)}" aria-label="Xem ${S.escapeHTML(p.name)}">
              <img class="product-img" src="${S.escapeHTML(p.image)}" width="306" height="254" alt="${S.escapeHTML(p.name)}">
            </a>
            ${badgeHTML}
          </div>
          <div class="product-info">
            <p class="product-series">${S.escapeHTML(p.series)}</p>
            <a class="product-title-btn" href="product.html?id=${encodeURIComponent(p.id)}">${S.escapeHTML(p.name)}</a>
            <div class="product-bottom">
              <p class="product-price">${S.formatVND(p.price)}</p>
              <span class="pd-mini-stock ${out ? 'is-out' : ''}">${out ? 'Hết hàng' : `Còn ${S.getProductStock(p)}`}</span>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderWishlistBtn() {
  if (!state.product) return;
  const liked = state.wishlist.includes(state.product.id);
  pdWishBtn.classList.toggle('is-liked', liked);
  pdWishBtn.setAttribute('aria-pressed', String(liked));
  pdWishBtn.setAttribute('aria-label', liked ? `Bỏ yêu thích ${state.product.name}` : `Yêu thích ${state.product.name}`);
}

function renderProductPage() {
  syncHeaderUI();
  if (pdLoading) pdLoading.hidden = true;

  const product = getVisibleProducts().find((p) => p.id === productId || p.slug === productId);
  state.product = product || null;

  if (!product) {
    document.title = 'Không tìm thấy sản phẩm — Gacha Charm';
    pdBreadcrumbName.textContent = 'Không tìm thấy';
    pdLayout.hidden = true;
    pdRelatedSection.hidden = true;
    pdNotFound.hidden = false;
    return;
  }

  document.title = `${product.name} — Gacha Charm`;
  pdNotFound.hidden = true;
  pdLayout.hidden = false;

  const catLabel = product.category === 'hero' ? 'Siêu nhân' : 'Game Gacha';
  pdBreadcrumbCat.textContent = catLabel;
  pdBreadcrumbCat.href = `category.html?cat=${encodeURIComponent(product.category)}`;
  pdBreadcrumbName.textContent = product.name;

  pdSeries.textContent = product.series;
  pdTitle.textContent = product.name;
  const skuEl = document.getElementById('pdSku');
  if (skuEl) {
    skuEl.textContent = product.sku ? `SKU: ${product.sku}` : '';
    skuEl.hidden = !product.sku;
  }
  pdPrice.textContent = S.formatVND(product.price);
  const regEl = document.getElementById('pdRegularPrice');
  if (regEl) {
    const showReg = Number(product.regularPrice) > Number(product.price);
    regEl.textContent = showReg ? S.formatVND(product.regularPrice) : '';
    regEl.hidden = !showReg;
  }
  pdDesc.textContent = product.description || 'Móc khóa acrylic sưu tầm chính hãng Gacha Charm.';

  const specs = Array.isArray(product.specs) && product.specs.length > 0
    ? product.specs
    : ['Chất liệu: Acrylic trong suốt dày 3mm, in 2 mặt', 'Khoen hợp kim chắc chắn'];
  pdSpecs.innerHTML = specs.map((line) => `<li>${S.escapeHTML(line)}</li>`).join('');

  const shipFee = Number(state.shopSettings.shippingFee);
  const freeShip = Number(state.shopSettings.freeShipThreshold);
  pdShippingInfo.textContent = `Đồng giá ${S.formatVND(Number.isFinite(shipFee) ? shipFee : 25000)} toàn quốc · Miễn phí ship từ ${S.formatVND(Number.isFinite(freeShip) ? freeShip : 250000)}.`;

  state.slides = buildSlides(product);
  if (state.slideIndex >= state.slides.length) state.slideIndex = 0;

  renderStage();
  renderWishlistBtn();
  renderColors();
  updateStockAndQtyUI();
  renderRelated();
}

function getImageSlidesOnly() {
  return state.slides.filter((s) => s.type === 'image');
}

function openLightbox() {
  const slide = state.slides[state.slideIndex];
  if (!slide || slide.type !== 'image') return;
  const imgSlides = getImageSlidesOnly();
  const pos = imgSlides.findIndex((s) => s.src === slide.src);
  pdLightboxStage.style.background = state.product?.bg || '#FFF8E7';
  pdLightboxImg.src = slide.src;
  pdLightboxImg.alt = slide.alt;
  pdLightboxCounter.textContent = `${pos + 1} / ${imgSlides.length}`;
  pdLightboxPrev.hidden = imgSlides.length <= 1;
  pdLightboxNext.hidden = imgSlides.length <= 1;
  pdLightbox.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  pdLightbox.hidden = true;
  document.body.style.overflow = '';
}

function stepLightbox(delta) {
  const imgSlides = getImageSlidesOnly();
  if (imgSlides.length <= 1) return;
  const curIdx = imgSlides.findIndex((s) => s.src === pdLightboxImg.getAttribute('src'));
  const next = imgSlides[((curIdx + delta) % imgSlides.length + imgSlides.length) % imgSlides.length];
  pdLightboxImg.src = next.src;
  pdLightboxImg.alt = next.alt;
  const nextIdx = imgSlides.findIndex((s) => s.src === next.src);
  pdLightboxCounter.textContent = `${nextIdx + 1} / ${imgSlides.length}`;
  const mainIdx = state.slides.findIndex((s) => s.src === next.src);
  if (mainIdx >= 0) goToSlide(mainIdx);
}

function addCurrentToCart(redirectToCheckout = false) {
  // Never overwrite live Supabase products with legacy localStorage defaults
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null));
  }
  state.cart = S.loadJSON(S.STORAGE_CART, {});
  const freshProduct = state.products.find((p) => p.id === productId || p.slug === productId);
  if (!freshProduct || freshProduct.visible === false) {
    renderProductPage();
    return;
  }
  state.product = freshProduct;

  const stock = S.getProductStock(freshProduct);
  if (stock === 0) {
    updateStockAndQtyUI();
    showToast('Sản phẩm đã hết hàng');
    return;
  }

  const remaining = S.getRemainingStockForAdd(freshProduct, state.cart);
  if (remaining === 0) {
    updateStockAndQtyUI();
    if (redirectToCheckout) {
      window.location.href = 'index.html?open=checkout';
      return;
    }
    showToast('Số lượng không đủ');
    return;
  }

  const desiredQty = Math.max(1, Math.floor(Number(state.qty) || 1));
  if (desiredQty > remaining) {
    state.qty = remaining;
    updateStockAndQtyUI();
    setStockAlert(`Số lượng không đủ. Hiện chỉ có thể thêm tối đa ${remaining} sản phẩm.`);
    showToast('Số lượng không đủ');
    return;
  }

  const colorToSave = S.shouldShowColorSelector(freshProduct) ? state.selectedColor : '';
  const cartKey = S.makeCartKey(freshProduct.id, colorToSave);
  state.cart[cartKey] = (Number(state.cart[cartKey]) || 0) + desiredQty;
  S.saveJSON(S.STORAGE_CART, state.cart);
  if (B?.isConfigured() && state.user?.id) {
    const entries = Object.entries(state.cart || {})
      .filter(([, q]) => Number(q) > 0)
      .map(([k, q]) => {
        const parsed = S.parseCartKey(k);
        const prod = state.products.find((x) => x.id === parsed.productId);
        const v = parsed.color && Array.isArray(prod?.variants) ? prod.variants.find((item) => item.name === parsed.color) : null;
        return { productId: parsed.productId, variantId: v?.id || null, quantity: Math.floor(Number(q)) };
      });
    B.syncCartSnapshot(entries).catch(() => {});
  }
  syncHeaderUI();
  setStockAlert('');
  state.qty = 1;
  updateStockAndQtyUI();

  if (redirectToCheckout) {
    window.location.href = 'index.html?open=checkout';
    return;
  }

  const label = colorToSave ? `${freshProduct.name} (${colorToSave})` : freshProduct.name;
  showToast(`Đã thêm ${desiredQty} × ${label} vào giỏ`, 'index.html?open=cart', 'Xem giỏ →');
}

// Event Listeners
const pdMobileBackBtn = document.getElementById('pdMobileBackBtn');
if (pdMobileBackBtn) {
  pdMobileBackBtn.addEventListener('click', () => {
    try {
      if (window.history.length > 1 && document.referrer && new URL(document.referrer).origin === window.location.origin) {
        window.history.back();
        return;
      }
    } catch {
      // fall through to storefront
    }
    window.location.href = 'index.html#san-pham';
  });
}

pdPrevBtn.addEventListener('click', () => goToSlide(state.slideIndex - 1));
pdNextBtn.addEventListener('click', () => goToSlide(state.slideIndex + 1));
pdZoomBtn.addEventListener('click', openLightbox);

pdThumbs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-slide-idx]');
  if (!btn) return;
  goToSlide(Number(btn.dataset.slideIdx));
});

// Touch swipe support on main gallery stage
let touchStartX = 0;
pdStage.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches?.[0]?.screenX || 0;
}, { passive: true });
pdStage.addEventListener('touchend', (e) => {
  const touchEndX = e.changedTouches?.[0]?.screenX || 0;
  const diff = touchEndX - touchStartX;
  if (Math.abs(diff) > 42 && state.slides.length > 1) {
    goToSlide(diff < 0 ? state.slideIndex + 1 : state.slideIndex - 1);
  }
}, { passive: true });

// Color selector
pdColorGrid.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-color-name]');
  if (!chip || !state.product) return;
  state.selectedColor = chip.dataset.colorName;
  renderColors();
  const picked = S.getProductColors(state.product).find((c) => c.name === state.selectedColor);
  if (picked && picked.imageIndex !== null && picked.imageIndex < state.slides.length) {
    goToSlide(picked.imageIndex);
  }
});

// Quantity selector with strict stock clamping
pdQtyMinus.addEventListener('click', () => {
  if (!state.product) return;
  setStockAlert('');
  state.qty = Math.max(1, state.qty - 1);
  updateStockAndQtyUI();
});

pdQtyPlus.addEventListener('click', () => {
  if (!state.product) return;
  const remaining = S.getRemainingStockForAdd(state.product, state.cart);
  if (remaining <= 0) {
    updateStockAndQtyUI();
    return;
  }
  if (state.qty >= remaining) {
    state.qty = remaining;
    updateStockAndQtyUI();
    setStockAlert(`Số lượng không đủ. Tối đa bạn có thể chọn là ${remaining} sản phẩm.`);
    showToast('Số lượng không đủ');
    return;
  }
  setStockAlert('');
  state.qty += 1;
  updateStockAndQtyUI();
});

pdQtyInput.addEventListener('input', () => {
  if (!state.product) return;
  const remaining = S.getRemainingStockForAdd(state.product, state.cart);
  const raw = Math.floor(Number(pdQtyInput.value));
  if (!Number.isFinite(raw) || raw < 1) {
    state.qty = 1;
    setStockAlert('');
    pdSubtotal.textContent = S.formatVND(state.product.price * state.qty);
    return;
  }
  if (raw > remaining) {
    state.qty = remaining;
    pdQtyInput.value = String(remaining);
    setStockAlert(`Số lượng không đủ. Hiện chỉ có thể đặt tối đa ${remaining} sản phẩm.`);
    showToast('Số lượng không đủ');
  } else {
    state.qty = raw;
    setStockAlert('');
  }
  pdQtyMinus.disabled = state.qty <= 1;
  pdSubtotal.textContent = S.formatVND(state.product.price * state.qty);
});

pdQtyInput.addEventListener('blur', () => {
  if (!state.product) return;
  const remaining = S.getRemainingStockForAdd(state.product, state.cart);
  if (remaining <= 0) return;
  if (!Number.isFinite(state.qty) || state.qty < 1) state.qty = 1;
  if (state.qty > remaining) state.qty = remaining;
  updateStockAndQtyUI();
});

pdWishBtn.addEventListener('click', () => {
  if (!state.product) return;
  const idx = state.wishlist.indexOf(state.product.id);
  if (idx >= 0) {
    state.wishlist.splice(idx, 1);
    showToast(`Đã bỏ "${state.product.name}" khỏi yêu thích`);
  } else {
    state.wishlist.push(state.product.id);
    showToast(`Đã lưu "${state.product.name}" vào yêu thích`);
  }
  S.saveJSON(S.STORAGE_WISH, state.wishlist);
  renderWishlistBtn();
});

pdAddBtn.addEventListener('click', () => addCurrentToCart(false));
pdBuyNowBtn.addEventListener('click', () => addCurrentToCart(true));

// Lightbox events
document.getElementById('pdLightboxClose').addEventListener('click', closeLightbox);
pdLightboxPrev.addEventListener('click', () => stepLightbox(-1));
pdLightboxNext.addEventListener('click', () => stepLightbox(1));
pdLightbox.addEventListener('click', (e) => {
  if (e.target === pdLightbox) closeLightbox();
});

// Keyboard navigation
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !pdLightbox.hidden) {
    closeLightbox();
    return;
  }
  if (!pdLightbox.hidden) {
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (state.slides.length > 1) {
    if (e.key === 'ArrowLeft') goToSlide(state.slideIndex - 1);
    if (e.key === 'ArrowRight') goToSlide(state.slideIndex + 1);
  }
});

// Live sync with storefront & admin across tabs
window.addEventListener('storage', () => {
  state.cart = S.loadJSON(S.STORAGE_CART, {});
  state.wishlist = S.loadJSON(S.STORAGE_WISH, []);
  if (!B?.isConfigured()) {
    state.products = S.sanitizeProducts(S.loadJSON(S.STORAGE_PRODUCTS, null));
    state.shopSettings = { ...S.DEFAULT_SETTINGS, ...S.loadJSON(S.STORAGE_SETTINGS, {}) };
    state.orders = S.loadJSON(S.STORAGE_ORDERS, []);
    state.user = S.loadJSON(S.STORAGE_USER, null);
  }
  setStockAlert('');
  renderProductPage();
});

async function bootstrapProductBackend() {
  if (!B?.isConfigured()) {
    renderProductPage();
    return;
  }
  // Show clean loading skeleton instead of flashing "Không tìm thấy sản phẩm" while Supabase responds
  if (pdLoading) pdLoading.hidden = false;
  pdNotFound.hidden = true;
  pdLayout.hidden = true;
  pdRelatedSection.hidden = true;
  syncHeaderUI();

  try {
    const [settings, prod, prodRes, userCtx] = await Promise.all([
      B.fetchStoreSettings().catch(() => null),
      B.fetchProductBySlugOrId(productId).catch(() => null),
      B.fetchProducts({ sort: 'newest' }).catch(() => null),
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
    if (prod && !state.products.some((p) => p.id === prod.id)) {
      state.products.unshift(prod);
    }
    state.user = userCtx;
    if (userCtx) {
      const orders = await B.fetchMyOrders().catch(() => []);
      state.orders = orders.map((o) => ({ status: o.order_status }));
    }
    renderProductPage();
  } catch (err) {
    showToast(B.friendlyError(err));
    renderProductPage();
  }
}

bootstrapProductBackend();
