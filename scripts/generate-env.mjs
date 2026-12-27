// Generates public env.js from environment variables during Vercel/CI build.
// Only exposes SUPABASE_URL and SUPABASE_ANON_KEY (never service_role or secrets!).
import fs from 'node:fs';
import path from 'node:path';

const url = String(process.env.SUPABASE_URL || '').trim();
const anonKey = String(process.env.SUPABASE_ANON_KEY || '').trim();

// Guard against accidentally placing a service_role key in public env
if (anonKey) {
  const parts = anonKey.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') {
        console.error('SECURITY ABORT: SUPABASE_ANON_KEY contains a service_role JWT! Refusing to generate env.js.');
        process.exit(1);
      }
    } catch {
      // ignore non-JWT publishable keys (sb_publishable_...)
    }
  }
  if (/^sb_secret_/i.test(anonKey)) {
    console.error('SECURITY ABORT: SUPABASE_ANON_KEY contains a secret key (sb_secret_*)! Refusing to generate env.js.');
    process.exit(1);
  }
}

const outPath = path.resolve(process.cwd(), 'env.js');
const content = `// Auto-generated public runtime config (do not commit)\nwindow.GC_ENV = ${JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey }, null, 2)};\n`;
fs.writeFileSync(outPath, content, 'utf8');
console.log(url && anonKey ? 'env.js generated with Supabase public config.' : 'env.js generated (unconfigured mode — set SUPABASE_URL & SUPABASE_ANON_KEY).');
