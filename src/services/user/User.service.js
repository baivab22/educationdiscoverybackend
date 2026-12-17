import bcrypt from "bcryptjs";
import { Op } from "../../utils/mongoose-orm.js";
import { Parser } from "json2csv";

import UserModel from "../../models/users/User.model.js";
import StudentMembership from "../../models/student-membership/StudentMembership.model.js";
import { roleHelper } from "../../utils/RoleHelper.js";

const validRoles = new Set([
  "admin",
  "agent",
  "editor",
  "student",
  "institution",
  "consultancy",
]);

const roleFilterCondition = (roles) => {
  const conditions = roles
    .split(",")
    .map((item) => item.trim())
    .filter((item) => validRoles.has(item))
    .map((item) => ({ [`roles.${item}`]: { [Op.in]: [true, "true"] } }));
  return conditions.length
    ? { [Op.or]: conditions }
    : { id: { [Op.in]: [] } };
};

class UserService {
  async listUsers(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 10;
    const sort = (query.sort || "desc").toUpperCase();
    const search = query.q;
    const role = query.role;

    const whereConditions = [];

    if (search) {
      whereConditions.push({
        [Op.or]: [
          { email: { [Op.like]: `%${search}%` } },
          { firstName: { [Op.like]: `%${search}%` } },
        ],
      });
    }

    // Filter by role if provided
    if (role) {
      whereConditions.push(roleFilterCondition(role));
    }

    // Filter by education level if provided
    if (query.education_level) {
      const levels = query.education_level.split(",").map((l) => l.trim()).filter(Boolean);
      if (levels.length > 0) {
        whereConditions.push({
          educationLevel: { [Op.in]: levels },
        });
      }
    }

    const whereCondition =
      whereConditions.length > 0 ? { [Op.and]: whereConditions } : {};

    const offset = (page - 1) * limit;

    const { count: totalCount, rows: items } = await UserModel.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", sort]],
      distinct: true,
      limit,
      offset,
      attributes: { exclude: ["password", "otp", "otpExpiresAt"] },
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

  async listPendingAgents(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 20;
    const offset = (page - 1) * limit;

    const { count: totalCount, rows: items } = await UserModel.findAndCountAll({
      where: { pendingRoles: "agent" },
      order: [["createdAt", "DESC"]],
      distinct: true,
      limit,
      offset,
      attributes: { exclude: ["password", "otp", "otpExpiresAt"] },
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

  async getUserProfile(userId) {
    const user = await UserModel.findByPk(userId, {
      attributes: { exclude: ["password"] },
    });

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    // A member is anyone who currently holds an APPROVED membership. The profile
    // uses this to render the verified badge, and the materials library uses the
    // same rule to unlock premium downloads.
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
      attributes: ["id", "membership_type", "start_date", "end_date"],
      order: [["createdAt", "DESC"]],
    });

    const profile = user.get({ plain: true });
    profile.isMember = Boolean(membership);
    profile.membership = membership
      ? {
          id: membership.id,
          membership_type: membership.membership_type,
          start_date: membership.start_date,
          end_date: membership.end_date,
        }
      : null;

    return profile;
  }

  async exportUsers(query = {}) {
    const limit = parseInt(query.limit, 10) || 100;
    const startDate = query.start_date;
    const endDate = query.end_date;
    const roleFilter = query.role;
    const educationLevelFilter = query.education_level;

    const whereConditions = [];

    if (startDate || endDate) {
      const createdAtFilter = {};
      if (startDate) {
        const startOfDay = new Date(startDate);
        startOfDay.setHours(0, 0, 0, 0);
        createdAtFilter[Op.gte] = startOfDay;
      }
      if (endDate) {
        const endOfDay = new Date(endDate);
        endOfDay.setHours(23, 59, 59, 999);
        createdAtFilter[Op.lte] = endOfDay;
      }
      whereConditions.push({ createdAt: createdAtFilter });
    }

    if (roleFilter) {
      whereConditions.push(roleFilterCondition(roleFilter));
    }

    if (educationLevelFilter) {
      const levels = educationLevelFilter.split(",").map((l) => l.trim()).filter(Boolean);
      if (levels.length > 0) {
        whereConditions.push({
          educationLevel: { [Op.in]: levels },
        });
      }
    }

    const whereCondition =
      whereConditions.length > 0 ? { [Op.and]: whereConditions } : {};

    const userDocuments = await UserModel.findAll({
      where: whereCondition,
      limit,
      order: [["createdAt", "DESC"]],
      attributes: [
        "firstName",
        "middleName",
        "lastName",
        "email",
        "phoneNo",
        "educationLevel",
        "furtherEducationPlan",
        "createdAt",
      ],
    });
    const users = userDocuments.map((user) => {
      const userData = user.toJSON();
      return {
        ...userData,
        createdAt: userData.createdAt
          ? new Date(userData.createdAt).toISOString().slice(0, 10)
          : null,
      };
    });

    const fields = [
      { label: "First Name", value: "firstName" },
      { label: "Middle Name", value: "middleName" },
      { label: "Last Name", value: "lastName" },
      { label: "E-mail", value: "email" },
      { label: "Phone No.", value: "phoneNo" },
      { label: "Education Level", value: "educationLevel" },
      { label: "Future Plan", value: "furtherEducationPlan" },
      { label: "Registered Date", value: "createdAt" },
    ];

    const json2csvParser = new Parser({ fields });
    return json2csvParser.parse(users);
  }

  async deleteUser(userId, loggedInUser) {
    if (!userId) {
      const error = new Error("User ID is required");
      error.status = 400;
      throw error;
    }

    const loggedInUserRoles = roleHelper(loggedInUser?.role);
    const isAdmin = loggedInUserRoles?.admin;

    if (!isAdmin && loggedInUser?.id !== Number(userId)) {
      const error = new Error("You are not allowed to delete this account!");
      error.status = 403;
      throw error;
    }

    const user = await UserModel.findByPk(userId);

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    await user.destroy();
  }

  async updateUserProfile(userId, updates) {
    if (!userId) {
      const error = new Error("User ID is required");
      error.status = 400;
      throw error;
    }

    const user = await UserModel.findByPk(userId);

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    if (updates.password) {
      const saltRounds = 10;
      updates.password = await bcrypt.hash(updates.password, saltRounds);
    }

    await user.update(updates);
  }

  async updateUserDetails(userId, updates) {
    if (!userId) {
      const error = new Error("User ID is required");
      error.status = 400;
      throw error;
    }

    const user = await UserModel.findByPk(userId);

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }
    const changedValues = {};
    if (updates.firstName) {
      changedValues.firstName = updates.firstName;
    }
    if (updates.middleName) {
      changedValues.middleName = updates.middleName;
    }
    if (updates.lastName) {
      changedValues.lastName = updates.lastName;
    }
    if (updates.phoneNo) {
      changedValues.phoneNo = updates.phoneNo;
    }
    changedValues.profileImageUrl = updates.profileImageUrl;

    changedValues.cvUrl = updates.cvUrl;

    await UserModel.update(changedValues, { where: { id: userId } });
    return true;
  }

  async listPendingAgentRole(query = {}) {
    const role = query.role || "agent";
    let page = parseInt(query.page, 10) || 1;
    let limit = parseInt(query.limit, 10) || 10;
    const sort = query.sort?.toLowerCase() === "desc" ? "DESC" : "ASC";

    if (page < 1) page = 1;
    if (limit < 1 || limit > 100) limit = 10;

    const offset = (page - 1) * limit;

    const { count: totalCount, rows: items } = await UserModel.findAndCountAll({
      order: [["id", sort]],
      limit,
      offset,
      where: { pendingRoles: role },
      attributes: { exclude: ["password", "otp", "otpExpiresAt"] },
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

  async applyForAgentRole(payload, requester) {
    const userId = payload.user_id || requester?.id;

    if (!userId) {
      const error = new Error("User ID is required");
      error.status = 400;
      throw error;
    }

    const user = await UserModel.findByPk(userId);

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    let pendingRoles =
      typeof user.pendingRoles === "string"
        ? JSON.parse(user.pendingRoles)
        : user.pendingRoles;

    if (!Array.isArray(pendingRoles)) pendingRoles = [];

    if (pendingRoles.includes("agent")) {
      const error = new Error("You have already applied for the Agent role.");
      error.status = 400;
      throw error;
    }

    pendingRoles.push("agent");

    await user.update({ pendingRoles });
  }

  async reviewAgentRequest(payload, loggedInUser) {
    const { user_id, action } = payload;

    if (!loggedInUser) {
      const error = new Error("Unauthorized");
      error.status = 401;
      throw error;
    }

    const loggedInUserRoles = roleHelper(loggedInUser.role);

    if (!loggedInUserRoles?.admin) {
      const error = new Error(
        "Access denied. Only admins can review role requests.",
      );
      error.status = 403;
      throw error;
    }

    const user = await UserModel.findByPk(user_id);

    if (!user) {
      const error = new Error("User not found");
      error.status = 404;
      throw error;
    }

    let roles =
      typeof user.roles === "string" ? JSON.parse(user.roles) : user.roles;
    let pendingRoles =
      typeof user.pendingRoles === "string"
        ? JSON.parse(user.pendingRoles)
        : user.pendingRoles;

    if (!Array.isArray(pendingRoles)) pendingRoles = [];
    if (!roles || typeof roles !== "object") roles = {};

    if (!pendingRoles.includes("agent")) {
      const error = new Error("No pending Agent role request found.");
      error.status = 400;
      throw error;
    }

    if (action === "approve") {
      roles.agent = true;
      pendingRoles = pendingRoles.filter((role) => role !== "agent");
    } else if (action === "reject") {
      pendingRoles = pendingRoles.filter((role) => role !== "agent");
    } else {
      const error = new Error("Invalid action. Use 'approve' or 'reject'.");
      error.status = 400;
      throw error;
    }

    await user.update({ roles, pendingRoles });
    return user;
  }

  async createCollegeCredentials(payload) {
    const { firstName, lastName, email, password, phoneNo, collegeId } =
      payload;

    if (!firstName || !lastName || !email || !password || !phoneNo) {
      const error = new Error("All fields are required");
      error.status = 400;
      throw error;
    }

    // Check if a user for this college already exists
    const existingCollegeUser = await UserModel.findOne({
      where: {
        collegeId: collegeId,
        "roles.institution": { [Op.in]: [true, "true"] },
      },
    });

    // Check if email is already used by ANOTHER user
    const emailCondition = { email };
    if (existingCollegeUser) {
      emailCondition.id = { [Op.ne]: existingCollegeUser.id };
    }
    const emailInUse = await UserModel.findOne({ where: emailCondition });
    if (emailInUse) {
      const error = new Error("User with this email already exists");
      error.status = 400;
      throw error;
    }

    // Check if phone is already used by ANOTHER user
    const phoneCondition = { phoneNo };
    if (existingCollegeUser) {
      phoneCondition.id = { [Op.ne]: existingCollegeUser.id };
    }
    const phoneInUse = await UserModel.findOne({ where: phoneCondition });
    if (phoneInUse) {
      const error = new Error("User with this phone number already exists");
      error.status = 400;
      throw error;
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    if (existingCollegeUser) {
      // Update existing user
      await existingCollegeUser.update({
        firstName,
        lastName,
        email,
        password: hashedPassword,
        phoneNo,
        roles: { institution: true },
        createdByAdmin: true,
      });
      return existingCollegeUser;
    } else {
      // Create new user
      const user = await UserModel.create({
        firstName,
        lastName,
        email,
        password: hashedPassword,
        phoneNo,
        roles: { institution: true },
        createdByAdmin: true,
        collegeId: collegeId || null,
      });
      return user;
    }
  }

  async createConsultancyCredentials(payload) {
    const { firstName, lastName, email, password, phoneNo, consultancyId } =
      payload;

    if (!firstName || !lastName || !email || !password || !phoneNo) {
      const error = new Error("All fields are required");
      error.status = 400;
      throw error;
    }

    // Check if a user for this consultancy already exists
    const existingConsultancyUser = await UserModel.findOne({
      where: {
        consultancyId: consultancyId,
        "roles.consultancy": { [Op.in]: [true, "true"] },
      },
    });

    // Check if email is already used by ANOTHER user
    const emailCondition = { email };
    if (existingConsultancyUser) {
      emailCondition.id = { [Op.ne]: existingConsultancyUser.id };
    }
    const emailInUse = await UserModel.findOne({ where: emailCondition });
    if (emailInUse) {
      const error = new Error("User with this email already exists");
      error.status = 400;
      throw error;
    }

    // Check if phone is already used by ANOTHER user
    const phoneCondition = { phoneNo };
    if (existingConsultancyUser) {
      phoneCondition.id = { [Op.ne]: existingConsultancyUser.id };
    }
    const phoneInUse = await UserModel.findOne({ where: phoneCondition });
    if (phoneInUse) {
      const error = new Error("User with this phone number already exists");
      error.status = 400;
      throw error;
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    if (existingConsultancyUser) {
      // Update existing user
      await existingConsultancyUser.update({
        firstName,
        lastName,
        email,
        password: hashedPassword,
        phoneNo,
        roles: { consultancy: true }, // Ensure role is set
        createdByAdmin: true,
      });
      return existingConsultancyUser;
    } else {
      // Create new user
      const user = await UserModel.create({
        firstName,
        lastName,
        email,
        password: hashedPassword,
        phoneNo,
        roles: { consultancy: true },
        createdByAdmin: true,
        consultancyId: consultancyId || null,
      });
      return user;
    }
  }
}

export default UserService;
