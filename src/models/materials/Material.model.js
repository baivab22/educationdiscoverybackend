import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";
import Category from "../category/Category.model.js";

class Material extends Model { }

Material.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    file_url: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    author: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "mu_users",
        key: "id",
      },
      onDelete: "CASCADE",
    },
    category_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "categories",
        key: "id",
      },
      onDelete: "SET NULL",
    },
    position: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    // Premium materials are locked to active (APPROVED) members. Non-members can
    // still see the material listed, but its file URL is withheld by the service.
    is_premium: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // SEO-friendly URL for a material. Older rows without a slug fall back to a
    // generated one derived from the title and id.
    slug: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    // Required for new resources; nullable legacy documents browse under General.
    period: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    // Notes, syllabus, question papers, etc. Legacy rows are inferred from the
    // title by the taxonomy helper.
    resource_type: {
      type: DataTypes.ENUM(
        "CHAPTERS",
        "SYLLABUS",
        "QUESTION_BANKS",
        "QUESTIONS",
        "TEXT_BOOK",
        "PRACTICAL",
        "VIVA",
        // Legacy values kept so older rows remain valid until re-saved.
        "NOTES",
        "QUESTION_PAPER",
        "SOLUTION",
        "TEXTBOOK",
        "OTHER",
      ),
      allowNull: true,
      defaultValue: "CHAPTERS",
    },
  },
  {
    modelRegistry,
    modelName: "materials",
    freezeTableName: true,
    timestamps: true,
    indexes: [
      { fields: ["slug"] },
      { fields: ["category_id", "resource_type"] },
    ],
  }
);

// Define associations
Material.belongsTo(Category, {
  foreignKey: "category_id",
  as: "category",
});

Category.hasMany(Material, {
  foreignKey: "category_id",
  as: "materials",
});

export default Material;
