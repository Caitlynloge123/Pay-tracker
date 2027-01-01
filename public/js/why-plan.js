/*
 * My Why Plan (the second page).
 *   1. My why: what it is, what it costs, how many months, and the take-home that needs.
 *   2. My goal for the month: how hourly, overtime, GP (commission), GP bonus and Accessory & VMP bonus
 *      add up to that take-home after taxes. GP fills in to hit the goal unless it's typed over.
 *   3. My progress: what's been saved, month by month, drawn as a picture that fills up.
 * Rates, taxes and pay periods come from Track My Income's settings. Track My Income reads this
 * plan through window.WhyPlan.forMonth() to show daily goals and progress.
 */
(function () {
  'use strict';

  const KEY = 'commissionTracker.whyPlan.v1';
  const TRACKER_KEY = 'commissionTracker.payTracker.v3';
  const DEFAULT_ANCHOR = '2026-11-22';
  const $ = (id) => document.getElementById(id);
  const store = openStorage();

  const WHYS = [
    ['house', 'Buy a house', 'buy a house'],
    ['car', 'Buy a car', 'buy a car'],
    ['savings', 'Build my savings', 'build my savings'],
    ['debt', 'Pay off debt', 'pay off my debt'],
    ['emergency', 'Emergency fund', 'build an emergency fund'],
    ['trip', 'Take a trip', 'take a trip'],
    ['school', 'Pay for school', 'pay for school'],
    ['wedding', 'Pay for a wedding', 'pay for a wedding'],
    ['family', 'Take care of my family', 'take care of my family'],
    ['custom', 'Something else', ''],
  ];
  const CHARTS = [['house', 'House'], ['car', 'Car'], ['piggy', 'Piggy bank'], ['jar', 'Jar'], ['thermo', 'Thermometer'], ['bars', 'Bar chart']];
  const CHART_FOR_WHY = { house: 'house', car: 'car', savings: 'piggy', emergency: 'piggy', debt: 'thermo' };

  const pad = (n) => String(n).padStart(2, '0');
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const addMonths = (key, n) => { const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const daysIn = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate();
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max || 40) : '');

  function blank() {
    return {
      why: { pick: '', custom: '', amount: '', saved: '', months: '', bills: '' },
      plan: { goal: '', goalAuto: true, regHours: '80', otHours: '0', gp: '', gpAuto: true, av: '0', workDays: {} },
      saves: {},
      chart: '',
      start: todayKey(),
    };
  }

  function openStorage() {
    try {
      const s = window.localStorage;
      s.setItem('__ct_check', '1');
      s.removeItem('__ct_check');
      return s;
    } catch (e) {
      return null;
    }
  }

  function load() {
    const s = blank();
    if (!store) return s;
    try {
      const saved = JSON.parse(store.getItem(KEY) || 'null');
      if (!saved || typeof saved !== 'object') return s;
      const w = saved.why || {};
      ['amount', 'saved', 'months', 'bills'].forEach((k) => { if (typeof w[k] === 'string') s.why[k] = str(w[k]); });
      if (WHYS.some(([id]) => id === w.pick)) s.why.pick = w.pick;
      s.why.custom = str(w.custom, 80);
      const p = saved.plan || {};
      ['goal', 'regHours', 'otHours', 'gp', 'av'].forEach((k) => { if (typeof p[k] === 'string') s.plan[k] = str(p[k]); });
      s.plan.goalAuto = p.goalAuto !== false;
      s.plan.gpAuto = p.gpAuto !== false;
      if (p.workDays && typeof p.workDays === 'object') {
        Object.keys(p.workDays).filter((k) => /^\d{4}-\d{2}$/.test(k)).forEach((k) => { s.plan.workDays[k] = str(p.workDays[k]); });
      }
      if (saved.saves && typeof saved.saves === 'object') {
        Object.keys(saved.saves).filter((k) => /^\d{4}-\d{2}$/.test(k)).forEach((k) => { s.saves[k] = str(saved.saves[k]); });
      }
      if (CHARTS.some(([id]) => id === saved.chart)) s.chart = saved.chart;
      if (typeof saved.start === 'string' && /^\d{4}-\d{2}$/.test(saved.start)) s.start = saved.start;
    } catch (e) { /* bad saved data: start fresh */ }
    return s;
  }

  let state = load();
  let planKey = todayKey();

  function save() {
    if (store) { try { store.setItem(KEY, JSON.stringify(state)); } catch (e) { /* full or blocked */ } }
    window.dispatchEvent(new CustomEvent('ct:plan'));
  }

  /** Rates, taxes and pay period start date from Track My Income's settings. */
  function trackerSettings() {
    let st = {};
    try { st = (JSON.parse((store && store.getItem(TRACKER_KEY)) || 'null') || {}).settings || {}; } catch (e) { st = {}; }
    const s = { ...st };
    if (!PayCalc.isDate(s.anchor)) s.anchor = DEFAULT_ANCHOR;
    s.partTime = s.partTime === '1';
    return s;
  }

  // ---------- the numbers ----------
  const num = (v) => PayCalc.parseAmount(v);
  const savings = () => PayCalc.savingsPlan(state.why);

  /** Take-home needed each month: bills + what the why needs saved. Blank when neither is filled in. */
  function autoGoal() {
    const bills = num(state.why.bills);
    const per = savings().perMonth;
    if (bills == null && per == null) return null;
    return Math.ceil((bills || 0) + (per || 0));
  }
  function goalValue() {
    return state.plan.goalAuto ? autoGoal() : num(state.plan.goal);
  }
  const defaultWorkDays = (key) => Math.round((daysIn(key) * 5) / 7);
  function workDays(key) {
    const v = num(state.plan.workDays[key]);
    return v != null && v > 0 ? Math.min(31, Math.floor(v)) : defaultWorkDays(key);
  }

  /** Everything about the plan for month `key`, after filling in GP when it's automatic. */
  function forMonth(key) {
    const settings = trackerSettings();
    const goal = goalValue();
    const base = { regHours: state.plan.regHours, otHours: state.plan.otHours, av: state.plan.av };
    let gp = num(state.plan.gp) || 0;
    let unreachable = false;
    if (state.plan.gpAuto) {
      const g = goal == null ? 0 : PayCalc.gpForGoal(settings, base, key, goal);
      if (g == null) { unreachable = true; gp = 0; } else gp = g;
    }
    const month = PayCalc.planMonth(settings, { ...base, gp }, key);
    const days = workDays(key);
    const dailyGp = days > 0 ? gp / days : 0;
    return {
      key, goal, settings, month, gp, av: Math.max(0, num(state.plan.av) || 0), gpAuto: state.plan.gpAuto, unreachable,
      workDays: days, dailyGp, dailyCommission: (dailyGp * PayCalc.COMMISSION_RATE) / 100,
      hasPlan: goal != null && goal > 0,
    };
  }

  // ---------- formatting ----------
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const money = (n) => (n == null || !Number.isFinite(n) ? '—' : (n < -0.004 ? '−' : '') + usd.format(Math.abs(n)));
  const whole = (n) => money(Math.round(n)).replace(/\.00$/, '');
  const number = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const plain = (n) => (Math.round(n * 100) / 100).toString();
  const monthName = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const shortMonth = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const asDate = (d) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const payDay = (start) => asDate(PayCalc.payday(start)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const setIfIdle = (el, v) => { if (document.activeElement !== el) el.value = v; };

  // ---------- 1. My why ----------
  function whyText() {
    const pick = WHYS.find(([id]) => id === state.why.pick);
    if (!pick) return '';
    return pick[0] === 'custom' ? state.why.custom.trim() : pick[2];
  }

  function renderWhy() {
    const text = whyText();
    $('why-sentence').innerHTML = text
      ? `My why is to <b>${esc(text)}</b>.`
      : 'My why is <span class="blank">…</span> <small>Pick one below.</small>';
    $('why-chips').innerHTML = WHYS.map(([id, label]) =>
      `<button type="button" class="chip" data-pick="${id}" aria-pressed="${state.why.pick === id}">${label}</button>`).join('');
    $('why-custom-field').hidden = state.why.pick !== 'custom';

    const s = savings();
    const goal = autoGoal();
    const doneBy = s.months > 0 ? monthName(addMonths(state.start, s.months - 1)) : '—';
    const stat = (label, value, cls) => `<div class="stat${cls ? ' ' + cls : ''}"><dt>${label}</dt><dd>${value}</dd></div>`;
    $('why-results').innerHTML = [
      stat('Left to save', money(s.remaining)),
      stat('Save each month', s.perMonth == null ? '—' : money(Math.ceil(s.perMonth))),
      stat('Done by', doneBy),
      stat('Take home each month <small>bills + savings</small>', goal == null ? '—' : money(goal), 'key'),
    ].join('');

    // Pay is different month to month: some months have 3 paychecks, and bonuses come a month late.
    const anchor = trackerSettings().anchor;
    const rows = [0, 1, 2, 3].map((i) => {
      const k = addMonths(todayKey(), i);
      const checks = PayCalc.paychecksInMonth(k, anchor);
      const prev = monthName(addMonths(k, -1)).split(' ')[0];
      return `<li><b>${monthName(k).split(' ')[0]}</b> <span>${checks.length} paychecks (${checks.map(payDay).join(', ')}) + ${prev}’s bonus check</span>${checks.length === 3 ? ' <span class="tag">3-check month</span>' : ''}</li>`;
    }).join('');
    $('checks-ahead').innerHTML = `<p class="field-label">Your checks coming up</p><ul>${rows}</ul>`;
  }

  // ---------- 2. My goal for the month ----------
  function renderPlan() {
    const f = forMonth(planKey);
    const m = f.month;
    const st = f.settings;
    const anchor = st.anchor;
    const checks = PayCalc.paychecksInMonth(planKey, anchor);
    const prev = monthName(addMonths(planKey, -1)).split(' ')[0];
    $('plan-month').textContent = monthName(planKey);
    $('plan-checks').textContent = checks.length
      ? `${checks.length} paychecks, paid ${checks.map(payDay).join(', ')} (Thursdays), plus ${prev}’s bonus check on ${payDay(PayCalc.bonusPayPeriodFor(addMonths(planKey, -1), anchor))}.`
      : '';

    // Goal: automatic from My why, or typed over.
    const goalEl = $('plan-goal');
    setIfIdle(goalEl, f.goal == null ? '' : plain(f.goal));
    $('goal-badge').textContent = state.plan.goalAuto ? 'Automatic' : 'Your number';
    $('goal-hint').innerHTML = state.plan.goalAuto
      ? (f.goal == null ? 'Fill in My why above and this fills in for you, or type your own.' : 'From My why: your bills + what you need to save. Type a number to use your own.')
      : '<button type="button" class="link-btn" data-plan-auto="goal">Use the amount from My why</button>';

    const rate = num(st.regRate);
    const otRate = num(st.otRate);
    const vol = m.volume;
    const acc = m.accessory;
    const input = (k, value, unit, label) =>
      `<span class="affix"><span${unit === 'hrs' ? ' hidden' : ''}>$</span><input id="plan-${k}" data-plan="${k}" inputmode="decimal" autocomplete="off" aria-label="${label}" value="${esc(value)}">${unit === 'hrs' ? '<span>hrs</span>' : ''}</span>`;
    const rows = [
      ['Hourly', input('regHours', state.plan.regHours, 'hrs', 'Regular hours per paycheck'),
        `per paycheck × ${checks.length} × ${rate == null ? 'your rate' : money(rate) + '/hr'}`, m.hourly],
      ['Overtime', input('otHours', state.plan.otHours, 'hrs', 'Overtime hours per paycheck'),
        `per paycheck × ${checks.length} × ${otRate == null ? 'your OT rate' : money(otRate) + '/hr'}`, m.overtime],
      [`GP (commission) ${state.plan.gpAuto ? '<span class="badge">Automatic</span>' : ''}`, input('gp', f.unreachable ? '' : plain(f.gp), '$', 'GP for the month'),
        state.plan.gpAuto ? '6% of the month’s GP · fills in to hit your goal' : '6% of the month’s GP · <button type="button" class="link-btn" data-plan-auto="gp">Fill in to hit my goal</button>', m.commission],
      ['GP bonus', '', vol.rate ? `${number(vol.rate)}% of ${whole(m.gp)} monthly GP` : 'No tier yet at this GP', vol.bonus],
      ['Accessory &amp; VMP bonus', input('av', state.plan.av, '$', 'Accessory and VMP profit for the month'),
        acc.rate ? `${number(acc.rate)}% of your accessory &amp; VMP profit` : 'No tier yet at this amount', acc.bonus],
    ];
    const keepFocus = document.activeElement && document.activeElement.closest && document.activeElement.closest('#plan-rows') ? document.activeElement.id : '';
    const caret = keepFocus ? document.activeElement.selectionStart : null;
    $('plan-rows').innerHTML = rows.map(([label, field, how, amount]) => `
      <div class="plan-row">
        <div class="plan-label"><b>${label}</b><small>${how}</small></div>
        <div class="plan-input">${field}</div>
        <div class="plan-amt">${money(amount)}</div>
      </div>`).join('');
    if (keepFocus && $(keepFocus)) { // the rows were redrawn: put the cursor back where it was
      const el = $(keepFocus);
      el.focus();
      try { el.setSelectionRange(caret, caret); } catch (e) { /* not a text field */ }
    }

    const goal = f.goal;
    const diff = goal == null ? null : m.takeHome - goal;
    const ok = diff != null && diff >= -0.004;
    const status = goal == null ? '' : ok
      ? `<p class="plan-status good">Meets your goal${diff > 0.5 ? `, with ${money(diff)} extra` : ''}.</p>`
      : `<p class="plan-status bad">${money(-diff)} short of your ${money(goal)} goal.</p>`;
    const taxLine = st.deductionMode === 'amount'
      ? `${num(st.deductionAmount) == null ? 'not set' : money(num(st.deductionAmount))} per check × ${checks.length}`
      : (num(st.deductionPercent) == null ? 'not set in settings' : `${number(num(st.deductionPercent))}% of gross`);
    $('plan-total').innerHTML = `
      <table class="stub">
        <tr class="tot"><th scope="row">Gross pay</th><td>${money(m.gross)}</td></tr>
        <tr class="out"><th scope="row">Taxes &amp; deductions <small>${taxLine}</small></th><td>${m.deductions > 0.004 ? '−' + money(m.deductions) : money(0)}</td></tr>
        <tr class="final ${goal == null ? '' : ok ? 'good' : 'bad'}"><th scope="row">Take-home</th><td>${money(m.takeHome)}</td></tr>
      </table>
      ${f.unreachable ? '<p class="plan-status bad">Your goal can’t be reached with GP at these taxes. Check your taxes in settings.</p>' : status}`;

    // Days worked → daily GP goal (shown in orange on Track My Income too).
    setIfIdle($('plan-days'), String(f.workDays));
    $('plan-daily').innerHTML = f.gp > 0
      ? `Daily goal: <b>${whole(Math.ceil(f.dailyGp))} GP a day</b>, which is ${money(f.dailyCommission)} in commission a day.`
      : '';
    const link = '<button type="button" class="link-btn" data-open-settings>Change in settings</button>';
    $('plan-rates').innerHTML = `Uses your rates and taxes from Track My Income’s settings. ${link}`;
  }

  // ---------- 3. My progress ----------
  const SHAPES = {
    house: { top: 12, bottom: 158, d: '<path d="M100 12 L188 84 H166 V158 H34 V84 H12 Z"/>' },
    car: { top: 40, bottom: 142, d: '<path d="M14 118 V98 Q14 86 28 84 L58 80 L84 48 Q90 40 100 40 H142 Q152 40 158 48 L182 80 Q194 84 194 98 V118 Z"/><circle cx="56" cy="122" r="20"/><circle cx="152" cy="122" r="20"/>' },
    piggy: { top: 24, bottom: 160, d: '<ellipse cx="96" cy="96" rx="70" ry="52"/><circle cx="164" cy="90" r="20"/><rect x="48" y="128" width="22" height="32" rx="7"/><rect x="122" y="128" width="22" height="32" rx="7"/><path d="M62 56 L74 24 L94 48 Z"/>' },
    jar: { top: 16, bottom: 160, d: '<rect x="50" y="36" width="100" height="124" rx="24"/><rect x="62" y="16" width="76" height="24" rx="7"/>' },
    thermo: { top: 10, bottom: 164, d: '<rect x="82" y="10" width="36" height="124" rx="18"/><circle cx="100" cy="138" r="26"/>' },
  };

  function chartKind() {
    return state.chart || CHART_FOR_WHY[state.why.pick] || 'jar';
  }

  function plannedMonths() {
    const s = savings();
    return s.months > 0 ? Math.min(s.months, 120) : 12;
  }

  function renderProgress() {
    const s = savings();
    const kind = chartKind();
    $('chart-chips').innerHTML = CHARTS.map(([id, label]) =>
      `<button type="button" class="chip" data-chart="${id}" aria-pressed="${kind === id}">${label}</button>`).join('');

    const months = plannedMonths();
    const keys = Array.from({ length: months }, (_, i) => addMonths(state.start, i));
    const savedMonths = keys.reduce((sum, k) => sum + Math.max(0, num(state.saves[k]) || 0), 0);
    const total = s.saved + savedMonths;
    const frac = s.amount > 0 ? Math.min(1, total / s.amount) : 0;
    const per = s.perMonth;

    if (kind === 'bars') {
      const max = Math.max(per || 0, ...keys.map((k) => num(state.saves[k]) || 0), 1) * 1.15; // headroom so the plan line shows
      $('fill-art').innerHTML = `<div class="bars" role="img" aria-label="Saved each month compared with the plan">${keys.map((k) => {
        const v = Math.max(0, num(state.saves[k]) || 0);
        const good = per != null && v >= per - 0.004;
        return `<div class="bar-col"><div class="bar-track">${per ? `<i class="bar-plan" style="bottom:${(per / max) * 100}%"></i>` : ''}<i class="bar-fill${good ? ' good' : ''}" style="height:${(v / max) * 100}%"></i></div><span>${shortMonth(k).split(' ')[0]}</span></div>`;
      }).join('')}</div><p class="hint"><span class="goal-swatch"></span> Orange line: what you plan to save each month.</p>`;
    } else {
      const sh = SHAPES[kind];
      const y = sh.bottom - frac * (sh.bottom - sh.top);
      $('fill-art').innerHTML = `<svg viewBox="0 0 200 170" role="img" aria-label="${Math.round(frac * 100)}% of the way there">
        <defs><clipPath id="fill-clip">${sh.d}</clipPath></defs>
        <g class="shape-bg">${sh.d}</g>
        <rect class="shape-fill" x="0" y="${y.toFixed(1)}" width="200" height="${(170 - y).toFixed(1)}" clip-path="url(#fill-clip)"/>
        <g class="shape-line">${sh.d}</g>
      </svg>`;
    }

    const leftMonths = per && per > 0 ? Math.ceil(Math.max(0, s.amount - total) / per) : null;
    $('progress-stats').innerHTML = s.amount > 0
      ? `<p class="big">${Math.round(frac * 100)}%</p>
         <p><b>${money(total)}</b> saved of ${money(s.amount)}${whyText() ? ` to ${esc(whyText())}` : ''}.</p>
         <p>${total >= s.amount ? 'You did it.' : `${money(s.amount - total)} to go${leftMonths != null ? ` · about ${leftMonths} month${leftMonths === 1 ? '' : 's'} at your plan` : ''}.`}</p>`
      : '<p>Add what your why costs in My why to see it fill up.</p>';

    // Month by month: plan vs what was actually saved.
    const now = todayKey();
    $('save-months').innerHTML = keys.map((k) => {
      const v = num(state.saves[k]);
      const done = v != null && per != null && v >= per - 0.004;
      const cls = k > now ? ' later' : k === now ? ' now' : '';
      return `<div class="save-month${cls}">
        <label for="save-${k}"><b>${shortMonth(k)}</b><small>Plan ${per == null ? '—' : whole(Math.ceil(per))}</small></label>
        <span class="affix${v == null ? '' : done ? ' good' : ' bad'}"><span>$</span><input id="save-${k}" data-save="${k}" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.saves[k] || '')}"></span>
      </div>`;
    }).join('');
  }

  function render() {
    renderWhy();
    renderPlan();
    renderProgress();
  }

  // ---------- events ----------
  const view = $('view-why');
  view.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.why) {
      state.why[el.dataset.why] = el.value.slice(0, el.dataset.why === 'custom' ? 80 : 40);
    } else if (el.dataset.plan) {
      const k = el.dataset.plan;
      if (k === 'goal') { state.plan.goal = el.value.slice(0, 40); state.plan.goalAuto = false; }
      else if (k === 'gp') { state.plan.gp = el.value.slice(0, 40); state.plan.gpAuto = false; }
      else if (k === 'workDays') { state.plan.workDays[planKey] = el.value.slice(0, 3); }
      else state.plan[k] = el.value.slice(0, 40);
    } else if (el.dataset.save) {
      state.saves[el.dataset.save] = el.value.slice(0, 40);
      save();
      renderProgress(); // the month boxes keep focus; only the picture and totals change
      return;
    } else {
      return;
    }
    save();
    render();
  });

  view.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    const chart = e.target.closest('[data-chart]');
    const auto = e.target.closest('[data-plan-auto]');
    if (pick) {
      state.why.pick = pick.dataset.pick;
      save();
      render();
      if (state.why.pick === 'custom') $('why-custom').focus();
      else $(`why-chips`).querySelector(`[data-pick="${state.why.pick}"]`).focus();
    } else if (chart) {
      state.chart = chart.dataset.chart;
      save();
      renderProgress();
      $('chart-chips').querySelector(`[data-chart="${state.chart}"]`).focus();
    } else if (auto) {
      if (auto.dataset.planAuto === 'goal') state.plan.goalAuto = true;
      else state.plan.gpAuto = true;
      save();
      render();
    }
  });

  function shiftPlanMonth(n) {
    const next = addMonths(planKey, n);
    if (next < addMonths(todayKey(), -12) || next > addMonths(todayKey(), 24)) return;
    planKey = next;
    renderPlan();
  }
  $('plan-prev').addEventListener('click', () => shiftPlanMonth(-1));
  $('plan-next').addEventListener('click', () => shiftPlanMonth(1));

  // Settings changed on Track My Income: redraw with the new rates and taxes.
  window.addEventListener('ct:tracker', () => { if (!view.hidden) render(); });
  window.addEventListener('ct:view', (e) => { if (e.detail === 'my-why') render(); });

  // Fill the custom text once (it isn't redrawn while typing).
  $('why-custom').value = state.why.custom;
  ['amount', 'saved', 'months', 'bills'].forEach((k) => { $(`why-${k}`).value = state.why[k]; });

  window.WhyPlan = { forMonth };
  render();
  window.dispatchEvent(new CustomEvent('ct:plan'));
})();
