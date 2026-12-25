#!/usr/bin/env node
/**
 * Idempotent seeder for universities exported from the API (or a cleaned JSON
 * file with an `items` array).
 *
 * The schema splits the payload across two collections:
 *   - `university`          (University model)         -> all scalar fields
 *   - `university_contact`  (UniversityContact model)  -> nested `contact`
 *
 * Upsert key is `slug` via findOneAndUpdate({ upsert: true, new: true }).
 * Re-running never duplicates universities or contact rows; it refreshes them.
 *
 * Usage:
 *   npm run seed:universities
 *   npm run seed:universities -- --dry-run
 *   npm run seed:universities -- --file ./path/to/universities-page2.json
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { authenticate, mongooseDatabase } from "../src/config/database.config.js";
import {
  University,
  UniversityContact,
} from "../src/models/university/University.model.js";
import { mongoose } from "../src/utils/mongoose-orm.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DATA_DIR = path.join(ROOT_DIR, "scripts", "data");
const DATA_FILE_PATTERN = /^universities(?:-page\d+)?\.json$/;
const CONTACT_FIELDS = [
  "website_url",
  "phone_number",
  "email",
  "faxes",
  "poboxes",
];
const INSTITUTE_TYPES = new Set(["Public", "Private"]);
const STATUSES = new Set(["draft", "published", "archived"]);

// Load .env relative to the backend root so `node scripts/seedUniversities.js`
// works regardless of the current working directory.
dotenv.config({ path: path.join(ROOT_DIR, ".env") });

function cleanString(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function nullableString(value) {
  const cleaned = cleanString(value);
  return cleaned === "" ? null : cleaned;
}

function nullableInteger(value, label) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${label} must be an integer or null, got ${JSON.stringify(value)}`);
  }
  return parsed;
}

function parseVideos(value) {
  if (value === null || value === undefined || value === "") return [];
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item) => typeof item === "string" && item.trim() !== "");
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sanitizeContact(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const contact = {};
  for (const field of CONTACT_FIELDS) {
    contact[field] = nullableString(raw[field]);
  }
  return Object.values(contact).some((value) => value !== null) ? contact : null;
}

function normalizeUniversity(record, source) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error(`Invalid university record in ${source}`);
  }

  const fullname = cleanString(record.fullname);
  const slug = cleanString(record.slug);
  if (!fullname || !slug) {
    throw new Error(`Record in ${source} is missing fullname or slug`);
  }

  const type = cleanString(record.type_of_institute);
  const status = cleanString(record.status).toLowerCase() || "published";
  if (type && !INSTITUTE_TYPES.has(type)) {
    throw new Error(`Invalid type_of_institute "${type}" for ${slug}`);
  }
  if (!STATUSES.has(status)) {
    throw new Error(`Invalid status "${status}" for ${slug}`);
  }

  const doc = {
    slug,
    fullname,
    country: cleanString(record.country),
    state: cleanString(record.state),
    city: cleanString(record.city),
    street: cleanString(record.street),
    postal_code: cleanString(record.postal_code),
    date_of_establish: nullableInteger(record.date_of_establish, "date_of_establish"),
    type_of_institute: INSTITUTE_TYPES.has(type) ? type : null,
    qs_ranking: nullableInteger(record.qs_ranking, "qs_ranking"),
    the_ranking: nullableInteger(record.the_ranking, "the_ranking"),
    order_no_for_website: nullableInteger(
      record.order_no_for_website,
      "order_no_for_website",
    ),
    author_id: nullableInteger(record.author_id, "author_id") ?? 1,
    description: cleanString(record.description),
    meta_description: nullableString(record.meta_description),
    // Keep blank images as empty strings rather than null, per schema/data contract.
    logo: cleanString(record.logo),
    featured_image: cleanString(record.featured_image),
    videos: parseVideos(record.videos),
    map: cleanString(record.map),
    status,
  };

  return {
    id: nullableInteger(record.id, "id"),
    doc,
    contact: sanitizeContact(record.contact),
    createdAt: parseDate(record.createdAt),
    updatedAt: parseDate(record.updatedAt),
  };
}

async function resolveDataFiles(explicitFiles) {
  if (explicitFiles.length) {
    return explicitFiles.map((file) => path.resolve(file));
  }

  const entries = await readdir(DEFAULT_DATA_DIR).catch(() => []);
  const files = entries
    .filter((name) => DATA_FILE_PATTERN.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => path.join(DEFAULT_DATA_DIR, name));

  if (!files.length) {
    throw new Error(
      `No university seed files found in ${DEFAULT_DATA_DIR}. Pass --file <path> to specify one.`,
    );
  }
  return files;
}

async function loadRecords(files) {
  const records = [];
  for (const file of files) {
    const payload = JSON.parse(await readFile(file, "utf8"));
    const items = Array.isArray(payload) ? payload : payload?.items;
    if (!Array.isArray(items)) {
      throw new Error(`${file} must contain an items array`);
    }
    for (const [index, record] of items.entries()) {
      records.push({
        source: `${path.basename(file)}[${index}]`,
        university: normalizeUniversity(record, `${path.basename(file)}[${index}]`),
      });
    }
    console.log(`Loaded ${items.length} records from ${path.basename(file)}`);
  }

  const seenSlugs = new Map();
  const seenIds = new Map();
  for (const { source, university } of records) {
    const { slug } = university.doc;
    const { id } = university;
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate slug "${slug}" in ${seenSlugs.get(slug)} and ${source}`);
    }
    seenSlugs.set(slug, source);
    if (id !== null) {
      if (seenIds.has(id)) {
        throw new Error(`Duplicate id ${id} in ${seenIds.get(id)} and ${source}`);
      }
      seenIds.set(id, source);
    }
  }

  return records;
}

function createIdAllocator(collectionName) {
  let cursor = 0;
  return {
    async init() {
      const [maxDoc, counter] = await Promise.all([
        mongoose.connection
          .collection(collectionName)
          .findOne({}, { sort: { id: -1 }, projection: { id: 1 } }),
        mongoose.connection
          .collection("_migration_counters")
          .findOne({ _id: collectionName }),
      ]);
      cursor = Math.max(
        Number(maxDoc?.id || 0),
        Number(counter?.sequence || 0),
      );
    },
    next() {
      cursor += 1;
      return cursor;
    },
    observe(id) {
      if (Number.isInteger(id)) cursor = Math.max(cursor, id);
    },
    async persist() {
      if (cursor > 0) {
        await mongoose.connection
          .collection("_migration_counters")
          .updateOne(
            { _id: collectionName },
            { $max: { sequence: cursor } },
            { upsert: true },
          );
      }
    },
  };
}

async function upsertUniversity(entry, universityIdAllocator) {
  const { id, doc, createdAt, updatedAt } = entry;
  const now = new Date();
  const insertId = id ?? universityIdAllocator.next();
  universityIdAllocator.observe(insertId);

  // `id` is only written on insert so an existing document's numeric primary key
  // is never rewritten (it may be referenced by other collections).
  const setOnInsert = { id: insertId, createdAt: createdAt ?? now };
  const result = await University._mongoose.findOneAndUpdate(
    { slug: doc.slug },
    {
      $set: { ...doc, updatedAt: updatedAt ?? now },
      $setOnInsert: setOnInsert,
    },
    { upsert: true, new: true, timestamps: false, includeResultMetadata: true },
  );

  return {
    university: result.value,
    inserted: Boolean(result.lastErrorObject?.upserted),
  };
}

async function syncContact(universityId, contact, contactIdAllocator) {
  if (!contact) {
    // Remove stale rows when the source has no contact information.
    await UniversityContact._mongoose.deleteMany({ university_id: universityId });
    return;
  }

  const contactFields = Object.fromEntries(
    CONTACT_FIELDS.map((field) => [field, contact[field] ?? null]),
  );

  const primary = await UniversityContact._mongoose.findOneAndUpdate(
    { university_id: universityId },
    {
      $set: contactFields,
      $setOnInsert: { id: contactIdAllocator.next() },
    },
    { upsert: true, new: true, timestamps: false },
  );

  // Collapse any pre-existing duplicate contact rows so the service's
  // newest-row-wins merge always resolves to this record.
  await UniversityContact._mongoose.deleteMany({
    university_id: universityId,
    _id: { $ne: primary._id },
  });
}

function parseArgs(argv) {
  const args = { dryRun: false, files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--file") {
      const next = argv[++i];
      if (!next) throw new Error("--file requires a path");
      args.files.push(next);
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: npm run seed:universities -- [--dry-run] [--file <path> ...]",
      );
      process.exit(0);
    } else if (!arg.startsWith("-")) {
      args.files.push(arg);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return args;
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const files = await resolveDataFiles(args.files);
  const records = await loadRecords(files);

  if (args.dryRun) {
    console.log(`Dry run: ${records.length} universities validated; no writes performed.`);
    for (const { university } of records) {
      console.log(
        `- ${university.doc.fullname} (${university.doc.slug}, contact=${Boolean(university.contact)})`,
      );
    }
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Configure it in .env before running the seed.",
    );
  }
  const protocol = new URL(uri).protocol;
  if (!["mongodb:", "mongodb+srv:"].includes(protocol)) {
    throw new Error("MONGODB_URI must use mongodb:// or mongodb+srv://");
  }

  await authenticate();
  try {
    await Promise.all([
      University._mongoose.createIndexes(),
      UniversityContact._mongoose.createIndexes(),
    ]);

    const universityIds = createIdAllocator(University._collectionName);
    const contactIds = createIdAllocator(UniversityContact._collectionName);
    await Promise.all([universityIds.init(), contactIds.init()]);

    let inserted = 0;
    let updated = 0;
    let contactsSynced = 0;

    for (const { university } of records) {
      const { university: saved, inserted: created } =
        await upsertUniversity(university, universityIds);
      if (created) inserted += 1;
      else updated += 1;

      await syncContact(saved.id, university.contact, contactIds);
      if (university.contact) contactsSynced += 1;

      console.log(
        `${created ? "INSERTED" : "UPDATED"}: ${saved.fullname} (id=${saved.id}, slug=${saved.slug})`,
      );
    }

    await Promise.all([universityIds.persist(), contactIds.persist()]);

    console.log(
      `Seed complete: ${inserted} inserted, ${updated} updated, ${contactsSynced} contacts synced (${records.length} total)`,
    );
    console.log(`Total universities in collection: ${await University.count()}`);
  } finally {
    await mongooseDatabase.close();
  }
}

run().catch((error) => {
  console.error(`University seed failed: ${error.message}`);
  console.error(error.stack);
  process.exitCode = 1;
});
