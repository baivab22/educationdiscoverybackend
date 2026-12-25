import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { authenticate, mongooseDatabase } from "../config/database.config.js";
import College from "../models/college/College.model.js";
import CollegeAddress from "../models/college/CollegeAddress.model.js";
import CollegeGallery from "../models/college/CollegeGallery.model.js";
import { mongoose } from "../utils/mongoose-orm.js";
import { getUniqueSlug } from "../utils/SlugHelper.js";
import { safeParseJSON } from "../utils/JsonHelper.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const DATA_FILE_PATTERN = /^schools-page(\d+)\.json$/;

function parseJSONField(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function normalizeSchool(record) {
  if (!record.name || !record.slug) {
    throw new Error(`School record missing name or slug: ${JSON.stringify({ id: record.id, name: record.name })}`);
  }

  const instituteLevel = parseJSONField(record.institute_level, ["School"]);
  const faqs = parseJSONField(record.faqs, []);

  return {
    name: record.name,
    slug: record.slug,
    institute_type: record.institute_type || "Private",
    institute_level: Array.isArray(instituteLevel) ? instituteLevel : ["School"],
    website_url: record.website_url || "",
    featured_img: record.featured_img || "",
    college_logo: record.college_logo || "",
    college_broucher: record.college_broucher || "",
    author_id: record.author_id ?? 1,
    google_map_url: record.google_map_url || "",
    map_type: record.map_type || "",
    description: record.description || "",
    content: record.content || "",
    faqs: Array.isArray(faqs) ? faqs : [],
    order_no_for_website: record.order_no_for_website ?? null,
    status: record.status || "draft",
    is_referable: Boolean(record.is_referable),
    is_verified: Boolean(record.is_verified),
    metaDescription: record.metaDescription || record.meta_description || "",
    fee_structure: record.fee_structure ?? null,
    placement: record.placement ?? null,
    scholarship: record.scholarship ?? null,
    address: record.address || null,
    collegeGallery: Array.isArray(record.collegeGallery) ? record.collegeGallery : [],
  };
}

async function loadSeedSchools() {
  const files = (await readdir(DATA_DIR))
    .map((name) => ({ name, match: DATA_FILE_PATTERN.exec(name) }))
    .filter((entry) => entry.match)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));

  if (!files.length) {
    throw new Error(`No school seed files found in ${DATA_DIR}`);
  }

  const schools = [];
  const seenSlugs = new Map();
  for (const { name } of files) {
    const payload = JSON.parse(await readFile(path.join(DATA_DIR, name), "utf8"));
    const items = Array.isArray(payload) ? payload : payload.items;
    if (!Array.isArray(items)) {
      throw new Error(`${name} must contain an items array`);
    }
    for (const record of items) {
      const school = normalizeSchool(record);
      if (seenSlugs.has(school.slug)) {
        throw new Error(
          `Duplicate school slug ${school.slug} in ${seenSlugs.get(school.slug)} and ${name}`,
        );
      }
      seenSlugs.set(school.slug, name);
      schools.push(school);
    }
    console.log(`Loaded ${items.length} records from ${name}`);
  }
  return schools;
}

async function upsertSchool(record) {
  const { address, collegeGallery, ...collegeData } = record;

  // Find existing by slug (preferred) or by name
  let existing = await College.findOne({ where: { slug: collegeData.slug } });
  if (!existing) {
    existing = await College.findOne({ where: { name: collegeData.name } });
  }

  let college;
  let created = false;

  if (existing) {
    const updateData = { ...collegeData };
    // Don't overwrite slug with a conflicting one; keep stable slug
    updateData.slug = existing.slug || collegeData.slug;
    await College.update(updateData, { where: { id: existing.id } });
    college = await College.findByPk(existing.id);
  } else {
    // Ensure unique slug
    const finalSlug = await getUniqueSlug(College, collegeData.name, null, collegeData.slug);
    college = await College.create({ ...collegeData, slug: finalSlug });
    created = true;
  }

  const collegeId = college.id;

  // Upsert address
  if (address && typeof address === "object") {
    const existingAddress = await CollegeAddress.findOne({ where: { college_id: collegeId } });
    const addressPayload = {
      college_id: collegeId,
      country: address.country || "",
      district: address.district || "",
      city: address.city || "",
      street: address.street || "",
      postal_code: address.postal_code || "",
    };
    if (existingAddress) {
      await CollegeAddress.update(addressPayload, { where: { college_id: collegeId } });
    } else {
      await CollegeAddress.create(addressPayload);
    }
  }

  // Sync gallery (replace with provided items when provided)
  if (Array.isArray(collegeGallery)) {
    await CollegeGallery.destroy({ where: { college_id: collegeId } });
    const galleryRows = collegeGallery
      .filter((g) => g && g.file_url && g.file_type)
      .map((g) => ({
        college_id: collegeId,
        file_type: g.file_type,
        file_url: g.file_url,
      }));
    if (galleryRows.length > 0) {
      await CollegeGallery.bulkCreate(galleryRows);
    }
  }

  return { created, id: collegeId, slug: college.slug, name: college.name };
}

async function run() {
  const apply = process.argv.includes("--apply");
  const schools = await loadSeedSchools();
  console.log(`${apply ? "Applying" : "Dry run"} seed: ${schools.length} schools`);

  if (!apply) {
    for (const s of schools) {
      console.log(`- [${s.status}] ${s.name} (${s.slug})`);
    }
    console.log("No database connection or writes performed. Pass --apply to seed.");
    return;
  }

  await authenticate();
  try {
    let inserted = 0;
    let updated = 0;
    for (const school of schools) {
      const result = await upsertSchool(school);
      if (result.created) inserted += 1;
      else updated += 1;
      console.log(`${result.created ? "INSERTED" : "UPDATED"}: ${result.name} (id=${result.id}, slug=${result.slug})`);
    }

    console.log(`Seed complete: ${inserted} inserted, ${updated} updated`);
    console.log(`Total schools in collection: ${await College.count({ where: { institute_level: "School" } })}`);
  } finally {
    await mongooseDatabase.close();
  }
}

run().catch((error) => {
  console.error(`School seed failed: ${error.message}`);
  console.error(error.stack);
  process.exitCode = 1;
});
