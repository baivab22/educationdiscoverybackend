import { Op } from "../../utils/mongoose-orm.js";

import { mongooseDatabase } from "../../config/database.config.js";
import Category from "../../models/category/Category.model.js";
import Material from "../../models/materials/Material.model.js";
import MaterialCategoryOrder from "../../models/materials/MaterialCategoryOrder.model.js";

import MaterialHeart from "../../models/materials/MaterialHeart.model.js";
import StudentMembership from "../../models/student-membership/StudentMembership.model.js";
import {
  RESOURCE_TYPES,
  categorySlug,
  materialSlug,
  normalizePeriod,
  normalizeResourceType,
  periodSlug,
  resourceMeta,
  resolveMaterialPeriod,
  slugifyValue,
} from "../../utils/materialTaxonomy.js";

// Accepts the JSON booleans sent by the dashboard as well as form-style values
// ("true"/"false"/"on"/1/0) so a checkbox can never accidentally mark a
// material as premium just because the string "false" is truthy.
const toBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return ["true", "1", "yes", "on"].includes(String(value).trim().toLowerCase());
};

// Free/Premium is a property of the material itself, not of its chapter/file or
// of the category it belongs to. Every materials query applies the same filter
// to the `materials.is_premium` column so all endpoints behave identically.
const applyMaterialPremiumFilter = (where, value) => {
  if (value === undefined || value === null || value === "") return where;
  where.is_premium = toBoolean(value, false);
  return where;
};

class MaterialService {
  // Resolves what the caller may download. Staff (admins/editors) always keep
  // full access so they can manage the library; students unlock premium files
  // only while they hold an APPROVED (verified) membership.
  async _resolveAccess({ userId = null, isStaff = false } = {}) {
    if (isStaff) {
      return { userId, hasPremiumAccess: true };
    }

    if (!userId) {
      return { userId: null, hasPremiumAccess: false };
    }

    // An approved membership only unlocks files while it is actually active.
    // Guard the dates as well so an old APPROVED record that was never flipped
    // to EXPIRED cannot keep granting premium access forever.
    const now = new Date();
    const membership = await StudentMembership.findOne({
      where: {
        student_id: userId,
        status: "APPROVED",
        [Op.and]: [
          {
            [Op.or]: [
              { start_date: null },
              { start_date: { [Op.lte]: now } },
            ],
          },
          {
            [Op.or]: [
              { end_date: null },
              { end_date: { [Op.gte]: now } },
            ],
          },
        ],
      },
      attributes: ["id"],
      order: [["createdAt", "DESC"]],
    });

    return { userId, hasPremiumAccess: Boolean(membership) };
  }

  _formatMaterial(material, access = {}) {
    const plain = material instanceof Material ? material.get({ plain: true }) : material;

    // Calculate heart count and user status if relations are included
    const hearts_count = plain.hearts ? plain.hearts.length : (plain.hearts_count || 0);
    const is_hearted = access.userId ? (plain.hearts ? plain.hearts.some(h => h.user_id === access.userId) : !!plain.is_hearted) : false;

    const is_premium = Boolean(plain.is_premium);
    // Premium files are only handed to approved members (or staff). Everyone else
    // gets the metadata but no file URL, plus a lock flag so the UI can prompt
    // them to become a member.
    const canAccessFile = !is_premium || Boolean(access.hasPremiumAccess);

    const resourceType = normalizeResourceType(plain.resource_type, plain);
    const resource = resourceMeta(resourceType);
    const period = normalizePeriod(plain.period);

    return {
      title: plain.title,
      id: plain.id,
      slug: materialSlug(plain),
      position: plain.position || 0,
      parent_id: plain.category_id,
      file_url: canAccessFile ? plain.file_url : null,
      createdAt: plain.createdAt,
      updatedAt: plain.updatedAt,
      description: plain.description,
      hearts_count,
      is_hearted,
      is_premium,
      is_locked: is_premium && !canAccessFile,
      // Fields that drive the level → course → period → resource navigation.
      period,
      period_slug: periodSlug(period),
      resource_type: resourceType,
      resource_slug: resource.slug,
      resource_label: resource.label,
    };
  }

