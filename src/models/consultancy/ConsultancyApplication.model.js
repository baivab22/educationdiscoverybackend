import { DataTypes, Model } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";
import Consultancy from "./Consultancy.model.js";
import User from "../users/User.model.js";

class ConsultancyApplication extends Model { }

ConsultancyApplication.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    consultancy_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: Consultancy,
        key: "id",
      },
    },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    agent_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    student_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    student_phone_no: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    student_email: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    student_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("IN_PROGRESS", "ACCEPTED", "REJECTED"),
      allowNull: false,
      defaultValue: "IN_PROGRESS",
    },
    remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    modelRegistry,
    timestamps: true,
    freezeTableName: true,
    modelName: "consultancy_applications",
  }
);

// Associations
ConsultancyApplication.belongsTo(Consultancy, {
  foreignKey: "consultancy_id",
  as: "consultancy",
});

Consultancy.hasMany(ConsultancyApplication, {
  foreignKey: "consultancy_id",
  as: "applications",
});

ConsultancyApplication.belongsTo(User, {
  foreignKey: "student_id",
  as: "student",
});

ConsultancyApplication.belongsTo(User, {
  foreignKey: "agent_id",
  as: "agent",
});

export default ConsultancyApplication;
