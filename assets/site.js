{
  const ic = {
    plan:'<rect x="6" y="10" width="40" height="34" rx="4" stroke="#2a2a2b" stroke-width="3" fill="none"/><rect x="12" y="18" width="14" height="5" rx="1.5" fill="#D62027"/><rect x="22" y="27" width="16" height="5" rx="1.5" fill="#D62027"/><rect x="18" y="36" width="20" height="5" rx="1.5" fill="#2a2a2b"/>',
    draw:'<path d="M8 44h36" stroke="#2a2a2b" stroke-width="3"/><path d="M12 40V12h20l8 8v20" stroke="#2a2a2b" stroke-width="3" fill="none"/><path d="M18 22h10M18 28h16M18 34h12" stroke="#D62027" stroke-width="3"/>',
    qs:'<rect x="10" y="6" width="32" height="40" rx="4" stroke="#2a2a2b" stroke-width="3" fill="none"/><rect x="16" y="12" width="20" height="8" rx="1.5" fill="#D62027"/><g fill="#2a2a2b"><circle cx="19" cy="27" r="2.5"/><circle cx="26" cy="27" r="2.5"/><circle cx="33" cy="27" r="2.5"/><circle cx="19" cy="35" r="2.5"/><circle cx="26" cy="35" r="2.5"/><circle cx="33" cy="35" r="2.5"/></g>',
    con:'<path d="M14 6h18l8 8v32H14z" stroke="#2a2a2b" stroke-width="3" fill="none"/><path d="M20 20h12M20 26h14" stroke="#2a2a2b" stroke-width="3"/><path d="M20 38c3-4 5 2 8-2s4 1 7-1" stroke="#D62027" stroke-width="3" fill="none"/>'
  };
  const svcs = [
    ['plan','Planning and scheduling','Baseline schedules, critical path management and progress tracking in Primavera P6.',['Baseline and revised programmes','Monthly updates and reports','Delay analysis and recovery plans']],
    ['draw','Shop drawings','Detailed, buildable drawings that are coordinated with the other trades and cut rework on site.',['Architectural and structural','Coordinated with MEP and finishes','Prepared for consultant approval']],
    ['qs','Quantity surveying','Take-offs, cost estimates and tight budget control from tender to final account.',['Quantity take-offs','Cost estimates and BOQs','Interim payment certificates']],
    ['con','Contract administration','Contracts, variations and claims managed with clear, timely records.',['Variation registers','Claims and extension of time','Correspondence and final account']]
  ];
  if (document.getElementById('svcs')) document.getElementById('svcs').innerHTML = svcs.map(([i,t,d,l]) =>
    `<article class="svc" id="${i}"><svg viewBox="0 0 52 52" aria-hidden="true">${ic[i]}</svg><h3>${t}</h3><p>${d}</p><ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul></article>`).join('');

  const steps = [
    ['Tell us the scope','Planning, shop drawings, QS or contracts, for one phase or the whole project.'],
    ['We assign the engineers','Experienced engineers matched to your project and its timeline.'],
    ['One point of contact','IM Engineering manages the team, the quality and the reporting.'],
    ['The work keeps moving','We scale the team up or down as your project needs change.']
  ];
  if (document.getElementById('steps')) document.getElementById('steps').innerHTML = steps.map(([t,d],i) =>
    `<div class="step"><div class="n">${i+1}</div><h3>${t}</h3><p>${d}</p></div>`).join('');

  if (document.getElementById('types')) document.getElementById('types').innerHTML = ['Residential compounds','Villas','Mosques','A stadium','Agricultural farms','Industrial factories']
    .map(x=>`<span>${x}</span>`).join('');

  const tick = '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="#D62027"/><path d="M8 14.5l4 4 8-9" stroke="#fff" stroke-width="2.6" fill="none"/></svg>';
  if (document.getElementById('checks')) document.getElementById('checks').innerHTML = [
    'Every activity has a predecessor and a successor, except the project start and finish',
    'No hard constraints unless the contract requires them',
    'Durations are based on quantities and realistic production rates',
    'Milestones match the contract dates',
    'The critical path is continuous and makes sense to the site team'
  ].map(x=>`<li>${tick}${x}</li>`).join('');

  document.getElementById('yr').textContent = new Date().getFullYear();

  const f = document.getElementById('f');
  if (f) f.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const note = document.getElementById('fnote');
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('fe'));
    const phoneOk = v('fp').replace(/[^0-9]/g,'').length >= 8;
    if (!v('fn') || !v('fm') || !emailOk || !phoneOk) {
      note.textContent = 'Please add your name, a valid email, a phone number and a short message, so we can get back to you.';
      return;
    }
    if (v('fh')) return;
    const subject = `Project enquiry: ${v('fs')}`;
    const body = `Name: ${v('fn')}\nCompany: ${v('fc') || '-'}\nEmail: ${v('fe')}\nPhone: ${v('fp')}\nService: ${v('fs')}\n\n${v('fm')}`;
    const viaMailApp = () => {
      window.location.href = `mailto:info@imengineering.net?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      note.textContent = 'We could not send it from here, so your email app should open with your message ready. If it does not, write to info@imengineering.net.';
    };
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true;
    note.textContent = 'Sending your message...';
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
        note.textContent = 'Thank you. Your message has been sent to IM Engineering, and we will get back to you soon.';
      } else { viaMailApp(); }
    }).catch(viaMailApp).finally(() => { btn.disabled = false; });
  });
}
