'use client';
import { Shell } from '../../../components/team/Shell';
import { AdminPage } from '../../../components/team/Admin';

export default function Page() {
  return <Shell need="venue.manage">{(m) => <AdminPage me={m} view="resources" />}</Shell>;
}
