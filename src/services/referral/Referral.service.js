import { Op } from "../../utils/mongoose-orm.js";
import College from "../../models/college/College.model.js";
import CollegeAddress from "../../models/college/CollegeAddress.model.js";
import CollegeContact from "../../models/college/CollegeContact.model.js";
import Config from "../../models/config/Config.model.js";
import Referral from "../../models/referral/Referral.model.js";
import UserModel from "../../models/users/User.model.js";
import { roleHelper } from "../../utils/RoleHelper.js";
import Program from "../../models/program/Program.model.js";
import CollegeOfferingProgram from "../../models/college/CollegeOfferingProgram.model.js";

class ReferralService {
  programInclude() {
    return {
      model: CollegeOfferingProgram,
      as: "collegeOfferingProgram",
      required: false,
      attributes: ["id", "college_id", "program_id"],
      include: [
        {
          model: Program,
          as: "program",
          required: false,
          attributes: ["id", "title", "slug", "code"],
        },
      ],
    };
  }

  formatReferralWithProgram(referral) {
    const json = referral?.toJSON ? referral.toJSON() : referral;
    const program = json.collegeOfferingProgram?.program ?? null;
    return {
      ...json,
      program,
      course: program,
    };
  }

  formatReferralsWithProgram(referrals) {
    return referrals.map((referral) => this.formatReferralWithProgram(referral));
  }

  async createReferredApplication(payload, user) {
    const applications = Array.isArray(payload) ? payload : [payload];

    if (!user || !user.id) {
      const error = new Error("Authentication required");
      error.status = 401;
      throw error;
    }

    const userRoles = roleHelper(user?.role);
    if (!userRoles?.agent && !userRoles?.consultancy) {
      const error = new Error("Only agents and consultancies can create referrals");
      error.status = 403;
      throw error;
    }

    const referring_agent_id = userRoles?.agent ? user.id : null;
    const consultancy_id = userRoles?.consultancy ? user.id : null;
    const referring_consultancy_id =
      userRoles?.consultancy && user.consultancyId ? user.consultancyId : null;

    if (userRoles?.consultancy && !referring_consultancy_id) {
      const error = new Error(
        "Consultancy profile is not linked to your account. Please contact support.",
      );
      error.status = 400;
      throw error;
    }

    // Collect all referral records to create
    const referralRecords = [];
    for (const application of applications) {
      const { college_id, students = [] } = application;

      if (!college_id) {
        const error = new Error("College ID is required");
        error.status = 400;
        throw error;
      }

      if (!Array.isArray(students) || students.length === 0) {
        const error = new Error("Students array is required");
        error.status = 400;
        throw error;
      }

      for (const student of students) {
        referralRecords.push({
          college_id,
          referring_agent_id,
          consultancy_id,
          referring_consultancy_id,
          application_type: "referred",
          student_name: student.student_name,
          student_phone_no: student.student_phone_no,
          student_email: student.student_email || null,
          student_description: student.student_description,
          program_id: student.program_id || null,
          status: "IN_PROGRESS",
        });
      }
    }

    if (referralRecords.length === 0) {
      const error = new Error("No valid referrals to create");
      error.status = 400;
      throw error;
    }

    // Check for existing duplicate referrals (same agent + student phone + college)
    const collegeIds = [...new Set(referralRecords.map((r) => r.college_id))];
    const studentPhones = [
      ...new Set(referralRecords.map((r) => r.student_phone_no)),
    ];

    const whereCondition = {
      college_id: { [Op.in]: collegeIds },
      student_phone_no: { [Op.in]: studentPhones },
      application_type: "referred",
    };

    if (referring_agent_id) {
      whereCondition.referring_agent_id = referring_agent_id;
    } else if (referring_consultancy_id) {
      whereCondition.referring_consultancy_id = referring_consultancy_id;
    }

    const existingReferrals = await Referral.findAll({
      where: whereCondition,
      attributes: ["college_id", "student_phone_no"],
    });

    const existingSet = new Set(
      existingReferrals.map((r) => `${r.college_id}-${r.student_phone_no}`)
    );

    // Filter out duplicates
    const newRecords = referralRecords.filter(
      (r) => !existingSet.has(`${r.college_id}-${r.student_phone_no}`)
    );

    const skippedCount = referralRecords.length - newRecords.length;

    if (newRecords.length === 0) {
      const error = new Error(
        `All ${skippedCount} referral(s) already exist for these students at the selected colleges`
      );
      error.status = 409;
      throw error;
    }

    // Bulk create for performance
    const created = await Referral.bulkCreate(newRecords);

    return {
      created: created.length,
      skipped: skippedCount,
      message:
        skippedCount > 0
          ? `${created.length} referral(s) created, ${skippedCount} duplicate(s) skipped`
          : `${created.length} referral(s) created successfully`,
    };
  }