  // ---- Hierarchical browser -------------------------------------------------
  // The public browser walks level → course → semester/year → resource type.
  // Categories provide the first three steps; a material's `period` and
  // `resource_type` provide the last two, with sensible fallbacks for rows
  // created before those fields existed.

  _emptyCounts() {
    return { materials: 0, free: 0, premium: 0 };
  }

  _countMaterials(materials = []) {
    return materials.reduce(
      (counts, material) => {
        counts.materials += 1;
        counts[material.is_premium ? "premium" : "free"] += 1;
        return counts;
      },
      this._emptyCounts(),
    );
  }

  _groupMaterials(materials = []) {
    const grouped = new Map();
    materials.forEach((material) => {
      const key = material.resource_type || normalizeResourceType(null, material);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(material);
    });

    return RESOURCE_TYPES.filter((type) => grouped.has(type.key)).map((type) => {
      const items = grouped.get(type.key);
      return {
        type: "resource",
        key: type.key,
        slug: type.slug,
        label: type.label,
        count: items.length,
        counts: this._countMaterials(items),
        materials: items,
      };
    });
  }

  _mergeGroups(target = [], incoming = []) {
    incoming.forEach((group) => {
      const existing = target.find((item) => item.key === group.key);
      if (!existing) {
        target.push({ ...group, materials: [...group.materials] });
        return;
      }
      existing.materials.push(...group.materials);
      existing.count = existing.materials.length;
      existing.counts = this._countMaterials(existing.materials);
    });
    return target;
  }

  _rollupCounts(node) {
    const counts = this._emptyCounts();
    let latest = node.updatedAt ? new Date(node.updatedAt) : null;

    const addCounts = (value) => {
      counts.materials += value.materials || 0;
      counts.free += value.free || 0;
      counts.premium += value.premium || 0;
    };

    (node.groups || []).forEach((group) => {
      addCounts(group.counts);
      group.materials.forEach((material) => {
        const updated = material.updatedAt ? new Date(material.updatedAt) : null;
        if (updated && (!latest || updated > latest)) latest = updated;
      });
    });

    (node.children || []).forEach((child) => {
      addCounts(this._rollupCounts(child));
      if (child.latestUpdate) {
        const updated = new Date(child.latestUpdate);
        if (!latest || updated > latest) latest = updated;
      }
    });

    node.counts = counts;
    node.latestUpdate = latest && !Number.isNaN(latest.getTime())
      ? latest.toISOString()
      : null;
    return counts;
  }

  _ensureChild(node, title, type) {
    const label = String(title || "General");
    const slug = slugifyValue(label, `${type}-${(node.children || []).length + 1}`) || "general";
    let child = (node.children || []).find((item) => item.slug === slug);
    if (child) return child;

    child = {
      id: `synthetic-${node.id}-${type}-${slug}`,
      title: label,
      slug,
      description: "",
      type,
      depth: node.depth + 1,
      synthetic: true,
      children: [],
      groups: [],
      counts: this._emptyCounts(),
      updatedAt: null,
      latestUpdate: null,
    };
    node.children.push(child);
    return child;
  }

  _attachMaterials(node, materials, depth) {
    if (!materials.length) return;

    if (depth >= 2) {
      this._mergeGroups(node.groups, this._groupMaterials(materials));
      return;
    }

    // Materials attached directly to a level/course still need a complete
    // path. Group them under synthetic course/period nodes so no resource is
    // ever stranded without a level → course → period URL.
    const buckets = new Map();
    materials.forEach((material) => {
      const label = depth === 0
        ? String(material.course || "General")
        : resolveMaterialPeriod(material);
      if (!buckets.has(label)) buckets.set(label, []);
      buckets.get(label).push(material);
    });

    buckets.forEach((items, label) => {
      let target = node;
      if (depth === 0) target = this._ensureChild(node, label, "course");
      const period = this._ensureChild(target, resolveMaterialPeriod(items[0]), "period");
      this._mergeGroups(period.groups, this._groupMaterials(items));
    });
  }

