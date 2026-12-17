import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";

class CollegeRanking extends Model {}

CollegeRanking.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    degree_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "degrees",
        key: "id",
      },
    },
    college_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "colleges_schools",
        key: "id",
      },
    },
    rank: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
  },
  {
    modelRegistry,
    modelName: "college_rankings",
    tableName: "college_rankings",
    timestamps: true,
    freezeTableName: true,
    indexes: [
      {
        unique: true,
        fields: ["degree_id", "college_id"],
        name: "unique_degree_college",
      },
      {
        fields: ["degree_id", "rank"],
      },
    ],
  },
);

export default CollegeRanking;
