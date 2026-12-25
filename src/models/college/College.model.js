import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";

class College extends Model {}

College.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false, unique: true },
    slug: { type: DataTypes.STRING, allowNull: false, unique: true },
    institute_type: {
      type: DataTypes.ENUM("Public", "Private", "Community", "Technical"),
      allowNull: false,
    },
    institute_level: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: [],
      field: "institute_level",
    },
    website_url: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    featured_img: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "",
    },
    college_logo: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "",
    },
    college_broucher: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "",
    },
    author_id: { type: DataTypes.INTEGER, allowNull: false },
    google_map_url: { type: DataTypes.TEXT },

    map_type: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    content: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: "",
    },
    faqs: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: [],
      field: "faqs",
    },

    order_no_for_website: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
      field: "order_no_for_website",
    },
    status: {
      type: DataTypes.ENUM("draft", "published", "archived"),
      allowNull: false,
      defaultValue: "published",
    },
    is_referable: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    is_verified: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    metaDescription: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "meta_description",
    },
    fee_structure: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    placement: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    scholarship: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    modelRegistry,
    modelName: "colleges_schools",
    tableName: "colleges_schools",
    timestamps: true,
    freezeTableName: true,
  },
);

export default College;
