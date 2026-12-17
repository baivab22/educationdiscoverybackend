import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";

class Program extends Model {}

Program.init(
  {
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    code: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },

    author: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    duration: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    credits: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    level_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    language: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    eligibility_criteria: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    fee: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    scholarship_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    curriculum: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    learning_outcomes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    delivery_type: {
      type: DataTypes.ENUM("Full-time", "Part-time", "Online", "Hybrid"),
      allowNull: true,
    },

    delivery_mode: {
      type: DataTypes.ENUM("On-campus", "Remote", "Blended"),
      allowNull: true,
    },

    careers: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    exam_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    stream_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "streams",
        key: "id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    status: {
      type: DataTypes.ENUM("draft", "published"),
      allowNull: false,
      defaultValue: "published",
    },
    meta_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    modelRegistry,
    timestamps: true,
    modelName: "programs",
    tableName: "programs",
    freezeTableName: true,
  },
);

export default Program;
