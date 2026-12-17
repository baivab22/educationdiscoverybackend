import mongoose from "mongoose";
import slugify from "slug";
import { VacancyMongoModel } from "../../models/vacancy/Vacancy.model.js";
import { UserMongoModel } from "../../models/users/User.model.js";

const getNextVacancyId = async () => {
  const existing = await VacancyMongoModel.findOne()
    .sort({ id: -1 })
    .select({ id: 1 })
    .lean();
  const maxId = Number(existing?.id || 0);
  const counters = mongoose.connection.collection("_migration_counters");

  await counters.updateOne(
    { _id: "vacancies" },
    { $max: { sequence: maxId } },
    { upsert: true },
  );
  const result = await counters.findOneAndUpdate(
    { _id: "vacancies" },
    { $inc: { sequence: 1 } },
    { returnDocument: "after" },
  );

  return result?.sequence ?? result?.value?.sequence ?? maxId + 1;
};

const getUniqueVacancySlug = async (
  title,
  currentId = null,
  manualSlug = null,
) => {
  const baseSlug = slugify(manualSlug || title) || "n-a";

  for (let suffix = 0; ; suffix += 1) {
    let candidate = baseSlug;
    if (suffix > 0) {
      candidate =
        suffix < 100
          ? `${baseSlug}-${suffix}`
          : `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
    }
    const filter = { slug: candidate };
    if (currentId !== null) filter.id = { $ne: currentId };
    if (!(await VacancyMongoModel.exists(filter))) return candidate;
  }
};

const attachAuthors = async (vacancies) => {
  const authorIds = [
    ...new Set(
      vacancies
        .map((vacancy) => vacancy.author_id)
        .filter((authorId) => authorId !== null && authorId !== undefined),
    ),
  ];
  const authors = authorIds.length
    ? await UserMongoModel.find({ id: { $in: authorIds } }).exec()
    : [];
  const authorsById = new Map(
    authors.map((author) => [String(author.id), author.toJSON()]),
  );

  return vacancies.map((vacancy) => ({
    ...vacancy.toJSON(),
    vacancyAuthor: authorsById.get(String(vacancy.author_id)) ?? null,
  }));
};

class VacancyService {
  async listVacancies(query = {}) {
    const requestedPage = parseInt(query.page, 10);
    const requestedLimit = parseInt(query.limit, 10);
    const page = requestedPage > 0 ? requestedPage : 1;
    const limit = requestedLimit > 0 ? requestedLimit : 10;
    const sort = String(query.sort || "desc").toLowerCase() === "asc" ? 1 : -1;
    const search = String(query.q || "");
    const status = query.status;
    const offset = (page - 1) * limit;
    const filter = {};

    if (status && (status === "published" || status === "draft")) {
      filter.status = status;
    }

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { title: { $regex: escapedSearch, $options: "i" } },
        {
          associated_organization_name: {
            $regex: escapedSearch,
            $options: "i",
          },
        },
      ];
    }

    const [totalCount, vacancies] = await Promise.all([
      VacancyMongoModel.countDocuments(filter).exec(),
      VacancyMongoModel.find(filter)
        .sort({ createdAt: sort })
        .skip(offset)
        .limit(limit)
        .exec(),
    ]);
    const items = await attachAuthors(vacancies);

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

  async getVacancyBySlug(slug) {
    const vacancy = await VacancyMongoModel.findOne({ slug }).exec();

    if (!vacancy) {
      const error = new Error("Vacancy not found");
      error.status = 404;
      throw error;
    }

    return (await attachAuthors([vacancy]))[0];
  }

  async createVacancy(data) {
    const {
      title,
      author_id,
      associated_organization_name,
      featuredImage,
      pdf_file,
      description,
      content,
      slug,
      meta_description,
      status,
    } = data;
    const finalSlug = await getUniqueVacancySlug(title, null, slug);

    return VacancyMongoModel.create({
      id: await getNextVacancyId(),
      title,
      slug: finalSlug,
      author_id,
      associated_organization_name: associated_organization_name || null,
      description,
      content,
      featuredImage,
      pdf_file: pdf_file || null,
      status: status === "draft" ? "draft" : "published",
      meta_description,
    });
  }

  async updateVacancy(id, data) {
    const vacancy = await VacancyMongoModel.findOne({ id }).exec();
    if (!vacancy) {
      const error = new Error("Vacancy not found");
      error.status = 404;
      throw error;
    }

    const updateData = {
      title: data.title || vacancy.title,
      author_id: data.author_id || vacancy.author_id,
      associated_organization_name:
        data.associated_organization_name !== undefined
          ? data.associated_organization_name
          : vacancy.associated_organization_name,
      description: data.description || vacancy.description,
      content: data.content || vacancy.content,
      featuredImage: data.featuredImage || vacancy.featuredImage,
      pdf_file:
        data.pdf_file !== undefined ? data.pdf_file || null : vacancy.pdf_file,
      ...(data.status !== undefined && {
        status: data.status === "draft" ? "draft" : "published",
      }),
      meta_description:
        data.meta_description !== undefined
          ? data.meta_description
          : vacancy.meta_description,
    };

    updateData.slug = await getUniqueVacancySlug(
      data.title || vacancy.title,
      id,
      data.slug,
    );

    vacancy.set(updateData);
    await vacancy.save();

    return vacancy;
  }

  async deleteVacancy(id) {
    const result = await VacancyMongoModel.deleteOne({ id }).exec();
    if (result.deletedCount === 0) {
      const error = new Error("Vacancy not found");
      error.status = 404;
      throw error;
    }
  }
}

export default VacancyService;
