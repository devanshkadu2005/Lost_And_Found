"use server";

import { prisma } from "@/lib/prisma";

// Score out of 100: shared details up to 60, date up to 25, place up to 15.
const MATCH_SCORE = 50;

/**
 * Auto-match engine: when a new item is reported, find potential matches.
 * Every candidate is in the same category, so that earns no points, and neither do words that only
 * name it ("bottle" in Water Bottle). Date and place together stay below MATCH_SCORE, so a match
 * always needs at least one shared detail.
 */
export async function findMatches(itemId: string) {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { category: true },
  });

  if (!item) return [];

  // Get opposite-type items in same category that are still active
  const oppositeType = item.type === "LOST" ? "FOUND" : "LOST";
  const candidates = await prisma.item.findMany({
    where: {
      type: oppositeType,
      categoryId: item.categoryId,
      status: "ACTIVE",
      deletedAt: null,
      userId: { not: item.userId }, // Don't match own items
    },
    include: { category: true, user: true },
  });

  const matches: { candidateId: string; score: number }[] = [];

  const categoryWords = extractKeywords(item.category.name);
  const details = (i: { title: string; description: string }) =>
    new Set(extractKeywords(i.title + " " + i.description).filter((w) => !categoryWords.includes(w)));
  const itemDetails = details(item);

  for (const candidate of candidates) {
    // Shared details: 20 each, three are enough for full marks
    const shared = [...details(candidate)].filter((w) => itemDetails.has(w)).length;
    let score = Math.min(shared * 20, 60);

    // Date proximity: +0-25
    const daysDiff = Math.abs(
      (item.dateOccurred.getTime() - candidate.dateOccurred.getTime()) /
        (1000 * 60 * 60 * 24)
    );
    if (daysDiff <= 1) score += 25;
    else if (daysDiff <= 3) score += 20;
    else if (daysDiff <= 7) score += 12;
    else if (daysDiff <= 14) score += 6;

    // Any shared word in the location: +15
    const places = extractKeywords(candidate.locationText);
    if (extractKeywords(item.locationText).some((w) => places.includes(w))) score += 15;

    if (score >= MATCH_SCORE) {
      matches.push({ candidateId: candidate.id, score });
    }
  }

  // Sort by score descending
  matches.sort((a, b) => b.score - a.score);

  // Store top 10 matches in DB
  const topMatches = matches.slice(0, 10);

  for (const match of topMatches) {
    const lostItemId = item.type === "LOST" ? item.id : match.candidateId;
    const foundItemId = item.type === "FOUND" ? item.id : match.candidateId;

    await prisma.match.upsert({
      where: {
        lostItemId_foundItemId: { lostItemId, foundItemId },
      },
      update: { score: match.score },
      create: {
        lostItemId,
        foundItemId,
        score: match.score,
      },
    });

    // Create notifications for both parties
    const otherItem =
      item.type === "LOST"
        ? await prisma.item.findUnique({
            where: { id: match.candidateId },
            select: { userId: true, title: true },
          })
        : await prisma.item.findUnique({
            where: { id: match.candidateId },
            select: { userId: true, title: true },
          });

    if (otherItem) {
      // Notify the item reporter
      await prisma.notification.create({
        data: {
          userId: item.userId,
          type: "MATCH_FOUND",
          title: "Potential match found!",
          body: `Your ${item.type.toLowerCase()} item "${item.title}" may match "${otherItem.title}"`,
          referenceType: "Match",
          referenceId: `${lostItemId}:${foundItemId}`,
        },
      });

      // Notify the other user
      await prisma.notification.create({
        data: {
          userId: otherItem.userId,
          type: "MATCH_FOUND",
          title: "Potential match found!",
          body: `A ${item.type.toLowerCase()} item "${item.title}" may match your report "${otherItem.title}"`,
          referenceType: "Match",
          referenceId: `${lostItemId}:${foundItemId}`,
        },
      });
    }
  }

  return topMatches;
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    "the", "a", "an", "is", "was", "it", "in", "on", "at", "to",
    "for", "of", "with", "and", "or", "my", "i", "me", "this", "that",
    "have", "has", "had", "been", "lost", "found", "near", "around",
    "please", "help", "looking", "left", "color", "colour",
  ]);

  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));
}
