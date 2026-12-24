import express from "express";

import MaterialController from "../controllers/material/Material.controller.js";
import {
  authenticateUser,
  optionalAuthenticateUser,
} from "../middlewares/Auth.middleware.js";
import { authorizeRole } from "../middlewares/AuthorizeRole.js";
import {
  requestValidator,
  requestValidatorMultiple,
} from "../middlewares/RequestValidator.middleware.js";
import {
  createMaterialSchema,
  deleteMaterialQuerySchema,
  materialCategoryQuerySchema,
  materialIdParamSchema,
  updateMaterialBodySchema,
  updateMaterialQuerySchema,
  updateCategoryOrderSchema,
  updateMaterialOrderSchema,
} from "../validators/material/Material.validator.js";

const route = express.Router();


/**
 * @swagger
 * /material:
 *   get:
 *     summary: Get all materials in hierarchical tree structure (Public)
 *     tags: [Materials]
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         description: Search query
 *     responses:
 *       200:
 *         description: Hierarchical tree of materials
 */
route.get(
  "/",
  optionalAuthenticateUser,
  MaterialController.listMaterials
);

/**
 * @swagger
 * /materials/browse:
 *   get:
 *     summary: Get the level → course → period → resource browse tree (Public)
 *     tags: [Materials]
 *     responses:
 *       200:
 *         description: Hierarchical browse tree with slugs and counts
 */
route.get(
  "/browse",
  optionalAuthenticateUser,
  requestValidator(materialCategoryQuerySchema, "query"),
  MaterialController.browse
);

/**
 * @swagger
 * /materials/browse/{path}:
 *   get:
 *     summary: Resolve a slug path such as level/course/semester-1/notes
 *     tags: [Materials]
 *     parameters:
 *       - in: path
 *         name: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Breadcrumbs, children and materials for the section
 *       404:
 *         description: Section not found
 */
route.get(
  "/browse/*",
  optionalAuthenticateUser,
  requestValidator(materialCategoryQuerySchema, "query"),
  MaterialController.browseNode
);

/**
 * @swagger
 * /materials/sitemap:
 *   get:
 *     summary: Get all canonical material browser paths for the sitemap
 *     tags: [Materials]
 *     responses:
 *       200:
 *         description: List of paths, types and last-modified dates
 */
route.get(
  "/sitemap",
  optionalAuthenticateUser,
  MaterialController.browseSitemap
);

/**
 * @swagger
 * /material/list:
 *   get:
 *     summary: Get materials in a flat list (Admin/Search)
 *     tags: [Materials]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         description: Search query
 *       - in: query
 *         name: category_id
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Flat list of materials
 */
route.get(
  "/list",
  optionalAuthenticateUser,
  requestValidator(materialCategoryQuerySchema, "query"),
  MaterialController.listMaterialsFlat
);

/**
 * @swagger
 * /material/topic/{topicId}:
 *   get:
 *     summary: Get all materials for a specific topic
 *     tags: [Materials]
 *     parameters:
 *       - in: path
 *         name: topicId
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of materials for the topic
 */
route.get(
  "/topic/:topicId",
  optionalAuthenticateUser,
  MaterialController.listMaterialsByTopic
);

/**
 * @swagger
 * /material/{id}:
 *   get:
 *     summary: Get material by ID
 *     tags: [Materials]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Material details
 */
/**
 * @swagger
 * /materials/{id}/file:
 *   get:
 *     summary: Open/download a material (public — redirects to the file)
 *     tags: [Materials]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       302:
 *         description: Redirect to the material file
 *       404:
 *         description: Material or file not found
 */
route.get(
  "/:id/file",
  optionalAuthenticateUser,
  requestValidator(materialIdParamSchema, "params"),
  MaterialController.openMaterial
);

route.get(
  "/:id",
  optionalAuthenticateUser,
  requestValidator(materialIdParamSchema, "params"),
  MaterialController.getMaterial
);

