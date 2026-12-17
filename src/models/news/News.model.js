import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";


class News extends Model { }

News.init(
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
    slug: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },


    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    meta_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    college_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "colleges_schools",
        key: "id",
      },
      onDelete: "SET NULL",
    },
    school_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "colleges_schools",
        key: "id",
      },
      onDelete: "SET NULL",
    },
    consultancy_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "consultancies",
        key: "id",
      },
      onDelete: "SET NULL",
    },
    category: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "categories",
        key: "id",
      },
      onDelete: "SET NULL",
    },
    featured_image: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    pdf_file: {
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

    status: {
      type: DataTypes.ENUM("draft", "published", "archived"),
      allowNull: false,
      defaultValue: "draft",
    },
    createdAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
    updatedAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
      onUpdate: DataTypes.NOW,
    },
  },
  {
    modelRegistry,
    modelName: "news",
    freezeTableName: true,
    timestamps: true,
  }
);

export default News;
