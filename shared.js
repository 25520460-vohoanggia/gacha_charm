// Gacha Charm — Shared constants, product schema helpers, stock & auth utilities
(function (globalScope) {
  const MAX_GALLERY_IMAGES = 5;
  const DEFAULT_SAMPLE_STOCK = 10;

  const SAMPLE_GALLERY_EXTRAS = [
    'assets/illustrations/gallery/spec-acrylic.svg',
    'assets/illustrations/gallery/spec-clasp.svg',
    'assets/illustrations/gallery/spec-pack.svg',
  ];

  const PRODUCT_TAG_OPTIONS = [
    { key: 'moc-cap', label: 'Móc cặp / Balo' },
    { key: 'moc-dien-thoai', label: 'Móc điện thoại' },
    { key: 'moc-chia-khoa', label: 'Móc chìa khóa' },
    { key: 'qua-tang', label: 'Quà tặng' },
  ];

  const MEGA_MENU_DATA = {
    keychains: {
      label: 'Móc khóa',
      columns: [
        {
          title: 'Theo công dụng',
          items: [
            { label: 'Móc cặp / Balo', cat: 'all', tag: 'moc-cap' },
            { label: 'Móc điện thoại', cat: 'all', tag: 'moc-dien-thoai' },
            { label: 'Móc chìa khóa', cat: 'all', tag: 'moc-chia-khoa' },
            { label: 'Quà tặng', cat: 'all', tag: 'qua-tang', accent: true },
          ],
        },
        {
          title: 'Nổi bật',
          items: [
            { label: 'Hàng mới về', cat: 'all', sort: 'newest' },
            { label: 'Bán chạy nhất', cat: 'all', badge: 'BÁN CHẠY' },
            { label: 'Giá dễ sưu tầm', cat: 'all', sort: 'price-asc' },
            { label: 'Xem tất cả móc khóa', cat: 'all' },
          ],
        },
        {
          title: 'Theo thể loại',
          items: [
            { label: 'Game Gacha', cat: 'gacha' },
            { label: 'Siêu nhân / Tokusatsu', cat: 'hero' },
            { label: 'Yêu thích của bạn', cat: 'wishlist' },
          ],
        },
        {
          title: 'Theo vũ trụ',
          items: [
            { label: 'Genshin Impact', cat: 'gacha', series: 'Genshin Impact' },
            { label: 'Honkai: Star Rail', cat: 'gacha', series: 'Honkai: Star Rail' },
            { label: 'Kamen Rider', cat: 'hero', series: 'Kamen Rider' },
            { label: 'Super Sentai', cat: 'hero', series: 'Super Sentai' },
          ],
        },
      ],
    },
  };

  const DEFAULT_PRODUCTS = [
    {
      id: 'furina',
      name: 'Móc khóa Furina',
      series: 'Genshin Impact',
      category: 'gacha',
      price: 25000,
      stock: DEFAULT_SAMPLE_STOCK,
      badge: 'MỚI',
      bg: '#CAC4FA',
      image: 'assets/illustrations/furina.svg',
      gallery: ['assets/illustrations/furina.svg', ...SAMPLE_GALLERY_EXTRAS],
      videoUrl: '',
      colors: [],
      tags: ['moc-cap', 'moc-dien-thoai', 'qua-tang'],
      featuredRank: 1,
      newestRank: 1,
      description: 'Móc khóa chibi Furina phong cách acrylic trong suốt với mũ chóp lễ phục và viền cắt sắc nét.',
      specs: [
        'Chất liệu: Acrylic trong suốt dày 3mm, in 2 mặt',
        'Kích thước charm: khoảng 6 × 4.5 cm',
        'Khoen tròn hợp kim mạ bạc chắc chắn',
      ],
    },
    {
      id: 'kafka',
      name: 'Móc khóa Kafka',
      series: 'Honkai: Star Rail',
      category: 'gacha',
      price: 25000,
      stock: DEFAULT_SAMPLE_STOCK,
      badge: null,
      bg: '#F8C9DC',
      image: 'assets/illustrations/kafka.svg',
      gallery: ['assets/illustrations/kafka.svg', ...SAMPLE_GALLERY_EXTRAS],
      videoUrl: '',
      colors: [],
      tags: ['moc-cap', 'moc-chia-khoa', 'qua-tang'],
      featuredRank: 2,
      newestRank: 2,
      description: 'Phiên bản Kafka sắc sảo trong tà áo khoác đỏ rượu và kính râm đặc trưng, phù hợp treo balo hoặc chìa khóa.',
      specs: [
        'Chất liệu: Acrylic trong suốt dày 3mm, chống xước',
        'Kích thước charm: khoảng 6.5 × 4.2 cm',
        'Màu sắc bám sát minh họa chibi gốc',
      ],
    },
    {
      id: 'kamen-rider-w',
      name: 'Móc khóa Kamen Rider W',
      series: 'Kamen Rider',
      category: 'hero',
      price: 25000,
      stock: DEFAULT_SAMPLE_STOCK,
      badge: 'BÁN CHẠY',
      bg: '#C9EBCD',
      image: 'assets/illustrations/kamen-rider-w.svg',
      gallery: ['assets/illustrations/kamen-rider-w.svg', ...SAMPLE_GALLERY_EXTRAS],
      videoUrl: '',
      colors: [],
      tags: ['moc-chia-khoa', 'moc-cap'],
      featuredRank: 3,
      newestRank: 3,
      description: 'CycloneJoker với tông xanh đen đối xứng, khăn choàng bay và mắt kép đỏ nổi bật trong lớp cắt acrylic dày.',
      specs: [
        'Chất liệu: Acrylic cao cấp dày 3mm, ép viền mịn',
        'Kích thước charm: khoảng 6.2 × 4.8 cm',
        'Móc khóa vòng kép hạn chế tuột khi di chuyển',
      ],
    },
    {
      id: 'gokai-red',
      name: 'Móc khóa Gokai Red',
      series: 'Super Sentai',
      category: 'hero',
      price: 25000,
      stock: DEFAULT_SAMPLE_STOCK,
      badge: null,
      bg: '#F6D2B9',
      image: 'assets/illustrations/gokai-red.svg',
      gallery: ['assets/illustrations/gokai-red.svg', ...SAMPLE_GALLERY_EXTRAS],
      videoUrl: '',
      colors: [],
      tags: ['moc-chia-khoa', 'moc-dien-thoai', 'qua-tang'],
      featuredRank: 4,
      newestRank: 4,
      description: 'Đội trưởng hải tặc đỏ rực từ Kaizoku Sentai Gokaiger với dáng đứng tự tin và chi tiết mũ hải tặc rõ nét.',
      specs: [
        'Chất liệu: Acrylic trong suốt dày 3mm, in UV bền màu',
        'Kích thước charm: khoảng 6 × 4.5 cm',
        'Phù hợp sưu tầm theo bộ hoặc làm quà tặng fan Tokusatsu',
      ],
    },
  ];

  const DEFAULT_SETTINGS = {
    announcement: 'BỘ SƯU TẬP MÓC KHÓA GACHA & SIÊU NHÂN',
    shippingFee: 25000,
    freeShipThreshold: 250000,
    ownerEmails: [], // Danh sách email quản lý phụ (vogia0302@gmail.com luôn là Quản lý chính mặc định)
  };

  // Email Google mặc định luôn giữ quyền Quản lý chính (phải xác thực qua Google OAuth)
  const PRIMARY_OWNER_EMAIL = 'vogia0302@gmail.com';

  // Chỉ dùng Client ID công khai — KHÔNG bao giờ đặt Client Secret ở frontend.
  const GOOGLE_CONFIG = {
    clientId: '964154904162-bihj6stdrd026o46u1ij5bjii3a25p6e.apps.googleusercontent.com',
  };

  const STORAGE_CART = 'gacha_charm_cart_v1';
  const STORAGE_WISH = 'gacha_charm_wishlist_v1';
  const STORAGE_ORDERS = 'gacha_charm_orders_v1';
  const STORAGE_USER = 'gacha_charm_user_v1';
  const STORAGE_ADDRESSES = 'gacha_charm_addresses_v1';
  const STORAGE_PRODUCTS = 'gacha_charm_products_v1';
  const STORAGE_SETTINGS = 'gacha_charm_settings_v1';

  const ORDER_STATUS_META = {
    placed: { label: 'Đã đặt hàng', className: 'status-placed' },
    shipping: { label: 'Đang vận chuyển', className: 'status-shipping' },
    returning: { label: 'Đang được trả lại kho', className: 'status-returning' },
    delivered: { label: 'Đã giao', className: 'status-delivered' },
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => {
      const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return map[ch];
    });
  }

  function formatVND(amount) {
    return `${Number(amount || 0).toLocaleString('vi-VN')}₫`;
  }

  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return String(iso || '');
    }
  }

  function getInitials(name) {
    const parts = String(name || 'G').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'G';
    if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function isVerifiedGoogleUser(user) {
    return Boolean(user && user.provider === 'google' && user.emailVerified !== false && user.email);
  }

  function isPrimaryOwner(user) {
    return isVerifiedGoogleUser(user) && normalizeEmail(user.email) === PRIMARY_OWNER_EMAIL;
  }

  function getSecondaryOwnerEmails(settings) {
    const raw = Array.isArray(settings?.ownerEmails) ? settings.ownerEmails : [];
    return [...new Set(raw.map(normalizeEmail).filter((e) => e && e !== PRIMARY_OWNER_EMAIL))];
  }

  function isShopManager(user, settings) {
    if (!isVerifiedGoogleUser(user)) return false;
    const email = normalizeEmail(user.email);
    return email === PRIMARY_OWNER_EMAIL || getSecondaryOwnerEmails(settings).includes(email);
  }

  // Cart variant keys (backward compatible with legacy plain productId keys)
  function makeCartKey(productId, color = '') {
    const cleanId = String(productId || '').trim();
    const cleanColor = String(color || '').trim();
    return cleanColor ? `${cleanId}::${cleanColor}` : cleanId;
  }

  function parseCartKey(key) {
    const raw = String(key || '');
    const sep = raw.indexOf('::');
    if (sep === -1) return { productId: raw, color: '' };
    return {
      productId: raw.slice(0, sep),
      color: raw.slice(sep + 2),
    };
  }

  // Stock helpers
  function getProductStock(product) {
    if (!product) return 0;
    if (product.stock === undefined || product.stock === null || product.stock === '') {
      return DEFAULT_SAMPLE_STOCK;
    }
    const n = Number(product.stock);
    if (!Number.isFinite(n)) return DEFAULT_SAMPLE_STOCK;
    return Math.max(0, Math.floor(n));
  }

  function isOutOfStock(product) {
    return getProductStock(product) <= 0;
  }

  function getProductQtyInCart(cart, productId) {
    if (!cart || typeof cart !== 'object') return 0;
    let total = 0;
    for (const [key, qty] of Object.entries(cart)) {
      const parsed = parseCartKey(key);
      if (parsed.productId === productId && Number(qty) > 0) {
        total += Math.floor(Number(qty));
      }
    }
    return total;
  }

  function getRemainingStockForAdd(product, cart) {
    const stock = getProductStock(product);
    const inCart = getProductQtyInCart(cart, product?.id);
    return Math.max(0, stock - inCart);
  }

  // Gallery & media helpers
  function isSafeMediaUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) return false;
    if (lower.startsWith('data:image/')) return true;
    if (lower.startsWith('data:')) return false;
    return true;
  }

  function getProductGallery(product) {
    if (!product) return [];
    const candidates = [];
    if (Array.isArray(product.gallery) && product.gallery.length > 0) {
      candidates.push(...product.gallery);
    } else if (product.image) {
      candidates.push(product.image);
      if (DEFAULT_PRODUCTS.some((d) => d.id === product.id)) {
        candidates.push(...SAMPLE_GALLERY_EXTRAS);
      }
    }
    const cleaned = [];
    for (const item of candidates) {
      const url = String(item || '').trim();
      if (!url || !isSafeMediaUrl(url)) continue;
      if (!cleaned.includes(url)) cleaned.push(url);
      if (cleaned.length >= MAX_GALLERY_IMAGES) break;
    }
    if (cleaned.length === 0 && product.image && isSafeMediaUrl(product.image)) {
      cleaned.push(String(product.image).trim());
    }
    return cleaned;
  }

  function getProductColors(product) {
    if (!Array.isArray(product?.colors)) return [];
    return product.colors
      .map((c) => {
        if (!c) return null;
        const name = String(c.name || '').trim();
        const hex = /^#[0-9a-f]{3,8}$/i.test(String(c.hex || '').trim())
          ? String(c.hex).trim()
          : '#C8CDD5';
        const imageIndex = Number.isInteger(Number(c.imageIndex)) && Number(c.imageIndex) >= 0
          ? Number(c.imageIndex)
          : null;
        return name ? { name, hex, imageIndex } : null;
      })
      .filter(Boolean);
  }

  function shouldShowColorSelector(product) {
    return getProductColors(product).length >= 2;
  }

  function parseVideoEmbed(rawUrl) {
    const urlStr = String(rawUrl || '').trim();
    if (!urlStr) return null;
    const lower = urlStr.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
      return null;
    }

    // Direct video file (.mp4 / .webm / .ogg / .mov)
    if (/\.(mp4|webm|ogg|mov)(\?.*|#.*)?$/i.test(urlStr)) {
      return {
        type: 'video',
        src: urlStr,
        label: 'Video trực tiếp',
      };
    }

    // YouTube watch / youtu.be / shorts / embed
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    let ytId = '';
    if (host === 'youtu.be') {
      ytId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        ytId = parsed.searchParams.get('v') || '';
      } else {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
          ytId = parts[1] || '';
        }
      }
    }

    if (ytId && /^[A-Za-z0-9_-]{6,20}$/.test(ytId)) {
      return {
        type: 'youtube',
        id: ytId,
        src: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`,
        thumb: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        label: 'Video YouTube',
      };
    }

    return null;
  }

  function getProductTags(product) {
    if (Array.isArray(product?.tags)) {
      return [...new Set(product.tags.map((t) => String(t || '').trim()).filter(Boolean))];
    }
    const preset = DEFAULT_PRODUCTS.find((d) => d.id === product?.id);
    return preset?.tags ? [...preset.tags] : [];
  }

  function getTagLabel(tagKey) {
    return PRODUCT_TAG_OPTIONS.find((t) => t.key === tagKey)?.label || tagKey;
  }

  function buildTopicUrl(item) {
    const qp = new URLSearchParams();
    if (item.cat) qp.set('cat', item.cat);
    if (item.tag) qp.set('tag', item.tag);
    if (item.series) qp.set('series', item.series);
    if (item.badge) qp.set('badge', item.badge);
    if (item.sort) qp.set('sort', item.sort);
    const qs = qp.toString();
    return qs ? `category.html?${qs}` : 'category.html?cat=all';
  }

  function getFeaturedPriority(product) {
    const b = String(product?.badge || '').trim().toUpperCase();
    if (b === 'BÁN CHẠY') return 3;
    if (b === 'MỚI') return 2;
    return 1;
  }

  function getProductCreatedScore(product, fallbackIndex = 0) {
    // Admin-created IDs use prod_<timestamp>_<rand>
    const m = /^prod_(\d+)_/.exec(String(product?.id || ''));
    if (m) return Number(m[1]);
    // Lower newestRank means newer for seeded defaults
    const rank = Number(product?.newestRank);
    if (Number.isFinite(rank) && rank > 0) return 100000 - rank;
    return 1000 - fallbackIndex;
  }

  function sortByNewest(products) {
    return products
      .map((p, idx) => ({ p, idx, score: getProductCreatedScore(p, idx) }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((entry) => entry.p);
  }

  function splitFeaturedAndNewest(products, featuredLimit = 4) {
    const list = Array.isArray(products) ? products : [];
    const ranked = list
      .map((p, idx) => ({
        p,
        idx,
        priority: getFeaturedPriority(p),
        createdScore: getProductCreatedScore(p, idx),
      }))
      .sort((a, b) => b.priority - a.priority || b.createdScore - a.createdScore || a.idx - b.idx);

    const featured = ranked.slice(0, featuredLimit).map((x) => x.p);
    const featuredIds = new Set(featured.map((p) => p.id));
    const newest = sortByNewest(list.filter((p) => !featuredIds.has(p.id)));
    return { featured, newest };
  }

  function getTopicTitle({ cat, tag, series, badge, sort }) {
    if (tag) return getTagLabel(tag);
    if (series) return series;
    if (badge) {
      if (badge.toUpperCase() === 'BÁN CHẠY') return 'Móc khóa bán chạy nhất';
      if (badge.toUpperCase() === 'MỚI') return 'Móc khóa mới ra mắt';
      return `Móc khóa ${badge}`;
    }
    if (cat === 'gacha') return 'Game Gacha';
    if (cat === 'hero') return 'Siêu nhân / Tokusatsu';
    if (cat === 'wishlist') return 'Danh sách yêu thích';
    if (sort === 'newest') return 'Hàng mới về';
    if (sort === 'price-asc') return 'Giá dễ sưu tầm';
    return 'Tất cả móc khóa';
  }

  function sanitizeProducts(rawProducts) {
    const base = Array.isArray(rawProducts) && rawProducts.length > 0
      ? rawProducts
      : structuredClone(DEFAULT_PRODUCTS);
    return base.map((p) => {
      const stock = getProductStock(p);
      return {
        ...p,
        stock,
        gallery: getProductGallery(p),
        colors: getProductColors(p),
        tags: getProductTags(p),
        videoUrl: typeof p.videoUrl === 'string' ? p.videoUrl.trim() : '',
      };
    });
  }

  globalScope.GCShared = {
    MAX_GALLERY_IMAGES,
    DEFAULT_SAMPLE_STOCK,
    SAMPLE_GALLERY_EXTRAS,
    PRODUCT_TAG_OPTIONS,
    MEGA_MENU_DATA,
    DEFAULT_PRODUCTS,
    DEFAULT_SETTINGS,
    PRIMARY_OWNER_EMAIL,
    GOOGLE_CONFIG,
    STORAGE_CART,
    STORAGE_WISH,
    STORAGE_ORDERS,
    STORAGE_USER,
    STORAGE_ADDRESSES,
    STORAGE_PRODUCTS,
    STORAGE_SETTINGS,
    ORDER_STATUS_META,
    loadJSON,
    saveJSON,
    escapeHTML,
    formatVND,
    formatDateTime,
    getInitials,
    normalizeEmail,
    isVerifiedGoogleUser,
    isPrimaryOwner,
    getSecondaryOwnerEmails,
    isShopManager,
    makeCartKey,
    parseCartKey,
    getProductStock,
    isOutOfStock,
    getProductQtyInCart,
    getRemainingStockForAdd,
    isSafeMediaUrl,
    getProductGallery,
    getProductColors,
    shouldShowColorSelector,
    parseVideoEmbed,
    getProductTags,
    getTagLabel,
    buildTopicUrl,
    getFeaturedPriority,
    sortByNewest,
    splitFeaturedAndNewest,
    getTopicTitle,
    sanitizeProducts,
  };
})(window);
