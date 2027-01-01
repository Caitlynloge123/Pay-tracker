// Tests for js/pay-calc.js. Fake numbers only.
const test = require('node:test');
const assert = require('node:assert/strict');
const PayCalc = require('../public/js/pay-calc.js');

const near = (actual, expected, msg) =>
  assert.ok(actual != null && Math.abs(actual - expected) < 0.005, `${msg || ''} expected ${expected}, got ${actual}`);

const ANCHOR = '2026-11-22'; // a pay period runs Nov 22 – Dec 5, 2026
const settings = { regRate: '20', otRate: '30', deductionMode: 'percent', deductionPercent: '20' };

test('finds the bi-weekly pay period for any date', () => {
  assert.equal(PayCalc.periodStartFor('2026-11-22', ANCHOR), '2026-11-22');
  assert.equal(PayCalc.periodStartFor('2026-11-29', ANCHOR), '2026-11-22');
  assert.equal(PayCalc.periodStartFor('2026-12-05', ANCHOR), '2026-11-22');
  assert.equal(PayCalc.periodStartFor('2026-12-06', ANCHOR), '2026-12-06');
  assert.equal(PayCalc.periodStartFor('2026-11-21', ANCHOR), '2026-11-08');
  assert.equal(PayCalc.periodStartFor('2027-03-15', ANCHOR), '2027-03-14', 'across daylight saving');
  assert.equal(PayCalc.periodEnd('2026-11-22'), '2026-12-05');
});

test('one pay period: hours × rates + 6% of GP + other, minus taxes', () => {
  const p = PayCalc.periodSummary(settings, { reg: '80', ot: '10', gp: '$10,000', other: '100' });
  near(p.regular, 1600);
  near(p.overtime, 300);
  near(p.commission, 600);
  near(p.gross, 2600);
  near(p.deductions, 520);
  near(p.takeHome, 2080);
});

test('GP is entered day by day; commission is 6% of the pay period total', () => {
  const p = PayCalc.periodSummary(settings, { gpDays: { '2026-12-20': '1200', '2026-12-21': '$800.50', '2026-12-22': '' } });
  near(p.gp, 2000.5);
  near(p.commission, 120.03);
  near(PayCalc.periodSummary(settings, { gp: '8000' }).commission, 480, 'an older save with one GP total still works');
});

test('the example from the spec: $1,600 + $300 + $500 = $2,400, minus 20% = $1,920', () => {
  const p = PayCalc.periodSummary(settings, { reg: '80', ot: '10', other: '500' });
  near(p.gross, 2400);
  near(p.deductions, 480);
  near(p.takeHome, 1920);
});

test('taxes as a dollar amount come out once per pay period (one check)', () => {
  const s = { ...settings, deductionMode: 'amount', deductionAmount: '480' };
  near(PayCalc.periodSummary(s, { reg: '80', ot: '10', other: '500' }).takeHome, 1920);
  assert.equal(PayCalc.periodSummary(s, {}).deductions, 0, 'nothing earned yet, nothing taken out');
});

test('nothing is assumed: blank overtime rate or taxes are flagged, not guessed', () => {
  const noOt = PayCalc.periodSummary({ ...settings, otRate: '' }, { reg: '80', ot: '10' });
  assert.equal(noOt.overtime, 0);
  assert.equal(noOt.flags.needsOtRate, true);
  const noTax = PayCalc.periodSummary({ ...settings, deductionPercent: '' }, { reg: '80' });
  assert.equal(noTax.flags.noDeductions, true);
  near(noTax.takeHome, noTax.gross);
  assert.equal(PayCalc.periodSummary({ ...settings, regRate: '' }, { reg: '8' }).flags.needsRate, true);
});

test('percent is kept between 0 and 100, and deductions over gross are flagged', () => {
  near(PayCalc.periodSummary({ ...settings, deductionPercent: '150' }, { reg: '10' }).takeHome, 0);
  const over = PayCalc.periodSummary({ ...settings, deductionMode: 'amount', deductionAmount: '900' }, { reg: '10' });
  assert.equal(over.flags.deductionsExceedGross, true);
});

test('volume bonus: tier reached at or above the line, paid on all of the month\'s GP', () => {
  const b = (gp) => PayCalc.monthlyBonuses({ gp }, {}).volume;
  assert.equal(b('14999').rate, 0);
  assert.equal(b('15000').rate, 1);
  near(b('15000').bonus, 150);
  assert.equal(b('22500').rate, 3);
  near(b('22500').bonus, 675);
  assert.equal(b('25000').rate, 3.5);
  assert.equal(b('31000').rate, 4);
  near(b('31000').bonus, 1240);
  assert.equal(b('31000').next, null, 'top tier');
  const next = b('18000').next;
  assert.equal(next.line, 20000);
  assert.equal(next.rate, 3);
  near(next.needed, 2000);
});

