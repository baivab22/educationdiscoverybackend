import slugify from "slug";

// Shared vocabulary for the public material browser. Keeping this on the
// backend means the tree, breadcrumbs, sitemap and API responses all agree on
// the same slugs/labels.
export const RESOURCE_TYPES = Object.freeze([
  { key: "NOTES", slug: "notes", label: "Notes" },
  { key: "SYLLABUS", slug: "syllabus", label: "Syllabus" },
  { key: "QUESTION_PAPER", slug: "question-papers", label: "Question papers" },
  { key: "SOLUTION", slug: "solutions", label: "Solutions" },
  { key: "TEXTBOOK", slug: "textbooks", label: "Textbooks" },
  { key: "OTHER", slug: "other", label: "Other resources" },
]);

const byKey = Object.fromEntries(RESOURCE_TYPES.map((item) => [item.key, item]));
const bySlug = Object.fromEntries(RESOURCE_TYPES.map((item) => [item.slug, item]));

export const slugifyValue = (value, fallback = "") => {
  const result = slugify(String(value ?? ""), {
    lower: true,
    strict: true,
    trim: true,
    locale: "en",
  });
  if (result) return result;
  return slugify(String(fallback ?? ""), {
    lower: true,
    strict: true,
    trim: true,
    locale: "en",
  });
};

export const categorySlug = (category) => {
  const explicit = slugifyValue(category?.slug);
  if (explicit) return explicit;
  const fallback = slugifyValue(category?.title, `category-${category?.id}`);
  return fallback || `category-${category?.id}`;
};

export const materialSlug = (material) => {
  const explicit = slugifyValue(material?.slug);
  if (explicit) return explicit;
  const fallback = slugifyValue(material?.title, `material-${material?.id}`);
  return fallback || `material-${material?.id}`;
};

export const resourceMeta = (value) => {
  const raw = String(value ?? "").trim().toLowerCase();
  return byKey[raw] || bySlug[raw] || byKey.NOTES;
};

// Normalizes stored values but also understands legacy rows that never had a
// resource type. Titles such as "Subject syllabus" are grouped automatically
// until an editor assigns an explicit type.
export const normalizeResourceType = (value, material = {}) => {
  const raw = String(value ?? "").trim().toLowerCase();
  if (byKey[raw] || bySlug[raw]) return resourceMeta(raw).key;

  const text = `${material.title || ""} ${material.description || ""}`.toLowerCase();
  if (/\bsyllab/i.test(text)) return "SYLLABUS";
  if (/question\s*paper|\bq\.?p\.?\b/i.test(text)) return "QUESTION_PAPER";
  if (/\bsolution|\banswer/i.test(text)) return "SOLUTION";
  if (/textbook|\bbook\b/i.test(text)) return "TEXTBOOK";
  return "NOTES";
};

export const formatPeriodLabel = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "General";
  const semester = raw.match(/sem(?:ester)?\.?\s*[-:]?\s*(\d+)/i);
  if (semester) return `Semester ${semester[1]}`;
  const year = raw.match(/year\s*[-:]?\s*(\d+)/i);
  if (year) return `Year ${year[1]}`;
  return raw;
};

export const normalizePeriod = (value) => formatPeriodLabel(value);

export const periodSlug = (value) =>
  slugifyValue(normalizePeriod(value), "general") || "general";

// The period can come from the material itself (preferred for editors) or from
// a category named like "Semester 3" / "Year 2" further up the tree.
export const resolveMaterialPeriod = (material = {}, ancestorTitles = []) => {
  if (material.period) return normalizePeriod(material.period);
  const ancestor = ancestorTitles.find((title) =>
    /semester|\byear\b|trimester/i.test(String(title || "")),
  );
  return normalizePeriod(ancestor);
};
