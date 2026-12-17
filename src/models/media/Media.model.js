import { DataTypes, Model, modelRegistry } from "../../utils/mongoose-orm.js";

class Media extends Model {}

Media.init(
  {
    title: { type: DataTypes.STRING, allowNull: false },
    fileName: {
      type: DataTypes.STRING,
      field: "file_name",
      allowNull: false,
    },
    url: { type: DataTypes.STRING, allowNull: false },
    mimeType: { type: DataTypes.STRING, field: "mime_type" },
    size: { type: DataTypes.INTEGER },
    altText: { type: DataTypes.STRING, field: "alt_text" },
    description: { type: DataTypes.TEXT },
    authorId: { type: DataTypes.INTEGER, field: "author_id" },
    mediaType: {
      type: DataTypes.STRING,
      field: "media_type",
      defaultValue: "GENERAL",
    },
  },
  {
    modelName: "media",
    tableName: "media",
    timestamps: true,
    indexes: [
      { fields: { authorId: 1 } },
      { fields: { mediaType: 1 } },
    ],
  },
);

export default Media;