test('Accessory & VMP bonus: tier reached only above the line', () => {
  const b = (av, partTime) => PayCalc.monthlyBonuses({ av }, { partTime }).accessory;
  assert.equal(b('5100').rate, 0, 'exactly $5,100 is not above it');
  assert.equal(b('5100.01').rate, 5);
  assert.equal(b('6500').rate, 10);
  near(b('6500').bonus, 650);
  assert.equal(b('8000').rate, 15);
  near(b('8000').bonus, 1200);
  assert.equal(b('4000').rate, 0);
  assert.equal(b('4000', true).rate, 15, 'part-time: above $3,600 is 15%');
  near(b('4000', true).bonus, 600);
});

test('monthly bonuses add up', () => {
  const m = PayCalc.monthlyBonuses({ gp: '22500', av: '6500' }, {});
  near(m.total, 675 + 650);
});

test('bonuses are paid on the pay period that includes the 1st of the next month', () => {
  assert.equal(PayCalc.bonusMonthPaidIn('2026-11-22'), '2026-11', 'Nov 22 – Dec 5 includes Dec 1: pays November');
  assert.equal(PayCalc.bonusMonthPaidIn('2026-12-06'), '', 'Dec 6 – Dec 19: no bonus');
  assert.equal(PayCalc.bonusMonthPaidIn('2026-12-20'), '2026-12', 'Dec 20 – Jan 2 includes Jan 1: pays December');
  assert.equal(PayCalc.bonusMonthPaidIn('2026-12-01'), '2026-11', 'a pay period starting on the 1st');
  assert.equal(PayCalc.bonusPayPeriodFor('2026-11', ANCHOR), '2026-11-22');
  assert.equal(PayCalc.bonusPayPeriodFor('2026-12', ANCHOR), '2026-12-20');
  assert.equal(PayCalc.bonusPayPeriodFor('2027-01', ANCHOR), '2027-01-31');
});

test('the check for a pay period with a 1st in it includes the bonus check', () => {
  const months = { '2026-11': { gp: '22500', av: '6500' } };
  const withBonus = PayCalc.checkSummary(settings, { reg: '80' }, months, '2026-11-22');
  assert.equal(withBonus.bonusMonth, '2026-11');
  near(withBonus.pay.gross, 1600);
  near(withBonus.bonus, 1325);
  near(withBonus.gross, 2925);
  near(withBonus.takeHome, 2925 * 0.8);
  const noBonus = PayCalc.checkSummary(settings, { reg: '80' }, months, '2026-12-06');
  assert.equal(noBonus.bonus, 0);
  near(noBonus.takeHome, 1280);
});

test('with taxes as dollars per check, the bonus check has nothing taken out', () => {
  const s = { ...settings, deductionMode: 'amount', deductionAmount: '300' };
  const c = PayCalc.checkSummary(s, { reg: '80' }, { '2026-11': { gp: '15000' } }, '2026-11-22');
  near(c.deductions, 300);
  near(c.takeHome, 1600 - 300 + 150);
});

test('a month total is everything paid in it, by payday', () => {
  const s = { ...settings, anchor: ANCHOR };
  const periods = {
    '2026-11-22': { reg: '40' },             // paid Dec 10, and carries November's bonuses
    '2026-12-06': { reg: '80', ot: '5' },    // paid Dec 24
    '2026-12-20': { reg: '80' },             // paid Jan 7 → January
  };
  const months = { '2026-11': { gp: '22500', av: '6500' }, '2026-12': { gp: '30000' } };
  const dec = PayCalc.monthTotals(s, periods, months, '2026-12');
  assert.deepEqual(dec.starts, ['2026-11-22', '2026-12-06']);
  near(dec.paychecksGross, 800 + 1750);
  near(dec.bonuses, 1325);
  near(dec.gross, 800 + 1750 + 1325);
  near(dec.takeHome, (800 + 1750 + 1325) * 0.8);
  const jan = PayCalc.monthTotals(s, periods, months, '2027-01');
  assert.equal(jan.starts[0], '2026-12-20');
  near(jan.bonuses, 1200, 'December bonuses are paid in January');
});

