import UserModel from "../../models/users/User.model.js";
import College from "../../models/college/College.model.js";
import Event from "../../models/events/Event.model.js";
import Referral from "../../models/referral/Referral.model.js";
import { University } from "../../models/university/University.model.js";
import Consultancy from "../../models/consultancy/Consultancy.model.js";
import Blog from "../../models/blogs/Blog.model.js";
import Material from "../../models/materials/Material.model.js";
import { Op } from "../../utils/mongoose-orm.js";

class AnalyticsService {
  async getAdminOverview(query = {}) {
    const [
      totalUsers,
      totalColleges,
      totalEvents,
      totalReferrals,
      totalAgents,
      totalUniversities,
      totalConsultancies,
      totalBlogs,
      totalSchools,
      totalMaterials,
    ] = await Promise.all([
      UserModel.count(),
      College.count({
        where: {
          institute_level: { [Op.notIn]: ["School"], [Op.ne]: null },
        },
      }),
      Event.count(),
      Referral.count(),
      UserModel.count({
        where: { "roles.agent": true },
      }),
      University.count(),
      Consultancy.count(),
      Blog.count(),
      College.count({
        where: { institute_level: { [Op.contains]: "School" } },
      }),
      Material.count(),
    ]);

    const educationalInstitutions = [
      { name: "Colleges", value: totalColleges },
      { name: "Universities", value: totalUniversities },
      { name: "Consultancies", value: totalConsultancies },
    ];

    const enrollmentData = await this.getEnrollmentGrowth(query);

    return {
      totalUsers,
      totalColleges,
      totalEvents,
      totalReferrals,
      totalAgents,
      totalUniversities,
      totalConsultancies,
      totalBlogs,
      totalSchools,
      totalMaterials,
      educationalInstitutions,
      ...enrollmentData,
    };
  }

  async getEnrollmentGrowth(query = {}) {
    const users = await UserModel.findAll({
      attributes: ["createdAt", "roles"],
    });
    const currentYear = new Date().getFullYear();
    const availableYears = [
      ...new Set(
        users
          .map((user) => new Date(user.createdAt).getFullYear())
          .filter(Number.isFinite),
      ),
    ].sort((a, b) => b - a);
    if (availableYears.length === 0) availableYears.push(currentYear);

    // Get selected years from query, default to current year if not provided
    let selectedYears = query.years
      ? Array.isArray(query.years)
        ? query.years.map((y) => parseInt(y, 10))
        : [parseInt(query.years, 10)]
      : [currentYear];

    // Ensure selected years are valid
    selectedYears = selectedYears.filter((year) =>
      availableYears.includes(year),
    );

    // If no valid years selected, use current year (or first available year)
    if (selectedYears.length === 0) {
      selectedYears =
        availableYears.length > 0 ? [availableYears[0]] : [currentYear];
    }

    // Get enrollment data for all selected years
    const enrollmentDataByYear = selectedYears.map((year) => {
      const monthCounts = new Map();
      for (const user of users) {
        const joined = new Date(user.createdAt);
        if (joined.getFullYear() !== year) continue;
        const monthNum = joined.getMonth() + 1;
        const counts = monthCounts.get(monthNum) ?? {
          student: 0,
          institution: 0,
          agent: 0,
          consultancy: 0,
        };
        for (const role of Object.keys(counts)) {
          if (user.roles?.[role] === true || user.roles?.[role] === "true")
            counts[role] += 1;
        }
        monthCounts.set(monthNum, counts);
      }
      return {
        year,
        data: [...monthCounts].map(([month_num, counts]) => ({
          month_num,
          ...counts,
        })),
      };
    });

    const monthMap = {
      1: "Jan",
      2: "Feb",
      3: "Mar",
      4: "Apr",
      5: "May",
      6: "Jun",
      7: "Jul",
      8: "Aug",
      9: "Sep",
      10: "Oct",
      11: "Nov",
      12: "Dec",
    };

    const enrollmentGrowth = Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const monthData = { name: monthMap[monthNum] };

      enrollmentDataByYear.forEach(({ year, data }) => {
        const monthEntry = data.find((item) => item.month_num === monthNum);
        monthData[`student_${year}`] = monthEntry
          ? parseInt(monthEntry.student || 0, 10)
          : 0;
        monthData[`institution_${year}`] = monthEntry
          ? parseInt(monthEntry.institution || 0, 10)
          : 0;
        monthData[`agent_${year}`] = monthEntry
          ? parseInt(monthEntry.agent || 0, 10)
          : 0;
        monthData[`consultancy_${year}`] = monthEntry
          ? parseInt(monthEntry.consultancy || 0, 10)
          : 0;
        monthData[`enrolled_${year}`] =
          monthData[`student_${year}`] +
          monthData[`institution_${year}`] +
          monthData[`agent_${year}`] +
          monthData[`consultancy_${year}`];
      });

      return monthData;
    });

    return {
      enrollmentGrowth,
      availableYears:
        availableYears.length > 0 ? availableYears : [currentYear],
      selectedYears,
    };
  }
}

export default AnalyticsService;
