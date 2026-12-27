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