test('an empty pay period is all zeros', () => {
  const p = PayCalc.periodSummary(settings, {});
  assert.equal(p.gross, 0);
  assert.equal(p.takeHome, 0);
});

test('parseAmount reads money the way people type it', () => {
  assert.equal(PayCalc.parseAmount('$1,200.50'), 1200.5);
  assert.equal(PayCalc.parseAmount(' 20% '), 20);
  assert.equal(PayCalc.parseAmount(''), null);
  assert.equal(PayCalc.parseAmount('abc'), null);
});

// ---------- My why plan ----------
const planSettings = { ...settings, anchor: ANCHOR };

test('payday is the Thursday after the pay period ends', () => {
  assert.equal(PayCalc.payday('2026-12-06'), '2026-12-24');
  assert.equal(PayCalc.payday('2026-12-20'), '2027-01-07', 'the pay period with Jan 1 is paid Jan 7');
  assert.equal(new Date(PayCalc.payday('2026-12-20') + 'T12:00:00Z').getUTCDay(), 4, 'a Thursday');
});

test('counts the paychecks paid in each month (by payday)', () => {
  assert.deepEqual(PayCalc.paychecksInMonth('2026-12', ANCHOR), ['2026-11-22', '2026-12-06']); // Dec 10, Dec 24
  assert.deepEqual(PayCalc.paychecksInMonth('2027-01', ANCHOR), ['2026-12-20', '2027-01-03']); // Jan 7, Jan 21
  assert.equal(PayCalc.paychecksInMonth('2027-02', ANCHOR).length, 2);
  assert.equal(PayCalc.paychecksInMonth('2027-03', ANCHOR).length, 2);
  assert.deepEqual(PayCalc.paychecksInMonth('2027-04', ANCHOR).map(PayCalc.payday), ['2027-04-01', '2027-04-15', '2027-04-29'], 'April is the next 3-check month');
});

test('adds up daily GP by calendar month, even across pay periods', () => {
  const periods = {
    '2026-12-20': { gpDays: { '2026-12-30': '500', '2026-12-31': '250', '2027-01-01': '1000' } },
    '2026-12-06': { gp: '2000' }, // older save with one total: counts in the month the pay period starts
  };
  near(PayCalc.gpInMonth(periods, '2026-12'), 2750);
  near(PayCalc.gpInMonth(periods, '2027-01'), 1000);
});

test('a planned month: hourly per paycheck, commission and bonuses on the month, minus taxes', () => {
  const m = PayCalc.planMonth(planSettings, { regHours: '80', otHours: '5', gp: '22500', av: '6500' }, '2027-04');
  assert.equal(m.checks, 3);
  near(m.hourly, 80 * 3 * 20);
  near(m.overtime, 5 * 3 * 30);
  near(m.commission, 1350);
  near(m.volume.bonus, 675);
  near(m.accessory.bonus, 650);
  near(m.gross, 4800 + 450 + 1350 + 1325);
  near(m.takeHome, (4800 + 450 + 1350 + 1325) * 0.8);
  const perCheck = PayCalc.planMonth({ ...planSettings, deductionMode: 'amount', deductionAmount: '300' }, { regHours: '80' }, '2027-02');
  near(perCheck.deductions, 600, 'dollar taxes come out of each paycheck in the month');
});

test('works out the GP needed to hit a take-home goal, tier jumps included', () => {
  const plan = { regHours: '80', otHours: '0', av: '0' };
  const gp = PayCalc.gpForGoal(planSettings, plan, '2027-02', 5000);
  assert.ok(PayCalc.planMonth(planSettings, { ...plan, gp }, '2027-02').takeHome >= 5000);
  assert.ok(PayCalc.planMonth(planSettings, { ...plan, gp: gp - 10 }, '2027-02').takeHome < 5000, 'and no more than needed');
  assert.equal(gp % 10, 0);
  assert.equal(PayCalc.gpForGoal(planSettings, plan, '2027-02', 100), 0, 'hourly pay alone covers it');
  assert.equal(PayCalc.gpForGoal({ ...planSettings, deductionPercent: '100' }, plan, '2027-02', 5000), null);
});

test('savings plan: what is left and what that means each month', () => {
  const s = PayCalc.savingsPlan({ amount: '20000', saved: '2000', months: '12' });
  near(s.remaining, 18000);
  near(s.perMonth, 1500);
  assert.equal(PayCalc.savingsPlan({ amount: '5000' }).perMonth, null);
  assert.equal(PayCalc.savingsPlan({ amount: '5000', saved: '6000', months: '3' }).remaining, 0);
});
