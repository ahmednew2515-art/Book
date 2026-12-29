'use client';
import { Shell } from '../../../components/team/Shell';
import { Log } from '../../../components/team/Admin';

export default function Page() {
  return <Shell need="reports.view">{(m) => <Log me={m} />}</Shell>;
}