  async _loadBrowseSources(query = {}) {
    const access = await this._resolveAccess({
      userId: query.userId,
      isStaff: query.isStaff,
    });
    const materialWhere = {};
    applyMaterialPremiumFilter(materialWhere, query.is_premium);
    const searchQuery = query.q || query.search;
    if (searchQuery) materialWhere.title = { [Op.like]: `%${searchQuery}%` };

    const materials = await Material.findAll({
      where: materialWhere,
      include: [
        {
          model: MaterialHeart,
          as: "hearts",
          attributes: ["id", "user_id"],
          required: false,
        },
      ],
      order: [["position", "ASC"], ["createdAt", "DESC"]],
    });

    const categories = await Category.findAll({ where: { type: "MATERIAL" } });
    return { access, materials, categories };
  }

  async getBrowseTree(query = {}) {
    const { access, materials, categories } = await this._loadBrowseSources(query);

    const materialsByCategory = new Map();
    materials.forEach((material) => {
      const formatted = this._formatMaterial(material, access);
      const key = String(material.category_id ?? "unlisted");
      if (!materialsByCategory.has(key)) materialsByCategory.set(key, []);
      materialsByCategory.get(key).push(formatted);
    });

    const categoryById = new Map(categories.map((cat) => [String(cat.id), cat]));
    const childrenByParent = new Map();
    categories.forEach((cat) => {
      const parentKey =
        cat.parent_id != null && categoryById.has(String(cat.parent_id))
          ? String(cat.parent_id)
          : "root";
      if (!childrenByParent.has(parentKey)) childrenByParent.set(parentKey, []);
      childrenByParent.get(parentKey).push(cat);
    });

    const sortNodes = (nodes) =>
      nodes.sort(
        (a, b) =>
          (Number(a.order_no || a.position || 0) - Number(b.order_no || b.position || 0)) ||
          String(a.title).localeCompare(String(b.title)),
      );

    const build = (category, depth) => {
      const node = {
        id: category.id,
        title: category.title,
        slug: categorySlug(category),
        description: category.description || "",
        type: depth === 0 ? "level" : depth === 1 ? "course" : "period",
        depth,
        synthetic: false,
        children: [],
        groups: [],
        counts: this._emptyCounts(),
        updatedAt: category.updatedAt || null,
        latestUpdate: null,
      };

      node.children = sortNodes(childrenByParent.get(String(category.id)) || []).map(
        (child) => build(child, depth + 1),
      );
      this._attachMaterials(node, materialsByCategory.get(String(category.id)) || [], depth);
      node.counts = this._rollupCounts(node);
      return node;
    };

    const tree = sortNodes(childrenByParent.get("root") || []).map((cat) => build(cat, 0));

    // Materials with no category still get a browsable "Unlisted" level.
    const unlisted = materialsByCategory.get("unlisted") || [];
    if (unlisted.length) {
      const level = {
        id: "unlisted",
        title: "Unlisted materials",
        slug: "unlisted",
        description: "Resources that have not been assigned to a course yet.",
        type: "level",
        depth: 0,
        synthetic: true,
        children: [],
        groups: [],
        counts: this._emptyCounts(),
        updatedAt: null,
        latestUpdate: null,
      };
      this._attachMaterials(level, unlisted, 0);
      level.counts = this._rollupCounts(level);
      tree.push(level);
    }

    // Slugs must be unique among siblings so a URL always resolves to one node.
    const dedupeSlugs = (nodes) => {
      const used = new Set();
      nodes.forEach((node) => {
        if (used.has(node.slug)) node.slug = `${node.slug}-${String(node.id)}`;
        used.add(node.slug);
        dedupeSlugs(node.children || []);
      });
    };
    dedupeSlugs(tree);

    return tree;
  }

