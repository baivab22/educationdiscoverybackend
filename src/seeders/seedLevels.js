import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authenticate, mongooseDatabase } from "../config/database.config.js";
import Level from "../models/level/Level.model.js";
import User from "../models/users/User.model.js";
import { mongoose } from "../utils/mongoose-orm.js";

const DATA_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "data",
  "levels-page1.json",
);

function normalizeLevel(record) {
  if (!Number.isInteger(record.id) || record.id < 1) {
    throw new Error(`Missing or invalid level id: ${record.id}`);
  }
  if (!record.title || !record.slug) {
    throw new Error(`Level ${record.id} is missing title or slug`);
  }
  if (!Number.isInteger(record.author) || record.author < 1) {
    throw new Error(`Level ${record.id} has invalid author: ${record.author}`);
  }

  return {
    ...record,
    createdAt: record.createdAt ? new Date(record.createdAt) : undefined,
    updatedAt: record.updatedAt ? new Date(record.updatedAt) : undefined,
  };
}

async function loadSeedLevels() {
  const payload = JSON.parse(await readFile(DATA_FILE, "utf8"));
  if (!Array.isArray(payload.items)) {
    throw new Error("levels-page1.json must contain an items array");
  }

  const levels = payload.items.map(normalizeLevel);
  const seenIds = new Set();
  const seenSlugs = new Set();
  for (const level of levels) {
    if (seenIds.has(level.id)) {
      throw new Error(`Duplicate level id ${level.id}`);
    }
    if (seenSlugs.has(level.slug)) {
      throw new Error(`Duplicate level slug "${level.slug}"`);
    }
    seenIds.add(level.id);
    seenSlugs.add(level.slug);
  }
  return levels;
}

async function run() {
  const apply = process.argv.includes("--apply");
  const levels = await loadSeedLevels();
  console.log(`${apply ? "Applying" : "Dry run"} seed: ${levels.length} levels`);

  if (!apply) {
    for (const level of levels) {
      console.log(`- ${level.id}: ${level.title} (${level.slug})`);
    }
    console.log("No database connection or writes performed. Pass --apply to seed.");
    return;
  }

  await authenticate();
  try {
    const users = await User.findAll({ attributes: ["id"] });
    const existingAuthorIds = new Set(users.map((user) => user.id));
    const levelsToSeed = levels.filter((level) => {
      if (existingAuthorIds.has(level.author)) return true;
      console.warn(
        `Skipping level ${level.id} "${level.title}": author ${level.author} not found`,
      );
      return false;
    });
    if (!levelsToSeed.length) {
      throw new Error("No levels have an existing author; nothing was seeded");
    }

    const existing = await Level.findAll({ attributes: ["id", "slug"] });
    const idOwner = new Map(existing.map((row) => [row.id, row.slug]));
    const slugOwner = new Map(existing.map((row) => [row.slug, row.id]));
    for (const level of levelsToSeed) {
      const existingSlug = idOwner.get(level.id);
      if (existingSlug && existingSlug !== level.slug) {
        throw new Error(
          `ID conflict: level ${level.id} already has slug "${existingSlug}"`,
        );
      }
      const existingId = slugOwner.get(level.slug);
      if (existingId !== undefined && existingId !== level.id) {
        throw new Error(
          `Slug conflict: "${level.slug}" belongs to level ${existingId}, not ${level.id}`,
        );
      }
    }

    await Level._mongoose.createIndexes();

    let inserted = 0;
    let updated = 0;
    for (const level of levelsToSeed) {
      const [, created] = await Level.upsert(level, { timestamps: false });
      if (created) inserted += 1;
      else updated += 1;
    }

    const maxId = Math.max(...levelsToSeed.map((level) => level.id));
    await mongoose.connection
      .collection("_migration_counters")
      .updateOne(
        { _id: Level._collectionName },
        { $max: { sequence: maxId } },
        { upsert: true },
      );

    console.log(
      `Seed complete: ${inserted} inserted, ${updated} updated, ${levels.length - levelsToSeed.length} skipped; counter >= ${maxId}`,
    );
    console.log(`Total levels in collection: ${await Level.count()}`);
  } finally {
    await mongooseDatabase.close();
  }
}

run().catch((error) => {
  console.error(`Level seed failed: ${error.message}`);
  process.exitCode = 1;
});
