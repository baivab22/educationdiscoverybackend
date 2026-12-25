#!/usr/bin/env node
/**
 * Idempotent seeder for colleges from data/colleges.json.
 *
 * Upsert key: slug (findOneAndUpdate + upsert). Re-running never duplicates.
 * - Preserves full description and meta_description (no truncation).
 * - Handles null contact / qs_ranking / the_ranking safely.
 * - Keeps featured_img / college_logo / college_broucher as "" when empty.
 *
 * Usage:
 *   npm run seed:colleges
 *   node scripts/seedColleges.js
 *   node scripts/seedColleges.js --file ./data/colleges.json
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

import { authenticate, mongooseDatabase } from "../src/config/database.config.js";
import College from "../src/models/college/College.model.js";
import CollegeAddress from "../src/models/college/CollegeAddress.model.js";
import CollegeContact from "../src/models/college/CollegeContact.model.js";
import CollegeUniversity from "../src/models/college/CollegeUniversity.model.js";
import CollegeOfferingDegrees from "../src/models/college/CollegeOfferingDegrees.model.js";
import { University } from "../src/models/university/University.model.js";
import Degree from "../src/models/degree/Degree.model.js";
// Ensure associations are registered
import "../src/models/college/associations.js";
import { mongoose } from "../src/utils/mongoose-orm.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DATA_FILE = path.join(ROOT_DIR, "data", "colleges.json");

dotenv.config({ path: path.join(ROOT_DIR, ".env") });

function cleanString(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function nullableString(value) {
  const cleaned = cleanString(value);
  return cleaned === "" ? null : cleaned;
}

function nullableInt(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function parseArgs(argv) {
  const args = { file: DEFAULT_DATA_FILE };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--file" && argv[i + 1]) {
      args.file = path.resolve(argv[++i]);
    }
  }
  return args;
}

async function loadItems(filePath) {
  const raw = await readFile(filePath, "utf8");
  const payload = JSON.parse(raw);
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) {
    throw new Error(`${filePath} must contain an items array`);
  }
  return items;
}

async function ensureUniversity(u) {
  if (!u || !u.slug) return null;
  const slug = cleanString(u.slug);
  const existing = await University.findOne({ where: { slug } });
  const doc = {
    fullname: cleanString(u.fullname) || slug,
    slug,
    qs_ranking: nullableInt(u.qs_ranking),
    the_ranking: nullableInt(u.the_ranking),
    // keep existing values when present; provide safe defaults for required fields
    country: existing?.country ?? "",
    state: existing?.state ?? "",
    city: existing?.city ?? "",
    street: existing?.street ?? "",
    postal_code: existing?.postal_code ?? "",
    description: existing?.description ?? "",
    map: existing?.map ?? "",
    logo: existing?.logo ?? "",
    featured_image: existing?.featured_image ?? "",
    videos: existing?.videos ?? [],
    author_id: existing?.author_id ?? 1,
    status: existing?.status ?? "published",
  };

  if (existing) {
    await University.update(doc, { where: { id: existing.id } });
    return existing.id;
  }

  // Allocate id manually-safe by using max+1 pattern via create; mongoose-orm auto-increments.
  const created = await University.create({
    ...doc,
    id: nullableInt(u.id) ?? undefined,
  });
  return created.id ?? created.get?.("id");
}

async function ensureDegree(d) {
  if (!d || !d.slug) return null;
  const slug = cleanString(d.slug);
  const existing = await Degree.findOne({ where: { slug } });
  const doc = {
    title: cleanString(d.title) || slug,
    slug,
    short_name: cleanString(d.short_name) || null,
    status: existing?.status ?? "published",
    description: existing?.description ?? null,
    content: existing?.content ?? null,
    featured_image: existing?.featured_image ?? null,
    disciplines: existing?.disciplines ?? [],
    meta_description: existing?.meta_description ?? null,
  };

  if (existing) {
    await Degree.update(doc, { where: { id: existing.id } });
    return existing.id;
  }

  const created = await Degree.create({
    ...doc,
    id: nullableInt(d.id) ?? undefined,
  });
  return created.id ?? created.get?.("id");
}

function buildCollegeDoc(record, existing) {
  const slug = cleanString(record.slug);
  if (!slug) throw new Error(`College record missing slug: ${record.name || "(no name)"}`);
  const name = cleanString(record.name);
  if (!name) throw new Error(`College record missing name for slug ${slug}`);

  const instituteType = cleanString(record.institute_type) || "Private";
  const levelRaw = record.institute_level;
  const institute_level = Array.isArray(levelRaw)
    ? levelRaw
    : levelRaw
      ? [String(levelRaw)]
      : ["College"];

  return {
    name,
    slug,
    institute_type: ["Public", "Private", "Community", "Technical"].includes(instituteType)
      ? instituteType
      : "Private",
    institute_level,
    website_url: cleanString(record.website_url) || null,
    featured_img: cleanString(record.featured_img), // keep "" when empty
    college_logo: cleanString(record.college_logo),
    college_broucher: cleanString(record.college_broucher),
    google_map_url: record.google_map_url ?? null,
    map_type: cleanString(record.map_type) || null,
    description: record.description ?? "", // preserve full text, no truncation
    metaDescription: record.meta_description ?? record.metaDescription ?? null, // preserve full
    content: existing?.content ?? "", // model requires content; preserve if exists
    faqs: existing?.faqs ?? [],
    order_no_for_website: nullableInt(record.order_no_for_website),
    status: cleanString(record.status) || "published",
    is_referable: record.is_referable === true,
    is_verified: record.is_verified === true,
    author_id: existing?.author_id ?? nullableInt(record.author_id) ?? 1,
  };
}

async function upsertCollege(record) {
  const slug = cleanString(record.slug);
  const existing = await College.findOne({ where: { slug } });
  const doc = buildCollegeDoc(record, existing);

  if (existing) {
    await College.update(doc, { where: { id: existing.id } });
    const updated = await College.findOne({ where: { slug } });
    return { college: updated, created: false };
  }

  const toCreate = { ...doc };
  const id = nullableInt(record.id);
  if (id !== null) toCreate.id = id;
  const createdDoc = await College.create(toCreate);
  return { college: createdDoc, created: true };
}

async function syncAddress(collegeId, address) {
  if (!address || typeof address !== "object") {
    // don't wipe existing address if absent; but ensure no crash
    return;
  }
  const payload = {
    college_id: collegeId,
    country: cleanString(address.country) || "Nepal",
    district: cleanString(address.district) || null,
    city: cleanString(address.city) || null,
    street: cleanString(address.street) || null,
    postal_code: cleanString(address.postal_code) || null,
  };
  const existing = await CollegeAddress.findOne({ where: { college_id: collegeId } });
  if (existing) {
    await CollegeAddress.update(payload, { where: { college_id: collegeId } });
  } else {
    await CollegeAddress.create(payload);
  }
}

async function syncContact(collegeId, contact) {
  // contact is {email, phoneNo} or null
  await CollegeContact.destroy({ where: { college_id: collegeId } });
  if (!contact || typeof contact !== "object") return;
  const phoneNo = cleanString(contact.phoneNo || contact.contact_number);
  const email = cleanString(contact.email);
  if (!phoneNo && !email) return;
  await CollegeContact.create({
    college_id: collegeId,
    contact_number: phoneNo || null,
    email: email || null,
  });
}

async function syncUniversities(collegeId, universities) {
  await CollegeUniversity.destroy({ where: { college_id: collegeId } });
  const ids = [];
  for (const u of asArray(universities)) {
    const uid = await ensureUniversity(u);
    if (uid && !ids.includes(uid)) ids.push(uid);
  }
  for (const university_id of ids) {
    await CollegeUniversity.create({ college_id: collegeId, university_id });
  }
}

async function syncDegrees(collegeId, degrees) {
  await CollegeOfferingDegrees.destroy({ where: { college_id: collegeId } });
  const ids = [];
  for (const d of asArray(degrees)) {
    const did = await ensureDegree(d);
    if (did && !ids.includes(did)) ids.push(did);
  }
  for (const degree_id of ids) {
    await CollegeOfferingDegrees.create({ college_id: collegeId, degree_id });
  }
}

async function bumpCounters() {
  // keep _migration_counters in sync for models we may have inserted with explicit ids
  const pairs = [
    [College._collectionName, College],
    [University._collectionName, University],
    [Degree._collectionName, Degree],
    [CollegeAddress._collectionName, CollegeAddress],
    [CollegeContact._collectionName, CollegeContact],
    [CollegeUniversity._collectionName, CollegeUniversity],
    [CollegeOfferingDegrees._collectionName, CollegeOfferingDegrees],
  ];
  for (const [name, Model] of pairs) {
    try {
      const maxDoc = await mongoose.connection
        .collection(name)
        .findOne({}, { sort: { id: -1 }, projection: { id: 1 } });
      const maxId = Number(maxDoc?.id || 0);
      if (maxId > 0) {
        await mongoose.connection
          .collection("_migration_counters")
          .updateOne({ _id: name }, { $max: { sequence: maxId } }, { upsert: true });
      }
    } catch (_) {
      // collection may not exist yet; ignore
    }
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const items = await loadItems(args.file);
  console.log(`Loaded ${items.length} colleges from ${path.relative(ROOT_DIR, args.file)}`);

  await authenticate();
  // Ensure indexes (slug unique) are in place
  try { await College._mongoose.createIndexes(); } catch (e) { /* ignore */ }

  let inserted = 0;
  let updated = 0;
  const errors = [];

  for (const record of items) {
    const slug = cleanString(record?.slug) || "(missing-slug)";
    try {
      const { college, created } = await upsertCollege(record);
      const collegeId = college.id ?? college.get?.("id");
      if (!collegeId) throw new Error(`Could not resolve college id for ${slug}`);

      await syncAddress(collegeId, record.collegeAddress);
      await syncContact(collegeId, record.contact);
      await syncUniversities(collegeId, record.universities);
      await syncDegrees(collegeId, record.degrees);

      if (created) inserted++;
      else updated++;
      console.log(`${created ? "INSERTED" : "UPDATED"}: ${slug} (id=${collegeId})`);
    } catch (err) {
      errors.push({ slug, message: err.message });
      console.error(`FAILED: ${slug} -> ${err.message}`);
    }
  }

  await bumpCounters();

  console.log("------");
  console.log(`Seed complete. Inserted: ${inserted}, Updated: ${updated}, Failed: ${errors.length}, Total: ${items.length}`);
  if (errors.length) {
    console.log("Failures:");
    for (const e of errors) console.log(` - ${e.slug}: ${e.message}`);
  }

  await mongooseDatabase.close();
  if (errors.length) process.exit(1);
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  try { await mongooseDatabase.close(); } catch (_) {}
  process.exit(1);
});