  async resolveBrowseNode(segments, query = {}) {
    const tree = await this.getBrowseTree(query);
    const parts = (Array.isArray(segments) ? segments : String(segments || "").split("/"))
      .map((part) => {
        try {
          return decodeURIComponent(String(part)).trim();
        } catch {
          return String(part).trim();
        }
      })
      .filter(Boolean);

    const root = {
      type: "root",
      path: "",
      breadcrumb: [{ title: "Study materials", slug: "", type: "root" }],
    };
    if (!parts.length) {
      return { ...root, kind: "root", children: tree, groups: [], materials: [], node: null, counts: this._emptyCounts() };
    }

    let candidates = tree;
    let current = null;
    const matched = [];
    const breadcrumb = [root.breadcrumb[0]];

    for (const part of parts) {
      const next = candidates.find((item) => item.slug === part);
      if (next) {
        matched.push(next);
        current = next;
        candidates = next.children || [];
        breadcrumb.push({
          title: next.title,
          slug: matched.map((item) => item.slug).join("/"),
          type: next.type,
        });
        continue;
      }

      // The last segment can be a resource type under a period node.
      if (current?.type === "period") {
        const group = (current.groups || []).find((item) => item.slug === part);
        if (group) {
          const path = [...matched.map((item) => item.slug), group.slug].join("/");
          return {
            kind: "resource",
            path,
            breadcrumb: [
              ...breadcrumb,
              { title: group.label, slug: path, type: "resource" },
            ],
            node: { ...current, groups: [group] },
            category: current,
            group,
            children: [],
            groups: [group],
            materials: group.materials,
            counts: group.counts,
          };
        }
      }

      return null;
    }

    if (!current) return null;

    return {
      kind: current.type,
      path: matched.map((item) => item.slug).join("/"),
      breadcrumb,
      node: current,
      category: current,
      children: current.children || [],
      groups: current.groups || [],
      materials: (current.groups || []).flatMap((group) => group.materials),
      counts: current.counts,
    };
  }

  async getBrowseSitemap() {
    const tree = await this.getBrowseTree({});
    const paths = [];

    const visit = (node, parents) => {
      const segments = [...parents, node.slug];
      paths.push({
        path: `/materials/${segments.join("/")}`,
        type: node.type,
        lastModified: node.latestUpdate || node.updatedAt || null,
      });

      (node.children || []).forEach((child) => visit(child, segments));

      if (node.type === "period") {
        (node.groups || []).forEach((group) => {
          paths.push({
            path: `/materials/${[...segments, group.slug].join("/")}`,
            type: "resource",
            lastModified: null,
          });
        });
      }
    };

    tree.forEach((node) => visit(node, []));
    return paths;
  }

  async listMaterialsNested(query = {}) {
    const searchQuery = query.q || query.search || "";
    const access = await this._resolveAccess({ userId: query.userId, isStaff: query.isStaff });
    const materialWhere = searchQuery ? { title: { [Op.like]: `%${searchQuery}%` } } : {};
    applyMaterialPremiumFilter(materialWhere, query.is_premium);

    const materials = await Material.findAll({
      where: materialWhere,
      include: [
        { 
          model: MaterialHeart, 
          as: "hearts", 
          attributes: ["id", "user_id"], 
          required: false 
        }
      ],
      order: [["position", "ASC"], ["createdAt", "DESC"]],
    });

    const categories = await Category.findAll({
      where: { type: "MATERIAL" },
    });

    const categoryMap = {};
    categories.forEach((cat) => {
      categoryMap[cat.id] = {
        title: cat.title,
        id: cat.id,
        position: cat.order_no || 0, // Fallback to order_no if MaterialCategoryOrder is not used
        parent_id: cat.parent_id,
        subcategories: [],
        materials: [],
        materials_count: 0,
        hearts_count: 0,
      };
    });

    materials.forEach((material) => {
      const catId = material.category_id;
      if (catId && categoryMap[catId]) {
        const formatted = this._formatMaterial(material, access);
        categoryMap[catId].materials.push(formatted);
        categoryMap[catId].materials_count += 1;
        categoryMap[catId].hearts_count += formatted.hearts_count || 0;
      }
    });

    let tree = [];
    Object.values(categoryMap).forEach((node) => {
      if (!node.parent_id) {
        tree.push(node);
      } else {
        const parent = categoryMap[node.parent_id];
        if (parent && parent.id !== node.id) { // Prevent self-circularity
          parent.subcategories.push(node);
        } else {
          tree.push(node);
        }
      }
    });

    // Free/Premium is a filtered view. Drop classes (and their subjects) that
    // have no materials for the selected tab, so e.g. a class with 0 premium
    // materials is never listed under the Premium filter.
    const isFilteredView =
      query.is_premium !== undefined &&
      query.is_premium !== null &&
      query.is_premium !== "";

    if (isFilteredView) {
      const subtreeHasMaterials = (node) =>
        (node.materials?.length || 0) > 0 ||
        (node.subcategories || []).some(subtreeHasMaterials);

      const pruneEmptyNodes = (nodes) =>
        nodes
          .map((node) => {
            node.subcategories = pruneEmptyNodes(node.subcategories || []);
            return node;
          })
          .filter(subtreeHasMaterials);

      tree = pruneEmptyNodes(tree);
    }

    const polishNode = (node) => {
      let totalHearts = node.hearts_count || 0;
      if (node.subcategories?.length > 0) {
        node.subcategories.sort((a, b) => a.position - b.position);
        node.subcategories.forEach(child => {
          totalHearts += polishNode(child);
        });
      }
      node.hearts_count = totalHearts;
      return totalHearts;
    };

    tree.sort((a, b) => a.position - b.position).forEach(node => polishNode(node));

    return tree;
  }

