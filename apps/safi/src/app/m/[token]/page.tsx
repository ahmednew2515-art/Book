import { Manage } from '../../../components/Manage';

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Manage token={(await params).token} />;
}
