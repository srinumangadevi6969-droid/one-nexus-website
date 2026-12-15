/* ONE NEXUS request forms: validation + submit */
window.ONX = (() => {
  const PHONE = /^(\+?91)?[6-9]\d{9}$/;           // Indian mobile, optional +91
  const INTL = /^\+\d{8,15}$/;                     // or any international number with +
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const cleanPhone = v => v.replace(/[\s\-().]/g, '');

  function check(fld) {
    const k = fld.dataset.k, group = fld.dataset.group, err = fld.querySelector('.err');
    let msg = '';
    if (group) {
      if ('req' in fld.dataset && !fld.querySelector('input:checked'))
        msg = group === 'checkbox' ? 'Please choose at least one option.' : 'Please choose one option.';
    } else {
      const el = fld.querySelector('input,select,textarea'), v = el.value.trim();
      if (el.required && !v) msg = 'This field is required.';
      else if (v && el.type === 'tel' && !(PHONE.test(cleanPhone(v)) || INTL.test(cleanPhone(v))))
        msg = 'Enter a valid 10-digit mobile number (e.g. 98765 43210).';
      else if (v && el.type === 'email' && !EMAIL.test(v)) msg = 'Enter a valid email address.';
      else if (v && el.type === 'number' && !(+v >= 1 && +v <= 1000)) msg = 'Enter a number between 1 and 1000.';
    }
    err.textContent = msg;
    fld.classList.toggle('bad', !!msg);
    return !msg;
  }

  function collect(form) {
    const out = {};
    form.querySelectorAll('.fld').forEach(fld => {
      const k = fld.dataset.k;
      if (fld.dataset.group === 'checkbox') out[k] = [...fld.querySelectorAll('input:checked')].map(i => i.value);
      else if (fld.dataset.group === 'radio') out[k] = fld.querySelector('input:checked')?.value || '';
      else out[k] = fld.querySelector('input,select,textarea').value.trim();
    });
    if (out.phone) out.phone = cleanPhone(out.phone);
    return out;
  }

  function bind(form) {
    form.querySelectorAll('.fld').forEach(fld => {
      fld.addEventListener('change', () => fld.classList.contains('bad') && check(fld));
      fld.addEventListener('focusout', e => { if (!fld.dataset.group && e.target.value) check(fld); });
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const status = form.querySelector('.formerr'), btn = form.querySelector('button[type=submit]');
      status.textContent = '';
      const flds = [...form.querySelectorAll('.fld')];
      const ok = flds.map(check).every(Boolean);
      if (!ok) {
        const first = form.querySelector('.bad');
        first.scrollIntoView({ behavior: 'smooth', block: 'center' });
        first.querySelector('input,select,textarea')?.focus({ preventScroll: true });
        status.textContent = 'Please fix the highlighted fields.';
        return;
      }
      btn.disabled = true; const label = btn.textContent; btn.textContent = 'Sending…';
      try {
        const res = await fetch('/api/request', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ formType: form.dataset.type, answers: collect(form), website: form.website.value })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Something went wrong.');
        form.reset();
        const d = document.getElementById('done'); d.hidden = false; d.querySelector('a').focus();
      } catch (err) {
        status.textContent = err.message + ' Please try again, or WhatsApp us on +91 95817 19789.';
      } finally { btn.disabled = false; btn.textContent = label; }
    });
  }
  return { bind, PHONE, INTL, EMAIL };
})();
