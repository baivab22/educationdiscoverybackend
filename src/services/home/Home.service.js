import { Op } from "../../utils/mongoose-orm.js";
import { mongooseDatabase } from "../../config/database.config.js";
import SearchTerm from "../../models/search/SearchTerm.model.js";
import College from "../../models/college/College.model.js";
import Faculty from "../../models/faculty/Faculty.model.js";
import Event from "../../models/events/Event.model.js";
import Blog from "../../models/blogs/Blog.model.js";
import { Exam } from "../../models/exams/Exam.model.js";
import Material from "../../models/materials/Material.model.js";
import { University } from "../../models/university/University.model.js";
import News from "../../models/news/News.model.js";
import Scholarship from "../../models/scholarship/Scholarship.model.js";
import Consultancy from "../../models/consultancy/Consultancy.model.js";
import ShortTermCourse from "../../models/short-term-courses/ShortTermCourse.model.js";
import Video from "../../models/video/Video.model.js";
import Degree from "../../models/degree/Degree.model.js";

class HomeService {
  async search(q) {
    const searchQuery = q || "";
    if (!searchQuery) {
      const error = new Error("Search query is required.");
      error.status = 400;
      throw error;
    }

    // Log the search term asynchronously (fire and forget)
    this.logSearchTerm(searchQuery).catch(err => console.error("Error logging search term:", err));

    const searchCondition = { [Op.like]: `%${searchQuery}%` };

    const [
      colleges,
      faculty,
      events,
      blogs,
      exams,
      materials,
      university,
      news,
      scholarships,
      consultancies,
      skills,
      videos,
      degrees
    ] = await Promise.all([
      College.findAll({
        where: { name: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['name', 'title'], ['slug', 'slug'],['featured_img','image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'colleges' }))),

      Faculty.findAll({
        where: { title: searchCondition },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['featured_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'faculty' }))),

      Event.findAll({
        where: { title: searchCondition },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'event' }))),

      Blog.findAll({
        where: { title: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['title', 'title'],['featured_image','image'], ['slug', 'slug'], ['createdAt', 'createdAt']], // Note: Blog likely uses 'slug' not 'slug' based on typical patterns, but mapping to 'slug' for consistency
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'blog' }))),

      Exam.findAll({
        where: { title: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'exams' }))),

      Material.findAll({
        where: { title: searchCondition },
        attributes: [['id', 'id'], ['title', 'title'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'materials' }))),

      University.findAll({
        where: { fullname: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['fullname', 'title'],['featured_image','image'], ['slug', 'slug'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'university' }))),

      News.findAll({
        where: { title: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['featured_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'news' }))),

      Scholarship.findAll({
        where: { name: searchCondition },
        attributes: [['id', 'id'], ['name', 'title'], ['slug', 'slug'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'scholarship' }))),

      Consultancy.findAll({
        where: { title: searchCondition, status: 'published' },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['featured_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'consultancy' }))),

      ShortTermCourse.findAll({
        where: { title: searchCondition },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['thumbnail_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'short_term_course' }))),

      Video.findAll({
        where: { title: searchCondition },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['featured_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'video' }))),

      Degree.findAll({
        where: {
          status: "published",
          [Op.or]: [
            { title: searchCondition },
            { short_name: searchCondition }
          ]
        },
        attributes: [['id', 'id'], ['title', 'title'], ['slug', 'slug'], ['featured_image', 'image'], ['createdAt', 'createdAt']],
        order: [['createdAt', 'DESC']]
      }).then(items => items.map(i => ({ ...i.toJSON(), type: 'degree' })))
    ]);

    return {
      colleges,
      faculty,
      events,
      blogs,
      exams,
      materials,
      university,
      news,
      scholarships,
      consultancies,
      skills,
      videos,
      degrees,
    };
  }

  async logSearchTerm(term) {
    try {
      const normalizedTerm = term.trim();
      if (!normalizedTerm) return;

      const existingTerm = await SearchTerm.findOne({ where: { term: normalizedTerm } });
      if (existingTerm) {
        await existingTerm.increment('count');
      } else {
        await SearchTerm.create({ term: normalizedTerm, count: 1 });
      }
    } catch (error) {
      console.error("Error logging search term:", error);
    }
  }

  async getPopularSearches() {
    try {
      const popularTerms = await SearchTerm.findAll({
        order: [['count', 'DESC']],
        limit: 10,
        attributes: ['term']
      });
      return popularTerms.map(t => t.term);
    } catch (error) {
      console.error("Error fetching popular searches:", error);
      return [];
    }
  }
}

export default HomeService;