/**
 * @swagger
 * /material:
 *   post:
 *     summary: Create a new material
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - category_id
 *               - period
 *             properties:
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               file_url:
 *                 type: string
 *               category_id:
 *                 type: integer
 *                 description: Subject category under a material level
 *               period:
 *                 type: string
 *                 description: Semester or year for this resource
 *               is_premium:
 *                 type: boolean
 *                 description: When true the file is only downloadable by approved members
 *               tags:
 *                 type: array
 *                 items:
 *                   type: integer
 *     responses:
 *       201:
 *         description: Material created successfully
 */
route.post(
  "/",
  authenticateUser,
  authorizeRole(["admin", "editor"]),
  requestValidator(createMaterialSchema, "body"),
  MaterialController.createMaterial
);

/**
 * @swagger
 * /material:
 *   put:
 *     summary: Update a material
 *     description: Provide id in query parameter
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               file_url:
 *                 type: string
 *               category_id:
 *                 type: integer
 *               is_premium:
 *                 type: boolean
 *                 description: When true the file is only downloadable by approved members
 *               tags:
 *                 type: array
 *                 items:
 *                   type: integer
 *     responses:
 *       200:
 *         description: Material updated successfully
 */
route.put(
  "/",
  authenticateUser,
  authorizeRole(["admin", "editor"]),
  requestValidatorMultiple([
    { schema: updateMaterialQuerySchema, property: "query" },
    { schema: updateMaterialBodySchema, property: "body" },
  ]),
  MaterialController.updateMaterial
);

/**
 * @swagger
 * /material:
 *   delete:
 *     summary: Delete a material
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Material deleted successfully
 */
route.delete(
  "/:id",
  authenticateUser,
  authorizeRole(["admin"]),
  MaterialController.deleteMaterial
);

/**
 * @swagger
 * /material/category-order:
 *   put:
 *     summary: Update category ordering (Classes/Subjects)
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - positions
 *             properties:
 *               parent_id:
 *                 type: integer
 *                 description: ID of parent category (null for root classes)
 *               positions:
 *                 type: array
 *                 items:
 *                   type: integer
 *                 description: Ordered array of category IDs
 *               context:
 *                 type: string
 *                 default: MATERIAL
 *     responses:
 *       200:
 *         description: Category order updated successfully
 */
route.put(
  "/category-order",
  authenticateUser,
  authorizeRole(["admin", "editor"]),
  requestValidator(updateCategoryOrderSchema, "body"),
  MaterialController.updateMaterialCategoryOrder
);

/**
 * @swagger
 * /material/material-order:
 *   put:
 *     summary: Update material ordering (Chapters/Topics)
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - category_id
 *               - positions
 *             properties:
 *               category_id:
 *                 type: integer
 *                 description: ID of the parent topic
 *               positions:
 *                 type: array
 *                 items:
 *                   type: integer
 *                 description: Ordered array of material IDs
 *     responses:
 *       200:
 *         description: Material order updated successfully
 */
route.put(
  "/material-order",
  authenticateUser,
  authorizeRole(["admin", "editor"]),
  requestValidator(updateMaterialOrderSchema, "body"),
  MaterialController.updateMaterialOrder
);

/**
 * @swagger
 * /material/{id}:
 *   put:
 *     summary: Update a material by id
 *     description: Toggle premium access and edit a single material.
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               file_url:
 *                 type: string
 *               category_id:
 *                 type: integer
 *               is_premium:
 *                 type: boolean
 *                 description: When true the file is only downloadable by approved members
 *     responses:
 *       200:
 *         description: Material updated successfully
 */
route.put(
  "/:id",
  authenticateUser,
  authorizeRole(["admin", "editor"]),
  requestValidatorMultiple([
    { schema: materialIdParamSchema, property: "params" },
    { schema: updateMaterialBodySchema, property: "body" },
  ]),
  MaterialController.updateMaterialById
);

/**
 * @swagger
 * /material/{id}/heart:
 *   post:
 *     summary: Toggle heart reaction for a material
 *     tags: [Materials]
 *     security:
 *       - bearerAuth: []
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Heart toggled successfully
 */
route.post(
  "/:id/heart",
  authenticateUser,
  authorizeRole(["student"]),
  MaterialController.toggleHeart
);

export default route;
