// Supabase Edge Function: vietqr-webhook
// Ready for future automated bank reconciliation (e.g. SePay / Casso / PayOS webhook).
// Deploy with: supabase functions deploy vietqr-webhook
// Set secrets via CLI (NEVER hardcode!):
//   supabase secrets set VIETQR_WEBHOOK_SECRET=your_random_secret
// SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY are automatically injected by Supabase Edge Runtime.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-webhook-secret, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: corsHeaders });
  }

  const webhookSecret = Deno.env.get('VIETQR_WEBHOOK_SECRET');
  const providedSecret = req.headers.get('x-webhook-secret') || '';
  if (!webhookSecret || providedSecret !== webhookSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  try {
    const body = await req.json();
    const orderCode = String(body.order_code || '').trim().toUpperCase();
    const transactionCode = String(body.transaction_code || '').trim();
    const paidAmount = Number(body.amount);

    if (!orderCode || !transactionCode || !Number.isFinite(paidAmount) || paidAmount <= 0) {
      return new Response(JSON.stringify({ error: 'Invalid payload' }), { status: 400, headers: corsHeaders });
    }

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, order_code, total_amount, payment_status, order_status')
      .eq('order_code', orderCode)
      .single();

    if (orderErr || !order) {
      return new Response(JSON.stringify({ error: 'Order not found' }), { status: 404, headers: corsHeaders });
    }
    if (order.payment_status === 'paid') {
      return new Response(JSON.stringify({ ok: true, idempotent: true }), { status: 200, headers: corsHeaders });
    }
    if (paidAmount < Number(order.total_amount)) {
      return new Response(JSON.stringify({ error: 'Amount mismatch' }), { status: 422, headers: corsHeaders });
    }

    await supabase.from('payments').insert({
      order_id: order.id,
      payment_method: 'vietqr',
      transaction_code: transactionCode,
      amount: paidAmount,
      status: 'paid',
      provider_payload: body,
      paid_at: new Date().toISOString(),
    });

    await supabase.from('orders').update({ payment_status: 'paid' }).eq('id', order.id);

    await supabase.from('order_status_history').insert({
      order_id: order.id,
      old_status: order.order_status,
      new_status: order.order_status,
      note: `Xác nhận thanh toán tự động qua webhook (${transactionCode}).`,
    });

    return new Response(JSON.stringify({ ok: true, order_code: orderCode }), { status: 200, headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