  async checkIfAlreadyAppliedForCollage(college_id, studentId) {
    const existing = await Referral.findOne({
      where: {
        college_id,
        applying_student_id: studentId,
        application_type: "self",
      },
    });
    if (existing) {
      return {
        hasApplied: true,
        application_id: existing.id,
      }
    }
    return {
      hasApplied: false,
    }
  }

  async createSelfApplication(payload, studentId) {
    const { referral_type, college_id, program_id, description } =
      payload;

    const user = await UserModel.findOne({
      where: {
        id: studentId,
      },
    });

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    // Optional: prevent duplicate self applications for same college & student
    const existing = await Referral.findOne({
      where: {
        college_id,
        applying_student_id: studentId,
        program_id,
        application_type: "self",
      },
    });

    if (existing) {
      return {
        hasApplied: true,
        message: "You have already applied for this college",
        application_id: existing.id,
      }
    }

    return Referral.create({
      college_id,
      applying_student_id: studentId,
      student_name: `${user.firstName} ${user.middleName || ""} ${user.lastName || ""
        }`.trim(),
      student_phone_no: user.phoneNo,
      student_email: user.email,
      student_description: description,
      program_id,
      application_type: referral_type || "self",
      status: "IN_PROGRESS",
    });
  }

  async getApplications(user, query) {
    const {
      q,
      limit = 10,
      page = 1,
      status,
      college_id
    } = query;

    const limitNum = parseInt(limit, 10);
    const pageNum = parseInt(page, 10);
    const offset = (pageNum - 1) * limitNum;
    const whereCondition = {};

    const userRoles = roleHelper(user?.role);

    if (!userRoles?.admin && !userRoles?.editor) {
      if (userRoles?.agent) {
        whereCondition.referring_agent_id = user.id;
      } else if (userRoles?.consultancy) {
        if (user.consultancyId) {
          whereCondition.referring_consultancy_id = user.consultancyId;
        } else {
          whereCondition.consultancy_id = user.id;
        }
      }
    }

    if (status) {
      whereCondition.status = status;
    }

    if (college_id) {
      whereCondition.college_id = college_id;
    }

    if (q) {
      whereCondition[Op.or] = [
        { student_name: { [Op.substring]: q } },
        { student_email: { [Op.substring]: q } },
        { student_phone_no: { [Op.substring]: q } },
      ];
    }

    const { count, rows: referrals } = await Referral.findAndCountAll({
      where: whereCondition,
      include: [
        {
          model: UserModel,
          as: "referralAgent",
          attributes: ["firstName", "middleName", "lastName"],
        },
        {
          model: UserModel,
          as: "referralConsultancy",
          attributes: ["firstName", "middleName", "lastName"],
        },
        {
          model: College,
          as: "referralCollege",
          attributes: ["name", "slug"],
        },
        this.programInclude(),
      ],
      limit: limitNum,
      offset: offset,
      order: [["createdAt", "DESC"]],
    });

    return {
      items: this.formatReferralsWithProgram(referrals),
      pagination: {
        total: count,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(count / limitNum),
      },
    };
  }

