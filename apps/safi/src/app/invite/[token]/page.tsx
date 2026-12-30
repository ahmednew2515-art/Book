import { Invite } from '../../../components/team/Auth';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Invite token={(await params).token} />;
}
