(() => {
  const AR = document.documentElement.lang === 'ar';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // WhatsApp button: a chat with IM Engineering from any page of the website and the portal
  try {
    const wa = document.createElement('a');
    wa.className = 'wa-float';
    wa.href = 'https://wa.me/201001292564?text=' + encodeURIComponent(AR ? 'مرحبًا IM Engineering، ' : 'Hello IM Engineering, ');
    wa.target = '_blank'; wa.rel = 'noopener';
    const label = AR ? 'تواصل مع IM Engineering على واتساب' : 'Chat with IM Engineering on WhatsApp';
    wa.setAttribute('aria-label', label); wa.title = label;
    wa.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.3.6 4.4 1.7 6.3L3 29l7.3-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.7 12.7-12.6C28.8 8.6 23.1 3 16 3zm0 23.3c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4a10.4 10.4 0 0 1-1.6-5.6C5.3 9.8 10.1 5.1 16 5.1s10.7 4.7 10.7 10.5S21.9 26.3 16 26.3zm5.9-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.7c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5 1.9.8 2.6.9 3.6.7.6-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.1-.3-.2-.6-.3z"/></svg>';
    document.body.append(wa);
  } catch (e) { /* no button */ }

  // red dot on the IM Portal link when the portal saved new notifications on this device
  try {
    if (+localStorage.getItem('im-portal-unread') > 0) {
      document.querySelectorAll('header nav a[href]:not(.lang)').forEach(a => {
        if (/\/portal\/$/.test(new URL(a.href, location.href).pathname)) a.classList.add('hasnote');
      });
    }
  } catch (e) { /* storage off */ }

  // page transition fallback where the browser has no cross-page view transitions
  if (document.documentElement.classList.contains('no-vt') && !reduce) {
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      e.preventDefault();
      document.body.classList.add('leaving');
      setTimeout(() => { location.href = u.href; }, 200);
    });
    addEventListener('pageshow', () => document.body.classList.remove('leaving'));
  }

  // reveal on scroll
  const els = document.querySelectorAll('.reveal, .stagger');
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), {threshold: .12, rootMargin: '0px 0px -40px 0px'});
    els.forEach(el => io.observe(el));
  } else els.forEach(el => el.classList.add('in'));

  // count up the figures
  document.querySelectorAll('[data-count]').forEach(el => {
    const end = +el.dataset.count;
    if (reduce || !('IntersectionObserver' in window)) { el.textContent = end; return; }
    el.textContent = '0';
    const io = new IntersectionObserver(es => { if (!es[0].isIntersecting) return; io.disconnect();
      const t0 = performance.now(), d = 1100;
      const tick = t => { const p = Math.min(1, (t - t0) / d); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick); }, {threshold: .5});
    io.observe(el);
  });

  const yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();

  // contact form: sends straight to info@ through FormSubmit, falls back to the email app
  const f = document.getElementById('f');
  if (f) f.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const note = document.getElementById('fnote');
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('fe'));
    const phoneOk = v('fp').replace(/[^0-9]/g,'').length >= 8;
    if (!v('fn') || !v('fm') || !emailOk || !phoneOk) {
      note.textContent = AR ? 'من فضلك اكتب اسمك وبريدًا إلكترونيًا صحيحًا ورقم هاتف ورسالة قصيرة، حتى نتمكن من التواصل معك.' : 'Please add your name, a valid email, a phone number and a short message, so we can get back to you.';
      return;
    }
    if (v('fh')) return;
    const subject = `${AR ? 'Project enquiry (Arabic site)' : 'Project enquiry'}: ${v('fs')}`;
    const body = `Name: ${v('fn')}\nCompany: ${v('fc') || '-'}\nEmail: ${v('fe')}\nPhone: ${v('fp')}\nService: ${v('fs')}\n\n${v('fm')}`;
    const viaMailApp = () => {
      window.location.href = `mailto:info@imengineering.net?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      note.textContent = AR ? 'تعذر الإرسال من هنا، لذلك سيفتح تطبيق البريد لديك ورسالتك جاهزة. إن لم يفتح، راسلنا على info@imengineering.net.' : 'We could not send it from here, so your email app should open with your message ready. If it does not, write to info@imengineering.net.';
    };
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true;
    note.textContent = AR ? 'جارٍ إرسال رسالتك...' : 'Sending your message...';
    // also keep the enquiry in the portal's Enquiries tab, where only the admin can read it
    try {
      fetch('https://jazfkxzepvhjmrovdzub.supabase.co/rest/v1/quote_requests', {
        method: 'POST', keepalive: true,
        headers: {'Content-Type': 'application/json', 'apikey': 'sb_publishable_2865cAw9zo5EJ4PVx6g7tQ_3pcEWQnA', 'Prefer': 'return=minimal'},
        body: JSON.stringify({ name: v('fn').slice(0, 200), company: v('fc').slice(0, 200) || null, email: v('fe').slice(0, 200),
          phone: v('fp').slice(0, 60), service: v('fs').slice(0, 120) || null, message: v('fm').slice(0, 5000), lang: AR ? 'ar' : 'en' })
      }).catch(() => {});
    } catch (err) { /* the email below still goes out */ }
    fetch('https://formsubmit.co/ajax/info@imengineering.net', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      body: JSON.stringify({
        name: v('fn'), company: v('fc') || '-', email: v('fe'), phone: v('fp'),
        service: v('fs'), message: v('fm'),
        _subject: subject, _replyto: v('fe'), _template: 'table', _captcha: 'false'
      })
    }).then(r => r.json()).then(d => {
      if (d && String(d.success) === 'true') {
        f.reset();
        note.textContent = AR ? 'شكرًا لك. تم إرسال رسالتك إلى IM Engineering، وسنتواصل معك قريبًا.' : 'Thank you. Your message has been sent to IM Engineering, and we will get back to you soon.';
      } else { viaMailApp(); }
    }).catch(viaMailApp).finally(() => { btn.disabled = false; });
  });

  // careers form: normal post with the CV attached, through FormSubmit to info@
  const c = document.getElementById('cf');
  if (c) {
    const base = location.href.split('?')[0].split('#')[0];
    document.getElementById('cnext').value = base + '?sent=1#apply';
    if (/[?&]sent=1/.test(location.search)) {
      const ok = document.getElementById('csent'); if (ok) ok.hidden = false;
    }
    c.addEventListener('submit', e => {
      const v = id => document.getElementById(id).value.trim();
      const note = document.getElementById('cnote');
      const file = document.getElementById('ccv').files[0];
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('ce'));
      const phoneOk = v('cp').replace(/[^0-9]/g,'').length >= 8;
      const typeOk = file && /\.(pdf|docx?)$/i.test(file.name);
      if (!v('cn') || !emailOk || !phoneOk || !v('cpos') || !typeOk) {
        e.preventDefault();
        note.textContent = AR ? 'من فضلك اكتب اسمك وبريدًا إلكترونيًا صحيحًا ورقم هاتف والوظيفة المتقدم لها، وأرفق سيرتك الذاتية بصيغة PDF أو Word.' : 'Please add your name, a valid email, a phone number and the position you are applying for, and attach your CV as a PDF or Word file.';
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        e.preventDefault();
        note.textContent = AR ? 'حجم الملف أكبر من 8 ميجابايت. من فضلك أرفق نسخة أصغر.' : 'Your CV is larger than 8 MB. Please attach a smaller copy.';
        return;
      }
      if (v('ch')) { e.preventDefault(); return; }
      document.getElementById('csubj').value = 'Careers - ' + v('cpos');
      c.querySelector('button[type="submit"]').disabled = true;
      note.textContent = AR ? 'جارٍ إرسال طلبك...' : 'Sending your application...';
    });
  }
})();
