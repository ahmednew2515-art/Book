'use client';
import { Shell } from '../../../components/team/Shell';
import { Dashboard } from '../../../components/team/Owner';

export default function Page() {
  return <Shell need="reports.view">{(m) => <Dashboard me={m} />}</Shell>;
}
