'use client';
import { Shell } from '../../components/team/Shell';
import { Schedule } from '../../components/team/Schedule';

export default function Page() {
  return <Shell>{(m) => <Schedule me={m} />}</Shell>;
}
