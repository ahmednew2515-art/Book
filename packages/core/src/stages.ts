import { MINUTE, type Interval } from './time';

export type StageKind = 'work' | 'wait' | 'finish';
export interface Stage { kind: StageKind; minutes: number; needsStaff: boolean }

export const totalMinutes = (stages: readonly Stage[]) => stages.reduce((a, s) => a + s.minutes, 0);
export const workMinutes = (stages: readonly Stage[]) => stages.reduce((a, s) => a + (s.needsStaff ? s.minutes : 0), 0);

/** فترات انشغال الموظفة: المراحل اللي محتاجاها بس، والمتلاصق بيتدمج */
export function staffIntervals(start: number, stages: readonly Stage[]): Interval[] {
  const out: Interval[] = [];
  let t = start;
  for (const s of stages) {
    const end = t + s.minutes * MINUTE;
    if (s.needsStaff && s.minutes > 0) {
      const last = out[out.length - 1];
      if (last && last.end === t) last.end = end;
      else out.push({ start: t, end });
    }
    t = end;
  }
  return out;
}

/** الكرسي والغرفة والجهاز محجوزين طول الزيارة */
export const visitInterval = (start: number, stages: readonly Stage[]): Interval => ({
  start,
  end: start + totalMinutes(stages) * MINUTE,
});
