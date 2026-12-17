import { Op, MongoOrder } from "../../utils/mongoose-orm.js";

import { mongooseDatabase } from "../../config/database.config.js";
import Scholarship from "../../models/scholarship/Scholarship.model.js";
import Category from "../../models/category/Category.model.js";
import UserModel from "../../models/users/User.model.js";
import { generateUniqueSlug, getUniqueSlug } from "../../utils/SlugHelper.js";

class ScholarshipService {
  async listScholarships(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 10;
    const offset = (page - 1) * limit;

    const searchQuery = query.q || "";
    const categoryId = query.category;
    const status = query.status;
    const activeOnly = query.activeOnly === "true";
    const sortBy = query.sortBy || "createdAt";
    const sortOrder = query.sortOrder || "DESC";

    const whereCondition = {};

    if (searchQuery) {
      whereCondition[Op.or] = [
        { name: { [Op.like]: `%${searchQuery}%` } },
        { description: { [Op.like]: `%${searchQuery}%` } },
      ];
    }

    if (categoryId) {
      whereCondition.category = categoryId;
    }

    if (status && status !== "all") {
      whereCondition.status = status;
    }

    if (activeOnly) {
      whereCondition.applicationDeadline = { [Op.gte]: new Date() };
    }


    // Validate sort fields
    const validSortFields = [
      "createdAt",
      "amount",
      "applicationDeadline",
      "name",
    ];
    const sortField = validSortFields.includes(sortBy) ? sortBy : "createdAt";
    const order =
      sortBy && sortBy !== "createdAt"
        ? [[sortField, sortOrder.toUpperCase() === "ASC" ? "ASC" : "DESC"]]
        : [
            [MongoOrder.nullsLast("order_no_for_website"), "ASC"],
            ["order_no_for_website", "ASC"],
            ["id", "DESC"],
          ];

    const { count: totalCount, rows: scholarships } =
      await Scholarship.findAndCountAll({
        where: whereCondition,
        limit,
        offset,
        distinct: true,
        order,
        include: [
          {
            model: Category,
            as: "scholarshipCategory",
            attributes: ["id", "title", "slug"],
            required: false,
          },
          {
            model: UserModel,
            as: "scholarshipAuthor",
            attributes: ["firstName", "middleName", "lastName"],
            required: false,
          },
        ],
      });

    return {
      scholarships,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        limit,
        totalCount,
      },
    };
  }

  async getScholarship(id) {
    const scholarship = await Scholarship.findByPk(id, {
      include: [
        {
          model: Category,
          as: "scholarshipCategory",
          attributes: ["id", "title", "slug"],
          required: false,
        },
        {
          model: UserModel,
          as: "scholarshipAuthor",
          attributes: ["firstName", "middleName", "lastName"],
          required: false,
        },
      ],
    });
    if (!scholarship) {
      const error = new Error("Scholarship not found");
      error.status = 404;
      throw error;
    }
    return scholarship;
  }

  async getScholarshipBySlug(slug) {
    const scholarship = await Scholarship.findOne({
      where: { slug },
      include: [
        {
          model: Category,
          as: "scholarshipCategory",
          attributes: ["id", "title", "slug"],
          required: false,
        },
        {
          model: UserModel,
          as: "scholarshipAuthor",
          attributes: ["firstName", "middleName", "lastName"],
          required: false,
        },
      ],
    });

    if (!scholarship) {
      const error = new Error("Scholarship not found");
      error.status = 404;
      throw error;
    }
    return scholarship;
  }

  async createScholarship(data) {
    const title = data.title?.trim();
    const name = data.name?.trim();
    const titleOrName = title || name;

    if (!titleOrName || titleOrName.length === 0) {
      console.error(
        "Scholarship creation error - received data:",
        JSON.stringify(data, null, 2),
      );
      const error = new Error("Title or name is required to generate slug");
      error.status = 400;
      throw error;
    }

    const createData = {
      ...data,
      slug: await getUniqueSlug(Scholarship, titleOrName, null, data.slug),
    };

    // Ensure category_id from API is mapped to category if needed
    if (data.categoryId) {
      createData.category = data.categoryId;
    }
    if (data.author) {
      createData.author = data.author;
    }

    delete createData.categoryId;
    delete createData.title;

    const maxOrder = await Scholarship.max("order_no_for_website");
    createData.order_no_for_website = (maxOrder || 0) + 1;

    return Scholarship.create(createData);
  }

  async updateScholarship(id, data) {
    const updateData = { ...data };

    // Ensure category_id from API is mapped to category if needed
    if (data.categoryId) {
      updateData.category = data.categoryId;
    }
    if (data.author_id && !data.author) {
      updateData.author = data.author_id;
    }

    delete updateData.categoryId;
    delete updateData.title;
 
    // first check the title of db & comming name is same or not
    const scholarship = await Scholarship.findByPk(id);
    if (!scholarship) {
      const error = new Error("Scholarship not found");
      error.status = 404;
      throw error;
    }

    updateData.slug = await getUniqueSlug(Scholarship, data.name || scholarship.name, id, data.slug);
    const [updatedRows] = await Scholarship.update(updateData, {
      where: { id },
    });

    if (updatedRows === 0) {
      const error = new Error("Scholarship not found");
      error.status = 404;
      throw error;
    }

    return Scholarship.findByPk(id);
  }

  async deleteScholarship(id) {
    const deletedRows = await Scholarship.destroy({
      where: { id },
    });
    if (deletedRows === 0) {
      const error = new Error("Scholarship not found");
      error.status = 404;
      throw error;
    }
  }

  async updateScholarshipOrder(scholarships) {
    const transaction = await mongooseDatabase.transaction();
    try {
      const scholarshipIds = scholarships.map((s) => s.id);
      const existing = await Scholarship.findAll({
        where: { id: { [Op.in]: scholarshipIds } },
        transaction,
      });

      if (existing.length !== scholarshipIds.length) {
        const error = new Error("Invalid scholarship IDs");
        error.status = 400;
        throw error;
      }

      const updates = scholarships.map((scholarship) =>
        Scholarship.update(
          { order_no_for_website: scholarship.order_no },
          { where: { id: scholarship.id }, transaction },
        ),
      );

      await Promise.all(updates);
      await transaction.commit();

      return { message: "Scholarship order updated successfully" };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
}

export default ScholarshipService;
