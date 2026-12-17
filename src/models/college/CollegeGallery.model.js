import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";
import College from "./College.model.js";

class CollegeGallery extends Model {}

CollegeGallery.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    college_id: {
      type: DataTypes.INTEGER,
      references: {
        model: College,
        key: "id",
      },
    },
    file_type: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    file_url: {
      type: DataTypes.STRING,
      allowNull: false,
    },
  },
  {
    modelRegistry,
    modelName: "college_gallery",
    timestamps: false,
    freezeTableName: true,
  }
);

export default CollegeGallery;
