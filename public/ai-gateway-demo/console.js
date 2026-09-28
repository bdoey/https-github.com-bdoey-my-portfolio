/* Admin console: KPIs, alerts, spend chart, budgets, models, top callers, guardrails, audit log. */
(function () {
  const GW = window.GW;
  const { N, HOLI, dayDate, fmtDay, fmtDayLong, PROV, MODELS, MI, TEAMS, TI, SVC, REQ, COST, SPIKE_REQ, SPIKE_COST, ENT, ENT_W, AUDIT } = GW.data;
  const { esc, int, money, moneyK, compact, pct0, pct1, tickMoney, etTime, etDate } = GW.fmt;
  const { sIcon } = GW.ui;
  const $ = s => document.querySelector(s);

  const SEV_LABEL = { crit: 'Critical', warn: 'Warning', note: 'Notice', good: 'On track' };
  const budgetSev = used => used >= .9 ? 'crit' : used >= .75 ? 'warn' : 'good';
  const BUDGET_LABEL = { crit: 'Near limit', warn: 'Watch', good: 'On track' };
  const GLABEL = { masked: 'Masked', blocked: 'Blocked', fallback: 'Fallback', limited: 'Rate limited' };

  // ---------- State ----------
  const state = { range: 30, team: 'all', who: 'teams', af: 'all', q: '', shown: 12, open: null, view: 'chart' };
  try {
    const r = +localStorage.getItem('gwc-range'); if ([7, 30, 90].includes(r)) state.range = r;
    const t = localStorage.getItem('gwc-team'); if (t && (t === 'all' || TI[t] !== undefined)) state.team = t;
  } catch (e) { /* storage unavailable */ }
  const save = () => { try { localStorage.setItem('gwc-range', String(state.range)); localStorage.setItem('gwc-team', state.team); } catch (e) { /* ignore */ } };
  const selTeams = () => TEAMS.filter(t => state.team === 'all' || state.team === t.id);
  const visible = () => !document.getElementById('view-console').hidden;

  // ---------- Aggregation ----------
  function aggregate() {
    const b = N - 1, a = N - state.range, pb = a - 1, pa = a - state.range;
    const sel = selTeams().map(t => TI[t.id]);
    const dCost = new Array(N).fill(0), dReq = new Array(N).fill(0), prov = Array.from({ length: N }, () => [0, 0, 0]);
    for (let i = 0; i < N; i++) for (const ti of sel) for (let mi = 0; mi < MODELS.length; mi++) {
      dCost[i] += COST[i][ti][mi]; dReq[i] += REQ[i][ti][mi]; prov[i][MODELS[mi].p] += COST[i][ti][mi];
    }
    const byModel = MODELS.map(() => ({ req: 0, cost: 0, tok: 0 }));
    const byTeam = [];
    let masked = 0, blocked = 0, card = 0, inj = 0;
    for (const ti of sel) {
      const t = TEAMS[ti], row = { t, req: 0, cost: 0, mc: MODELS.map(() => 0) };
      for (let i = a; i <= b; i++) for (let mi = 0; mi < MODELS.length; mi++) {
        const r = REQ[i][ti][mi], c = COST[i][ti][mi], m = MODELS[mi];
        row.req += r; row.cost += c; row.mc[mi] += c;
        byModel[mi].req += r; byModel[mi].cost += c; byModel[mi].tok += r * (m.tin + m.tout);
        masked += r * t.mask; const bl = r * t.block; blocked += bl; card += bl * t.card; inj += r * 0.00004;
      }
      byTeam.push(row);
    }
    const sum = (arr, x, y) => { let s = 0; for (let i = x; i <= y; i++) s += arr[i]; return s; };
    const adopt = i => 0.55 + 0.4 * i / (N - 1);
    const rf = { 7: .78, 30: .9, 90: .96 }[state.range];
    const users = selTeams().reduce((s, t) => s + t.users * adopt(b) * rf, 0);
    const pUsers = selTeams().reduce((s, t) => s + t.users * adopt(pb) * rf, 0);
    return {
      a, b, pa, pb, dCost, dReq, prov, byModel, byTeam, masked, blocked, card, inj, users, pUsers,
      cost: sum(dCost, a, b), req: sum(dReq, a, b), pCost: sum(dCost, pa, pb), pReq: sum(dReq, pa, pb)
    };
  }

  function callers(A) {
    const list = [];
    selTeams().forEach(t => {
      const ti = TI[t.id], mc = MODELS.map(() => 0), mr = MODELS.map(() => 0);
      let spC = 0, spR = 0;
      for (let i = A.a; i <= A.b; i++) {
        for (let mi = 0; mi < MODELS.length; mi++) { mc[mi] += COST[i][ti][mi]; mr[mi] += REQ[i][ti][mi]; }
        if (t.id === 'ds') { spC += SPIKE_COST[i]; spR += SPIKE_REQ[i]; }
      }
      mc[MI['gpt-5']] -= spC; mr[MI['gpt-5']] -= spR;
      let svcC = 0, svcR = 0;
      SVC[t.id].forEach(s => {
        const mi = MI[s.model], c = mc[mi] * s.share, r = mr[mi] * s.share;
        svcC += c; svcR += r;
        list.push({ id: s.id, app: true, t, cost: c + (s.spike ? spC : 0), req: r + (s.spike ? spR : 0), model: MODELS[mi] });
      });
      const poolC = mc.reduce((x, y) => x + y, 0) - svcC, poolR = mr.reduce((x, y) => x + y, 0) - svcR;
      t.humans.forEach(h => list.push({ id: h.id, app: false, t, cost: poolC * h.share, req: poolR * h.share, model: h.model }));
    });
    return list.sort((x, y) => y.cost - x.cost).slice(0, 10);
  }

  // ---------- Rendering ----------
  let A = null;

  function renderFilters() {
    [7, 30, 90].forEach(r => $('#range-' + r).setAttribute('aria-pressed', String(state.range === r)));
    const sel = $('#team-filter');
    if (!sel.options.length) {
      sel.add(new Option('All teams', 'all'));
      TEAMS.forEach(t => sel.add(new Option(t.name, t.id)));
    }
    sel.value = state.team;
    const teamName = state.team === 'all' ? 'All teams' : TEAMS[TI[state.team]].name;
    $('#scope').textContent = `${teamName} · ${fmtDay(A.a)} to ${fmtDay(A.b)}, 2026`;
    $('#who-teams').setAttribute('aria-selected', String(state.who === 'teams'));
    $('#who-people').setAttribute('aria-selected', String(state.who === 'people'));
  }

  function spark(values, w) {
    const h = 44, p = 5, n = values.length;
    const min = Math.min(...values), max = Math.max(...values);
    const x = k => p + k * (w - 2 * p) / (n - 1);
    const y = v => h - p - (v - min) / ((max - min) || 1) * (h - 2 * p);
    const pts = values.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <path class="sp-area" d="M${pts[0]} L${pts.join(' L')} L${x(n - 1).toFixed(1)},${h} L${x(0).toFixed(1)},${h} Z"/>
      <path class="sp-line" d="M${pts.join(' L')}"/>
      <circle class="sp-end" cx="${x(n - 1).toFixed(1)}" cy="${y(values[n - 1]).toFixed(1)}" r="4"/></svg>`;
  }

  function deltaHTML(d, mode) {
    const arrow = d >= 0 ? '▲' : '▼';
    const cls = mode === 'up-good' ? (d >= 0 ? 'good' : 'bad') : mode === 'down-good' ? (d <= 0 ? 'good' : 'bad') : '';
    return `<p class="k-delta ${cls}">${arrow} ${Math.abs(d * 100).toFixed(1)}% vs previous ${state.range} days</p>`;
  }

  function renderKPIs() {
    const trail = (arr, i) => { let s = 0; for (let j = i - 6; j <= i; j++) s += arr[j]; return s / 7; };
    const sc = [], sr = [], sk = [];
    for (let i = A.a; i <= A.b; i++) { const c = trail(A.dCost, i), r = trail(A.dReq, i); sc.push(c); sr.push(r); sk.push(c / r * 1000); }
    const cpk = A.cost / A.req * 1000, pcpk = A.pCost / A.pReq * 1000;
    const teams = selTeams();
    const mtd = teams.reduce((s, t) => s + t.mtd, 0), bud = teams.reduce((s, t) => s + t.budget, 0), proj = teams.reduce((s, t) => s + t.proj, 0);
    const used = mtd / bud, sev = budgetSev(used);
    const apps = teams.reduce((s, t) => s + SVC[t.id].length, 0);
    $('#kpis').innerHTML = `
      <article class="tile hero">
        <p class="k-label">AI spend, last ${state.range} days</p>
        <p class="k-value">${money(A.cost)}</p>
        ${deltaHTML((A.cost - A.pCost) / A.pCost, 'neutral')}
        <div class="spark" data-k="0"></div>
      </article>
      <article class="tile">
        <p class="k-label">Requests</p>
        <p class="k-value">${compact(A.req)}</p>
        ${deltaHTML((A.req - A.pReq) / A.pReq, 'up-good')}
        <div class="spark" data-k="1"></div>
      </article>
      <article class="tile">
        <p class="k-label">Active people</p>
        <p class="k-value">${int(A.users)}</p>
        ${deltaHTML((A.users - A.pUsers) / A.pUsers, 'up-good')}
        <p class="k-sub">plus ${apps} app keys</p>
      </article>
      <article class="tile">
        <p class="k-label">Cost per 1,000 requests</p>
        <p class="k-value">$${cpk.toFixed(2)}</p>
        ${deltaHTML((cpk - pcpk) / pcpk, 'down-good')}
        <div class="spark" data-k="2"></div>
      </article>
      <article class="tile">
        <p class="k-label">September budget used</p>
        <p class="k-value">${pct0(used)}</p>
        <div class="meter" role="img" aria-label="${pct0(used)} of September budget used"><span class="m-${sev}" style="width:${Math.min(100, used * 100).toFixed(1)}%"></span></div>
        <p class="k-sub">${moneyK(mtd)} of ${moneyK(bud)}</p>
        <p class="status">${sIcon(proj / bud > 1 ? 'warn' : 'good')}On pace for ${pct0(proj / bud)} by Sep 30</p>
      </article>`;
    const series = [sc, sr, sk];
    document.querySelectorAll('#kpis .spark').forEach(el => { el.innerHTML = spark(series[+el.dataset.k], Math.max(80, el.clientWidth)); });
  }

  function renderAlerts() {
    const L = [];
    const show = id => state.team === 'all' || state.team === id;
    if (show('ds')) L.push({ sev: 'crit', msg: '<b>Runaway app key.</b> svc-batch-eval (Data Science) is sending 14× its normal GPT-5 volume since Sep 24, 02:10 ET. The pattern matches a retry loop.', act: 'Key limited to 60 RPM · owner paged' });
    selTeams().forEach(t => {
      const used = t.mtd / t.budget, proj = t.proj / t.budget;
      if (used >= .9) L.push({ sev: 'crit', msg: `<b>Budget nearly spent.</b> ${esc(t.name)} has used ${pct0(used)} of its September budget with 5 days left and is on pace for ${pct0(proj)}.`, act: 'Hard stop at 100% · owner notified' });
      else if (proj >= 1) L.push({ sev: 'warn', msg: `<b>Budget on pace to overrun.</b> ${esc(t.name)} is at ${pct0(used)} and on pace for ${pct0(proj)} by Sep 30.`, act: 'Alert sent to cost-center owner' });
    });
    if (state.team === 'all') L.push({ sev: 'warn', msg: '<b>Provider throttling.</b> 4.1% of GPT-5 requests in the last 24 hours failed over to Claude Sonnet 5 on Bedrock after Azure East US 2 returned 429s.', act: 'Failover working · capacity ticket open' });
    if (show('customer') || show('disputes')) {
      let n = 0;
      selTeams().filter(t => t.id === 'customer' || t.id === 'disputes').forEach(t => {
        const ti = TI[t.id];
        for (let i = N - 7; i < N; i++) for (let mi = 0; mi < MODELS.length; mi++) n += REQ[i][ti][mi] * t.block * t.card;
      });
      L.push({ sev: 'note', msg: `<b>Card numbers pasted into prompts.</b> ${int(n)} requests from Customer Servicing and Card Disputes were blocked this week for containing card numbers. None reached a model.`, act: 'Suggest a team refresher' });
    }
    const order = { crit: 0, warn: 1, note: 2 };
    L.sort((x, y) => order[x.sev] - order[y.sev]);
    $('#alerts').innerHTML = L.length ? L.map(a => `
      <li><span class="status">${sIcon(a.sev)}${SEV_LABEL[a.sev]}</span><p class="msg">${a.msg}</p><span class="act">${a.act}</span></li>`).join('')
      : `<li><span class="status">${sIcon('good')}All clear</span><p class="msg">Nothing needs attention for this team right now.</p><span class="act"></span></li>`;
  }

  function niceScale(max, ticks) {
    const raw = max / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw))), nrm = raw / mag;
    const step = (nrm <= 1 ? 1 : nrm <= 2 ? 2 : nrm <= 2.5 ? 2.5 : nrm <= 5 ? 5 : 10) * mag;
    return { step, top: Math.ceil(max / step) * step };
  }

  let hoverK = null;
  function renderSpend() {
    const n = state.range, days = [];
    for (let i = A.a; i <= A.b; i++) days.push({ i, prov: A.prov[i], total: A.prov[i][0] + A.prov[i][1] + A.prov[i][2] });
    const tot = [0, 1, 2].map(p => days.reduce((s, d) => s + d.prov[p], 0));
    const all = tot[0] + tot[1] + tot[2];
    $('#spend-legend').innerHTML = PROV.map((p, k) => `<li><span class="sw bg-s${p.cls}"></span>${p.name} <b>${moneyK(tot[k])}</b><span class="share">${pct0(tot[k] / all)}</span></li>`).join('');

    $('#spend-chart').hidden = state.view !== 'chart';
    $('#spend-table').hidden = state.view === 'chart';
    $('#spend-view').textContent = state.view === 'chart' ? 'Show table' : 'Show chart';

    // Table twin
    $('#spend-table').innerHTML = `<table><thead><tr><th>Date</th>${PROV.map(p => `<th class="num">${p.name}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${
      days.slice().reverse().map(d => `<tr><td>${fmtDayLong(d.i)}</td>${d.prov.map(v => `<td class="num">${money(v)}</td>`).join('')}<td class="num strong">${money(d.total)}</td></tr>`).join('')
    }</tbody></table>`;
    if (state.view !== 'chart') return;

    const wrap = $('#spend-chart');
    const W = Math.max(300, wrap.clientWidth), H = 330;
    const m = { l: 50, r: 6, t: 12, b: 28 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const { step, top } = niceScale(Math.max(...days.map(d => d.total)), 4);
    const y = v => m.t + ph - v / top * ph;
    const band = pw / n, bw = Math.min(24, Math.max(2, band * 0.64));
    const every = n <= 7 ? 1 : n <= 30 ? 5 : 14;
    let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Daily spend stacked by provider from ${fmtDay(A.a)} to ${fmtDay(A.b)}. Total ${money(all)}. Use the left and right arrow keys to read each day.">`;
    for (let v = 0; v <= top + 1e-9; v += step) {
      s += `<line class="${v === 0 ? 'base-l' : 'grid-l'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`;
      s += `<text class="tick" x="${m.l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${tickMoney(v)}</text>`;
    }
    days.forEach((d, k) => {
      const x0 = m.l + band * k + (band - bw) / 2;
      let acc = 0;
      const segs = [0, 1, 2].filter(p => d.prov[p] > 0);
      s += `<g class="col" data-k="${k}">`;
      segs.forEach((p, j) => {
        let yb = y(acc), yt = y(acc + d.prov[p]); acc += d.prov[p];
        if (j > 0) yb -= 1;
        if (j < segs.length - 1) yt += 1;
        const h = yb - yt;
        if (h < 0.6) return;
        if (j === segs.length - 1) {
          const r = Math.min(4, bw / 2, h);
          s += `<path class="seg-${p + 1}" d="M${x0.toFixed(1)},${yb.toFixed(1)} V${(yt + r).toFixed(1)} Q${x0.toFixed(1)},${yt.toFixed(1)} ${(x0 + r).toFixed(1)},${yt.toFixed(1)} H${(x0 + bw - r).toFixed(1)} Q${(x0 + bw).toFixed(1)},${yt.toFixed(1)} ${(x0 + bw).toFixed(1)},${(yt + r).toFixed(1)} V${yb.toFixed(1)} Z"/>`;
        } else {
          s += `<rect class="seg-${p + 1}" x="${x0.toFixed(1)}" y="${yt.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}"/>`;
        }
      });
      s += `</g>`;
      if ((n - 1 - k) % every === 0) s += `<text class="tick" x="${(m.l + band * k + band / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${fmtDay(d.i)}</text>`;
    });
    s += `<rect class="hit" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></svg>`;
    wrap.innerHTML = s;
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; wrap.appendChild(tip);
    const svg = wrap.querySelector('svg');

    const hide = () => { hoverK = null; tip.hidden = true; svg.classList.remove('hovering'); svg.querySelectorAll('.col.on').forEach(g => g.classList.remove('on')); };
    const showK = k => {
      if (k == null || k < 0 || k >= n) { hide(); return; }
      hoverK = k;
      svg.classList.add('hovering');
      svg.querySelectorAll('.col').forEach(g => g.classList.toggle('on', +g.dataset.k === k));
      const d = days[k];
      tip.replaceChildren();
      const date = document.createElement('div'); date.className = 't-date';
      const hk = HOLI[dayDate(d.i).toISOString().slice(0, 10)];
      date.textContent = fmtDayLong(d.i) + (hk ? ' · ' + hk[1] : '');
      const total = document.createElement('div'); total.className = 't-total'; total.textContent = money(d.total) + ' total';
      tip.append(date, total);
      [2, 1, 0].forEach(p => {
        const row = document.createElement('div'); row.className = 't-row';
        const key = document.createElement('span'); key.className = 'key bg-s' + (p + 1);
        const val = document.createElement('b'); val.textContent = money(d.prov[p]);
        const nm = document.createElement('span'); nm.textContent = PROV[p].name;
        row.append(key, val, nm); tip.append(row);
      });
      if ((state.team === 'all' || state.team === 'ds') && SPIKE_COST[d.i] > 0) {
        const note = document.createElement('div'); note.className = 't-note';
        note.textContent = `Includes ${money(SPIKE_COST[d.i])} from the svc-batch-eval retry loop`;
        tip.append(note);
      }
      tip.hidden = false;
      const cx = m.l + band * k + band / 2;
      const tw = tip.offsetWidth, ww = wrap.clientWidth;
      let left = cx + 14; if (left + tw > ww) left = cx - tw - 14; if (left < 0) left = 0;
      tip.style.left = left + 'px';
      tip.style.top = Math.max(0, y(d.total) - 20) + 'px';
    };
    svg.addEventListener('pointermove', e => {
      const rect = svg.getBoundingClientRect();
      const px = (e.clientX - rect.left) * (W / rect.width);
      showK(Math.floor((px - m.l) / band));
    });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('focus', () => showK(n - 1));
    svg.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); showK(Math.max(0, (hoverK ?? n) - 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); showK(Math.min(n - 1, (hoverK ?? -1) + 1)); }
      else if (e.key === 'Escape') hide();
    });
  }

  function renderBudgets() {
    const rows = selTeams().map(t => ({ t, used: t.mtd / t.budget, proj: t.proj / t.budget })).sort((x, y) => y.used - x.used);
    $('#budgets').innerHTML = rows.map(({ t, used, proj }) => {
      const sev = budgetSev(used);
      return `<li>
        <div class="b-top"><span class="b-name">${esc(t.name)}</span><span class="status">${sIcon(sev)}${BUDGET_LABEL[sev]} · ${pct0(used)}</span></div>
        <div class="b-bot">
          <div class="meter thin" role="img" aria-label="${pct0(used)} used"><span class="m-${sev}" style="width:${Math.min(100, used * 100).toFixed(1)}%"></span></div>
          <span class="b-amt">${moneyK(t.mtd)} of ${moneyK(t.budget)} · <span class="b-proj${proj > 1 ? ' over' : ''}">pace ${pct0(proj)}</span></span>
        </div>
      </li>`;
    }).join('');
  }

  function renderModels() {
    const rows = MODELS.map((m, mi) => ({ m, ...A.byModel[mi] })).filter(r => r.req > 0).sort((x, y) => y.cost - x.cost);
    const max = rows[0].cost, total = rows.reduce((s, r) => s + r.cost, 0);
    $('#mod-hint').textContent = `${rows.length} models · ${compact(rows.reduce((s, r) => s + r.tok, 0))} tokens`;
    $('#models').innerHTML = `<table class="models-t"><thead><tr><th>Model</th><th class="num">Requests</th><th class="num">Spend</th><th>Share of spend</th><th class="num">Per 1K req</th></tr></thead><tbody>${
      rows.map(r => `<tr>
        <td><div class="name-cell"><b>${esc(r.m.name)}</b><span class="dotkey sm"><i class="bg-s${PROV[r.m.p].cls}"></i>${PROV[r.m.p].name} · ${esc(r.m.alias)}</span></div></td>
        <td class="num">${compact(r.req)}</td>
        <td class="num strong">${moneyK(r.cost)}</td>
        <td><div class="sharebar"><div class="track"><div class="fill bg-s${PROV[r.m.p].cls}" style="width:${(r.cost / max * 100).toFixed(1)}%"></div></div><span class="pct">${pct1(r.cost / total)}</span></div></td>
        <td class="num">$${(r.cost / r.req * 1000).toFixed(2)}</td>
      </tr>`).join('')
    }</tbody></table>`;
  }

  function renderWho() {
    if (state.who === 'teams') {
      const rows = A.byTeam.slice().sort((x, y) => y.cost - x.cost);
      const max = rows[0].cost, total = rows.reduce((s, r) => s + r.cost, 0);
      const adoptB = 0.55 + 0.4 * A.b / (N - 1), rf = { 7: .78, 30: .9, 90: .96 }[state.range];
      $('#who').innerHTML = `<table class="who-t"><thead><tr><th>Team</th><th class="num">People</th><th class="num">Requests</th><th class="num">Spend</th><th>Share of spend</th></tr></thead><tbody>${
        rows.map(r => {
          const top = r.mc.indexOf(Math.max(...r.mc));
          return `<tr>
            <td><div class="name-cell"><b>${esc(r.t.name)}</b><span class="dotkey sm"><i class="bg-s${PROV[MODELS[top].p].cls}"></i>${r.t.cc} · mostly ${esc(MODELS[top].name)}</span></div></td>
            <td class="num">${int(r.t.users * adoptB * rf)}</td>
            <td class="num">${compact(r.req)}</td>
            <td class="num strong">${moneyK(r.cost)}</td>
            <td><div class="sharebar"><div class="track"><div class="fill fill-bar" style="width:${(r.cost / max * 100).toFixed(1)}%"></div></div><span class="pct">${pct1(r.cost / total)}</span></div></td>
          </tr>`;
        }).join('')
      }</tbody></table>`;
      $('#who-note').textContent = 'Spend is charged back to each cost center at month end.';
    } else {
      const rows = callers(A);
      const max = rows[0].cost;
      $('#who').innerHTML = `<table class="who-t"><thead><tr><th>Caller</th><th>Team</th><th class="num">Requests</th><th class="num">Spend</th><th>Relative spend</th></tr></thead><tbody>${
        rows.map(r => `<tr>
          <td><div class="name-cell"><span class="caller"><b class="mono">${esc(r.id)}</b><span class="kchip${r.app ? ' app' : ''}">${r.app ? 'App key' : 'Person'}</span></span><span class="dotkey sm"><i class="bg-s${PROV[r.model.p].cls}"></i>mostly ${esc(r.model.name)}</span></div></td>
          <td>${esc(r.t.name)}</td>
          <td class="num">${compact(r.req)}</td>
          <td class="num strong">${money(r.cost)}</td>
          <td><div class="sharebar"><div class="track"><div class="fill fill-bar" style="width:${(r.cost / max * 100).toFixed(1)}%"></div></div></div></td>
        </tr>`).join('')
      }</tbody></table>`;
      $('#who-note').textContent = 'People appear as pseudonymous employee IDs. Resolving an ID to a name requires the auditor role, and the lookup is logged.';
    }
  }

  function renderGuard() {
    $('#gstats').innerHTML = `
      <div class="gstat"><span class="v">${compact(A.masked)}</span><span class="l">Prompts masked</span><span class="s">${pct1(A.masked / A.req)} of requests</span></div>
      <div class="gstat"><span class="v">${int(A.blocked)}</span><span class="l">Blocked at the gateway</span><span class="s">${pct1(A.blocked / A.req)} of requests</span></div>
      <div class="gstat"><span class="v">${int(A.inj)}</span><span class="l">Injection attempts</span><span class="s">flagged for review</span></div>`;
    const ents = ENT.map((e, k) => ({ e, n: A.masked * 2.4 * ENT_W[k] })).sort((x, y) => y.n - x.n);
    const max = ents[0].n;
    $('#ents').innerHTML = ents.map(x => `<div class="ent"><span class="n">${x.e}</span><div><div class="bar" style="width:${(x.n / max * 100).toFixed(1)}%"></div></div><span class="c">${compact(x.n)}</span></div>`).join('');
    $('#reasons').innerHTML = `
      <div><span>Card number (PAN) in prompt</span><b>${int(A.card)}</b></div>
      <div><span>Credential or API key in prompt</span><b>${int(A.blocked - A.card)}</b></div>`;
  }

  function renderAudit() {
    const byTeam = AUDIT.filter(e => state.team === 'all' || e.team.id === state.team);
    const counts = { all: byTeam.length }; Object.keys(GLABEL).forEach(k => counts[k] = byTeam.filter(e => e.guard === k).length);
    $('#audit-chips').innerHTML = [['all', 'All'], ...Object.entries(GLABEL)].map(([k, l]) =>
      `<button type="button" data-af="${k}" aria-pressed="${state.af === k}">${l}<span class="cnt">${counts[k]}</span></button>`).join('');
    const q = state.q.trim().toLowerCase();
    const rows = byTeam.filter(e => (state.af === 'all' || e.guard === state.af) &&
      (!q || [e.id, e.caller, e.team.name, e.served || '', e.alias, e.uc].some(v => v.toLowerCase().includes(q))));
    const shown = rows.slice(0, state.shown);
    const gcell = e => e.guard === 'none' ? '<span class="gchip none">passed</span>'
      : e.guard === 'masked' ? `<span class="gchip masked">Masked · ${e.entities.length}</span>`
      : e.guard === 'blocked' ? `<span class="gchip blocked">Blocked · ${esc(e.short || 'policy')}</span>`
      : `<span class="gchip ${e.guard}">${GLABEL[e.guard]}</span>`;
    const detail = e => {
      const stopped = e.guard === 'blocked' || e.guard === 'limited';
      const pre = e.guard === 'blocked' ? `blocked: ${e.note.toLowerCase()}`
        : e.guard === 'limited' ? 'rate limit: 429 returned'
        : e.entities.length ? `presidio masked ${e.entities.join(', ')}` : 'passed';
      const post = stopped ? 'not run' : e.entities.length ? `passed · ${e.entities.length} value${e.entities.length > 1 ? 's' : ''} restored` : 'passed';
      const keep = e.tier === 'restricted' ? 'not stored (restricted tier)' : e.tier === 'confidential' ? 'masked copy, 90-day retention' : 'masked copy, 30-day retention';
      const f = [
        ['request_id', e.id], ['time', `${etDate(e.ts)} ${etTime(e.ts)} ET`], ['caller', `${e.caller} (${e.app ? 'app key' : 'person, SSO'})`],
        ['team / cost_center', `${e.team.name} / ${e.team.cc}`], ['use_case', e.uc], ['data_tier', e.tier],
        ['model_alias', e.alias], ['model_served', e.served || 'none, stopped at gateway'], ['fallback', e.fallbackFrom ? e.fallbackFrom + ', retried on Bedrock' : 'no'],
        ['tokens in / out', `${int(e.tin)} / ${int(e.tout)}`], ['cost_usd', e.cost ? e.cost.toFixed(5) : '0.00000'], ['latency_ms', int(e.latency)],
        ['pre_call guardrails', pre, true], ['post_call guardrails', post], ['prompt_text', keep, e.tier === 'restricted'],
        ['record_hash', e.hash], ['exported', `SIEM at ${etTime(e.ts + 2000)} ET`], ['note', e.note || '—']
      ];
      return `<tr class="detail"><td colspan="7"><dl class="rec">${f.map(([k, v, g]) => `<div><dt>${k}</dt><dd${g ? ' class="g"' : ''}>${esc(v)}</dd></div>`).join('')}</dl></td></tr>`;
    };
    $('#audit').innerHTML = `<table class="audit-t"><thead><tr><th>Time (ET)</th><th>Caller</th><th>Model served</th><th>Tier</th><th class="num">Tokens</th><th class="num">Cost</th><th>Guardrail</th></tr></thead><tbody>${
      shown.length ? shown.map(e => {
        const open = state.open === e.id;
        const served = e.served ? e.served.split('/').pop() : '';
        return `<tr class="ev${e.mine ? ' mine' : ''}" tabindex="0" data-id="${e.id}" aria-expanded="${open}">
          <td class="time">${etTime(e.ts)}</td>
          <td><div class="name-cell"><span class="caller"><b class="mono">${esc(e.caller)}</b>${e.mine ? '<span class="kchip you">You</span>' : ''}</span><small>${esc(e.team.name)}</small></div></td>
          <td>${e.served ? `<span class="dotkey"><i class="bg-s${PROV[e.p].cls}"></i>${esc(served)}</span>` : '<span class="note-s">none</span>'}</td>
          <td><span class="tier ${e.tier}">${e.tier}</span></td>
          <td class="num">${e.tin ? int(e.tin + e.tout) : '0'}</td>
          <td class="num">${e.cost ? '$' + e.cost.toFixed(4) : '$0'}</td>
          <td>${gcell(e)}</td>
        </tr>${open ? detail(e) : ''}`;
      }).join('') : '<tr><td colspan="7" class="note-s">No requests match these filters.</td></tr>'
    }</tbody></table>`;
    $('#audit-count').textContent = `Showing ${shown.length} of ${rows.length} requests`;
    $('#audit-more').hidden = rows.length <= state.shown;
  }

  function renderAll() {
    A = aggregate();
    renderFilters(); renderKPIs(); renderAlerts(); renderSpend(); renderBudgets(); renderModels(); renderWho(); renderGuard(); renderAudit();
  }

  // ---------- Events ----------
  document.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => { state.range = +b.dataset.range; save(); renderAll(); }));
  $('#team-filter').addEventListener('change', e => { state.team = e.target.value; state.shown = 12; state.open = null; save(); renderAll(); });
  $('#who-teams').addEventListener('click', () => { state.who = 'teams'; renderFilters(); renderWho(); });
  $('#who-people').addEventListener('click', () => { state.who = 'people'; renderFilters(); renderWho(); });
  $('#spend-view').addEventListener('click', () => { state.view = state.view === 'chart' ? 'table' : 'chart'; renderSpend(); });
  $('#audit-chips').addEventListener('click', e => { const b = e.target.closest('[data-af]'); if (!b) return; state.af = b.dataset.af; state.shown = 12; renderAudit(); });
  $('#audit-q').addEventListener('input', e => { state.q = e.target.value; state.shown = 12; renderAudit(); });
  $('#audit-more').addEventListener('click', () => { state.shown += 12; renderAudit(); });
  const toggleRow = tr => {
    const id = tr.dataset.id; state.open = state.open === id ? null : id; renderAudit();
    const again = document.querySelector(`tr.ev[data-id="${id}"]`); if (again) again.focus();
  };
  $('#audit').addEventListener('click', e => { const tr = e.target.closest('tr.ev'); if (tr) toggleRow(tr); });
  $('#audit').addEventListener('keydown', e => { const tr = e.target.closest('tr.ev'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleRow(tr); } });

  let rt = null;
  const ro = new ResizeObserver(() => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (A && visible()) { renderKPIs(); renderSpend(); } }, 80);
  });
  ro.observe($('#spend-chart').parentElement);
  ro.observe($('#kpis'));

  // ---------- Public API ----------
  let pendingFocus = null;
  GW.console = {
    show() {
      renderAll();
      if (pendingFocus) {
        const row = document.querySelector(`tr.ev[data-id="${pendingFocus}"]`);
        pendingFocus = null;
        if (row) { row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true }); }
      }
    },
    // Called by the demo after each request finishes
    addEvent(ev) {
      AUDIT.unshift(ev);
      const ti = TI[ev.team.id];
      if (ev.served) {
        const mi = MI[ev.served.split('/').pop()];
        REQ[N - 1][ti][mi] += 1; COST[N - 1][ti][mi] += ev.cost;
      }
    },
    focus(id) {
      state.af = 'all'; state.q = ''; state.shown = 12; state.open = id;
      const ev = AUDIT.find(e => e.id === id);
      if (ev && state.team !== 'all' && state.team !== ev.team.id) state.team = 'all';
      const q = document.getElementById('audit-q'); if (q) q.value = '';
      pendingFocus = id;
    }
  };
})();