  async listMaterialsFlat(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 10;
    const offset = (page - 1) * limit;
    const searchQuery = query.q || query.search || "";
    const categoryId = query.category_id;

    const whereCondition = {};
    if (searchQuery) whereCondition.title = { [Op.like]: `%${searchQuery}%` };
    if (categoryId === "unlisted") whereCondition.category_id = null;
    else if (categoryId) whereCondition.category_id = categoryId;
    applyMaterialPremiumFilter(whereCondition, query.is_premium);

    const access = await this._resolveAccess({ userId: query.userId, isStaff: query.isStaff });

    const { count: totalCount, rows: materials } = await Material.findAndCountAll({
      where: whereCondition,
      limit,
      offset,
      order: [["createdAt", "DESC"]],
      include: [
        { model: Category, as: "category", attributes: ["id", "title"], required: false },
        { 
          model: MaterialHeart, 
          as: "hearts", 
          attributes: ["id", "user_id"], 
          required: false 
        }
      ],
      distinct: true, // Needed for findAndCountAll with includes
    });

    return {
      materials: materials?.map((m) => this._formatMaterial(m, access)),
      pagination: { currentPage: page, totalPages: Math.ceil(totalCount / limit), limit, totalCount },
    };
  }

  async listByTopic(topicId, options = {}) {
    const where = { category_id: topicId };
    applyMaterialPremiumFilter(where, options.is_premium);
    const materials = await Material.findAll({
      where,
      include: [
        { 
          model: MaterialHeart, 
          as: "hearts", 
          attributes: ["id", "user_id"], 
          required: false 
        }
      ],
      order: [["position", "ASC"], ["createdAt", "DESC"]],
    });
    const access = await this._resolveAccess(options);
    return materials.map((m) => this._formatMaterial(m, access));
  }

  async getMaterial(id, options = {}) {
    const material = await Material.findByPk(id);
    if (!material) throw Object.assign(new Error("Material not found"), { status: 404 });
    const access = await this._resolveAccess(options);
    return this._formatMaterial(material, access);
  }

