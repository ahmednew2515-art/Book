import { describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES, MINUTE, assign, availableSlots, can, canTransition, csvCell, customerCanChange, dayMetrics,
  depositAfterCancel, extendHold, formatTime, localExists, localToUtc, normalizeEgPhone, shiftsFor, staffIntervals,
  toCsv, utcToLocal, visitInterval, type Calendar, type PlanInput, type Stage,
} from '../src';

const DYE: Stage[] = [
  { kind: 'work', minutes: 30, needsStaff: true },
  { kind: 'wait', minutes: 45, needsStaff: false },
  { kind: 'finish', minutes: 45, needsStaff: true },
];
const CUT: Stage[] = [{ kind: 'work', minutes: 45, needsStaff: true }];
const DATE = '2027-01-05';
const at = (h: number, m = 0, date = DATE) => localToUtc(date, h * 60 + m);
const weekly = (start: number, end: number): Calendar => ({
  weekly: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ staffId: null, weekday, start, end })),
  overrides: [],
});
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  calendar: weekly(12 * 60, 21 * 60), occupied: { staff: new Map(), resources: new Map() }, timeOff: [],
  staffIds: ['mona', 'heba'], stages: CUT, resourceTypeIds: ['chair'],
  resources: [{ id: 'c1', typeId: 'chair' }, { id: 'c2', typeId: 'chair' }], load: new Map(), date: DATE, ...over,
});

describe('المراحل المتداخلة', () => {
  it('الموظفة محجوزة في الشغل والتشطيب بس، والكرسي طول الزيارة', () => {
    expect(staffIntervals(at(13), DYE)).toEqual([{ start: at(13), end: at(13, 30) }, { start: at(14, 15), end: at(15) }]);
    expect(visitInterval(at(13), DYE)).toEqual({ start: at(13), end: at(15) });
  });
  it('تاخد عميلة تانية وقت الانتظار، لكن على كرسي تاني', () => {
    const occupied = {
      staff: new Map([['mona', staffIntervals(at(13), DYE)]]),
      resources: new Map([['c1', [visitInterval(at(13), DYE)]]]),
    };
    const short: Stage[] = [{ kind: 'work', minutes: 45, needsStaff: true }];
    expect(assign(input({ occupied, staffIds: ['mona'], stages: short }), at(13, 30))).toEqual({ staffId: 'mona', resourceIds: ['c2'], start: at(13, 30) });
    expect(assign(input({ occupied, staffIds: ['mona'], stages: short, resources: [{ id: 'c1', typeId: 'chair' }] }), at(13, 30))).toBeNull();
    expect(assign(input({ occupied, staffIds: ['mona'], stages: short }), at(14))).toBeNull();
  });
  it('خدمة محتاجة كرسي وجهاز لازم الاتنين', () => {
    const i = input({ resourceTypeIds: ['chair', 'dryer'], resources: [{ id: 'c1', typeId: 'chair' }] });
    expect(assign(i, at(13))).toBeNull();
    expect(assign({ ...i, resources: [...i.resources, { id: 'd1', typeId: 'dryer' }] }, at(13))?.resourceIds).toEqual(['c1', 'd1']);
  });
});

describe('الشيفتات', () => {
  it('شيفت يعدي نص الليل', () => {
    const i = input({ calendar: weekly(20 * 60, 26 * 60), staffIds: ['mona'] });
    const slots = availableSlots(i, 15, 0);
    expect(slots[0]).toBe(at(20));
    expect(slots.at(-1)).toBe(at(1, 15, '2027-01-06'));
    expect(utcToLocal(slots.at(-1)!).date).toBe('2027-01-06');
  });
  it('أكتر من شيفت، والزيارة ما تعديش الاستراحة', () => {
    const calendar: Calendar = { overrides: [], weekly: [{ staffId: null, weekday: 2, start: 600, end: 720 }, { staffId: null, weekday: 2, start: 960, end: 1080 }] };
    const slots = availableSlots(input({ calendar, stages: DYE, staffIds: ['mona'] }), 15, 0).map((t) => formatTime(t));
    expect(slots).toEqual(['10:00 ص', '4:00 م']);
  });
  it('مواعيد رمضان تغلب الأسبوعي، وقفل العيد يقفل على الكل', () => {
    const calendar: Calendar = {
      weekly: [...weekly(720, 1260).weekly, { staffId: 'mona', weekday: 2, start: 600, end: 900 }],
      overrides: [
        { staffId: null, dateFrom: '2027-02-08', dateTo: '2027-03-09', closed: false, shifts: [{ start: 1200, end: 1560 }] },
        { staffId: null, dateFrom: '2027-03-10', dateTo: '2027-03-12', closed: true, shifts: [] },
      ],
    };
    expect(shiftsFor(calendar, 'mona', '2027-02-09')).toEqual([{ start: 1200, end: 1560 }]);
    expect(shiftsFor(calendar, 'mona', '2027-03-10')).toEqual([]);
    expect(shiftsFor(calendar, 'mona', '2027-01-05')).toEqual([{ start: 600, end: 900 }]);
    expect(shiftsFor(calendar, 'heba', '2027-01-05')).toEqual([{ start: 720, end: 1260 }]);
  });
  it('الإجازة بتمنع الحجز', () => {
    const timeOff = [{ staffId: 'mona', start: at(12), end: at(23) }];
    expect(assign(input({ timeOff }), at(13))?.staffId).toBe('heba');
  });
});

