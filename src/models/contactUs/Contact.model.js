import { DataTypes, Model } from "../../utils/mongoose-orm.js";

import { modelRegistry } from "../../utils/mongoose-orm.js";

class ContactUs extends Model { }

ContactUs.init(
  {
    id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      autoIncrement: true,
      primaryKey: true,
    },
    fullname: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    phone: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    subject: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "unread",
    },
  },
  {
    modelRegistry,
    timestamps: true,
    modelName: "contact_us",
    tableName: "contact_us",
    freezeTableName: true,
  }
);

export default ContactUs;
