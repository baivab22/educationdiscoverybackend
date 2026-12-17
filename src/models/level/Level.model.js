// tag.model.js
import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";

class Level extends Model {}

Level.init(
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
      unique: true,
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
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
    meta_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    modelRegistry,
    modelName: "levels",
    freezeTableName: true,
    timestamps: true,
  },
);

export default Level;
