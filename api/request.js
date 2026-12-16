// POST /api/request  — saves a Brochure/Menu request in Supabase and emails an alert via Resend.
// Needs env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, ALERT_EMAIL (optional: RESEND_FROM, e.g. "ONE NEXUS <alerts@onenexusdigi.com>" once the domain is verified in Resend)

const REQUIRED = {
  Brochure: ['businessName', 'contactName', 'phone', 'email', 'category', 'location', 'offerings', 'unique', 'language', 'style', 'usage', 'assets'],
  Menu: ['businessName', 'contactName', 'phone', 'email', 'category', 'location', 'itemCount', 'assets', 'style'],
};
const ALLOWED = {
  Brochure: [...REQUIRED.Brochure, 'links', 'targetCustomers', 'prices', 'offers', 'message'],
  Menu: [...REQUIRED.Menu, 'links', 'message'],
};
const LABELS = {
  businessName: 'Business name', contactName: 'Contact person', phone: 'Phone / WhatsApp', email: 'Email',
  category: 'Category', location: 'Location', links: 'Links', offerings: 'Products / services', unique: 'What makes it unique',
  targetCustomers: 'Target customers', prices: 'Prices / packages', offers: 'Offers / discounts', language: 'Brochure language',
  style: 'Design style', usage: 'Where it will be used', assets: 'Logo & photos', itemCount: 'Menu items (approx.)', message: 'Additional message',
};
const PHONE = /^(\+?91)?[6-9]\d{9}$/, INTL = /^\+\d{8,15}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, ALERT_EMAIL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'Server is not configured yet.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (body.website) return res.status(200).json({ ok: true }); // honeypot: silently drop bots

  const formType = body.formType;
  if (!REQUIRED[formType]) return res.status(400).json({ error: 'Unknown form type.' });

  // keep only known fields, trim, cap length
  const a = {};
  for (const k of ALLOWED[formType]) {
    let v = (body.answers || {})[k];
    if (Array.isArray(v)) v = v.map(x => String(x).slice(0, 100)).slice(0, 10);
    else v = v == null ? '' : String(v).trim().slice(0, 2000);
    a[k] = v;
  }
  a.phone = a.phone.replace(/[\s\-().]/g, '');
  const missing = REQUIRED[formType].filter(k => !a[k] || (Array.isArray(a[k]) && !a[k].length));
  if (missing.length) return res.status(400).json({ error: 'Please fill: ' + missing.map(k => LABELS[k]).join(', ') + '.' });
  if (!PHONE.test(a.phone) && !INTL.test(a.phone)) return res.status(400).json({ error: 'Please enter a valid mobile number.' });
  if (!EMAIL.test(a.email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

  // 1) save in Supabase
  const row = {
    form_type: formType, status: 'Open',
    business_name: a.businessName, contact_name: a.contactName, phone: a.phone, email: a.email, answers: a,
  };
  const db = await fetch(`${SUPABASE_URL}/rest/v1/requests`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json', Prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!db.ok) {
    console.error('Supabase insert failed', db.status, await db.text());
    return res.status(500).json({ error: 'Could not save your request.' });
  }
  const [saved] = await db.json();

  // 2) email alert (a failed email never loses the request: it is already saved)
  if (RESEND_API_KEY && ALERT_EMAIL) {
    const when = new Date(saved.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    const rows = Object.entries(a).filter(([, v]) => v && v.length)
      .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#55608a;vertical-align:top;white-space:nowrap">${esc(LABELS[k])}</td><td style="padding:6px 0">${esc(Array.isArray(v) ? v.join(', ') : v).replace(/\n/g, '<br>')}</td></tr>`).join('');
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0a1a47">
      <div style="background:#0a1a47;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0"><b style="font-size:18px">ONE <span style="color:#1fc8e8">NEXUS</span></b><br>New ${formType} request</div>
      <div style="border:1px solid #dbe3f7;border-top:0;padding:18px 22px;border-radius:0 0 10px 10px">
      <p style="margin:0 0 12px"><b>${esc(a.contactName)}</b> · ${esc(a.businessName)}<br>
      📞 <a href="tel:${esc(a.phone)}">${esc(a.phone)}</a> · <a href="https://wa.me/${esc(a.phone.replace(/^\+/, '').replace(/^(?=[6-9]\d{9}$)/, '91'))}">WhatsApp</a><br>
      ✉️ <a href="mailto:${esc(a.email)}">${esc(a.email)}</a><br><span style="color:#55608a">${when} IST · Status: Open</span></p>
      <table style="border-collapse:collapse;font-size:14px">${rows}</table>
      <p style="margin:18px 0 0;font-size:12px;color:#55608a">UNITE • INNOVATE • DOMINATE</p></div></div>`;
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'ONE NEXUS <onboarding@resend.dev>', to: [ALERT_EMAIL], reply_to: a.email,
          subject: `New ${formType} request – ${a.businessName} (${a.contactName})`, html,
        }),
      });
      if (!r.ok) console.error('Resend failed', r.status, await r.text());
    } catch (e) { console.error('Resend error', e); }
  }
  return res.status(200).json({ ok: true, id: saved.id });
};
