import { Op } from "../../utils/mongoose-orm.js";

import News from "../../models/news/News.model.js";
import Category from "../../models/category/Category.model.js";
import UserModel from "../../models/users/User.model.js";
import CollegeModel from "../../models/college/College.model.js";

import { getUniqueSlug } from "../../utils/SlugHelper.js";
class NewsService {
  async listNews(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 10;
    const offset = (page - 1) * limit;

    const search = query.q || "";
    const categoryId = query.category;
    const collegeId = query.college_id;
    const schoolId = query.school_id;
    const consultancyId = query.consultancy_id;
    const status = query.status;

    const whereCondition = {};
    if (status) {
      whereCondition.status = status;
    }

    if (search) {
      whereCondition.title = { [Op.like]: `%${search}%` };
    }

    if (categoryId) {
      whereCondition.category = categoryId;
    }

    if (collegeId) {
      whereCondition.college_id = collegeId;
    }

    if (schoolId) {
      whereCondition.school_id = schoolId;
    }

    if (consultancyId) {
      whereCondition.consultancy_id = consultancyId;
    }

    const { count: totalCount, rows: items } = await News.findAndCountAll({
      where: whereCondition,
      limit,
      offset,
      distinct: true,
      order: [["createdAt", "DESC"]],
      include: [
        {
          model: Category,
          as: "newsCategory",
        },
        {
          model: UserModel,
          as: "newsAuthor",
        },
        {
          model: CollegeModel,
          as: "newsCollege",
        },
      ],
    });

    return {
      items,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        limit,
        totalCount,
      },
    };
  }

  async getNewsBySlug(slug) {
    const news = await News.findOne({
      attributes: {
        exclude: ["author"],
      },
      where: {
        slug,
      },
      include: [
        {
          model: Category,
          as: "newsCategory",
        },
        {
          model: UserModel,
          as: "newsAuthor",
        },
        {
          model: CollegeModel,
          as: "newsCollege",
        },
        {
          model: CollegeModel,
          as: "newsSchool",
        },
        {
          model: News.associations.newsConsultancy.target,
          as: "newsConsultancy",
        },
      ],
    });

    if (!news) {
      const error = new Error("News not found");
      error.status = 404;
      throw error;
    }

    const similarNews = await News.findAll({
      attributes: {
        exclude: ["author"],
      },
      where: {
        slug: { [Op.ne]: slug },
        status: "published",
      },
      include: [
        {
          model: UserModel,
          as: "newsAuthor",
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: 5,
    });

    return { news, similarNews };
  }

  async getNewsById(id) {
    const news = await News.findByPk(id, {
      attributes: {
        exclude: ["author"],
      },
      include: [
        {
          model: Category,
          as: "newsCategory",
        },
        {
          model: UserModel,
          as: "newsAuthor",
        },
        {
          model: CollegeModel,
          as: "newsCollege",
        },
        {
          model: CollegeModel,
          as: "newsSchool",
        },
        {
          model: News.associations.newsConsultancy.target,
          as: "newsConsultancy",
        },
      ],
    });

    if (!news) {
      const error = new Error("News not found");
      error.status = 404;
      throw error;
    }

    return news;
  }

  async createNews(data) {
    const {
      title,
      author,
      author_id,
      category_id,
      college_id,
      school_id,
      consultancy_id,
      ...rest
    } = data;
    const slug = await getUniqueSlug(News, title, null, data.slug);
    return News.create({
      ...rest,
      title,
      author: author || author_id,
      category: category_id || null,
      college_id: college_id || null,
      school_id: school_id || null,
      consultancy_id: consultancy_id || null,
      slug,
    });
  }

  async updateNews(id, data) {
    const news = await News.findByPk(id);
    if (!news) {
      const error = new Error("News not found");
      error.status = 404;
      throw error;
    }

    const {
      title,
      author,
      author_id,
      category,
      category_id,
      college_id,
      school_id,
      consultancy_id,
      ...rest
    } = data;

    const slug = await getUniqueSlug(News, title || news.title, id, data.slug);
    await News.update(
      {
        ...rest,
        title: title || news.title,
        author: author || author_id || news.author,
        category:
          category !== undefined
            ? category
            : category_id !== undefined
              ? category_id
              : news.category,
        college_id: college_id !== undefined ? college_id : news.college_id,
        school_id: school_id !== undefined ? school_id : news.school_id,
        consultancy_id:
          consultancy_id !== undefined ? consultancy_id : news.consultancy_id,
        slug,
      },
      { where: { id } },
    );

    return News.findByPk(id, {
      include: [
        {
          model: Category,
          as: "newsCategory",
        },
        {
          model: UserModel,
          as: "newsAuthor",
        },
        {
          model: CollegeModel,
          as: "newsCollege",
        },
        {
          model: CollegeModel,
          as: "newsSchool",
        },
        {
          model: News.associations.newsConsultancy.target,
          as: "newsConsultancy",
        },
      ],
    });
  }

  async deleteNews(id) {
    const deletedRows = await News.destroy({ where: { id } });
    if (deletedRows === 0) {
      const error = new Error("News not found");
      error.status = 404;
      throw error;
    }
  }
}

export default NewsService;