describe('التوقيت الصيفي في مصر', () => {
  const offset = (ms: number, date: string, hour: number) => (Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`) - ms) / (60 * MINUTE);
  it('أبريل 2027: الساعة 0 مش موجودة يوم آخر جمعة، والفرق بيبقى +3', () => {
    expect(offset(localToUtc('2027-04-29', 12 * 60), '2027-04-29', 12)).toBe(2);
    expect(offset(localToUtc('2027-04-30', 12 * 60), '2027-04-30', 12)).toBe(3);
    expect(localExists('2027-04-30', 30)).toBe(false);
  });
  it('أكتوبر 2027: بيرجع +2', () => {
    expect(offset(localToUtc('2027-10-28', 12 * 60), '2027-10-28', 12)).toBe(3);
    expect(offset(localToUtc('2027-10-29', 12 * 60), '2027-10-29', 12)).toBe(2);
  });
  it('مفيش مواعيد مكررة أو وهمية في ليلة التغيير', () => {
    for (const date of ['2027-04-29', '2027-10-28']) {
      const slots = availableSlots(input({ date, calendar: weekly(22 * 60, 27 * 60), stages: [{ kind: 'work', minutes: 30, needsStaff: true }] }), 30, 0);
      expect(new Set(slots).size).toBe(slots.length);
      for (let i = 1; i < slots.length; i++) expect(slots[i]!).toBeGreaterThan(slots[i - 1]!);
    }
  });
});

describe('التوزيع العادل', () => {
  it('«أي حد» يروح لأقل موظفة دقايق مش أول واحدة', () => {
    expect(assign(input({ load: new Map([['mona', 120], ['heba', 30]]) }), at(13))?.staffId).toBe('heba');
    expect(assign(input(), at(13))?.staffId).toBe('mona');
  });
});

describe('انتقالات الحالة', () => {
  const allowed = new Set([
    'pending_deposit>confirmed', 'pending_deposit>expired', 'pending_deposit>cancelled',
    'confirmed>arrived', 'confirmed>no_show', 'confirmed>cancelled', 'arrived>completed',
  ]);
  for (const from of BOOKING_STATUSES)
    for (const to of BOOKING_STATUSES)
      it(`${from} → ${to}: ${allowed.has(`${from}>${to}`) ? 'مسموح' : 'ممنوع'}`, () => {
        expect(canTransition(from, to)).toBe(allowed.has(`${from}>${to}`));
      });
});

describe('العربون', () => {
  it('المد مرة واحدة بس وقبل الانتهاء', () => {
    const base = { holdExpiresAt: 1000 * MINUTE, extendMinutes: 60, now: 990 * MINUTE };
    expect(extendHold({ ...base, extended: false })).toBe(1060 * MINUTE);
    expect(extendHold({ ...base, extended: true })).toBeNull();
    expect(extendHold({ ...base, extended: false, now: 1000 * MINUTE })).toBeNull();
  });
  it('مهلة الإلغاء والرد', () => {
    expect(customerCanChange(at(12, 0, '2027-01-07'), 24, at(12, 0, '2027-01-06'))).toBe(true);
    expect(customerCanChange(at(12, 0, '2027-01-07'), 24, at(12, 1, '2027-01-06'))).toBe(false);
    expect(depositAfterCancel('received', 'venue', false)).toBe('refund_due');
    expect(depositAfterCancel('received', 'customer', false)).toBe('kept');
    expect(depositAfterCancel('waiting', 'venue', true)).toBe('waiting');
  });
});

describe('أدوات', () => {
  it('الموبايل بالأرقام العربي', () => {
    expect(normalizeEgPhone('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
    expect(normalizeEgPhone('+20 101 234 5678')).toBe('01012345678');
    expect(normalizeEgPhone('01312345678')).toBeNull();
  });
  it('CSV: BOM وحماية من المعادلات', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('  @cmd')).toBe(`'  @cmd`);
    expect(csvCell(-5)).toBe('-5');
    expect(toCsv(['اسم'], [['سارة']]).charCodeAt(0)).toBe(0xfeff);
  });
  it('أرقام اللوحة', () => {
    const b = { staffId: 'mona', price: 1000, stages: DYE };
    const m = dayMetrics(
      [
        { ...b, status: 'confirmed', deposit: { status: 'received', amount: 200 } },
        { ...b, status: 'pending_deposit', deposit: { status: 'waiting', amount: 300 } },
        { ...b, status: 'no_show', deposit: { status: 'kept', amount: 100 } },
        { ...b, status: 'cancelled', deposit: null },
      ],
      new Map([['mona', 300]]),
    );
    expect(m).toMatchObject({ value: 2000, depositReceived: 200, depositWaiting: 300, lostMinutes: 75, utilization: 50 });
  });
  it('الصلاحيات', () => {
    expect(can('staff', 'customer.phone')).toBe(false);
    expect(can('reception', 'venue.manage')).toBe(false);
    expect(can('owner', 'reports.view')).toBe(true);
  });
});
