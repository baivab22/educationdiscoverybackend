import MaterialService from "../../services/material/Material.service.js";

const materialService = new MaterialService();

// Admins/editors manage the library and must always see the underlying files,
// even for premium materials. Regular students only unlock premium files while
// they hold an APPROVED membership (resolved inside the service).
const resolveViewer = (req) => {
  const userId = req.user?.id || null;
  let role = req.user?.role ?? req.user?.roles ?? {};
  if (typeof role === "string") {
    try {
      role = JSON.parse(role);
    } catch {
      role = {};
    }
  }
  const isStaff = Boolean(role?.admin || role?.editor);
  return { userId, isStaff };
};

class MaterialController {
  static async listMaterials(req, res) {
    try {
      const access = resolveViewer(req);
      const materials = await materialService.listMaterialsNested({ ...req.query, ...access });
      return res.status(200).json({
        message: "Materials retrieved successfully",
        data: materials,
      });
    } catch (error) {
      console.error("Error getting hierarchical materials:", error);
      return res
        .status(500)
        .json({ message: "Server error", error: error.message });
    }
  }

  // SEO-friendly browser: level → course → semester/year → resource type.
  static async browse(req, res) {
    try {
      const access = resolveViewer(req);
      const tree = await materialService.getBrowseTree({ ...req.query, ...access });
      return res.status(200).json({
        message: "Material browse tree retrieved successfully",
        data: tree,
      });
    } catch (error) {
      console.error("Error getting material browse tree:", error);
      return res.status(500).json({ message: "Server error", error: error.message });
    }
  }

  static async browseNode(req, res) {
    try {
      const access = resolveViewer(req);
      // Express wildcard params can surface as req.params.path, req.params[0], or req.params['*'].
      const rawPath =
        req.params?.path ??
        req.params?.[0] ??
        req.params?.["*"] ??
        (typeof req.params === "string" ? req.params : "");
      const node = await materialService.resolveBrowseNode(rawPath, {
        ...req.query,
        ...access,
      });
      if (!node) {
        return res.status(404).json({ message: "Material section not found" });
      }
      return res.status(200).json({
        message: "Material section retrieved successfully",
        data: node,
      });
    } catch (error) {
      console.error("Error getting material section:", error);
      return res.status(500).json({ message: "Server error", error: error.message });
    }
  }

  static async browseSitemap(_req, res) {
    try {
      const paths = await materialService.getBrowseSitemap();
      return res.status(200).json({
        message: "Material sitemap paths retrieved successfully",
        data: paths,
      });
    } catch (error) {
      console.error("Error getting material sitemap paths:", error);
      return res.status(500).json({ message: "Server error", error: error.message });
    }
  }

  static async listMaterialsFlat(req, res) {
    try {
      const access = resolveViewer(req);
      const { materials, pagination } = await materialService.listMaterialsFlat({ ...req.query, ...access });
      return res.status(200).json({
        message: "Materials flat list retrieved successfully",
        data: materials,
        pagination,
      });
    } catch (error) {
      console.error("Error getting flat materials:", error);
      return res
        .status(500)
        .json({ message: "Server error", error: error.message });
    }
  }

  static async listMaterialsByTopic(req, res) {
    try {
      const access = resolveViewer(req);
      const options = { ...access };
      if (req.query.is_premium !== undefined) options.is_premium = req.query.is_premium;
      const materials = await materialService.listByTopic(req.params.topicId, options);
      return res.status(200).json({
        message: "Topic materials retrieved successfully",
        data: materials,
      });
    } catch (error) {
      console.error("Error getting materials by topic:", error);
      return res
        .status(500)
        .json({ message: "Server error", error: error.message });
    }
  }

  static async getMaterial(req, res) {
    try {
      const access = resolveViewer(req);
      const material = await materialService.getMaterial(req.params.id, access);
      return res.status(200).json({
        message: "Material retrieved successfully",
        data: material,
      });
    } catch (error) {
      console.error("Error getting material by ID:", error);
      return res
        .status(500)
        .json({ message: "Server error", error: error.message });
    }
  }

  // Open/download entry point: resolves the file and redirects to it. Every
  // material is public, so only a missing row/file returns a 404.
  static async openMaterial(req, res) {
    try {
      const access = resolveViewer(req);
      const { file_url } = await materialService.resolveFileAccess(
        req.params.id,
        access
      );

      res.set("Cache-Control", "no-store");
      return res.redirect(302, file_url);
    } catch (error) {
      const status = error.status || 500;
      if (status === 403 || status === 404) {
        res.set("Cache-Control", "no-store");
        return res.status(status).json({ message: error.message });
      }
      console.error("Error opening material:", error);
      return res.status(500).json({ message: "Server error", error: error.message });
    }
  }

  static async createMaterial(req, res) {
    try {
      const authorId = req.user?.id;
      if (!authorId) {
        return res.status(401).json({
          message: "Unauthorized",
          error: "User ID not found in token",
        });
      }

      const newMaterial = await materialService.createMaterial({
        ...req.body,
        author: authorId,
      });

      return res
        .status(201)
        .json({ message: "Material created successfully", data: newMaterial });
    } catch (error) {
      console.error("Error creating material:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.status ? error.message : "Server error", error: error.message });
    }
  }

  static async updateMaterial(req, res) {
    try {
      const updatedMaterial = await materialService.updateMaterial(
        req.query.id,
        req.body
      );
      return res
        .status(200)
        .json({ message: "Material updated successfully", data: updatedMaterial });
    } catch (error) {
      console.error("Error updating material:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.status ? error.message : "Server error", error: error.message });
    }
  }

  // RESTful variant used by the dashboard: PUT /materials/:id
  static async updateMaterialById(req, res) {
    try {
      const updatedMaterial = await materialService.updateMaterial(
        req.params.id,
        req.body
      );
      return res
        .status(200)
        .json({ message: "Material updated successfully", data: updatedMaterial });
    } catch (error) {
      console.error("Error updating material:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.status ? error.message : "Server error", error: error.message });
    }
  }

  static async deleteMaterial(req, res) {
    try {
      await materialService.deleteMaterial(req.params.id);
      return res.status(200).json({ message: "Material deleted successfully" });
    } catch (error) {
      console.error("Error deleting material:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.status ? error.message : "Server error", error: error.message });
    }
  }

  static async updateMaterialCategoryOrder(req, res) {
    try {
      const result = await materialService.updateCategoryOrder(req.body);
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error updating material category order:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.message || "Server error" });
    }
  }

  static async updateMaterialOrder(req, res) {
    try {
      const result = await materialService.updateMaterialOrder(req.body);
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error updating material order:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.message || "Server error" });
    }
  }

  static async toggleHeart(req, res) {
    try {
      const materialId = req.params.id;
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const result = await materialService.toggleHeart(materialId, userId);
      return res.status(200).json({
        message: "Heart toggled successfully",
        data: result,
      });
    } catch (error) {
      console.error("Error toggling material heart:", error);
      return res
        .status(error.status || 500)
        .json({ message: error.message || "Server error" });
    }
  }
}

export default MaterialController;
