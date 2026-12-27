// Gacha Charm — Real Supabase Backend Integration Layer (window.GCBackend)
// SECURITY: Uses ONLY public SUPABASE_URL + SUPABASE_ANON_KEY from window.GC_ENV.
// Never trusts frontend prices, roles, inventory, or payment status.
(function (globalScope) {
  const ORDER_STATUS_META = {
    pending: { label: 'Chờ xác nhận', className: 'status-placed' },
    confirmed: { label: 'Đã xác nhận', className: 'status-placed' },
    processing: { label: 'Đang đóng gói', className: 'status-shipping' },
    shipping: { label: 'Đang vận chuyển', className: 'status-shipping' },
    delivered: { label: 'Đã giao', className: 'status-delivered' },
    cancelled: { label: 'Đã hủy', className: 'status-returning' },
    returned: { label: 'Đã trả hàng', className: 'status-returning' },
  };

  const PAYMENT_STATUS_META = {
    unpaid: { label: 'Chưa thanh toán', className: 'pay-unpaid' },
    pending: { label: 'Chờ thanh toán', className: 'pay-pending' },
    paid: { label: 'Đã thanh toán', className: 'pay-paid' },
    failed: { label: 'Thất bại', className: 'pay-failed' },
    refunded: { label: 'Đã hoàn tiền', className: 'pay-refunded' },
  };

  const VALID_ORDER_TRANSITIONS = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['processing', 'shipping', 'cancelled'],
    processing: ['shipping', 'cancelled'],
    shipping: ['delivered', 'returned'],
    returned: ['shipping', 'cancelled'],
    delivered: [],
    cancelled: [],
  };

  const ROLE_LABELS = {
    customer: 'Khách hàng',
    staff: 'Nhân viên',
    manager: 'Quản lý',
    owner: 'Chủ shop (Owner)',
  };

  function getEnv() {
    const raw = globalScope.GC_ENV || {};
    const cleanUrl = String(raw.SUPABASE_URL || '')
      .trim()
      .replace(/\/rest\/v1\/?$/i, '')
      .replace(/\/auth\/v1\/?$/i, '')
      .replace(/\/+$/, '');
    return {
      url: cleanUrl,
      anonKey: String(raw.SUPABASE_ANON_KEY || '').trim(),
    };
  }

  function isConfigured() {
    const { url, anonKey } = getEnv();
    if (!url || !anonKey) return false;
    if (url.includes('YOUR_PROJECT_REF') || anonKey.includes('YOUR_SUPABASE_')) return false;
    return /^https?:\/\/.+/i.test(url) && anonKey.length >= 20;
  }

  let clientInstance = null;

  function getClient() {
    if (!isConfigured()) return null;
    if (clientInstance) return clientInstance;
    if (!globalScope.supabase?.createClient) return null;
    const { url, anonKey } = getEnv();
    clientInstance = globalScope.supabase.createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return clientInstance;
  }

  function ensureClient() {
    const c = getClient();
    if (!c) {
      const err = new Error('BACKEND_NOT_CONFIGURED: Chưa cấu hình Supabase URL & public anon key (xem env.js / hướng dẫn deploy).');
      err.code = 'BACKEND_NOT_CONFIGURED';
      throw err;
    }
    return c;
  }

  function normalizeVNPhone(phone) {
    return String(phone || '').replace(/[^0-9+]/g, '');
  }

  function isValidVNPhone(phone) {
    return /^(\+84|84|0)[35789][0-9]{8}$/.test(normalizeVNPhone(phone));
  }

  function buildVietQrUrl(settings, amount, orderCode) {
    const bankId = String(settings?.vietqr_bank_id || settings?.vietqrBankId || '').trim();
    const accountNo = String(settings?.vietqr_account_no || settings?.vietqrAccountNo || '').trim();
    const accountName = String(settings?.vietqr_account_name || settings?.vietqrAccountName || '').trim();
    if (!bankId || !accountNo) return null;
    const params = new URLSearchParams({
      amount: String(Math.max(0, Math.round(Number(amount) || 0))),
      addInfo: String(orderCode || '').trim(),
    });
    if (accountName) params.set('accountName', accountName);
    return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?${params.toString()}`;
  }

  function makeIdempotencyKey() {
    if (globalScope.crypto?.randomUUID) return globalScope.crypto.randomUUID();
    return `ord_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  }

  function friendlyError(err) {
    const msg = String(err?.message || err || 'Đã xảy ra lỗi kết nối máy chủ.');
    const cleaned = msg.replace(/^[A-Z_]+:\s*/, '');
    if (/JWT expired|invalid token|not authenticated/i.test(msg)) {
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại bằng Google.';
    }
    if (/Failed to fetch|NetworkError/i.test(msg)) {
      return 'Không thể kết nối máy chủ Supabase. Vui lòng kiểm tra mạng và thử lại.';
    }
    return cleaned;
  }

  // Transform Supabase product row -> unified UI product model
  function mapDbProduct(row) {
    const images = Array.isArray(row.product_images)
      ? [...row.product_images].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      : [];
    const imgOnly = images.filter((m) => m.media_type === 'image').map((m) => m.image_url);
    const videoRow = images.find((m) => m.media_type === 'video' || m.media_type === 'youtube');
    const variants = Array.isArray(row.product_variants)
      ? row.product_variants.filter((v) => v.is_active !== false)
      : [];
    const invRows = Array.isArray(row.inventory) ? row.inventory : [];

    // Compute product-level or variant-level inventory
    const baseInv = invRows.find((i) => !i.variant_id);
    const mappedVariants = variants.map((v) => {
      const vInv = invRows.find((i) => i.variant_id === v.id);
      const qty = vInv ? Math.max(0, Number(vInv.quantity) || 0) : 0;
      const reserved = vInv ? Math.max(0, Number(vInv.reserved_quantity) || 0) : 0;
      return {
        id: v.id,
        sku: v.sku,
        name: v.variant_value,
        variantName: v.variant_name || 'Màu sắc',
        hex: v.color_hex || '#CBD5E1',
        priceAdjustment: Number(v.price_adjustment) || 0,
        imageIndex: Number.isInteger(v.image_sort_order) ? v.image_sort_order : null,
        stock: qty,
        reserved,
        available: Math.max(0, qty - reserved),
      };
    });

    const totalQty = mappedVariants.length > 0
      ? mappedVariants.reduce((s, v) => s + v.stock, 0)
      : (baseInv ? Math.max(0, Number(baseInv.quantity) || 0) : 0);
    const totalReserved = mappedVariants.length > 0
      ? mappedVariants.reduce((s, v) => s + v.reserved, 0)
      : (baseInv ? Math.max(0, Number(baseInv.reserved_quantity) || 0) : 0);

    const regularPrice = Number(row.price) || 0;
    const salePrice = row.sale_price !== null && row.sale_price !== undefined ? Number(row.sale_price) : null;
    const effectivePrice = salePrice !== null && salePrice >= 0 && salePrice < regularPrice ? salePrice : regularPrice;

    return {
      id: row.id,
      slug: row.slug,
      sku: row.sku || '',
      name: row.name,
      description: row.description || '',
      specs: Array.isArray(row.specs) ? row.specs : [],
      price: effectivePrice,
      regularPrice,
      salePrice,
      category: row.categories?.slug || '',
      categoryId: row.category_id,
      categoryName: row.categories?.name || '',
      series: row.series || '',
      badge: row.badge || null,
      bg: row.bg_color || '#CAC4FA',
      image: imgOnly[0] || 'assets/illustrations/gallery/spec-acrylic.svg',
      gallery: imgOnly.length > 0 ? imgOnly : ['assets/illustrations/gallery/spec-acrylic.svg'],
      videoUrl: videoRow?.image_url || '',
      colors: mappedVariants, // only shown when >= 2
      variants: mappedVariants,
      tags: Array.isArray(row.tags) ? row.tags : [],
      isFeatured: Boolean(row.is_featured),
      status: row.status || 'active',
      visible: row.status === 'active',
      stock: Math.max(0, totalQty - totalReserved),
      physicalStock: totalQty,
      reservedStock: totalReserved,
      createdAt: row.created_at,
      _raw: row,
    };
  }

  // ==================== Auth & Role ====================
  async function getSession() {
    const c = getClient();
    if (!c) return null;
    const { data, error } = await c.auth.getSession();
    if (error) return null;
    return data?.session || null;
  }

  async function signInWithGoogle(redirectTo) {
    const c = ensureClient();
    const target = redirectTo || window.location.href.split('#')[0];
    const { data, error } = await c.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: target,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
    return data;
  }

  async function signOut() {
    const c = getClient();
    if (!c) return;
    await c.auth.signOut();
  }

  async function getCurrentUserContext() {
    const session = await getSession();
    if (!session?.user) return null;
    const c = getClient();
    const uid = session.user.id;

    const [{ data: profile }, { data: rolesRows }] = await Promise.all([
      c.from('profiles').select('*').eq('id', uid).maybeSingle(),
      c.from('user_roles').select('role').eq('user_id', uid),
    ]);

    const roles = Array.isArray(rolesRows) ? rolesRows.map((r) => r.role) : ['customer'];
    const highestRole = roles.includes('owner')
      ? 'owner'
      : roles.includes('manager')
        ? 'manager'
        : roles.includes('staff')
          ? 'staff'
          : 'customer';

    return {
      id: uid,
      email: profile?.email || session.user.email || '',
      name: profile?.full_name || session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email?.split('@')[0] || 'Khách',
      phone: profile?.phone || '',
      picture: profile?.avatar_url || session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '',
      roles,
      role: highestRole,
      isStaff: ['staff', 'manager', 'owner'].includes(highestRole),
      isManager: ['manager', 'owner'].includes(highestRole),
      isOwner: highestRole === 'owner',
      provider: 'supabase',
      session,
    };
  }

  function onAuthStateChange(callback) {
    const c = getClient();
    if (!c) return () => {};
    const { data } = c.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
    return () => data?.subscription?.unsubscribe();
  }

  // ==================== Storefront Catalog ====================
  async function fetchStoreSettings() {
    const c = ensureClient();
    const { data, error } = await c.from('store_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function fetchCategories() {
    const c = ensureClient();
    const { data, error } = await c
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async function fetchProducts(opts = {}) {
    const c = ensureClient();
    let query = c
      .from('products')
      .select('*, categories(id, name, slug), product_images(*), product_variants(*), inventory(*)')
      .order('created_at', { ascending: false });

    if (!opts.includeInactive) {
      query = query.eq('status', 'active');
    }
    if (opts.tag) {
      query = query.contains('tags', [opts.tag]);
    }
    if (opts.series) {
      query = query.ilike('series', opts.series);
    }
    if (opts.badge) {
      query = query.ilike('badge', opts.badge);
    }
    if (opts.search) {
      const q = String(opts.search).trim().replace(/[,%()]/g, '');
      if (q) query = query.or(`name.ilike.%${q}%,series.ilike.%${q}%,sku.ilike.%${q}%`);
    }
    if (opts.minPrice !== undefined && opts.minPrice !== null && opts.minPrice !== '') {
      query = query.gte('price', Number(opts.minPrice));
    }
    if (opts.maxPrice !== undefined && opts.maxPrice !== null && opts.maxPrice !== '') {
      query = query.lte('price', Number(opts.maxPrice));
    }

    const { data, error } = await query;
    if (error) throw error;

    let mapped = (data || []).map(mapDbProduct);

    if (opts.cat && opts.cat !== 'all' && opts.cat !== 'wishlist') {
      mapped = mapped.filter((p) => p.category === opts.cat);
    }
    if (opts.inStockOnly) {
      mapped = mapped.filter((p) => p.stock > 0);
    }

    // Sorting
    if (opts.sort === 'price-asc') mapped.sort((a, b) => a.price - b.price);
    else if (opts.sort === 'price-desc') mapped.sort((a, b) => b.price - a.price);
    else if (opts.sort === 'newest') mapped.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const total = mapped.length;
    if (Number.isFinite(opts.offset) && Number.isFinite(opts.limit)) {
      mapped = mapped.slice(opts.offset, opts.offset + opts.limit);
    }
    return { items: mapped, total };
  }

  async function fetchProductBySlugOrId(slugOrId) {
    const c = ensureClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const col = isUuid ? 'id' : 'slug';
    const { data, error } = await c
      .from('products')
      .select('*, categories(id, name, slug), product_images(*), product_variants(*), inventory(*)')
      .eq(col, slugOrId)
      .eq('status', 'active')
      .maybeSingle();
    if (error) throw error;
    return data ? mapDbProduct(data) : null;
  }

  // ==================== Addresses ====================
  async function fetchAddresses() {
    const c = ensureClient();
    const { data, error } = await c
      .from('addresses')
      .select('*')
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function saveAddress(addr) {
    const c = ensureClient();
    const userCtx = await getCurrentUserContext();
    if (!userCtx) throw new Error('AUTH_REQUIRED: Vui lòng đăng nhập.');
    if (addr.isDefault) {
      await c.from('addresses').update({ is_default: false }).eq('user_id', userCtx.id);
    }
    const { data, error } = await c
      .from('addresses')
      .insert({
        user_id: userCtx.id,
        label: addr.label || 'Nhà riêng',
        recipient_name: addr.fullName,
        phone: normalizeVNPhone(addr.phone),
        province: addr.province,
        ward: addr.ward,
        detail: addr.detail,
        is_default: Boolean(addr.isDefault),
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function setDefaultAddress(addressId) {
    const c = ensureClient();
    const userCtx = await getCurrentUserContext();
    if (!userCtx) throw new Error('AUTH_REQUIRED');
    await c.from('addresses').update({ is_default: false }).eq('user_id', userCtx.id);
    const { error } = await c.from('addresses').update({ is_default: true }).eq('id', addressId).eq('user_id', userCtx.id);
    if (error) throw error;
  }

  async function deleteAddress(addressId) {
    const c = ensureClient();
    const { error } = await c.from('addresses').delete().eq('id', addressId);
    if (error) throw error;
  }

  // ==================== Orders (strictly server RPC) ====================
  async function createOrder({ items, recipientName, recipientPhone, shippingAddress, paymentMethod, couponCode, note, idempotencyKey }) {
    const c = ensureClient();
    const { data, error } = await c.rpc('create_order', {
      p_items: items.map((it) => ({
        product_id: it.productId,
        variant_id: it.variantId || null,
        quantity: Number(it.quantity),
      })),
      p_recipient_name: recipientName,
      p_recipient_phone: normalizeVNPhone(recipientPhone),
      p_shipping_address: shippingAddress,
      p_payment_method: paymentMethod === 'vietqr' ? 'vietqr' : 'cod',
      p_coupon_code: couponCode || null,
      p_note: note || '',
      p_idempotency_key: idempotencyKey || makeIdempotencyKey(),
    });
    if (error) throw error;
    return data;
  }

  async function fetchMyOrders() {
    const c = ensureClient();
    const { data, error } = await c
      .from('orders')
      .select('*, order_items(*), payments(*), order_status_history(*)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function cancelMyOrder(orderId, reason) {
    const c = ensureClient();
    const { data, error } = await c.rpc('cancel_order_by_customer', {
      p_order_id: orderId,
      p_reason: reason || 'Khách hàng yêu cầu hủy đơn',
    });
    if (error) throw error;
    return data;
  }

  // ==================== Admin APIs (RLS + RPC enforced) ====================
  async function getDashboardStats() {
    const c = ensureClient();
    const { data, error } = await c.rpc('get_admin_dashboard_stats');
    if (error) throw error;
    return data;
  }

  async function uploadProductMedia(file) {
    const c = ensureClient();
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const filePath = `products/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await c.storage.from('product-media').upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw error;
    const { data } = c.storage.from('product-media').getPublicUrl(filePath);
    return data.publicUrl;
  }

  async function saveAdminProduct({ id, product, gallery, videoUrl, variants, initialStock }) {
    const c = ensureClient();
    let productId = id || null;
    if (productId) {
      const { error } = await c.from('products').update(product).eq('id', productId);
      if (error) throw error;
    } else {
      const { data, error } = await c.from('products').insert(product).select('id').single();
      if (error) throw error;
      productId = data.id;
    }

    // Replace product_images cleanly
    await c.from('product_images').delete().eq('product_id', productId);
    const imgRows = [];
    (gallery || []).slice(0, 5).forEach((url, idx) => {
      if (String(url || '').trim()) {
        imgRows.push({ product_id: productId, image_url: url.trim(), sort_order: idx, media_type: 'image' });
      }
    });
    if (videoUrl) {
      const isYT = /youtu\.?be/i.test(videoUrl);
      imgRows.push({ product_id: productId, image_url: videoUrl, sort_order: 99, media_type: isYT ? 'youtube' : 'video' });
    }
    if (imgRows.length > 0) {
      const { error: imgErr } = await c.from('product_images').insert(imgRows);
      if (imgErr) throw imgErr;
    }

    // Sync variants & inventory
    if (Array.isArray(variants) && variants.length > 0) {
      for (const v of variants) {
        if (v.id) {
          await c.from('product_variants').update({
            sku: v.sku,
            variant_name: v.variantName || 'Màu sắc',
            variant_value: v.name,
            color_hex: v.hex || '#CBD5E1',
            price_adjustment: Number(v.priceAdjustment) || 0,
            image_sort_order: v.imageIndex ?? null,
            is_active: true,
          }).eq('id', v.id);
        } else {
          const { data: newVar, error: vErr } = await c.from('product_variants').insert({
            product_id: productId,
            sku: v.sku || `${product.sku}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
            variant_name: v.variantName || 'Màu sắc',
            variant_value: v.name,
            color_hex: v.hex || '#CBD5E1',
            price_adjustment: Number(v.priceAdjustment) || 0,
            image_sort_order: v.imageIndex ?? null,
            is_active: true,
          }).select('id').single();
          if (vErr) throw vErr;
          await c.from('inventory').insert({
            product_id: productId,
            variant_id: newVar.id,
            quantity: Math.max(0, Math.floor(Number(v.stock ?? initialStock ?? 0))),
            reserved_quantity: 0,
          });
        }
      }
    } else {
      // Ensure base inventory row exists
      const { data: existingInv } = await c.from('inventory').select('id, quantity').eq('product_id', productId).is('variant_id', null).maybeSingle();
      if (!existingInv) {
        await c.rpc('admin_adjust_inventory', {
          p_product_id: productId,
          p_variant_id: null,
          p_delta: Math.max(0, Math.floor(Number(initialStock || 0))),
          p_change_type: 'initial',
          p_note: 'Khởi tạo tồn kho sản phẩm mới',
        }).catch(() => {});
      } else if (initialStock !== undefined && initialStock !== null && initialStock !== '') {
        const targetQty = Math.max(0, Math.floor(Number(initialStock)));
        const delta = targetQty - existingInv.quantity;
        if (delta !== 0) {
          await c.rpc('admin_adjust_inventory', {
            p_product_id: productId,
            p_variant_id: null,
            p_delta: delta,
            p_change_type: 'adjustment',
            p_note: 'Cập nhật tồn kho từ form sản phẩm',
          });
        }
      }
    }

    return productId;
  }

  async function deleteAdminProduct(id) {
    const c = ensureClient();
    const { error } = await c.from('products').delete().eq('id', id);
    if (error) throw error;
  }

  async function fetchAdminOrders({ status, search } = {}) {
    const c = ensureClient();
    let query = c
      .from('orders')
      .select('*, order_items(*), payments(*), order_status_history(*)')
      .order('created_at', { ascending: false });
    if (status && status !== 'all') query = query.eq('order_status', status);
    if (search) {
      const q = String(search).trim().replace(/[,%()]/g, '');
      if (q) query = query.or(`order_code.ilike.%${q}%,recipient_name.ilike.%${q}%,recipient_phone.ilike.%${q}%`);
    }
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async function adminUpdateOrderStatus(orderId, newStatus, note) {
    const c = ensureClient();
    const { data, error } = await c.rpc('admin_update_order_status', {
      p_order_id: orderId,
      p_new_status: newStatus,
      p_note: note || '',
    });
    if (error) throw error;
    return data;
  }

  async function adminConfirmPayment(orderId, transactionCode, note) {
    const c = ensureClient();
    const { data, error } = await c.rpc('admin_confirm_payment', {
      p_order_id: orderId,
      p_transaction_code: transactionCode || '',
      p_note: note || '',
    });
    if (error) throw error;
    return data;
  }

  async function fetchInventory() {
    const c = ensureClient();
    const { data, error } = await c
      .from('inventory')
      .select('*, products(id, name, sku, status), product_variants(id, sku, variant_value)')
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function adjustInventory(productId, variantId, delta, changeType, note) {
    const c = ensureClient();
    const { data, error } = await c.rpc('admin_adjust_inventory', {
      p_product_id: productId,
      p_variant_id: variantId || null,
      p_delta: Math.floor(Number(delta)),
      p_change_type: changeType || 'restock',
      p_note: note || '',
    });
    if (error) throw error;
    return data;
  }

  async function fetchInventoryLogs(limit = 50) {
    const c = ensureClient();
    const { data, error } = await c
      .from('inventory_logs')
      .select('*, products(name, sku), profiles(email)')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data || [];
  }

  async function fetchCustomers() {
    const c = ensureClient();
    const [{ data: profiles, error: pErr }, { data: roles }, { data: orders }] = await Promise.all([
      c.from('profiles').select('*').order('created_at', { ascending: false }),
      c.from('user_roles').select('user_id, role'),
      c.from('orders').select('user_id, total_amount, order_status'),
    ]);
    if (pErr) throw pErr;
    return (profiles || []).map((p) => {
      const userRoles = (roles || []).filter((r) => r.user_id === p.id).map((r) => r.role);
      const userOrders = (orders || []).filter((o) => o.user_id === p.id);
      const role = userRoles.includes('owner') ? 'owner' : userRoles.includes('manager') ? 'manager' : userRoles.includes('staff') ? 'staff' : 'customer';
      const totalSpent = userOrders.filter((o) => o.order_status !== 'cancelled').reduce((s, o) => s + Number(o.total_amount || 0), 0);
      return { ...p, role, orderCount: userOrders.length, totalSpent };
    });
  }

  async function setUserRole(userId, role) {
    const c = ensureClient();
    const { data, error } = await c.rpc('admin_set_user_role', {
      p_target_user_id: userId,
      p_role: role,
    });
    if (error) throw error;
    return data;
  }

  async function updateStoreSettings(patch) {
    const c = ensureClient();
    const { data, error } = await c.from('store_settings').update(patch).eq('id', 1).select().single();
    if (error) throw error;
    return data;
  }

  async function fetchAuditLogs(limit = 60) {
    const c = ensureClient();
    const { data, error } = await c
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data || [];
  }

  globalScope.GCBackend = {
    ORDER_STATUS_META,
    PAYMENT_STATUS_META,
    VALID_ORDER_TRANSITIONS,
    ROLE_LABELS,
    isConfigured,
    getClient,
    isValidVNPhone,
    normalizeVNPhone,
    buildVietQrUrl,
    makeIdempotencyKey,
    friendlyError,
    mapDbProduct,
    getSession,
    signInWithGoogle,
    signOut,
    getCurrentUserContext,
    onAuthStateChange,
    fetchStoreSettings,
    fetchCategories,
    fetchProducts,
    fetchProductBySlugOrId,
    fetchAddresses,
    saveAddress,
    setDefaultAddress,
    deleteAddress,
    createOrder,
    fetchMyOrders,
    cancelMyOrder,
    getDashboardStats,
    uploadProductMedia,
    saveAdminProduct,
    deleteAdminProduct,
    fetchAdminOrders,
    adminUpdateOrderStatus,
    adminConfirmPayment,
    fetchInventory,
    adjustInventory,
    fetchInventoryLogs,
    fetchCustomers,
    setUserRole,
    updateStoreSettings,
    fetchAuditLogs,
  };
})(window);
