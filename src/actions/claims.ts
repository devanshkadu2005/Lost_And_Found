"use server";

import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { openConversation } from "@/lib/conversation";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const claimSchema = z.object({
  proofText: z
    .string()
    .min(20, "Please provide detailed proof of ownership (min 20 chars)")
    .max(2000),
  // Only photos uploaded to our own storage, since the finder will open them
  imageUrls: z
    .array(z.url().startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/`))
    .max(3),
});

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const profile = await prisma.user.findUnique({ where: { authId: user.id } });
  if (profile?.status === "SUSPENDED") return null;
  return profile;
}

export async function createClaim(formData: FormData) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const itemId = formData.get("itemId") as string;
  if (!itemId) return { error: { general: ["Item ID is required"] } };

  // Verify item exists and is claimable
  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item || item.type !== "FOUND" || item.status !== "ACTIVE") {
    return { error: { general: ["This item cannot be claimed"] } };
  }

  // Can't claim own item
  if (item.userId === user.id) {
    return { error: { general: ["You cannot claim your own item"] } };
  }

  // Check for existing pending claim
  const existing = await prisma.claim.findFirst({
    where: { itemId, claimantId: user.id, status: "PENDING" },
  });
  if (existing) {
    return { error: { general: ["You already have a pending claim for this item"] } };
  }

  const parsed = claimSchema.safeParse({
    proofText: formData.get("proofText"),
    imageUrls: JSON.parse((formData.get("imageUrls") as string) || "[]"),
  });

  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  const { imageUrls } = parsed.data;

  const claim = await prisma.claim.create({
    data: {
      itemId,
      claimantId: user.id,
      proofText: parsed.data.proofText,
      images: {
        create: imageUrls.map((url) => ({
          imageUrl: url,
        })),
      },
    },
  });

  // Notify the finder
  await prisma.notification.create({
    data: {
      userId: item.userId,
      type: "NEW_CLAIM",
      title: "New claim on your found item",
      body: `Someone claims "${item.title}" belongs to them`,
      referenceType: "Claim",
      referenceId: claim.id,
    },
  });

  // Update item status
  await prisma.item.update({
    where: { id: itemId },
    data: { status: "CLAIMED" },
  });

  // The finder and claimant get their own chat, starting with the proof
  const conversation = await openConversation(itemId, item.userId, user.id);

  // Send the claim proof as the first message
  await prisma.message.create({
    data: {
      conversationId: conversation.id,
      senderId: user.id,
      content: `📋 **Claim submitted**\n\n${parsed.data.proofText}${imageUrls.length > 0 ? `\n\n📎 ${imageUrls.length} photo(s) attached as proof` : ""}`,
    },
  });

  // Create audit log
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: "CREATE_CLAIM",
      entityType: "Claim",
      entityId: claim.id,
      newValue: { itemId, status: "PENDING" },
    },
  });

  revalidatePath(`/items/${itemId}`);
  revalidatePath(`/messages/${conversation.id}`);
  redirect(`/messages/${conversation.id}`);
}

/** The finder, or an admin, approves or rejects a pending claim. */
export async function reviewClaim(claimId: string, approve: boolean) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    include: { item: true },
  });
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  if (!claim || claim.status !== "PENDING" || claim.claimantId === user.id) return;
  if (claim.item.userId !== user.id && !isAdmin) return;

  const status = approve ? "APPROVED" : "REJECTED";
  await prisma.claim.update({
    where: { id: claimId },
    data: { status, adminId: isAdmin ? user.id : null },
  });

  // A rejected claim puts the item back up for its real owner
  if (!approve && claim.item.status === "CLAIMED") {
    await prisma.item.update({ where: { id: claim.itemId }, data: { status: "ACTIVE" } });
  }

  await prisma.notification.create({
    data: {
      userId: claim.claimantId,
      type: `CLAIM_${status}`,
      title: approve ? "Claim approved" : "Claim rejected",
      body: `Your claim on "${claim.item.title}" was ${status.toLowerCase()}`,
      referenceType: "Claim",
      referenceId: claimId,
    },
  });
  await prisma.auditLog.create({
    data: { userId: user.id, action: `${status}_CLAIM`, entityType: "Claim", entityId: claimId },
  });

  revalidatePath(`/items/${claim.itemId}`);
}
