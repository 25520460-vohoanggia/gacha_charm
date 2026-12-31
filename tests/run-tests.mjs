// Automated integrity, security, and logic tests for Gacha Charm
import fs from 'node:fs';
import vm from 'node:vm';
import { execSync } from 'node:child_process';

let passed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  passed += 1;
  console.log('PASS:', msg);
}

// 1. Load shared.js & supabase-client.js in isolated VM
const win = {
  GC_ENV: { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' },
  crypto: { randomUUID: () => 'test-uuid-1234' },
  location: { href: 'http://localhost:4173/' },
};
const ctx = { window: win, URL, URLSearchParams, console, structuredClone };
vm.runInNewContext(fs.readFileSync('shared.js', 'utf8'), ctx);
vm.runInNewContext(fs.readFileSync('supabase-client.js', 'utf8'), ctx);
const S = win.GCShared;
const B = win.GCBackend;

// 2. Security invariants on frontend source
const frontendFiles = ['index.html', 'category.html', 'product.html', 'admin.html', 'shared.js', 'app.js', 'category.js', 'product.js', 'admin.js', 'megamenu.js', 'supabase-client.js'];
for (const f of frontendFiles) {
  const text = fs.readFileSync(f, 'utf8');
  assert(!/GOCSPX-|service_role|sb_secret_/i.test(text), `no secrets in ${f}`);
  assert(!/PRIMARY_OWNER_EMAIL|vogia0302@gmail\.com/i.test(text), `no hardcoded owner email auth bypass in ${f}`);
}

// 3. Backend unconfigured safety
assert(B.isConfigured() === false, 'unconfigured env returns false honestly');
assert(S.isShopManager({ email: 'vogia0302@gmail.com', role: 'customer', provider: 'google' }) === false, 'google spoof without supabase role denied');
assert(S.isShopManager({ id: 'u1', role: 'owner', provider: 'supabase' }) === true, 'supabase owner allowed');
assert(S.isShopManager({ id: 'u2', role: 'manager', provider: 'supabase' }) === true, 'supabase manager allowed');
assert(S.isShopManager({ id: 'u3', role: 'customer', provider: 'supabase' }) === false, 'supabase customer denied');

// 4. VN phone validation & VietQR builder
assert(B.isValidVNPhone('0912345678') === true, 'valid 09 phone');
assert(B.isValidVNPhone('+84912345678') === true, 'valid +84 phone');
assert(B.isValidVNPhone('0123') === false, 'rejects short phone');
assert(B.isValidVNPhone('0212345678') === false, 'rejects invalid prefix');
assert(B.buildVietQrUrl({}, 50000, 'GC-123') === null, 'no fake VietQR when bank unconfigured');
const qrUrl = B.buildVietQrUrl({ vietqr_bank_id: 'MB', vietqr_account_no: '0123456789', vietqr_account_name: 'TEST' }, 50000, 'GC-123');
assert(qrUrl.includes('img.vietqr.io/image/MB-0123456789') && qrUrl.includes('addInfo=GC-123'), 'builds valid VietQR URL');

// 5. SQL migration completeness checks
const sql001 = fs.readFileSync('supabase/migrations/001_initial_schema.sql', 'utf8');
const sql002 = fs.readFileSync('supabase/migrations/002_rls_and_functions.sql', 'utf8');
const sql003 = fs.readFileSync('supabase/migrations/003_storage_buckets.sql', 'utf8');
const seedSql = fs.readFileSync('supabase/seed.sql', 'utf8');

const requiredTables = [
  'profiles', 'user_roles', 'addresses', 'categories', 'products',
  'product_images', 'product_variants', 'inventory', 'orders',
  'order_items', 'payments', 'order_status_history',
];
for (const t of requiredTables) {
  assert(sql001.includes(`create table if not exists public.${t}`), `schema has table ${t}`);
  assert(sql002.includes(`alter table public.${t} enable row level security`), `RLS enabled on ${t}`);
}
assert(sql002.includes('for update;'), 'create_order locks inventory rows FOR UPDATE');
assert(sql002.includes('idempotency_key'), 'create_order enforces idempotency');
assert(sql002.includes('revoke execute on function public.bootstrap_owner_by_email'), 'bootstrap_owner_by_email revoked from client');
assert(sql003.includes("'product-media'"), 'storage bucket policy created');
assert(seedSql.includes("'GC-FUR-01'") && seedSql.includes('25000'), 'seed data present with 25,000 VND prices');

// 5b. Migration 004 & P0 enhancements checks
const sql004 = fs.readFileSync('supabase/migrations/004_p0_enhancements.sql', 'utf8');
assert(sql004.includes("add value if not exists 'refunded'"), '004 adds refunded order_status');
assert(sql004.includes('deleted_at timestamptz'), '004 adds soft-delete deleted_at on products');
assert(sql004.includes('low_stock_threshold'), '004 adds low_stock_threshold on inventory');
assert(sql004.includes('shipping_method'), '004 adds shipping_method on orders');
assert(sql004.includes('create table if not exists public.carts'), '004 adds carts header table');
assert(sql004.includes('create or replace view public.inventory_transactions'), '004 adds inventory_transactions view');
assert(sql004.includes('function public.validate_coupon'), '004 adds validate_coupon RPC');
assert(sql004.includes('function public.admin_soft_delete_product'), '004 adds admin_soft_delete_product RPC');
assert(sql004.includes('function public.admin_toggle_product_visibility'), '004 adds admin_toggle_product_visibility RPC');
assert(sql004.includes('function public.admin_update_payment_status'), '004 adds admin_update_payment_status RPC');
assert(sql004.includes('function public.admin_get_revenue_series'), '004 adds admin_get_revenue_series RPC');
assert(sql004.includes('drop function if exists public.create_order('), '004 drops old 8-arg create_order overload');

// 5c. No native browser confirm/prompt/alert in frontend JS & /admin rewrite exists
for (const f of ['app.js', 'category.js', 'product.js', 'admin.js', 'megamenu.js', 'supabase-client.js', 'checkout.js', 'order-confirmation.js']) {
  const text = fs.readFileSync(f, 'utf8');
  assert(!/\bwindow\.(alert|confirm|prompt)\s*\(/.test(text), `no native dialog in ${f}`);
  assert(!/GOCSPX-|service_role|sb_secret_/i.test(text), `no secrets in ${f}`);
  assert(!/PRIMARY_OWNER_EMAIL|vogia0302@gmail\.com/i.test(text), `no hardcoded owner email auth bypass in ${f}`);
}
for (const f of ['checkout.html', 'order-confirmation.html']) {
  assert(fs.existsSync(f), `dedicated page exists: ${f}`);
  const html = fs.readFileSync(f, 'utf8');
  assert(!/GOCSPX-|service_role|sb_secret_/i.test(html), `no secrets in ${f}`);
}
const vercelCfg = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
assert(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.some((r) => r.source === '/admin' && r.destination === '/admin.html'), 'vercel.json rewrites /admin -> /admin.html');
assert(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.some((r) => r.source === '/checkout' && r.destination === '/checkout.html'), 'vercel.json rewrites /checkout -> /checkout.html');
assert(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.some((r) => r.source === '/order-confirmation' && r.destination === '/order-confirmation.html'), 'vercel.json rewrites /order-confirmation -> /order-confirmation.html');
assert(B.VALID_ORDER_TRANSITIONS.returned.includes('refunded') && B.ORDER_STATUS_META.refunded, 'refunded status wired in GCBackend');
assert(typeof B.syncCartSnapshot === 'function' && typeof B.validateCoupon === 'function' && typeof B.fetchRevenueSeries === 'function', 'new P0 GCBackend methods exported');

// 6. Test scripts/generate-env.mjs blocks service_role JWT
let blocked = false;
try {
  const fakeServiceJwt = 'aaa.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.bbb';
  execSync('node scripts/generate-env.mjs', { env: { ...process.env, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: fakeServiceJwt }, stdio: 'pipe' });
} catch {
  blocked = true;
}
assert(blocked, 'generate-env.mjs refuses service_role key');

console.log(`\nALL ${passed} TESTS PASSED!`);
