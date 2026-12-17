import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";
import College from "./College.model.js";

class CollegeAddress extends Model {}

CollegeAddress.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    college_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: College, key: "id" },
      onDelete: "CASCADE",
    },
    country: { type: DataTypes.STRING },
    district: { type: DataTypes.STRING },
    city: { type: DataTypes.STRING },
    street: { type: DataTypes.STRING },
    postal_code: { type: DataTypes.STRING },
  },
  { modelRegistry, modelName: "college_address", timestamps: false }
);

College.hasOne(CollegeAddress, { foreignKey: "college_id", as: "address" });

export default CollegeAddress;
