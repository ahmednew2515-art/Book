import { MINUTE } from '@booking/core';
import type { Database } from './client';
import { invites, venues } from './schema';
import { randomToken, sha256, siteUrl } from './token';

export const DEFAULT_POLICY = 'الإلغاء أو تغيير المعاد من اللينك قبل المعاد بالمهلة المحددة، والعربون بيترد. بعد المهلة كلمي المكان.';

/** مكان جديد + دعوة لصاحبته. بيتنادى من سطر الأوامر */
export async function createVenue(db: Database, input: { slug: string; name: string; ownerName: string }) {
  return db.transaction(async (tx) => {
    const [venue] = await tx.insert(venues).values({ slug: input.slug, name: input.name, policyText: DEFAULT_POLICY }).returning();
    const token = randomToken();
    await tx.insert(invites).values({
      venueId: venue!.id, tokenHash: sha256(token), role: 'owner', displayName: input.ownerName,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
    });
    return { venue: venue!, inviteToken: token, inviteUrl: `${siteUrl('glass')}/invite/${token}` };
  });
}
