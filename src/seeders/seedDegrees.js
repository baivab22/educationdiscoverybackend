import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authenticate, mongooseDatabase } from "../config/database.config.js";
import Degree from "../models/degree/Degree.model.js";
import { mongoose } from "../utils/mongoose-orm.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const DATA_FILE_PATTERN = /^degrees-page(\d+)\.json$/;

function parseDisciplines(value) {
  if (value == null || value === "") return [];
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (
    !Array.isArray(parsed) ||
    parsed.some((id) => !Number.isInteger(Number(id)))
  ) {
    throw new Error(`Invalid disciplines value: ${JSON.stringify(value)}`);
  }
  return parsed.map(Number);
}

function normalizeDegree(record) {
  if (!Number.isInteger(record.id)) {
    throw new Error(`Missing or invalid degree id: ${record.id}`);
  }
  if (!record.title || !record.slug) {
    throw new Error(`Degree ${record.id} is missing title or slug`);
  }
  if (!["draft", "published"].includes(record.status)) {
    throw new Error(`Degree ${record.id} has invalid status: ${record.status}`);
  }

  return {
    ...record,
    disciplines: parseDisciplines(record.disciplines),
    featured_image: record.featured_image || null,
    createdAt: record.createdAt ? new Date(record.createdAt) : undefined,
    updatedAt: record.updatedAt ? new Date(record.updatedAt) : undefined,
  };
}

async function loadSeedDegrees() {
  const files = (await readdir(DATA_DIR))
    .map((name) => ({ name, match: DATA_FILE_PATTERN.exec(name) }))
    .filter((entry) => entry.match)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));

  if (!files.length) {
    throw new Error(`No degree seed files found in ${DATA_DIR}`);
  }

  const degrees = [];
  const seenIds = new Map();
  for (const { name } of files) {
    const payload = JSON.parse(await readFile(path.join(DATA_DIR, name), "utf8"));
    const items = Array.isArray(payload) ? payload : payload.items;
    if (!Array.isArray(items)) {
      throw new Error(`${name} must contain an items array`);
    }
    for (const record of items) {
      const degree = normalizeDegree(record);
      if (seenIds.has(degree.id)) {
        throw new Error(
          `Duplicate degree id ${degree.id} in ${seenIds.get(degree.id)} and ${name}`,
        );
      }
      seenIds.set(degree.id, name);
      degrees.push(degree);
    }
    console.log(`Loaded ${items.length} records from ${name}`);
  }
  return degrees;
}

async function run() {
  const apply = process.argv.includes("--apply");
  const degrees = await loadSeedDegrees();
  console.log(
    `${apply ? "Applying" : "Dry run"} seed: ${degrees.length} degrees`,
  );

  if (!apply) {
    console.log("No database connection or writes performed. Pass --apply to seed.");
    return;
  }

  await authenticate();
  try {
    const existing = await Degree.findAll({ attributes: ["id", "slug"] });
    const slugOwner = new Map(existing.map((row) => [row.slug, row.id]));
    for (const degree of degrees) {
      const owner = slugOwner.get(degree.slug);
      if (owner !== undefined && owner !== degree.id) {
        throw new Error(
          `Slug conflict: "${degree.slug}" belongs to degree ${owner}, not ${degree.id}`,
        );
      }
    }

    await Degree._mongoose.createIndexes();

    let inserted = 0;
    let updated = 0;
    for (const degree of degrees) {
      const [, created] = await Degree.upsert(degree, { timestamps: false });
      if (created) inserted += 1;
      else updated += 1;
    }

    const maxId = Math.max(...degrees.map((degree) => degree.id));
    await mongoose.connection
      .collection("_migration_counters")
      .updateOne(
        { _id: Degree._collectionName },
        { $max: { sequence: maxId } },
        { upsert: true },
      );

    console.log(
      `Seed complete: ${inserted} inserted, ${updated} updated; counter >= ${maxId}`,
    );
    console.log(`Total degrees in collection: ${await Degree.count()}`);
  } finally {
    await mongooseDatabase.close();
  }
}

run().catch((error) => {
  console.error(`Degree seed failed: ${error.message}`);
  process.exitCode = 1;
});
