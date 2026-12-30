import { PrintPage } from './view';
export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  return <PrintPage date={(await searchParams).date} />;
}
