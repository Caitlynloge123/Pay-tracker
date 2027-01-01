/*
 * Pay math for the Track My Income page.
 *
 * Pay periods are every 2 weeks (bi-weekly), lined up with a start date the user sets.
 * For each pay period the tracker records hours worked (regular and overtime), the GP that
 * sets that check's commission, and any other income. Each month also has its total GP and
 * Accessory & VMP profit, which set the monthly bonuses. A month's bonuses are paid on the
 * pay period that includes the 1st of the next month. A month's total is everything paid for
 * the pay periods that end in it.
 *
 * No page code lives here, so it runs in the browser (window.PayCalc) and in Node for `npm test`.
 * Nothing is guessed: no default overtime rate and no default tax rate.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PayCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PERIOD_DAYS = 14;

  // Bonus plan. Commission: 6% of GP every bi-weekly check.
  // Monthly bonuses, paid on the whole amount once a tier is reached:
  //   Volume (total monthly GP), at or above: $15,000 → 1%, $20,000 → 3%, $25,000 → 3.5%, $30,000 → 4%
  //   Accessory & VMP profit, above: $5,100 → 5%, $6,100 → 10%, $7,100 → 15%  (part-time: above $3,600 → 15%)
  const COMMISSION_RATE = 6;
  const VOLUME_TIERS = [[15000, 1], [20000, 3], [25000, 3.5], [30000, 4]];
  const AV_TIERS = [[5100, 5], [6100, 10], [7100, 15]];
  const AV_TIERS_PART_TIME = [[3600, 15]];
  const DAY = 86400000;

  /** Turns what the user typed into a number. Blank or not a number gives null. Accepts "$1,200.50" and "20%". */
  function parseAmount(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const cleaned = value.replace(/[\s$,%]/g, '');
    if (cleaned === '') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  /** Blank or negative counts as 0. */
  function amountOrZero(value) {
    const n = parseAmount(value);
    return n == null ? 0 : Math.max(0, n);
  }

  // Dates are 'YYYY-MM-DD' strings, handled in UTC so daylight saving never shifts a day.
  const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z'));
  const toMs = (d) => Date.parse(d + 'T00:00:00Z');
  const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (d, n) => fromMs(toMs(d) + n * DAY);

  /** The start of the pay period that contains `date`, given any one pay period start (`anchor`). */
  function periodStartFor(date, anchor) {
    if (!isDate(date) || !isDate(anchor)) return '';
    const days = Math.round((toMs(date) - toMs(anchor)) / DAY);
    return addDays(anchor, Math.floor(days / PERIOD_DAYS) * PERIOD_DAYS);
  }

  /** Last day of the pay period that starts on `start` (13 days later). */
  const periodEnd = (start) => addDays(start, PERIOD_DAYS - 1);

  // Payday is the Thursday right after the pay period ends (it ends on a Saturday, so 5 days later).
  const PAYDAY_DAYS_AFTER_END = 5;
  /** The day the check for the pay period starting on `start` is paid. */
  const payday = (start) => addDays(periodEnd(start), PAYDAY_DAYS_AFTER_END);

  /** Start dates of the pay periods whose checks are paid in month `key`. */
  function startsPaidIn(key, anchor) {
    const out = [];
    if (!isDate(anchor) || !/^\d{4}-\d{2}$/.test(key)) return out;
    // Begin a little before the month so a pay period that ends late last month (paid early this month) is seen.
    for (let s = periodStartFor(addDays(key + '-01', -(PERIOD_DAYS + PAYDAY_DAYS_AFTER_END)), anchor); payday(s).slice(0, 7) <= key; s = addDays(s, PERIOD_DAYS)) {
      if (payday(s).slice(0, 7) === key) out.push(s);
    }
    return out;
  }

  /**
   * One pay period, which is one paycheck.
   *   settings: { regRate, otRate, deductionMode ('percent' | 'amount'), deductionPercent, deductionAmount (per check) }
   *   period:   { reg, ot, gpDays: { 'YYYY-MM-DD': GP that day }, other }
   *             (an older save may have one gp total for the pay period instead of gpDays)
   *   Commission is 6% of the pay period's GP, paid every check.
   */
  function periodSummary(settings, period) {
    settings = settings || {};
    period = period || {};
    const regHours = amountOrZero(period.reg);
    const otHours = amountOrZero(period.ot);
    const regRate = parseAmount(settings.regRate);
    const otRate = parseAmount(settings.otRate);

    const regular = regHours * Math.max(0, regRate || 0);
    const overtime = otHours * Math.max(0, otRate || 0);
    const days = period.gpDays && typeof period.gpDays === 'object' ? Object.values(period.gpDays) : [];
    const gp = days.length ? days.reduce((sum, v) => sum + amountOrZero(v), 0) : amountOrZero(period.gp);
    const commission = (gp * COMMISSION_RATE) / 100;
    const other = amountOrZero(period.other);
    const hourly = regular + overtime;
    const gross = hourly + commission + other;

    const mode = settings.deductionMode === 'amount' ? 'amount' : 'percent';
    const raw = parseAmount(mode === 'percent' ? settings.deductionPercent : settings.deductionAmount);
    let deductions = 0;
    if (raw != null) {
      deductions = mode === 'percent' ? (gross * Math.min(100, Math.max(0, raw))) / 100 : Math.max(0, raw);
    }
    // A dollar amount per check only comes out once there's a check to take it from.
    if (mode === 'amount' && gross === 0) deductions = 0;
    const takeHome = gross - deductions;

    return {
      hours: { regular: regHours, overtime: otHours, total: regHours + otHours },
      regular, overtime, hourly,
      gp, commission, other,
      gross, deductions, takeHome,
      flags: {
        needsRate: regHours > 0 && regRate == null,
        needsOtRate: otHours > 0 && otRate == null,
        noDeductions: raw == null,
        deductionsExceedGross: takeHome < -0.004,
      },
    };
  }

  /**
   * Which tier an amount reaches. `above` true means the amount must be over the line (Accessory & VMP);
   * false means at or over it (volume). Returns the rate, the bonus, and the next tier up if there is one.
   */
  function tier(amount, tiers, above) {
    const reached = (line) => (above ? amount > line : amount >= line);
    let rate = 0;
    tiers.forEach(([line, r]) => { if (reached(line)) rate = r; });
    const next = tiers.find(([line]) => !reached(line));
    return {
      rate,
      bonus: (amount * rate) / 100,
      next: next ? { line: next[0], rate: next[1], needed: Math.max(0, next[0] - amount + (above ? 0.01 : 0)), bonusThere: (next[0] * next[1]) / 100 } : null,
    };
  }

  /** The month's bonuses from total monthly GP and Accessory & VMP profit. */
  function monthlyBonuses(month, settings) {
    month = month || {};
    const gp = amountOrZero(month.gp);
    const av = amountOrZero(month.av);
    const partTime = !!(settings && settings.partTime);
    const volume = tier(gp, VOLUME_TIERS, false);
    const accessory = tier(av, partTime ? AV_TIERS_PART_TIME : AV_TIERS, true);
    return { gp, av, partTime, volume, accessory, total: volume.bonus + accessory.bonus };
  }

  /**
   * Monthly bonuses are paid on the pay period that includes the 1st of the next month.
   * Returns the month ('YYYY-MM') whose bonuses the pay period starting on `start` pays, or ''.
   */
  function bonusMonthPaidIn(start) {
    if (!isDate(start)) return '';
    for (let i = 0; i < PERIOD_DAYS; i++) {
      const d = addDays(start, i);
      if (d.slice(8) === '01') return addDays(d, -1).slice(0, 7);
    }
    return '';
  }

  /** The start of the pay period that pays month `key`'s bonuses. */
  function bonusPayPeriodFor(key, anchor) {
    const nextFirst = addDays(key + '-28', 4).slice(0, 7) + '-01';
    return periodStartFor(nextFirst, anchor);
  }

  /**
   * Everything paid for the pay period starting on `start`: the paycheck (hourly + commission + other)
   * and, if this pay period includes the 1st of a month, the bonus check for the month before.
   * A tax percentage applies to the bonus check too; a dollar amount per check covers the paycheck only.
   */
  function checkSummary(settings, period, months, start) {
    settings = settings || {};
    const pay = periodSummary(settings, period);
    const bonusMonth = bonusMonthPaidIn(start);
    const bonuses = bonusMonth ? monthlyBonuses((months || {})[bonusMonth], settings) : null;
    const bonus = bonuses ? bonuses.total : 0;
    const pct = parseAmount(settings.deductionPercent);
    const bonusDeductions = settings.deductionMode !== 'amount' && pct != null ? (bonus * Math.min(100, Math.max(0, pct))) / 100 : 0;
    return {
      pay, bonusMonth, bonuses, bonus, bonusDeductions,
      gross: pay.gross + bonus,
      deductions: pay.deductions + bonusDeductions,
      takeHome: pay.takeHome + bonus - bonusDeductions,
    };
  }

  /**
   * A month's total: everything paid in it, counting each check in the month of its payday
   * (the paychecks, plus the bonus check on the pay period that includes a 1st).
   * `periods` maps start date → period; `months` maps 'YYYY-MM' → { gp, av }; `settings.anchor` lines up the pay periods.
   */
  function monthTotals(settings, periods, months, key) {
    settings = settings || {};
    const anchor = isDate(settings.anchor) ? settings.anchor : '';
    const t = { starts: [], count: 0, hours: 0, paychecksGross: 0, bonuses: 0, gross: 0, deductions: 0, takeHome: 0 };
    if (!anchor || !/^\d{4}-\d{2}$/.test(key)) return t;
    startsPaidIn(key, anchor).forEach((s) => {
      const c = checkSummary(settings, (periods || {})[s], months, s);
      t.starts.push(s);
      t.hours += c.pay.hours.total;
      t.paychecksGross += c.pay.gross;
      t.bonuses += c.bonus;
      t.gross += c.gross;
      t.deductions += c.deductions;
      t.takeHome += c.takeHome;
    });
    t.count = t.starts.length;
    return t;
  }

  // ---------- My why plan ----------

  /** Start dates of the pay periods whose checks are paid in month `key` (one paycheck each). */
  function paychecksInMonth(key, anchor) {
    return startsPaidIn(key, anchor);
  }

  /** GP entered day by day that falls in month `key`, across all pay periods. */
  function gpInMonth(periods, key) {
    let total = 0;
    Object.keys(periods || {}).forEach((start) => {
      const p = periods[start] || {};
      const days = p.gpDays && typeof p.gpDays === 'object' ? p.gpDays : null;
      if (days && Object.keys(days).length) {
        Object.keys(days).forEach((d) => { if (d.slice(0, 7) === key) total += amountOrZero(days[d]); });
      } else if (start.slice(0, 7) === key) {
        total += amountOrZero(p.gp); // an older save with one GP total: count it on the pay period's first day
      }
    });
    return total;
  }

  /**
   * What a month of the plan makes.
   *   plan: { regHours, otHours (both per paycheck), gp (for the month), av (Accessory & VMP profit for the month) }
   * Money in month `key`: hourly and overtime on each paycheck paid in it, commission (6% of the month's GP),
   * and the month's bonuses (each month's bonus check lands early the next month, so a steady month gets one).
   * Taxes: the percentage from settings on everything, or the dollar amount per paycheck.
   */
  function planMonth(settings, plan, key) {
    settings = settings || {};
    plan = plan || {};
    const checks = paychecksInMonth(key, settings.anchor).length;
    const regHours = amountOrZero(plan.regHours) * checks;
    const otHours = amountOrZero(plan.otHours) * checks;
    const hourly = regHours * Math.max(0, parseAmount(settings.regRate) || 0);
    const overtime = otHours * Math.max(0, parseAmount(settings.otRate) || 0);
    const gp = amountOrZero(plan.gp);
    const commission = (gp * COMMISSION_RATE) / 100;
    const bonuses = monthlyBonuses({ gp, av: plan.av }, settings);
    const gross = hourly + overtime + commission + bonuses.total;
    const pct = parseAmount(settings.deductionPercent);
    const perCheck = parseAmount(settings.deductionAmount);
    let deductions = 0;
    if (settings.deductionMode === 'amount') deductions = perCheck == null ? 0 : Math.max(0, perCheck) * checks;
    else if (pct != null) deductions = (gross * Math.min(100, Math.max(0, pct))) / 100;
    return {
      checks, regHours, otHours, hourly, overtime, gp, commission,
      volume: bonuses.volume, accessory: bonuses.accessory, bonuses: bonuses.total,
      gross, deductions, takeHome: gross - deductions,
    };
  }

  /**
   * The smallest month of GP (rounded up to $10) that, with the rest of the plan as it is, takes home `goal`.
   * Returns 0 when the rest of the plan already gets there, and null when no amount of GP would (taxes at 100%).
   */
  function gpForGoal(settings, plan, key, goal) {
    const target = amountOrZero(goal);
    const at = (gp) => planMonth(settings, { ...plan, gp }, key).takeHome;
    if (at(0) >= target - 0.004) return 0;
    let hi = 1000000;
    if (at(hi) < target - 0.004) return null;
    let lo = 0;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid) >= target - 0.004) hi = mid; else lo = mid;
    }
    const gp = Math.ceil(hi / 10) * 10;
    return at(gp) >= target - 0.004 ? gp : gp + 10;
  }

  /** The savings side of the why: what's left to save and what that means each month. */
  function savingsPlan(why) {
    why = why || {};
    const amount = amountOrZero(why.amount);
    const saved = amountOrZero(why.saved);
    const months = Math.floor(amountOrZero(why.months));
    const remaining = Math.max(0, amount - saved);
    return { amount, saved, months, remaining, perMonth: months > 0 ? remaining / months : null };
  }

  return {
    PERIOD_DAYS, PAYDAY_DAYS_AFTER_END, COMMISSION_RATE, VOLUME_TIERS, AV_TIERS, AV_TIERS_PART_TIME,
    parseAmount, isDate, addDays, periodStartFor, periodEnd, payday, periodSummary, tier, monthlyBonuses,
    bonusMonthPaidIn, bonusPayPeriodFor, checkSummary, monthTotals,
    paychecksInMonth, gpInMonth, planMonth, gpForGoal, savingsPlan,
  };
});