  // Server-side gate used when a viewer actually tries to open/download a file.
  // Hiding `file_url` from list responses only protects the UI; this method is
  // the authoritative check and must be used by the endpoint that serves the
  // file so anonymous/non-member requests are rejected even if a URL leaks.
  async resolveFileAccess(id, options = {}) {
    const material = await Material.findByPk(id, {
      attributes: ["id", "title", "file_url", "is_premium"],
    });

    if (!material) {
      throw Object.assign(new Error("Material not found"), { status: 404 });
    }

    const access = await this._resolveAccess(options);
    const isPremium = Boolean(material.is_premium);
    const canAccessFile = !isPremium || Boolean(access.hasPremiumAccess);

    if (!canAccessFile) {
      throw Object.assign(
        new Error("This material is available to verified members only"),
        { status: 403 }
      );
    }

    if (!material.file_url) {
      throw Object.assign(new Error("File not available"), { status: 404 });
    }

    return {
      id: material.id,
      title: material.title,
      file_url: material.file_url,
    };
  }

  async createMaterial(data) {
    const {
      title,
      category_id,
      file_url,
      author,
      description,
      is_premium,
      slug,
      period,
      resource_type,
    } = data;
    if (!author) throw Object.assign(new Error("Author is required"), { status: 400 });

    const material = await Material.create({
      title,
      category_id,
      file_url,
      author,
      description,
      is_premium: toBoolean(is_premium, false),
      slug: slugifyValue(slug, `material-${title || Date.now()}`) || null,
      period: normalizePeriod(period) === "General" ? null : normalizePeriod(period),
      resource_type: normalizeResourceType(resource_type, { title, description }),
    });
    return this.getMaterial(material.id, { isStaff: true });
  }

  async updateMaterial(id, data) {
    const material = await Material.findByPk(id);
    if (!material) throw Object.assign(new Error("Material not found"), { status: 404 });

    const updateData = {};
    const allowedFields = [
      'title',
      'description',
      'file_url',
      'category_id',
      'is_premium',
      'slug',
      'period',
      'resource_type',
    ];

    allowedFields.forEach((field) => {
      if (data[field] === undefined) return;
      if (field === 'is_premium') {
        updateData[field] = toBoolean(data[field], false);
      } else if (field === 'slug') {
        updateData[field] = slugifyValue(data[field]) || null;
      } else if (field === 'period') {
        const normalized = normalizePeriod(data[field]);
        updateData[field] = normalized === 'General' ? null : normalized;
      } else if (field === 'resource_type') {
        updateData[field] = normalizeResourceType(data[field], { ...material.get({ plain: true }), ...data });
      } else {
        updateData[field] = data[field];
      }
    });

    await material.update(updateData);
    return this.getMaterial(id, { isStaff: true });
  }

  async deleteMaterial(id) {
    const deletedCount = await Material.destroy({ where: { id } });
    if (!deletedCount) throw Object.assign(new Error("Material not found"), { status: 404 });
  }

  async updateCategoryOrder(data) {
    const { parent_id, positions, context = "MATERIAL" } = data;
    const transaction = await mongooseDatabase.transaction();
    try {
      for (let i = 0; i < positions.length; i++) {
        const category_id = positions[i];
        await MaterialCategoryOrder.upsert(
          {
            category_id,
            parent_id: parent_id || null,
            context,
            position: i + 1
          },
          { transaction }
        );
      }
      await transaction.commit();
      return { message: "Category order updated successfully" };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async updateMaterialOrder(data) {
    const { parent_id, positions } = data;
    const transaction = await mongooseDatabase.transaction();
    try {
      for (let i = 0; i < positions.length; i++) {
        const material_id = positions[i];
        await Material.update(
          { position: i + 1 },
          {
            where: { id: material_id, category_id: parent_id },
            transaction
          }
        );
      }
      await transaction.commit();
      return { message: "Material order updated successfully" };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async toggleHeart(materialId, userId) {
    const material = await Material.findByPk(materialId);
    if (!material) throw Object.assign(new Error("Material not found"), { status: 404 });

    const existingHeart = await MaterialHeart.findOne({
      where: { material_id: materialId, user_id: userId },
    });

    if (existingHeart) {
      await existingHeart.destroy();
    } else {
      await MaterialHeart.create({ material_id: materialId, user_id: userId });
    }

    const heartsCount = await MaterialHeart.count({ where: { material_id: materialId } });
    const isHearted = !existingHeart;

    return { hearts_count: heartsCount, is_hearted: isHearted };
  }
}

export default MaterialService;
