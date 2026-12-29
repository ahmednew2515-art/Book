'use client';
import { Shell } from '../../../components/team/Shell';
import { Print } from '../../../components/team/Lists';
export const PrintPage = ({ date }: { date?: string }) => <Shell>{(m) => <Print me={m} date={date} />}</Shell>;
