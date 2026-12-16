// POST /api/lead — saves a homepage contact-form lead in Supabase and emails an alert via Resend.
// Needs env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, ALERT_EMAIL (optional: RESEND_FROM, e.g. "ONE NEXUS <alerts@onenexusdigi.com>" once the domain is verified in Resend)

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, PHONE = /^(\+?91)?[6-9]\d{9}$/, INTL = /^\+\d{8,15}$/;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, ALERT_EMAIL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'Server is not configured yet.' });

  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); }
  catch { return res.status(400).json({ error: 'Invalid request.' }); }
  if (body.website) return res.status(200).json({ ok: true }); // honeypot: silently drop bots

  const clip = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
  const lead = {
    name: clip(body.name, 120),
    email: clip(body.email, 200).toLowerCase(),
    phone: clip(body.phone, 20).replace(/[\s\-().]/g, ''),
    business: clip(body.business, 160),
    message: clip(body.message, 3000),
  };
  const missing = [['name', 'Name'], ['email', 'Email'], ['message', 'Message']].filter(([k]) => !lead[k]).map(([, l]) => l);
  if (missing.length) return res.status(400).json({ error: 'Please fill: ' + missing.join(', ') + '.' });
  if (!EMAIL.test(lead.email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (lead.phone && !PHONE.test(lead.phone) && !INTL.test(lead.phone)) return res.status(400).json({ error: 'Please enter a valid mobile number.' });

  // 1) save in Supabase
  const db = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json', Prefer: 'return=representation',
    },
    body: JSON.stringify({ ...lead, status: 'Open' }),
  });
  if (!db.ok) {
    console.error('Supabase lead insert failed', db.status, await db.text());
    return res.status(500).json({ error: 'Could not save your message.' });
  }
  const [saved] = await db.json();

  // 2) email alert (a failed email never loses the lead: it is already saved)
  if (RESEND_API_KEY && ALERT_EMAIL) {
    const when = new Date(saved.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    const wa = lead.phone.replace(/^\+/, '').replace(/^(?=[6-9]\d{9}$)/, '91');
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0a1a47">
      <div style="background:#0a1a47;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0"><b style="font-size:18px">ONE <span style="color:#1fc8e8">NEXUS</span></b><br>New contact-form lead</div>
      <div style="border:1px solid #dbe3f7;border-top:0;padding:18px 22px;border-radius:0 0 10px 10px">
      <p style="margin:0 0 12px"><b>${esc(lead.name)}</b>${lead.business ? ' · ' + esc(lead.business) : ''}<br>
      ✉️ <a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>${lead.phone ? `<br>📞 <a href="tel:${esc(lead.phone)}">${esc(lead.phone)}</a> · <a href="https://wa.me/${esc(wa)}">WhatsApp</a>` : ''}<br>
      <span style="color:#55608a">${when} IST · Status: Open</span></p>
      <p style="margin:0;padding:12px 14px;background:#f4f7ff;border-radius:8px">${esc(lead.message).replace(/\n/g, '<br>')}</p>
      <p style="margin:18px 0 0;font-size:12px;color:#55608a">UNITE • INNOVATE • DOMINATE</p></div></div>`;
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'ONE NEXUS <onboarding@resend.dev>', to: [ALERT_EMAIL], reply_to: lead.email,
          subject: `New lead – ${lead.name}${lead.business ? ' (' + lead.business + ')' : ''}`, html,
        }),
      });
      if (!r.ok) console.error('Resend failed', r.status, await r.text());
    } catch (e) { console.error('Resend error', e); }
  }
  return res.status(200).json({ ok: true, id: saved.id });
};
