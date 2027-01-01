/*
 * Track My Income (the page).
 * Tracks each bi-weekly pay period: hours worked (regular and overtime) plus the commission,
 * bonus and other income on that check. Rates, taxes and the pay period start date live in
 * My settings (the gear icon). Each month also shows its total: everything paid for the pay
 * periods that end in it.
 */
(function () {
  'use strict';

  const STATE_KEY = 'commissionTracker.payTracker.v3';
  const OLDER_KEYS = ['commissionTracker.payTracker.v2', 'commissionTracker.payTracker.v1'];
  const DEFAULT_ANCHOR = '2026-11-22'; // pay period Nov 22 – Dec 5, 2026; every 2 weeks from there
  const SETTING_KEYS = ['regRate', 'otRate', 'deductionMode', 'deductionPercent', 'deductionAmount', 'anchor', 'partTime'];
  const PERIOD_KEYS = ['reg', 'ot', 'gp', 'other']; // gp: one total, from before GP was entered daily
  const MONTH_KEYS = ['gp', 'av'];
  const store = openStorage();
  const $ = (id) => document.getElementById(id);

  const pad = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const blankSettings = () => ({ regRate: '', otRate: '', deductionMode: 'percent', deductionPercent: '', deductionAmount: '', anchor: DEFAULT_ANCHOR, partTime: '' });
  const blankPeriod = () => ({ reg: '', ot: '', gp: '', other: '', gpDays: {} });
  const blankMonth = () => ({ gp: '', av: '' });
  const str = (v) => (typeof v === 'string' ? v.slice(0, 40) : '');

  let state = load();
  const anchor = () => (PayCalc.isDate(state.settings.anchor) ? state.settings.anchor : DEFAULT_ANCHOR);
  const currentStart = () => PayCalc.periodStartFor(today(), anchor());
  let viewStart = currentStart();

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
    const s = { settings: blankSettings(), periods: {}, months: {} };
    if (!store) return s;
    try {
      const saved = JSON.parse(store.getItem(STATE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const st = saved.settings || {};
        SETTING_KEYS.forEach((k) => { if (typeof st[k] === 'string') s.settings[k] = str(st[k]); });
        if (saved.periods && typeof saved.periods === 'object') {
          Object.keys(saved.periods).filter(PayCalc.isDate).forEach((k) => {
            const p = saved.periods[k] || {};
            s.periods[k] = blankPeriod();
            PERIOD_KEYS.forEach((f) => { s.periods[k][f] = str(p[f]); });
            if (p.gpDays && typeof p.gpDays === 'object') {
              Object.keys(p.gpDays).filter(PayCalc.isDate).forEach((d) => { s.periods[k].gpDays[d] = str(p.gpDays[d]); });
            }
          });
        }
        if (saved.months && typeof saved.months === 'object') {
          Object.keys(saved.months).filter((k) => /^\d{4}-\d{2}$/.test(k)).forEach((k) => {
            const m = saved.months[k] || {};
            s.months[k] = blankMonth();
            MONTH_KEYS.forEach((f) => { s.months[k][f] = str(m[f]); });
          });
        }
      } else {
        // Earlier versions of this page: keep the rates and taxes.
        for (const key of OLDER_KEYS) {
          const old = JSON.parse(store.getItem(key) || 'null');
          if (!old || typeof old !== 'object') continue;
          const st = old.settings || old;
          ['regRate', 'otRate', 'deductionPercent', 'deductionAmount'].forEach((k) => { s.settings[k] = str(st[k]); });
          if (st.deductionMode === 'amount') s.settings.deductionMode = 'amount';
          if (st.otMode === 'multiplier') {
            const r = PayCalc.parseAmount(st.regRate);
            const m = PayCalc.parseAmount(st.otMultiplier);
            s.settings.otRate = r != null && m != null ? String(Math.round(r * m * 100) / 100) : '';
          }
          break;
        }
      }
    } catch (e) { /* bad saved data: start fresh */ }
    if (!['percent', 'amount'].includes(s.settings.deductionMode)) s.settings.deductionMode = 'percent';
    if (!PayCalc.isDate(s.settings.anchor)) s.settings.anchor = DEFAULT_ANCHOR;
    return s;
  }

  function save() {
    if (!store) return;
    try { store.setItem(STATE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
    window.dispatchEvent(new CustomEvent('ct:tracker')); // My Why Plan uses the rates and taxes
  }

  const periodData = () => state.periods[viewStart] || blankPeriod();
  const summary = () => PayCalc.periodSummary(state.settings, periodData());
  const monthKey = () => PayCalc.payday(viewStart).slice(0, 7); // a check counts in the month it's paid
  const bonusKey = () => PayCalc.bonusMonthPaidIn(viewStart) || viewStart.slice(0, 7);
  const monthData = () => state.months[bonusKey()] || blankMonth();
  const check = () => PayCalc.checkSummary(state.settings, periodData(), state.months, viewStart);
  const month = () => PayCalc.monthTotals(state.settings, state.periods, state.months, monthKey());

  // ---------- formatting ----------
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  function money(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    if (Math.abs(n) < 0.005) n = 0;
    return (n < 0 ? '−' : '') + usd.format(Math.abs(n));
  }
  function minusMoney(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    return Math.abs(n) < 0.005 ? usd.format(0) : '−' + usd.format(Math.abs(n));
  }
  const number = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const hours = (n) => (n == null ? '—' : number(n) + ' hrs');
  const FORMATS = { money, minus: minusMoney, hours };
  const asDate = (d) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const shortDay = (d) => asDate(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  function range(start) {
    const end = PayCalc.periodEnd(start);
    const yr = end.slice(0, 4);
    return `${shortDay(start)} – ${shortDay(end)}, ${yr}`;
  }
  const payDay = (start) => asDate(PayCalc.payday(start)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const monthName = (key) => asDate(key + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const row = (label, value, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${label}</th><td>${value}</td></tr>`;
  const isCurrent = () => viewStart === currentStart();

  // ---------- form values ----------
  function fillSettings() {
    document.querySelectorAll('[data-setting]').forEach((el) => {
      const k = el.dataset.setting;
      if (el.type === 'radio') el.checked = state.settings[k] === el.value;
      else if (el.type === 'checkbox') el.checked = state.settings[k] === '1';
      else el.value = state.settings[k];
    });
  }
  // One GP box for each of the pay period's 14 days.
  function renderGpDays() {
    const p = periodData();
    const days = Array.from({ length: PayCalc.PERIOD_DAYS }, (_, i) => PayCalc.addDays(viewStart, i));
    // A pay period saved before daily GP had one total: show it on the first day so nothing is lost.
    const old = !Object.keys(p.gpDays || {}).length && p.gp ? p.gp : '';
    const t = today();
    const plans = {};
    const planFor = (key) => (plans[key] = plans[key] || (window.WhyPlan ? window.WhyPlan.forMonth(key) : null));
    $('gp-days').innerHTML = days.map((d, i) => {
      const f = planFor(d.slice(0, 7));
      const goal = f && f.dailyGp > 0 ? `<small class="gp-goal">Goal ${money(Math.ceil(f.dailyGp)).replace(/\.00$/, '')}</small>` : '';
      const day = asDate(d);
      const label = `${day.toLocaleDateString('en-US', { weekday: 'short' })} ${day.getMonth() + 1}/${day.getDate()}`;
      const cls = d === t ? ' today' : d > t ? ' later' : '';
      return `<label class="gp-day${cls}" for="gpd-${d}"><span>${label}${d === t ? '<span class="sr-only"> (today)</span>' : ''}</span>
        <span class="affix"><span>$</span><input id="gpd-${d}" data-gpday="${d}" inputmode="decimal" autocomplete="off" placeholder="0"></span>${goal}</label>`;
    }).join('');
    days.forEach((d, i) => { $(`gpd-${d}`).value = (p.gpDays || {})[d] || (i === 0 ? old : ''); });
    const f = planFor((t >= viewStart && t <= PayCalc.periodEnd(viewStart) ? t : viewStart).slice(0, 7));
    $('gp-goal-line').innerHTML = f && f.dailyGp > 0
      ? `Daily goal: <b>${money(Math.ceil(f.dailyGp)).replace(/\.00$/, '')} GP</b>, which is ${money(f.dailyCommission)} in commission a day.`
      : '';
  }

  // ---------- My why this month: actual so far against the plan, with an orange line for where you should be today ----------
  function renderWhyProgress() {
    const key = today().slice(0, 7);
    const f = window.WhyPlan ? window.WhyPlan.forMonth(key) : null;
    if (!f || !f.hasPlan) {
      $('whyprog-note').innerHTML = 'Set your goal on <a href="#my-why">My Why Plan</a> to see how this month is going.';
      $('whyprog-rows').innerHTML = '';
      return;
    }
    const day = Number(today().slice(8, 10));
    const daysInMonth = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate();
    const pace = day / daysInMonth;
    const m = PayCalc.monthTotals(state.settings, state.periods, state.months, key);
    const p = f.month;
    const whole = (n) => money(Math.round(n)).replace(/\.00$/, '');
    const rows = [
      ['Take-home', m.takeHome, f.goal, whole],
      ['Hours', m.hours, p.regHours + p.otHours, (n) => `${number(Math.round(n * 10) / 10)} hrs`],
      ['GP', PayCalc.gpInMonth(state.periods, key), f.gp, whole],
      ['Accessory &amp; VMP', PayCalc.parseAmount((state.months[key] || {}).av) || 0, f.av, whole],
    ];
    $('whyprog-note').innerHTML = `${monthName(key)}: day ${day} of ${daysInMonth}. <span class="goal-text">Orange line</span> = where you should be by today.`;
    $('whyprog-rows').innerHTML = rows.filter((r) => r[2] > 0).map(([label, actual, target, fmt]) => {
      const fill = Math.min(100, (actual / target) * 100);
      const onPace = actual >= target * pace - 0.004;
      return `<div class="prog-row">
        <div class="prog-head"><b>${label}</b><span>${fmt(actual)} of ${fmt(target)}</span></div>
        <div class="prog-bar" role="img" aria-label="${label}: ${fmt(actual)} of ${fmt(target)}; ${fmt(target * pace)} by today">
          <i class="prog-fill${onPace ? ' good' : ''}" style="width:${fill.toFixed(1)}%"></i>
          <i class="prog-pace" style="left:${(pace * 100).toFixed(1)}%"></i>
        </div>
        <small><span class="goal-text">By today: ${fmt(target * pace)}</span> · ${onPace ? 'on pace' : `${fmt(target * pace - actual)} behind`}</small>
      </div>`;
    }).join('');
  }

  function fillPeriod() {
    renderGpDays();
    const p = periodData();
    document.querySelectorAll('[data-period]').forEach((el) => { el.value = p[el.dataset.period] || ''; });
    const m = monthData();
    document.querySelectorAll('[data-month]').forEach((el) => { el.value = m[el.dataset.month] || ''; });
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset.setting) {
      const k = el.dataset.setting;
      if (el.type === 'radio' && !el.checked) return;
      const value = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
      if (state.settings[k] === value) return;
      if (el.type === 'checkbox') {
        state.settings[k] = value;
      } else if (k === 'anchor') {
        if (!PayCalc.isDate(el.value)) return; // half-typed date: wait for a full one
        const wasCurrent = isCurrent();
        state.settings.anchor = el.value;
        // Keep showing the same dates where possible; otherwise jump to the current pay period.
        viewStart = wasCurrent ? currentStart() : PayCalc.periodStartFor(viewStart, anchor());
        fillPeriod();
      } else {
        state.settings[k] = el.value.slice(0, 40);
      }
    } else if (el.dataset.period) {
      const k = el.dataset.period;
      if ((periodData()[k] || '') === el.value) return; // e.g. the change event after typing
      if (!state.periods[viewStart]) state.periods[viewStart] = blankPeriod();
      state.periods[viewStart][k] = el.value.slice(0, 40);
    } else if (el.dataset.gpday) {
      const d = el.dataset.gpday;
      const p = periodData();
      if (((p.gpDays || {})[d] || '') === el.value) return;
      if (!state.periods[viewStart]) state.periods[viewStart] = blankPeriod();
      const per = state.periods[viewStart];
      per.gpDays = per.gpDays || {};
      // First daily entry on an older pay period: carry its one GP total onto the first day.
      if (!Object.keys(per.gpDays).length && per.gp) per.gpDays[viewStart] = per.gp;
      per.gp = '';
      per.gpDays[d] = el.value.slice(0, 40);
    } else if (el.dataset.month) {
      const k = el.dataset.month;
      if ((monthData()[k] || '') === el.value) return;
      if (!state.months[bonusKey()]) state.months[bonusKey()] = blankMonth();
      state.months[bonusKey()][k] = el.value.slice(0, 40);
    } else {
      return;
    }
    save();
    render();
  }

  // ---------- rendering ----------
  function render() {
    const p = summary();
    document.querySelectorAll('[data-show-when]').forEach((el) => {
      const [k, v] = el.dataset.showWhen.split('=');
      el.hidden = state.settings[k] !== v;
    });
    document.querySelectorAll('[data-out]').forEach((el) => {
      el.textContent = (FORMATS[el.dataset.fmt] || money)(get(p, el.dataset.out));
    });
    $('period-label').textContent = range(viewStart);
    $('period-tag').textContent = `${isCurrent() ? 'Current pay period' : viewStart > currentStart() ? 'Upcoming' : 'Past pay period'} · payday ${payDay(viewStart)}`;
    $('next-period').disabled = viewStart > currentStart();
    renderSettings();
    renderBonuses();
    renderSummary(p);
    renderWarnings(p);
    renderWhyProgress();
  }

  function renderSettings() {
    const st = state.settings;
    const rate = PayCalc.parseAmount(st.regRate);
    const otRate = PayCalc.parseAmount(st.otRate);
    let taxes = null;
    if (st.deductionMode === 'percent') {
      const v = PayCalc.parseAmount(st.deductionPercent);
      if (v != null) taxes = `${number(Math.min(100, Math.max(0, v)))}% taken out`;
    } else {
      const v = PayCalc.parseAmount(st.deductionAmount);
      if (v != null) taxes = `${money(Math.max(0, v))} taken out per check`;
    }
    const missing = rate == null || taxes == null;
    $('settings-dot').hidden = !missing;
    $('settings-btn').setAttribute('aria-label', missing ? 'My settings (needs your hourly rate and taxes)' : 'My settings');
    const link = '<button type="button" class="link-btn" data-open-settings>';
    $('rate-readout').innerHTML = rate != null
      ? `Paid <b>${money(rate)}/hr</b>${otRate != null ? ` · OT <b>${money(otRate)}/hr</b>` : ''}${taxes ? ` · ${taxes}` : ''}. ${link}Change in settings</button>`
      : `Add your hourly rate in settings. ${link}Open settings</button>`;
  }

  function renderSummary(p) {
    $('summary-month').textContent = `${range(viewStart)} · paid ${payDay(viewStart)}`;
    $('mini-label').textContent = isCurrent() ? 'This paycheck so far' : `Paycheck, ${shortDay(viewStart)} – ${shortDay(PayCalc.periodEnd(viewStart))}`;
    const c = check();
    $('month-table').innerHTML = [
      row(`Regular pay <small>${number(p.hours.regular)} hrs</small>`, money(p.regular)),
      row(`Overtime pay <small>${number(p.hours.overtime)} hrs</small>`, money(p.overtime)),
      row(`Commission <small>6% of ${money(p.gp)} GP</small>`, money(p.commission)),
      row('Other income', money(p.other)),
      c.bonusMonth ? row(`Bonus check <small>${monthName(c.bonusMonth).split(' ')[0]} bonuses</small>`, money(c.bonus)) : '',
      row('Gross pay', money(c.gross), 'tot'),
      row('Taxes &amp; deductions', minusMoney(c.deductions), 'out'),
      row('Take-home', money(c.takeHome), 'final'),
    ].join('');
    $('th-big').textContent = money(c.takeHome);
    $('mini-th').textContent = money(c.takeHome);
    $('th-note').textContent = (isCurrent() ? 'so far this pay period' : 'for this pay period')
      + (c.bonusMonth ? ` · includes ${monthName(c.bonusMonth).split(' ')[0]} bonus check` : '');

    const m = month();
    $('month-title').textContent = `${monthName(monthKey())} total`;
    $('month-sum').innerHTML = [
      row(`Paychecks <small>${m.count} paid in ${monthName(monthKey()).split(' ')[0]}</small>`, money(m.paychecksGross)),
      row('Bonus checks', money(m.bonuses)),
      row('Gross pay', money(m.gross), 'tot'),
      row('Taxes &amp; deductions', minusMoney(m.deductions), 'out'),
      row('Take-home', money(m.takeHome), 'final'),
    ].join('');
  }

  // Volume and Accessory & VMP bonus tiles: the tier reached, the bonus, and how far to the next tier.
  function renderBonuses() {
    const b = PayCalc.monthlyBonuses(monthData(), { partTime: state.settings.partTime === '1' });
    const key = bonusKey();
    const payStart = PayCalc.bonusPayPeriodFor(key, anchor());
    const payRange = `${shortDay(payStart)} – ${shortDay(PayCalc.periodEnd(payStart))}`;
    $('h-bonus').textContent = `${monthName(key).split(' ')[0]} bonuses`;
    $('bonus-month').textContent = payStart === viewStart
      ? `Enter ${monthName(key)}’s totals. Paid with this paycheck on ${payDay(payStart)}.`
      : `Enter ${monthName(key)}’s totals so far. Paid with the ${payRange} paycheck on ${payDay(payStart)}.`;
    const pct = (r) => `${number(r)}%`;
    const whole = (n) => money(n).replace(/\.00$/, '');
    const tile = (title, amount, t, tiers, what) => {
      const top = tiers[tiers.length - 1][0];
      const fill = Math.min(100, (amount / (t.next ? t.next.line : top)) * 100);
      let msg;
      if (t.next) {
        // How much more money reaching the next tier makes, not the new rate.
        const gain = Math.max(0, Math.round(t.next.bonusThere - t.bonus));
        msg = `Sell <strong>${whole(Math.ceil(t.next.needed))} more</strong> in ${what} and you’ll make <strong>${whole(gain)} more</strong>.`;
      } else {
        msg = `You’re at the top tier. Every $100 more in ${what} makes you <strong>${whole(t.rate)} more</strong>.`;
      }
      return `<div class="tier">
        <div class="tier-head"><b>${title}</b><span class="tier-amt">${money(t.bonus)}</span></div>
        <div class="tier-rate">${t.rate ? `${pct(t.rate)} of ${money(amount)}` : 'No bonus tier yet'}</div>
        <div class="meter" aria-hidden="true"><i style="width:${fill.toFixed(1)}%"></i></div>
        <p>${msg}</p>
      </div>`;
    };
    $('tiers').innerHTML =
      tile('Volume bonus', b.gp, b.volume, PayCalc.VOLUME_TIERS, 'GP') +
      tile(`Accessory &amp; VMP bonus${b.partTime ? ' <small>(part-time)</small>' : ''}`, b.av, b.accessory, b.partTime ? PayCalc.AV_TIERS_PART_TIME : PayCalc.AV_TIERS, 'accessories &amp; VMP') +
      `<div class="tier-total"><span>Monthly bonuses</span><b>${money(b.total)}</b></div>`;
  }

  function renderWarnings(p) {
    const f = p.flags;
    const msgs = [];
    if (f.needsRate) msgs.push('Add your hourly rate in settings (the gear icon) to see your pay.');
    if (f.needsOtRate) msgs.push('Add your overtime rate in settings. Until then, overtime counts as $0.');
    if (f.noDeductions) msgs.push('Add what’s taken out for taxes in settings. Until then, take-home equals gross pay.');
    if (f.deductionsExceedGross) msgs.push('Taxes & deductions are more than your gross pay. Double-check your settings.');
    $('warnings').innerHTML = msgs.map((t) => `<p>${t}</p>`).join('');
  }

  // ---------- pay period switching ----------
  function shiftPeriod(delta) {
    const next = PayCalc.addDays(viewStart, delta * PayCalc.PERIOD_DAYS);
    if (next > PayCalc.addDays(currentStart(), PayCalc.PERIOD_DAYS)) return; // allow one upcoming period at most
    viewStart = next;
    fillPeriod();
    render();
  }
  $('prev-period').addEventListener('click', () => shiftPeriod(-1));
  $('next-period').addEventListener('click', () => shiftPeriod(1));

  // ---------- settings pop-up ----------
  let settingsOpener = null;
  function openSettings() {
    const sheet = $('settings');
    if (!sheet.hidden) return;
    settingsOpener = document.activeElement;
    sheet.hidden = false;
    document.body.classList.add('sheet-open');
    hideClearConfirm();
    renderClear();
    $('regRate').focus();
  }
  function closeSettings() {
    const sheet = $('settings');
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.body.classList.remove('sheet-open');
    hideClearConfirm();
    $('anchor').value = state.settings.anchor; // undo a half-typed date
    const back = settingsOpener && settingsOpener.isConnected ? settingsOpener : $('settings-btn');
    back.focus();
  }
  $('settings-btn').addEventListener('click', openSettings);
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-settings]')) openSettings();
    else if (e.target.closest('[data-close-settings]')) closeSettings();
  });
  document.addEventListener('keydown', (e) => {
    if ($('settings').hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeSettings(); return; }
    if (e.key !== 'Tab') return;
    const items = [...$('settings').querySelectorAll('button, input, select')].filter((el) => el.offsetParent !== null);
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // ---------- other events ----------
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);

  // Clear this pay period (in settings). The first click only asks; nothing is erased until "Yes, clear it".
  function renderClear() {
    const r = range(viewStart);
    $('clear-desc').textContent = `Erases the hours, GP and other income for ${r}. Your settings and monthly bonuses stay.`;
    $('clear-q').textContent = `Clear ${r}? This can't be undone.`;
  }
  function hideClearConfirm() {
    $('clear-confirm').hidden = true;
    $('clear').hidden = false;
  }
  $('clear').addEventListener('click', () => {
    renderClear();
    $('clear').hidden = true;
    $('clear-confirm').hidden = false;
    $('clear-no').focus();
  });
  $('clear-no').addEventListener('click', () => { hideClearConfirm(); $('clear').focus(); });
  $('clear-yes').addEventListener('click', () => {
    delete state.periods[viewStart];
    save();
    fillPeriod();
    render();
    hideClearConfirm();
    $('clear-desc').textContent = `Cleared ${range(viewStart)}.`;
    $('clear').focus();
  });


  // My Why Plan changed (or finished loading): redraw the daily goals and progress.
  window.addEventListener('ct:plan', () => {
    const typing = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.gpday;
    if (!typing) renderGpDays();
    renderWhyProgress();
  });

  const mini = $('minibar');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => mini.classList.toggle('away', entry.isIntersecting), { threshold: 0.1 }).observe($('summary'));
  }

  if (!store) $('saved-note').textContent = 'Your browser is blocking storage, so they won’t be kept after you leave.';

  fillSettings();
  fillPeriod();
  render();
  // First visit (no hourly rate yet): open settings so people know where to begin.
  if (PayCalc.parseAmount(state.settings.regRate) == null) openSettings();
})();
