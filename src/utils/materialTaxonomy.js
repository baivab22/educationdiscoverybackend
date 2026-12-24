import slugify from "slug";

// Shared vocabulary for the public material browser. The categories students
// actually browse; older resources are mapped onto these keys by
// normalizeResourceType below so nothing disappears.
export const RESOURCE_TYPES = Object.freeze([
  { key: "CHAPTERS", slug: "chapters", label: "Chapters" },
  { key: "SYLLABUS", slug: "syllabus", label: "Syllabus" },
  { key: "QUESTION_BANKS", slug: "question-banks", label: "Question Banks" },
  { key: "QUESTIONS", slug: "questions", label: "Questions" },
  { key: "TEXT_BOOK", slug: "text-book", label: "Text Book" },
  { key: "PRACTICAL", slug: "practical", label: "Practical" },
  { key: "VIVA", slug: "viva", label: "Viva" },
]);

// Legacy values from the previous taxonomy. They are stored as-is on old rows
// but always surface under one of the new categories above.
const LEGACY_TYPES = Object.freeze({
  NOTES: "CHAPTERS",
  QUESTION_PAPER: "QUESTION_BANKS",
  SOLUTION: "QUESTIONS",
  TEXTBOOK: "TEXT_BOOK",
  OTHER: "CHAPTERS",
});

const LEGACY_SLUGS = Object.freeze({
  notes: "CHAPTERS",
  "question-papers": "QUESTION_BANKS",
  solutions: "QUESTIONS",
  textbooks: "TEXT_BOOK",
  other: "CHAPTERS",
});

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
  return byKey[raw] || bySlug[raw] || byKey.CHAPTERS;
};

// Normalizes stored values but also understands legacy rows that never had a
// resource type. Titles such as "Subject syllabus" are grouped automatically
// until an editor assigns an explicit type.
export const normalizeResourceType = (value, material = {}) => {
  const raw = String(value ?? "").trim().toLowerCase();
  if (byKey[raw] || bySlug[raw]) return resourceMeta(raw).key;
  const legacy =
    LEGACY_TYPES[String(value ?? "").trim().toUpperCase()] || LEGACY_SLUGS[raw];
  if (legacy) return legacy;

  const text = `${material.title || ""} ${material.description || ""}`.toLowerCase();
  if (/\bsyllab/i.test(text)) return "SYLLABUS";
  if (/question\s*bank/i.test(text)) return "QUESTION_BANKS";
  if (/question\s*paper|\bq\.?p\.?\b|\bquestions?\b/i.test(text))
    return "QUESTIONS";
  if (/\bsolution|\banswer/i.test(text)) return "QUESTIONS";
  if (/text\s*book|\bbook\b/i.test(text)) return "TEXT_BOOK";
  if (/\bpractical|lab\s*work/i.test(text)) return "PRACTICAL";
  if (/\bviva\b|oral\s*exam/i.test(text)) return "VIVA";
  if (/\bchapter/i.test(text)) return "CHAPTERS";
  return "CHAPTERS";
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
