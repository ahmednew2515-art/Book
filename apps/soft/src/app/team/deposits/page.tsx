'use client';
import { Shell } from '../../../components/team/Shell';
import { Deposits } from '../../../components/team/Lists';

export default function Page() {
  return <Shell need="deposit.manage">{(m) => <Deposits me={m} />}</Shell>;
}
