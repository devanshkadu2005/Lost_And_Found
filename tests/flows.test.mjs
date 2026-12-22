// Needs a throwaway local database: these tests delete everything in it.
//   npx prisma dev            (prints a postgres:// address)
//   DATABASE_URL=... npx prisma db push
//   DATABASE_URL=... npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Refusing to run: DATABASE_URL must point at a local database.");
}
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";

const { prisma } = await import("@/lib/prisma");
const { createClaim, reviewClaim } = await import("@/actions/claims");
const { getOrCreateConversation, getConversationMessages } = await import("@/actions/messages");
const { updateItemStatus } = await import("@/actions/items");
const { deleteAccount } = await import("@/actions/auth");
const { findMatches } = await import("@/actions/matching");

const as = (user) => (globalThis.authUser = { id: user.authId, email: user.email });
const person = (name, extra = {}) =>
  prisma.user.create({ data: { authId: name, email: `${name}@test.local`, name, ...extra } });
const claim = (itemId, imageUrls = []) => {
  const form = new FormData();
  form.set("itemId", itemId);
  form.set("proofText", "It has a scratch near the charging port.");
  form.set("imageUrls", JSON.stringify(imageUrls));
  return createClaim(form);
};

let finder, asker, claimant, category;
const foundItem = () =>
  prisma.item.create({
    data: {
      userId: finder.id, type: "FOUND", title: "Black phone", description: "Found near the library gate",
      categoryId: category.id, dateOccurred: new Date(), locationText: "Library",
    },
  });

before(async () => {
  for (const table of ["auditLog", "notification", "userBadge", "message", "conversation", "claim", "match", "item", "category", "user"]) {
    await prisma[table].deleteMany();
  }
  category = await prisma.category.create({ data: { name: "Phone" } });
  [finder, asker, claimant] = [await person("finder"), await person("asker"), await person("claimant")];
});
after(() => prisma.$disconnect());

test("claim proof does not reach someone else's chat", async () => {
  const item = await foundItem();
  as(asker);
  const askerChat = await getOrCreateConversation(item.id);
  as(claimant);
  await assert.rejects(claim(item.id), /redirect \/messages\//);
  as(asker);
  assert.equal((await getConversationMessages(askerChat.id)).messages.length, 0);
  assert.equal(await prisma.conversation.count({ where: { itemId: item.id } }), 2);
});

test("only the finder reviews a claim, and rejecting reopens the item", async () => {
  const item = await foundItem();
  as(claimant);
  await assert.rejects(claim(item.id), /redirect/);
  const pending = await prisma.claim.findFirstOrThrow({ where: { itemId: item.id } });

  for (const outsider of [asker, claimant]) {
    as(outsider);
    await reviewClaim(pending.id, true);
  }
  assert.equal((await prisma.claim.findUniqueOrThrow({ where: { id: pending.id } })).status, "PENDING");

  as(finder);
  await reviewClaim(pending.id, false);
  assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status, "ACTIVE");
});

test("an approved claim and a return earn the finder a badge", async () => {
  const item = await foundItem();
  as(claimant);
  await assert.rejects(claim(item.id), /redirect/);
  const pending = await prisma.claim.findFirstOrThrow({ where: { itemId: item.id } });
  as(finder);
  await reviewClaim(pending.id, true);
  await updateItemStatus(item.id, "RETURNED");
  assert.equal(await prisma.userBadge.count({ where: { userId: finder.id } }), 1);
});

test("a claim photo from another site is refused", async () => {
  const item = await foundItem();
  as(claimant);
  const result = await claim(item.id, ["https://evil.example/track.png"]);
  assert.ok(result.error.imageUrls);
});

test("a suspended account cannot delete itself", async () => {
  const banned = await person("banned", { status: "SUSPENDED" });
  as(banned);
  assert.match((await deleteAccount()).error, /Suspended/);
});

test("a similar lost report matches a found item and tells both people", async () => {
  const found = await foundItem();
  const lost = await prisma.item.create({
    data: {
      userId: asker.id, type: "LOST", title: "Black phone", description: "Lost near the library gate",
      categoryId: category.id, dateOccurred: new Date(), locationText: "Library",
    },
  });
  await findMatches(lost.id);
  const told = await prisma.notification.findMany({
    where: { type: "MATCH_FOUND", referenceId: `${lost.id}:${found.id}` },
  });
  assert.deepEqual(told.map((n) => n.userId).sort(), [asker.id, finder.id].sort());
});

test("the same category, day and place is not a match without a shared detail", async () => {
  const bottles = await prisma.category.create({ data: { name: "Water Bottle" } });
  const report = (type, userId, title) =>
    prisma.item.create({
      data: { userId, type, title, description: "", categoryId: bottles.id, dateOccurred: new Date(), locationText: "Library" },
    });
  await report("FOUND", finder.id, "Black Milton bottle with a football sticker");
  assert.deepEqual(await findMatches((await report("LOST", asker.id, "Red steel bottle")).id), []);
  assert.equal((await findMatches((await report("LOST", asker.id, "Bottle with a football sticker")).id)).length, 1);
});

test("an account with chats can be deleted", async () => {
  as(finder);
  assert.deepEqual(await deleteAccount(), { success: true });
  assert.equal(await prisma.conversation.count(), 0);
});
