'use client';
import { Shell } from '../../../components/team/Shell';
import { TimeOff } from '../../../components/team/Lists';

export default function Page() {
  return <Shell>{(m) => <TimeOff me={m} />}</Shell>;
}
