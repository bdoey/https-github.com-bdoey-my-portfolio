/* Simulated data for the admin console and the demo.
   Generated from a fixed seed, so every visitor sees the same numbers. */
(function () {
  const GW = (window.GW = window.GW || {});

  // ---------- Calendar ----------
  const DAY = 86400000;
  const N = 180;                        // days of history
  const END = Date.UTC(2026, 8, 25);    // Sep 25, 2026
  const dayDate = i => new Date(END - (N - 1 - i) * DAY);
  const fmtDay = i => dayDate(i).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const fmtDayLong = i => dayDate(i).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

  // ---------- Seeded random ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(20260925);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const wIndex = ws => {
    let s = 0; ws.forEach(w => s += w);
    let r = rnd() * s;
    for (let k = 0; k < ws.length; k++) { r -= ws[k]; if (r <= 0) return k; }
    return ws.length - 1;
  };

  // ---------- Providers, models, teams ----------
  const PROV = [
    { id: 'azure', slug: 'azure', name: 'Azure OpenAI', cls: 1, region: 'eastus2' },
    { id: 'bedrock', slug: 'bedrock', name: 'AWS Bedrock', cls: 2, region: 'us-east-1' },
    { id: 'hosted', slug: 'bank-hosted', name: 'BANK-hosted', cls: 3, region: 'dc-east' }
  ];
  // Prices are illustrative, in dollars per million tokens.
  const MODELS = [
    { id: 'gpt-5-mini', name: 'GPT-5 mini', alias: 'standard', provider: 'azure', tin: 1600, tout: 420, pin: 0.25, pout: 2.0, lat: 900 },
    { id: 'gpt-5', name: 'GPT-5', alias: 'advanced', provider: 'azure', tin: 6000, tout: 1200, pin: 1.25, pout: 10, lat: 3200 },
    { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', alias: 'advanced-code', provider: 'bedrock', tin: 6000, tout: 1100, pin: 3, pout: 15, lat: 4600 },
    { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', alias: 'fast', provider: 'bedrock', tin: 2200, tout: 380, pin: 1, pout: 5, lat: 700 },
    { id: 'llama-3.3-70b', name: 'Llama 3.3 70B', alias: 'restricted', provider: 'hosted', tin: 2600, tout: 520, pin: 1.2, pout: 1.2, lat: 1500 },
    { id: 'text-embedding-3-large', name: 'text-embedding-3-large', alias: 'embed', provider: 'azure', tin: 900, tout: 0, pin: 0.13, pout: 0, lat: 120 }
  ];
  MODELS.forEach(m => { m.cpr = (m.tin * m.pin + m.tout * m.pout) / 1e6; m.p = PROV.findIndex(p => p.id === m.provider); });
  const MI = Object.fromEntries(MODELS.map((m, i) => [m.id, i]));
  const deployment = m => `${PROV[m.p].slug}/${PROV[m.p].region}/${m.id}`;

  // w = share of the team's requests per model, in MODELS order
  const TEAMS = [
    { id: 'eng', name: 'Digital Engineering', cc: 'CC-6010', users: 1400, base: 78000, w: [.18, .10, .40, .20, .02, .10], pct: .81, mask: .03, block: .0006, card: .12, tier: 'internal', uc: 'code-assist' },
    { id: 'disputes', name: 'Card Disputes', cc: 'CC-4410', users: 1100, base: 60000, w: [.40, .14, .03, .10, .25, .08], pct: .91, mask: .24, block: .0009, card: .74, tier: 'restricted', uc: 'dispute-summary' },
    { id: 'customer', name: 'Customer Servicing', cc: 'CC-3120', users: 1650, base: 84000, w: [.46, .09, .02, .12, .26, .05], pct: .74, mask: .28, block: .0014, card: .86, tier: 'restricted', uc: 'customer-reply-draft' },
    { id: 'ds', name: 'Data Science', cc: 'CC-5205', users: 260, base: 31000, w: [.20, .22, .12, .08, .10, .28], pct: .96, mask: .06, block: .0003, card: .30, tier: 'confidential', uc: 'analysis-notebook' },
    { id: 'fraud', name: 'Fraud & Financial Crimes', cc: 'CC-5230', users: 190, base: 13500, w: [.18, .18, .06, .06, .40, .12], pct: .63, mask: .19, block: .0008, card: .70, tier: 'restricted', uc: 'case-summary' },
    { id: 'lending', name: 'Consumer Lending', cc: 'CC-4620', users: 430, base: 19500, w: [.35, .24, .06, .10, .18, .07], pct: .68, mask: .12, block: .0005, card: .60, tier: 'confidential', uc: 'loan-doc-review' },
    { id: 'mkt', name: 'Marketing & Brand', cc: 'CC-2105', users: 310, base: 11000, w: [.50, .28, .06, .13, 0, .03], pct: .55, mask: .02, block: .0002, card: .50, tier: 'internal', uc: 'copy-draft' },
    { id: 'risk', name: 'Enterprise Risk & Compliance', cc: 'CC-7015', users: 220, base: 8000, w: [.30, .33, .12, .05, .15, .05], pct: .49, mask: .05, block: .0002, card: .45, tier: 'confidential', uc: 'policy-qa' }
  ];
  const TI = Object.fromEntries(TEAMS.map((t, i) => [t.id, i]));

  // App keys, each taking a share of its team's traffic on one model
  const SVC = {
    eng: [{ id: 'svc-code-review', model: 'claude-sonnet-5', share: .22, uc: 'pr-review' }, { id: 'svc-test-gen', model: 'claude-haiku-4-5', share: .30, uc: 'test-generation' }],
    disputes: [{ id: 'svc-dispute-drafter', model: 'llama-3.3-70b', share: .70, uc: 'dispute-letter-drafting' }],
    customer: [{ id: 'svc-customer-assist', model: 'gpt-5-mini', share: .65, uc: 'customer-chat-assist' }],
    ds: [{ id: 'svc-batch-eval', model: 'gpt-5', share: .45, uc: 'model-eval-batch', spike: true }, { id: 'svc-embed-index', model: 'text-embedding-3-large', share: .85, uc: 'doc-indexing' }],
    fraud: [{ id: 'svc-alert-triage', model: 'llama-3.3-70b', share: .80, uc: 'fraud-alert-triage' }],
    lending: [{ id: 'svc-doc-extract', model: 'gpt-5', share: .55, uc: 'application-extraction' }],
    mkt: [], risk: []
  };

  // ---------- Daily requests and cost ----------
  const HOLI = { '2026-07-03': [.22, 'Independence Day (observed)'], '2026-09-07': [.2, 'Labor Day'] };
  const WD = [.10, .96, 1.04, 1.05, 1.02, .88, .14];

  const REQ = [], COST = [];
  const SPIKE_REQ = new Array(N).fill(0), SPIKE_COST = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const key = dayDate(i).toISOString().slice(0, 10);
    const f = (HOLI[key] ? HOLI[key][0] : WD[dayDate(i).getUTCDay()]) * (0.62 + 0.38 * i / (N - 1));
    const r = [], c = [];
    TEAMS.forEach(t => {
      const rr = [], cc = [];
      MODELS.forEach((m, mi) => {
        const q = Math.round(t.base * t.w[mi] * f * (1 + (rnd() - .5) * .16));
        rr.push(q);
        cc.push(q * m.cpr * (1 + (rnd() - .5) * .1));
      });
      r.push(rr); c.push(cc);
    });
    REQ.push(r); COST.push(c);
  }
  // A retry loop on one app key: 13x and 14x its normal GPT-5 volume on the last two days
  [[N - 2, 12], [N - 1, 13]].forEach(([i, mult]) => {
    const extra = REQ[i][TI.ds][MI['gpt-5']] * mult;
    const ec = extra * MODELS[MI['gpt-5']].cpr;
    REQ[i][TI.ds][MI['gpt-5']] += extra; COST[i][TI.ds][MI['gpt-5']] += ec;
    SPIKE_REQ[i] = extra; SPIKE_COST[i] = ec;
  });

  // ---------- Budgets (month to date is Sep 1-25) ----------
  const MTD0 = N - 25;
  TEAMS.forEach((t, ti) => {
    let mtd = 0, recent = 0;
    for (let i = MTD0; i < N; i++) for (let mi = 0; mi < MODELS.length; mi++) mtd += COST[i][ti][mi];
    for (let i = N - 14; i < N; i++) {
      for (let mi = 0; mi < MODELS.length; mi++) recent += COST[i][ti][mi];
      if (t.id === 'ds') recent -= SPIKE_COST[i];
    }
    t.mtd = mtd;
    t.budget = Math.max(1000, Math.round(mtd / t.pct / 500) * 500);
    t.proj = mtd + (recent / 14) * 5;
  });

  // ---------- People (pseudonymous IDs with a long-tail share of non-app usage) ----------
  TEAMS.forEach(t => {
    const c = t.users > 1000 ? .07 : t.users > 300 ? .12 : .2;
    const mix = t.w.map((w, mi) => w * MODELS[mi].cpr);
    t.humans = Array.from({ length: 8 }, (_, k) => ({
      id: 'e' + String(100000 + Math.floor(rnd() * 899999)),
      share: c / (k + 3),
      model: MODELS[wIndex(mix)]
    }));
  });

  // ---------- Audit log (most recent first) ----------
  const ENT = ['PERSON', 'CUSTOMER_ID', 'CASE_ID', 'PHONE', 'ADDRESS', 'EMAIL', 'US_SSN', 'ACCOUNT_NUMBER'];
  const ENT_W = [.34, .19, .12, .10, .09, .06, .05, .05];
  const hex = n => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
  const b32 = n => Array.from({ length: n }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(rnd() * 32)]).join('');
  const BASE_TS = Date.UTC(2026, 8, 25, 18, 5, 10); // 14:05:10 ET
  const FORCE = { 1: 'limited', 3: 'card', 5: 'fallback', 7: 'limited', 10: 'secret', 14: 'fallback', 18: 'card', 22: 'limited', 29: 'fallback', 35: 'card', 41: 'secret' };
  const lastDayReq = TEAMS.map((t, ti) => REQ[N - 1][ti].reduce((a, b) => a + b, 0) - (t.id === 'ds' ? SPIKE_REQ[N - 1] : 0));
  const AUDIT = [];
  let ts = BASE_TS;
  for (let k = 0; k < 48; k++) {
    ts -= Math.round(2000 + rnd() * 26000);
    const forced = FORCE[k];
    let ti = wIndex(lastDayReq);
    if (forced === 'limited') ti = TI.ds;
    if (forced === 'card') ti = k % 2 ? TI.customer : TI.disputes;
    if (forced === 'secret') ti = TI.eng;
    if (forced === 'fallback') ti = [TI.eng, TI.lending, TI.risk][k % 3];
    const t = TEAMS[ti];
    let caller, app = false, uc = t.uc, mi;
    const svcs = SVC[t.id];
    if (forced === 'limited') {
      caller = 'svc-batch-eval'; app = true; uc = 'model-eval-batch'; mi = MI['gpt-5'];
    } else if (!forced && svcs.length && rnd() < .4) {
      const s = pick(svcs); caller = s.id; app = true; uc = s.uc; mi = MI[s.model];
    } else {
      caller = pick(t.humans).id; mi = wIndex(t.w);
    }
    if (forced === 'fallback') mi = MI['gpt-5'];
    let m = MODELS[mi];
    const tier = m.provider === 'hosted' ? 'restricted' : t.tier;
    const ev = {
      id: 'req_01K' + b32(9), ts, caller, app, team: t, uc, tier, alias: m.alias,
      guard: 'none', short: '', entities: [], note: '', fallbackFrom: null, served: null, p: null,
      tin: 0, tout: 0, cost: 0, latency: 0, hash: 'sha256:' + hex(20)
    };
    if (forced === 'limited') {
      ev.guard = 'limited'; ev.note = 'Key over its 60 RPM limit; gateway returned 429'; ev.latency = 3 + Math.floor(rnd() * 5);
    } else if (forced === 'card' || forced === 'secret') {
      ev.guard = 'blocked';
      ev.short = forced === 'card' ? 'card no.' : 'credential';
      ev.note = forced === 'card' ? 'Card number (PAN) detected' : 'Credential or API key detected';
      ev.latency = 22 + Math.floor(rnd() * 40);
    } else {
      if (forced === 'fallback') {
        ev.guard = 'fallback'; ev.fallbackFrom = 'azure/eastus2/gpt-5 returned 429';
        m = MODELS[MI['claude-sonnet-5']];
      } else if (m.id !== 'text-embedding-3-large' && rnd() < t.mask * 1.7) {
        ev.guard = 'masked';
        const n = 1 + Math.floor(rnd() * 3.2);
        const set = new Set(); while (set.size < n) set.add(ENT[wIndex(ENT_W)]);
        ev.entities = [...set];
      }
      ev.served = deployment(m); ev.p = m.p;
      ev.tin = Math.round(m.tin * (0.45 + rnd() * 1.2));
      ev.tout = Math.round(m.tout * (0.45 + rnd() * 1.2));
      ev.cost = (ev.tin * m.pin + ev.tout * m.pout) / 1e6;
      ev.latency = Math.round(m.lat * (0.6 + rnd() * 0.9)) + (ev.guard === 'masked' ? 40 : 0) + (ev.guard === 'fallback' ? 850 : 0);
    }
    AUDIT.push(ev);
  }

  // The demo's clock continues from the last audit entry, in real seconds.
  const LOADED = Date.now();
  const clock = () => BASE_TS + 2000 + (Date.now() - LOADED);

  // ---------- Formatting ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const int = n => Math.round(n).toLocaleString('en-US');
  const money = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 100 ? '$' + int(v) : v >= 1 ? '$' + v.toFixed(2) : '$' + v.toFixed(4);
  const moneyK = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : money(v);
  const compact = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : int(n);
  const pct0 = x => Math.round(x * 100) + '%';
  const pct1 = x => (x * 100).toFixed(1) + '%';
  const tickMoney = v => v === 0 ? '$0' : v >= 1000 ? '$' + (+(v / 1000).toFixed(1)) + 'K' : '$' + v;
  const etTime = ms => new Date(ms - 4 * 3600e3).toISOString().slice(11, 19);
  const etDate = ms => new Date(ms - 4 * 3600e3).toISOString().slice(0, 10);

  // ---------- Status icons ----------
  function sIcon(sev) {
    if (sev === 'crit') return '<svg class="si" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.5" class="f-crit"/><path d="M8 4.2v4.6" class="g-light"/><circle cx="8" cy="11.6" r="1.05" class="d-light"/></svg>';
    if (sev === 'warn') return '<svg class="si" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 15.3 14.6H.7Z" class="f-warn"/><path d="M8 5.6v4" class="g-dark"/><circle cx="8" cy="12.2" r="1" class="d-dark"/></svg>';
    if (sev === 'good') return '<svg class="si" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.5" class="f-good"/><path d="m4.8 8.2 2.2 2.2 4.2-4.6" class="g-light"/></svg>';
    return '<svg class="si" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.8" class="o-note"/><path d="M8 7.2v4.2" class="g-note"/><circle cx="8" cy="4.8" r="1" class="d-note"/></svg>';
  }

  GW.data = {
    N, DAY, END, HOLI, dayDate, fmtDay, fmtDayLong,
    PROV, MODELS, MI, TEAMS, TI, SVC, REQ, COST, SPIKE_REQ, SPIKE_COST,
    ENT, ENT_W, AUDIT, deployment, clock
  };
  GW.fmt = { esc, int, money, moneyK, compact, pct0, pct1, tickMoney, etTime, etDate };
  GW.ui = { sIcon };
})();