  async getUserReferrals(user, query = {}) {
    const whereCondition = {};

    const userRoles = roleHelper(user?.role);

    if (userRoles?.agent) {
      whereCondition.referring_agent_id = user.id;
    } else if (userRoles?.consultancy) {
      if (user.consultancyId) {
        whereCondition.referring_consultancy_id = user.consultancyId;
      } else {
        whereCondition.consultancy_id = user.id;
      }
    } else if (user?.id) {
      // student or other authenticated user
      whereCondition.applying_student_id = user.id;
    }

    // Optional status filter
    if (query.status && ["IN_PROGRESS", "ACCEPTED", "REJECTED"].includes(query.status)) {
      whereCondition.status = query.status;
    }

    // Optional search by student name, phone, email, or college name
    if (query.q) {
      const searchTerm = `%${query.q}%`;
      whereCondition[Op.or] = [
        { student_name: { [Op.iLike]: searchTerm } },
        { student_phone_no: { [Op.iLike]: searchTerm } },
        { student_email: { [Op.iLike]: searchTerm } },
      ];
    }

    // Optional pagination
    const limit = parseInt(query.limit, 10) || null;
    const page = parseInt(query.page, 10) || 1;
    const offset = limit ? (page - 1) * limit : null;

    const queryOptions = {
      where: whereCondition,
      include: [
        {
          model: College,
          as: "referralCollege",
          attributes: ["name", "slug", "college_logo"],
          include: [
            {
              model: CollegeAddress,
              as: "address",
              attributes: ["country", "district", "city", "street", "postal_code"],
              required: false,
            },
            {
              model: CollegeContact,
              as: "contacts",
              attributes: ["contact_number"],
              required: false,
            },
          ],
        },
        this.programInclude(),
      ],
      order: [["createdAt", "DESC"]],
    };

    // If pagination is requested, use findAndCountAll
    if (limit) {
      queryOptions.limit = limit;
      queryOptions.offset = offset;

      const { count, rows: referrals } = await Referral.findAndCountAll(queryOptions);
      return {
        items: this.formatReferralsWithProgram(referrals),
        pagination: {
          total: count,
          page,
          limit,
          totalPages: Math.ceil(count / limit),
        },
      };
    }

    // No pagination - return all (backward compatible)
    const referrals = await Referral.findAll(queryOptions);
    return this.formatReferralsWithProgram(referrals);
  }

  async getApplicationsByType(type) {
    this.validateApplicationType(type);
    return Referral.findAll({
      where: { application_type: type },
      include: [],
    });
  }

  async getCollegeApplications(college_id) {
    await this.ensureCollegeExists(college_id);
    return Referral.findAll({
      where: { college_id },
      include: [
        {
          model: College,
          as: "referralCollege",
          attributes: ["name", "slug"],
        },
        this.programInclude(),
      ],
      order: [["createdAt", "DESC"]],
    }).then((referrals) => this.formatReferralsWithProgram(referrals));
  }

  async getInstitutionApplications(user) {
    // Fetch the full user from database to get college_id
    const fullUser = await UserModel.findByPk(user?.id || user?.user_id);

    if (!fullUser) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    // Handle both camelCase (collegeId) and snake_case (college_id) field names
    const collegeId = fullUser.collegeId

    if (!collegeId) {
      const error = new Error("User is not associated with a college");
      error.status = 400;
      throw error;
    }

    const referrals = await Referral.findAll({
      where: { college_id: collegeId },
      include: [
        {
          model: College,
          as: "referralCollege",
          attributes: ["name", "slug"],
        },
        this.programInclude(),
      ],
      order: [["createdAt", "DESC"]],
    });

    return this.formatReferralsWithProgram(referrals);
  }

