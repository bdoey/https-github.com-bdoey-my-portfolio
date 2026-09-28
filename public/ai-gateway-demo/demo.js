/* Interactive demo: runs a request through the six gateway steps and animates the diagram.
   Everything is simulated in the browser. Nothing typed here is sent anywhere. */
(function () {
  const GW = window.GW;
  const { PROV, MODELS, MI, TEAMS, TI, deployment, clock } = GW.data;
  const { int, pct0, etTime, etDate } = GW.fmt;
  const byId = id => document.getElementById(id);
  const MODEL = id => MODELS[MI[id]];
  const TEAM = id => TEAMS[TI[id]];
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOP = reduced ? 0 : 230;
  const DWELL = reduced ? 220 : 380;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rid = n => Array.from({ length: n }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(Math.random() * 32)]).join('');
  const hex = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const PROV_SHORT = ['Azure', 'Bedrock', 'BANK-hosted'];
  const PROV_KEY = ['azure', 'bedrock', 'hosted'];
  const ROUTE_Y = { azure: 130, bedrock: 222, hosted: 429 };

  // ---------- Callers, aliases, examples ----------
  const CALLERS = [
    { id: 'e204118', label: 'e204118 · Card Disputes (person)', team: 'disputes', app: false, box: 'c-assist', allowed: ['standard', 'restricted'], uc: 'dispute-letter-drafting', rpm: 4, limit: 30 },
    { id: 'e517342', label: 'e517342 · Digital Engineering (person)', team: 'eng', app: false, box: 'c-dev', allowed: ['standard', 'advanced', 'advanced-code', 'fast'], uc: 'code-assist', rpm: 9, limit: 30 },
    { id: 'svc-customer-assist', label: 'svc-customer-assist · Customer Servicing (app)', team: 'customer', app: true, box: 'c-apps', allowed: ['standard', 'restricted'], uc: 'customer-chat-assist', rpm: 38, limit: 120 },
    { id: 'svc-batch-eval', label: 'svc-batch-eval · Data Science (app)', team: 'ds', app: true, box: 'c-ds', allowed: ['standard', 'advanced', 'fast'], uc: 'model-eval-batch', rpm: 840, limit: 60 }
  ];
  const CI = Object.fromEntries(CALLERS.map(c => [c.id, c]));
  const CALLER_Y = { 'c-dev': 184, 'c-assist': 254, 'c-apps': 324, 'c-ds': 394 };

  const ALIASES = {
    standard: { model: 'gpt-5-mini', fallback: 'claude-haiku-4-5' },
    advanced: { model: 'gpt-5', fallback: 'claude-sonnet-5' },
    'advanced-code': { model: 'claude-sonnet-5', fallback: 'gpt-5' },
    fast: { model: 'claude-haiku-4-5', fallback: 'gpt-5-mini' },
    restricted: { model: 'llama-3.3-70b', fallback: null }
  };

  const PRESETS = [
    {
      id: 'letter', label: 'Customer letter with personal data', caller: 'e204118', alias: 'standard', throttle: false,
      text: 'Draft a short reply to customer Maria Alvarez (customer #04417290, SSN 123-45-6789, phone 312-555-0147) confirming that dispute DSP-88213 was resolved in her favor and the credit is now final.',
      reply: ph => `Dear ${ph('PERSON', 'valued customer')},\n\nThank you for your patience while we reviewed dispute ${ph('CASE_ID', 'your dispute')}. We resolved it in your favor, and the credit on your account is now final. You don't need to do anything else.\n\nIf you have questions, reply to this message and our team will help.`
    },
    {
      id: 'card', label: 'Pasted card number', caller: 'e204118', alias: 'standard', throttle: false,
      text: 'Customer says the $482.19 charge on card 4111 1111 1111 1111 was never authorized. Summarize the dispute for the case file.'
    },
    {
      id: 'code', label: 'Coding question', caller: 'e517342', alias: 'advanced-code', throttle: false, code: true,
      text: 'Write a Python function that retries an HTTP call with exponential backoff and jitter, up to 5 attempts.',
      reply: () => [
        'import random, time',
        'import requests',
        '',
        'def get_with_retry(url, attempts=5, base=0.5, cap=8.0):',
        '    for n in range(attempts):',
        '        try:',
        '            r = requests.get(url, timeout=10)',
        '            if r.status_code < 500 and r.status_code != 429:',
        '                return r',
        '        except requests.RequestException:',
        '            pass',
        '        if n < attempts - 1:',
        '            time.sleep(random.uniform(0, min(cap, base * 2 ** n)))',
        '    raise RuntimeError(f"gave up after {attempts} attempts")'
      ].join('\n')
    },
    {
      id: 'failover', label: 'Provider outage', caller: 'e517342', alias: 'advanced', throttle: true,
      text: 'Summarize our internal policy on quarterly vendor access reviews in five bullet points.',
      reply: () => [
        '• Each vendor account is reviewed once a quarter by its business owner.',
        '• Access that is not confirmed within 10 business days is suspended.',
        '• Privileged vendor accounts also need sign-off from Security.',
        '• Every review decision is recorded in the access management system.',
        '• Exceptions go to the risk committee and expire after 90 days.'
      ].join('\n')
    },
    {
      id: 'runaway', label: 'Runaway batch job', caller: 'svc-batch-eval', alias: 'advanced', throttle: false,
      text: 'Grade answer 118 of 4,000 in eval batch 2291 against the reference answer and return a score from 1 to 5.'
    }
  ];

  // ---------- Simplified detectors (production would use Presidio with custom recognizers) ----------
  const BLOCKING = { CARD_NUMBER: true, SECRET: true };
  function luhn(d) {
    let s = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; }
    return s % 10 === 0;
  }
  const RULES = [
    { type: 'CARD_NUMBER', re: /\b(?:\d[ -]?){12,18}\d\b/g, ok: v => { const d = v.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && luhn(d); } },
    { type: 'SECRET', re: /\b(?:sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,})\b|\b(?:password|passwd|pwd|api[_ -]?key|secret)\s*[:=]\s*\S+/gi },
    { type: 'US_SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g },
    { type: 'EMAIL', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
    { type: 'PHONE', re: /(?:\(\d{3}\)\s?|\b\d{3}[-. ])\d{3}[-. ]\d{4}\b/g },
    { type: 'CASE_ID', re: /\b(?:DSP|CASE|CLM)-\d{4,8}\b/g },
    { type: 'CUSTOMER_ID', re: /\bcustomer\s*(?:#|no\.?|number|id)?\s*#?\s*(\d{6,10})\b/gi, group: 1 },
    { type: 'ACCOUNT_NUMBER', re: /\b(?:account|acct)\s*(?:#|no\.?|number|ending in)?\s*#?\s*(\d{4,17})\b/gi, group: 1 },
    { type: 'PERSON', re: /\b(?:[Cc]ustomer|[Cc]lient|[Mm]ember|Mr\.?|Ms\.?|Mrs\.?|Dr\.?|Dear)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+)?)/g, group: 1 },
    { type: 'PERSON', re: /\b(?:Maria|James|John|Robert|Michael|David|Linda|Jennifer|Sarah|Emily|Daniel|Jose|Wei|Priya|Ahmed|Olivia|Noah|Liam|Aisha|Carlos|Mei|Fatima|Kevin|Laura)\s+[A-Z][a-z'-]+\b/g }
  ];

  function detect(text) {
    const hits = [];
    RULES.forEach(rule => {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(text))) {
        if (m[0].length === 0) { rule.re.lastIndex++; continue; }
        const val = rule.group ? m[rule.group] : m[0];
        if (!val || (rule.ok && !rule.ok(val))) continue;
        const start = rule.group ? m.index + m[0].lastIndexOf(val) : m.index;
        hits.push({ type: rule.type, start, end: start + val.length, value: val });
      }
    });
    hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    const out = []; let last = -1;
    hits.forEach(h => { if (h.start >= last) { out.push(h); last = h.end; } });
    return out;
  }

  function mask(text, hits) {
    const counters = {}, byVal = {}, map = [];
    let out = '', pos = 0;
    hits.forEach(h => {
      out += text.slice(pos, h.start);
      const key = h.type + '|' + h.value;
      if (!byVal[key]) {
        counters[h.type] = (counters[h.type] || 0) + 1;
        byVal[key] = `<${h.type}_${counters[h.type]}>`;
        map.push({ ph: byVal[key], value: h.value, type: h.type });
      }
      out += byVal[key];
      pos = h.end;
    });
    out += text.slice(pos);
    return { masked: out, map, blocked: hits.find(h => BLOCKING[h.type]) || null };
  }

  const listOf = arr => arr.length < 2 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
  const words = s => (s.trim().match(/\S+/g) || []).length;

  // ---------- Planning: decide what each step does ----------
  let activePreset = null;

  function makeReply(input, mk, model) {
    const preset = PRESETS.find(p => p.id === activePreset);
    const ph = (type, fallback) => (mk.map.find(x => x.type === type) || {}).ph || fallback;
    if (preset && preset.reply && input.text === preset.text) return preset.reply(ph);
    const phs = mk.map.map(x => x.ph);
    return phs.length
      ? `(Simulated reply from ${model.name}.) Here is a draft that refers to ${listOf(phs)}. In a live system the model's full answer would appear here.`
      : `(Simulated reply from ${model.name}.) In a live system the model's answer to your prompt would appear here.`;
  }
  const restore = (s, map) => map.reduce((acc, x) => acc.split(x.ph).join(x.value), s);

  function plan(input) {
    const c = CI[input.caller], team = TEAM(c.team), A = ALIASES[input.alias];
    const hits = detect(input.text), mk = mask(input.text, hits);
    const skip = { st: 'skip', chip: 'Skipped', res: '', text: 'Not run, because the request stopped at an earlier step.' };
    const S = [];
    let stopAt = null, guard = 'none', short = '', note = '', kind = '';

    // 1 Identify
    S.push({
      st: 'ok', chip: 'Identified', res: team.cc,
      text: c.app ? `Virtual key for app ${c.id} → ${team.name}, cost center ${team.cc}.` : `SSO token for ${c.id} → ${team.name}, cost center ${team.cc}.`
    });

    // 2 Authorize and budget
    const used = team.mtd / team.budget;
    if (c.rpm > c.limit) {
      stopAt = 2; guard = 'limited'; kind = 'limited';
      note = `Key over its ${c.limit} RPM limit; gateway returned 429`;
      S.push({ st: 'stop', chip: 'Rate limited', res: '429', text: `This key is sending ${int(c.rpm)} requests a minute against a limit of ${c.limit}. The gateway returned HTTP 429 without calling a model.` });
    } else if (!c.allowed.includes(input.alias)) {
      stopAt = 2; guard = 'blocked'; short = 'not allowed'; kind = 'denied';
      note = `Alias "${input.alias}" is not on the team allow-list; gateway returned 403`;
      S.push({ st: 'stop', chip: 'Not allowed', res: '403', text: `${team.name} is not approved for "${input.alias}". Approved aliases: ${c.allowed.join(', ')}. The gateway returned HTTP 403.` });
    } else {
      S.push({ st: 'ok', chip: 'Allowed', res: pct0(used) + ' of budget', text: `"${input.alias}" is on the team's allow-list. ${pct0(used)} of the September budget is used, and the key is at ${c.rpm} of ${c.limit} requests per minute.` });
    }

    // 3 Protect the prompt
    if (stopAt) S.push(skip);
    else if (mk.blocked) {
      const card = mk.blocked.type === 'CARD_NUMBER';
      stopAt = 3; guard = 'blocked'; short = card ? 'card no.' : 'credential'; kind = card ? 'card' : 'secret';
      note = card ? 'Card number (PAN) detected' : 'Credential or API key detected';
      S.push({ st: 'stop', chip: 'Blocked', res: 'blocked', text: card ? 'Found a card number that passes the Luhn check. The request stops here and never reaches a model.' : 'Found what looks like a password or API key. The request stops here and never reaches a model.' });
    } else if (mk.map.length) {
      guard = 'masked';
      const n = mk.map.length;
      S.push({ st: 'mask', chip: `Masked ${n}`, res: `masked ${n}`, text: `Replaced ${n} value${n > 1 ? 's' : ''} with placeholders: ${[...new Set(mk.map.map(x => x.type))].join(', ')}.` });
    } else {
      S.push({ st: 'ok', chip: 'Passed', res: 'clean', text: 'No personal data or secrets found.' });
    }

    // 4 Route
    let first = null, served = null, failed = false;
    if (stopAt) S.push(skip);
    else {
      first = MODEL(A.model);
      failed = input.throttle && first.provider === 'azure' && !!A.fallback;
      served = failed ? MODEL(A.fallback) : first;
      if (failed) guard = 'fallback';
      S.push({
        st: 'ok', chip: failed ? 'Failed over' : 'Routed', res: '→ ' + PROV_SHORT[served.p],
        text: failed ? `Azure returned HTTP 429 for ${deployment(first)}, so the router retried on ${deployment(served)}.` : `"${input.alias}" → ${deployment(served)}.`
      });
    }

    // 5 Check the response
    let reply = null;
    if (stopAt) S.push(skip);
    else {
      const raw = makeReply(input, mk, served);
      const n = mk.map.filter(x => raw.includes(x.ph)).length;
      const preset = PRESETS.find(p => p.id === activePreset);
      reply = { raw, restored: restore(raw, mk.map), n, code: !!(preset && preset.code && input.text === preset.text) };
      S.push({
        st: n ? 'mask' : 'ok', chip: n ? `Restored ${n}` : 'Passed', res: n ? `restored ${n}` : 'clean',
        text: 'Output scanned; nothing flagged.' + (n ? ` Swapped ${n} placeholder${n > 1 ? 's' : ''} back to the original value${n > 1 ? 's' : ''} before returning the answer.` : '')
      });
    }

    // 6 Meter and record
    const tin = stopAt ? 0 : 350 + Math.ceil(words(input.text) * 1.35);
    const tout = stopAt ? 0 : Math.ceil(words(reply.raw) * 1.35) + (reply.code ? 60 : 0);
    const cost = stopAt ? 0 : (tin * served.pin + tout * served.pout) / 1e6;
    const latency = stopAt ? 4 + Math.floor(Math.random() * 30)
      : Math.round(served.lat * (0.8 + Math.random() * 0.4)) + 14 + (mk.map.length ? 40 : 0) + (failed ? 850 : 0);
    const id = 'req_01K' + rid(9);
    S.push({
      st: 'ok', chip: 'Recorded', res: 'logged',
      text: stopAt ? `Wrote ${id} with a cost of $0. Refused requests are logged too.` : `Wrote ${id}: ${int(tin + tout)} tokens, $${cost.toFixed(5)}, ${int(latency)} ms. Sent to the SIEM, metrics, and cost reports.`
    });

    const tier = served && served.provider === 'hosted' ? 'restricted' : team.tier;
    const ev = {
      id, ts: clock(), caller: c.id, app: c.app, team, uc: c.uc, tier, alias: input.alias,
      guard, short, entities: stopAt ? [] : [...new Set(mk.map.map(x => x.type))], note,
      fallbackFrom: failed ? `${deployment(first)} returned 429` : null,
      served: served ? deployment(served) : null, p: served ? served.p : null,
      tin, tout, cost, latency, hash: 'sha256:' + hex(20), mine: true
    };
    return { input, c, team, S, stopAt, kind, mk, first, served, failed, reply, ev };
  }

  // ---------- Diagram animation ----------
  let token = 0, isRunning = false;
  const STOP = {};
  const svg = () => byId('gw-svg');
  const packet = () => byId('packet');
  const lit = (...ids) => ids.forEach(id => { const el = byId(id); if (el) el.classList.add('lit'); });
  const live = (id, on) => { const el = byId(id); if (el) el.classList.toggle('live', on); };

  function place(x, y, instant) {
    const p = packet();
    if (instant) {
      p.style.transition = 'none';
      p.style.transform = `translate(${x}px, ${y}px)`;
      p.getBoundingClientRect();
      p.style.transition = '';
    } else {
      p.style.transform = `translate(${x}px, ${y}px)`;
    }
  }
  async function pause(t, ms) { await wait(ms); if (t !== token) throw STOP; }
  async function move(t, x, y) { place(x, y); await pause(t, HOP); }

  function resetDiagram() {
    const s = svg(); if (!s) return;
    s.classList.remove('running');
    s.querySelectorAll('.lit, .live, .cur, .done, .stop, .skip, .mask, .got')
      .forEach(el => el.classList.remove('lit', 'live', 'cur', 'done', 'stop', 'skip', 'mask', 'got'));
    for (let i = 1; i <= 6; i++) byId('sr-' + i).textContent = '';
    byId('azure-429').classList.remove('show');
    packet().classList.remove('on', 'stop');
  }
  function stepCur(i) { byId('st-' + i).classList.add('lit', 'cur'); }
  function stepDone(i, s) {
    const g = byId('st-' + i);
    g.classList.remove('cur');
    g.classList.add('lit', s.st === 'stop' ? 'stop' : s.st === 'skip' ? 'skip' : 'done');
    if (s.st === 'mask') g.classList.add('mask');
    byId('sr-' + i).textContent = s.res || '';
    renderTraceItem(i, s);
  }

  async function play(P) {
    const t = ++token;
    setRunning(true);
    resetDiagram(); renderTrace(); renderOutcome(P, 0);
    svg().classList.add('running');
    try {
      const cy = CALLER_Y[P.c.box];
      lit(P.c.box, 'e-bus', 'e-in', 'l-in');
      place(204, cy, true);
      packet().classList.add('on');
      await pause(t, 150);
      await move(t, 222, cy);
      if (cy !== 237) await move(t, 222, 237);
      await move(t, 318, 237);

      // 1
      lit('k-idp', 'e-idp', 'l-idp'); live('e-idp', true);
      stepCur(1); await pause(t, DWELL);
      live('e-idp', false); stepDone(1, P.S[0]);

      // 2
      await move(t, 318, 301);
      lit('k-redis', 'k-pg'); stepCur(2); await pause(t, DWELL);
      stepDone(2, P.S[1]);
      if (P.stopAt === 2) { await finishStopped(t, P, 3); return; }

      // 3
      await move(t, 318, 365);
      stepCur(3); await pause(t, DWELL);
      stepDone(3, P.S[2]);
      renderOutcome(P, 1);
      if (P.stopAt === 3) { await finishStopped(t, P, 4); return; }

      // 4
      await move(t, 318, 429);
      lit('e-r-main', 'k-vault'); stepCur(4); await pause(t, DWELL * 0.6);
      await move(t, 720, 429);
      const go = async m => {
        const k = PROV_KEY[m.p], y = ROUTE_Y[k];
        lit('e-r-' + k, 'l-' + k, 'p-' + k); live('e-r-' + k, true);
        if (y !== 429) await move(t, 720, y);
        await move(t, 944, y);
        return y;
      };
      let y = await go(P.first);
      if (P.failed) {
        byId('azure-429').classList.add('show');
        packet().classList.add('stop');
        await pause(t, 560);
        live('e-r-azure', false);
        packet().classList.remove('stop');
        await move(t, 720, y);
        y = await go(P.served);
      }
      stepDone(4, P.S[3]);
      await pause(t, 380);

      // 5 (the response comes back through the gateway)
      live('e-r-' + PROV_KEY[P.served.p], false);
      if (y !== 429) await move(t, 720, y);
      await move(t, 720, 429);
      await move(t, 644, 493);
      await move(t, 318, 493);
      stepCur(5); await pause(t, DWELL);
      stepDone(5, P.S[4]);
      renderOutcome(P, 2);

      // 6
      await move(t, 318, 557);
      await recordAndFinish(t, P);
    } catch (e) {
      if (e !== STOP) throw e;
    }
  }

  async function finishStopped(t, P, from) {
    packet().classList.add('stop');
    for (let i = from; i <= 5; i++) stepDone(i, P.S[i - 1]);
    renderOutcome(P, 2);
    await move(t, 318, 557);
    await recordAndFinish(t, P);
  }

  async function recordAndFinish(t, P) {
    lit('e-rec', 'l-rec', 'e-k1', 'e-k2', 'e-k3', 'k-siem', 'k-metrics', 'k-cost', 'k-pg');
    live('e-rec', true);
    stepCur(6); await pause(t, DWELL);
    stepDone(6, P.S[5]);
    await move(t, 644, 557);
    await move(t, 840, 557);
    await move(t, 840, 530);
    await move(t, 944, 530);
    live('e-rec', false);
    packet().classList.remove('on');
    byId(P.c.box).classList.add('got');
    GW.console.addEvent(P.ev);
    renderOutcome(P, 3);
    setRunning(false);
  }

  // ---------- Trace and outcome panels ----------
  const STEP_NAMES = ['Identify the caller', 'Authorize and check budget', 'Protect the prompt', 'Route to a model', 'Check the response', 'Meter and record'];
  const STEP_WAIT = [
    'Resolves the key or SSO token to a person, team, and cost center.',
    'Checks the model allow-list, the rate limit, and the budget.',
    'Masks personal data. Blocks card numbers and secrets.',
    'Maps the alias to a healthy deployment, with failover.',
    'Scans the output and restores masked values.',
    'Writes one record with tokens, cost, and guardrail actions.'
  ];

  function renderTrace() {
    const ol = byId('trace');
    ol.replaceChildren();
    STEP_NAMES.forEach((name, k) => {
      const li = document.createElement('li'); li.id = 'tr-' + (k + 1); li.className = 'wait';
      const n = document.createElement('span'); n.className = 'n'; n.textContent = k + 1;
      const row = document.createElement('div'); row.className = 'row1';
      const h = document.createElement('h3'); h.textContent = name;
      const chip = document.createElement('span'); chip.className = 'tc'; chip.textContent = 'Waiting';
      row.append(h, chip);
      const p = document.createElement('p'); p.textContent = STEP_WAIT[k];
      li.append(n, row, p);
      ol.append(li);
    });
  }
  function renderTraceItem(i, s) {
    const li = byId('tr-' + i); if (!li) return;
    li.className = s.st;
    const chip = li.querySelector('.tc');
    chip.className = 'tc ' + (s.st === 'skip' ? '' : s.st);
    chip.textContent = s.chip;
    li.querySelector('p').textContent = s.text;
  }

  // Build text with placeholders highlighted; restoredMap turns them back into marked real values
  function richText(str, map, restored) {
    const frag = document.createDocumentFragment();
    str.split(/(<[A-Z_]+_\d+>)/).forEach(part => {
      if (!part) return;
      const hit = /^<[A-Z_]+_\d+>$/.test(part) ? map.find(x => x.ph === part) : null;
      if (hit && restored) { const m = document.createElement('mark'); m.className = 'pii'; m.textContent = hit.value; frag.append(m); }
      else if (hit) { const s = document.createElement('span'); s.className = 'ph'; s.textContent = part; frag.append(s); }
      else frag.append(document.createTextNode(part));
    });
    return frag;
  }
  function block(label, content, cls) {
    const d = document.createElement('div'); d.className = 'out-block';
    const l = document.createElement('span'); l.className = 'out-label'; l.textContent = label;
    const pre = document.createElement('pre'); pre.className = 'out-text' + (cls ? ' ' + cls : '');
    if (typeof content === 'string') pre.textContent = content; else pre.append(content);
    d.append(l, pre);
    return d;
  }

  function errorText(P) {
    if (P.kind === 'limited') return `HTTP 429 · Too many requests\nThis key is limited to ${P.c.limit} requests per minute. Retry with backoff, or ask the AI platform team to raise the limit.`;
    if (P.kind === 'denied') return `HTTP 403 · Model not allowed\n${P.team.name} is approved for: ${P.c.allowed.join(', ')}. Request access to "${P.input.alias}" through the AI platform team.`;
    if (P.kind === 'card') return 'HTTP 400 · Request blocked\nYour prompt contains a card number. Remove it or use only the last four digits, then try again.';
    return 'HTTP 400 · Request blocked\nYour prompt contains what looks like a password or API key. Remove it and try again.';
  }

  function recordText(P) {
    const e = P.ev;
    const keep = e.tier === 'restricted' ? 'not stored (restricted tier)' : e.tier === 'confidential' ? 'masked copy, 90-day retention' : 'masked copy, 30-day retention';
    const pre = P.stopAt === 2 ? 'not run' : P.stopAt === 3 ? `blocked: ${e.note.toLowerCase()}` : e.entities.length ? `masked ${e.entities.join(', ')}` : 'passed';
    const rows = [
      ['request_id', e.id],
      ['time', `${etDate(e.ts)} ${etTime(e.ts)} ET`],
      ['caller', `${e.caller} (${e.app ? 'app key' : 'person, SSO'})`],
      ['team', `${e.team.name} · ${e.team.cc}`],
      ['use_case', e.uc],
      ['data_tier', e.tier],
      ['model_alias', e.alias],
      ['model_served', e.served || 'none, stopped at gateway'],
      ['fallback_used', e.fallbackFrom ? `yes (${e.fallbackFrom})` : 'no'],
      ['tokens_in/out', `${int(e.tin)} / ${int(e.tout)}`],
      ['cost_usd', e.cost.toFixed(5)],
      ['latency_ms', int(e.latency)],
      ['pre_call', pre],
      ['http_status', P.kind === 'limited' ? '429' : P.kind === 'denied' ? '403' : P.stopAt ? '400' : '200'],
      ['prompt_text', keep],
      ['record_hash', e.hash]
    ];
    const frag = document.createDocumentFragment();
    rows.forEach(([k, v], i) => {
      const ks = document.createElement('span'); ks.className = 'k'; ks.textContent = k.padEnd(14, ' ') + ' ';
      frag.append(ks, document.createTextNode(v + (i < rows.length - 1 ? '\n' : '')));
    });
    return frag;
  }

  // level: 0 running, 1 after step 3, 2 after step 5 (or stop), 3 done
  function renderOutcome(P, level) {
    const out = byId('outcome');
    out.replaceChildren();
    if (!P) {
      const p = document.createElement('p'); p.className = 'out-empty'; p.textContent = 'Press Send to run the request.'; out.append(p);
      return;
    }
    if (level === 0) {
      const p = document.createElement('p'); p.className = 'out-empty'; p.textContent = 'Running the six checks…'; out.append(p);
      return;
    }
    if (P.stopAt) {
      out.append(block('What left BANK', `Nothing. The request stopped at step ${P.stopAt}.`));
      if (level >= 2) out.append(block('What the caller got back', errorText(P), 'err'));
    } else {
      out.append(block('What left BANK', richText(P.mk.masked, P.mk.map, false)));
      if (level >= 2) {
        if (P.reply.n) {
          const pair = document.createElement('div'); pair.className = 'out-pair';
          pair.append(
            block('Model replied', richText(P.reply.raw, P.mk.map, false)),
            block('Caller received', richText(P.reply.raw, P.mk.map, true))
          );
          out.append(pair);
        } else {
          out.append(block('Caller received', P.reply.raw, P.reply.code ? 'code' : ''));
        }
      }
    }
    if (level >= 3) {
      const d = document.createElement('div'); d.className = 'out-block';
      const l = document.createElement('span'); l.className = 'out-label'; l.textContent = 'Record written at step 6';
      const pre = document.createElement('pre'); pre.className = 'record'; pre.append(recordText(P));
      const a = document.createElement('a'); a.className = 'cta'; a.href = '#console';
      a.textContent = 'Find it in the admin console →';
      a.addEventListener('click', () => GW.console.focus(P.ev.id));
      const row = document.createElement('div'); row.className = 'cta-row'; row.append(a);
      d.append(l, pre, row);
      out.append(d);
    }
  }

  // ---------- Composer ----------
  let inited = false, ranOnce = false;
  const el = {};

  function setRunning(on) {
    isRunning = on;
    if (!el.send) return;
    el.send.disabled = on;
    el.send.textContent = on ? 'Running…' : 'Send through the gateway';
  }

  function updatePresetButtons() {
    el.presets.querySelectorAll('button').forEach(b => {
      const p = PRESETS.find(x => x.id === b.dataset.id);
      b.setAttribute('aria-pressed', String(p.id === activePreset && el.prompt.value === p.text));
    });
  }

  function updateDetected() {
    const hits = detect(el.prompt.value);
    el.detected.replaceChildren();
    if (!el.prompt.value.trim()) { el.detected.textContent = 'Write a prompt or pick an example.'; return; }
    if (!hits.length) { el.detected.textContent = 'Nothing in this prompt needs masking.'; return; }
    const lead = document.createElement('span'); lead.textContent = 'Step 3 will catch:'; el.detected.append(lead);
    hits.forEach(h => {
      const c = document.createElement('span');
      c.className = 'dchip' + (BLOCKING[h.type] ? ' block' : '');
      const v = h.type === 'CARD_NUMBER' ? '•••• ' + h.value.replace(/\D/g, '').slice(-4) : h.value.length > 24 ? h.value.slice(0, 22) + '…' : h.value;
      c.textContent = `${h.type} · ${v}${BLOCKING[h.type] ? ' · blocks request' : ''}`;
      el.detected.append(c);
    });
  }

  function loadPreset(p) {
    activePreset = p.id;
    el.prompt.value = p.text;
    el.caller.value = p.caller;
    el.alias.value = p.alias;
    el.throttle.checked = p.throttle;
    updatePresetButtons();
    updateDetected();
  }

  function run(scroll) {
    if (isRunning) return;
    if (!el.prompt.value.trim()) { updateDetected(); el.prompt.focus(); return; }
    const P = plan({ caller: el.caller.value, alias: el.alias.value, text: el.prompt.value, throttle: el.throttle.checked });
    if (scroll) {
      const d = byId('demo-diagram'), r = d.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.55 || r.bottom < 80) d.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    }
    play(P);
  }

  function init() {
    inited = true;
    el.presets = byId('presets'); el.prompt = byId('prompt'); el.detected = byId('detected');
    el.caller = byId('caller'); el.alias = byId('alias'); el.throttle = byId('throttle'); el.send = byId('send');

    PRESETS.forEach(p => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.id = p.id; b.textContent = p.label; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => loadPreset(p));
      el.presets.append(b);
    });
    CALLERS.forEach(c => el.caller.add(new Option(c.label, c.id)));
    Object.entries(ALIASES).forEach(([k, a]) => {
      const m = MODEL(a.model);
      el.alias.add(new Option(`${k} → ${m.name} (${PROV_SHORT[m.p]})`, k));
    });
    el.prompt.addEventListener('input', () => { updatePresetButtons(); updateDetected(); });
    el.send.addEventListener('click', () => run(true));
    el.prompt.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(true); } });

    renderTrace();
    renderOutcome(null);
  }

  GW.demo = {
    show() {
      if (!inited) init();
      if (!ranOnce) {
        ranOnce = true;
        loadPreset(PRESETS[0]);
        setTimeout(() => run(false), 400);
      }
    },
    reset() {
      token++;
      resetDiagram();
      setRunning(false);
    }
  };
})();
