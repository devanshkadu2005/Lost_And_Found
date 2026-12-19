import { prisma } from "@/lib/prisma";

/** One chat per item and person, so nobody sees what someone else sent. */
export function openConversation(itemId: string, ownerId: string, otherId: string) {
  return prisma.conversation.upsert({
    where: { itemId_participant2Id: { itemId, participant2Id: otherId } },
    update: {},
    create: { itemId, participant1Id: ownerId, participant2Id: otherId },
  });
}