  async getCollegeApplicationsByType(college_id, type) {
    this.validateApplicationType(type);
    await this.ensureCollegeExists(college_id);
    return Referral.findAll({
      where: { college_id, application_type: type },
      include: [],
    });
  }

  validateApplicationType(type) {
    if (!["self", "referred"].includes(type)) {
      const error = new Error("Invalid application type");
      error.status = 400;
      throw error;
    }
  }

  async ensureCollegeExists(college_id) {
    const college = await College.findByPk(college_id);
    if (!college) {
      const error = new Error("College not found");
      error.status = 404;
      throw error;
    }
  }

  async updateStatus(id, status, remarks = null) {
    const allowedStatuses = ["IN_PROGRESS", "ACCEPTED", "REJECTED"];
    if (!allowedStatuses.includes(status)) {
      const error = new Error("Invalid status value");
      error.status = 400;
      throw error;
    }

    const referral = await Referral.findByPk(id);

    if (!referral) {
      const error = new Error("Referral not found");
      error.status = 404;
      throw error;
    }

    referral.status = status;
    if (remarks !== null && remarks !== undefined) {
      referral.remarks = remarks;
    }
    await referral.save();

    return referral;
  }

  async deleteReferral(id, user = null) {
    const referral = await Referral.findByPk(id);

    if (!referral) {
      const error = new Error("Referral not found");
      error.status = 404;
      throw error;
    }

    // If user is provided, check if they own this referral (for students)
    if (user) {
      const userRoles = roleHelper(user?.role);
      // If user is a student (not admin/editor/agent/consultancy), they can only delete their own referrals
      if (!userRoles?.admin && !userRoles?.editor && !userRoles?.agent && !userRoles?.consultancy) {
        if (referral.applying_student_id !== user.id) {
          const error = new Error("You can only delete your own applications");
          error.status = 403;
          throw error;
        }
      }
    }

    await referral.destroy();
  }

  async getTopAgents(limit = 5) {
    // Fetch referral point from Config table
    const referralPointConfig = await Config.findOne({
      where: { type: "referral_point" },
    });

    // Default to 10 if not configured
    const referralPoint = referralPointConfig
      ? parseFloat(referralPointConfig.value) || 10
      : 10;

    const referralRows = await Referral.findAll({
      where: {
        referring_agent_id: { [Op.ne]: null },
        application_type: "referred",
      },
      attributes: ["referring_agent_id"],
    });
    const countByAgent = new Map();
    for (const referral of referralRows) {
      countByAgent.set(
        referral.referring_agent_id,
        (countByAgent.get(referral.referring_agent_id) ?? 0) + 1,
      );
    }
    const agentStats = [...countByAgent]
      .map(([referring_agent_id, referral_count]) => ({
        referring_agent_id,
        referral_count,
      }))
      .sort((a, b) => b.referral_count - a.referral_count)
      .slice(0, Number(limit));

    // Get agent IDs and fetch user details
    const agentIds = agentStats.map((stat) => stat.referring_agent_id);
    const agents = await UserModel.findAll({
      where: { id: { [Op.in]: agentIds } },
      attributes: ["id", "firstName", "lastName", "email"],
    });

    // Create a map for quick lookup
    const agentMap = new Map(agents.map((agent) => [agent.id, agent]));

    // Calculate scores and format response
    const topAgents = agentStats.map((stat) => {
      const referralCount = Number.parseInt(stat.referral_count || 0, 10);
      const totalScore = referralCount * referralPoint;
      const agent = agentMap.get(stat.referring_agent_id);

      return {
        referring_agent_id: stat.referring_agent_id,
        agent: agent
          ? {
            id: agent.id,
            firstName: agent.firstName,
            lastName: agent.lastName,
            email: agent.email,
            fullName: `${agent.firstName || ""} ${agent.lastName || ""}`.trim(),
          }
          : null,
        referralCount,
        totalScore,
      };
    });

    return {
      topAgents,
      referralPoint,
    };
  }
}

export default ReferralService;
