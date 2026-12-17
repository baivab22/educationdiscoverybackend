import { DataTypes } from "../../utils/mongoose-orm.js";
import { modelRegistry } from "../../utils/mongoose-orm.js";

import Level from "../level/Level.model.js";
import Program from "../program/Program.model.js";
import Degree from "../degree/Degree.model.js";

export const University = modelRegistry.define(
  "University",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    fullname: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true, // Enforce unique slug
    },
    country: {
      type: DataTypes.STRING,
    },
    state: {
      type: DataTypes.STRING,
    },
    city: {
      type: DataTypes.STRING,
    },
    street: {
      type: DataTypes.STRING,
    },
    postal_code: {
      type: DataTypes.STRING,
    },
    date_of_establish: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    type_of_institute: {
      type: DataTypes.ENUM("Public", "Private"),
    },
    qs_ranking: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    the_ranking: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    // This is for the order of the university in the website
    order_no_for_website: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
      field: "order_no_for_website",
    },
    author_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "mu_users",
        key: "id",
      },
    },
    description: {
      type: DataTypes.TEXT,
    },
    meta_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    logo: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    featured_image: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    videos: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    map: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    status: {
      type: DataTypes.ENUM("draft", "published", "archived"),
      allowNull: false,
      defaultValue: "published",
    },
  },
  {
    tableName: "university",
    timestamps: true,
  },
);

export const UniversityContact = modelRegistry.define(
  "UniversityContact",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    faxes: {
      type: DataTypes.STRING,
    },
    poboxes: {
      type: DataTypes.STRING,
    },
    email: {
      type: DataTypes.STRING,
    },
    phone_number: {
      type: DataTypes.STRING,
    },
    website_url: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    university_id: {
      type: DataTypes.INTEGER,
      references: {
        model: University,
        key: "id",
      },
      onDelete: "CASCADE",
    },
  },
  {
    tableName: "university_contact",
    timestamps: false,
  },
);

export const UniversityLevel = modelRegistry.define(
  "UniversityLevel",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    university_id: {
      type: DataTypes.INTEGER,
      references: {
        model: University,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    level_id: {
      type: DataTypes.INTEGER,
      references: {
        model: Level,
        key: "id",
      },
    },
  },
  {
    tableName: "university_levels",
    timestamps: false,
  },
);

export const UniversityProgram = modelRegistry.define(
  "UniversityProgram",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    university_id: {
      type: DataTypes.INTEGER,
      references: {
        model: University,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    degree_id: {
      type: DataTypes.INTEGER,
    },
    program_id: {
      type: DataTypes.INTEGER,
      references: {
        model: Program,
        key: "id",
      },
    },
  },
  {
    tableName: "university_degree_programs",
    timestamps: false,
  },
);

export const UniversityMember = modelRegistry.define(
  "UniversityMember",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    role: {
      type: DataTypes.STRING,
    },
    salutation: {
      type: DataTypes.STRING,
    },
    name: {
      type: DataTypes.STRING,
    },
    phone: {
      type: DataTypes.STRING,
    },
    email: {
      type: DataTypes.STRING,
    },
    university_id: {
      type: DataTypes.INTEGER,
      references: {
        model: University,
        key: "id",
      },
      onDelete: "CASCADE",
    },
  },
  {
    tableName: "university_members",
    timestamps: false,
  },
);

export const UniversityGallery = modelRegistry.define(
  "UniversityGallery",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    image_url: {
      type: DataTypes.STRING,
    },
    university_id: {
      type: DataTypes.INTEGER,
      references: {
        model: University,
        key: "id",
      },
      onDelete: "CASCADE",
    },
  },
  {
    tableName: "university_gallery",
    timestamps: false,
  },
);

// Define Associations (Important!)
University.hasOne(UniversityContact, {
  as: "contact",
  foreignKey: "university_id",
}); // 'contact' is the alias
UniversityContact.belongsTo(University, {
  as: "university",
  foreignKey: "university_id",
});

University.hasMany(UniversityLevel, {
  as: "levels",
  foreignKey: "university_id",
});
UniversityLevel.belongsTo(University, {
  as: "university",
  foreignKey: "university_id",
});
University.hasMany(UniversityProgram, {
  as: "university_programs",
  foreignKey: "university_id",
});
UniversityProgram.belongsTo(University, {
  as: "university",
  foreignKey: "university_id",
});
UniversityProgram.belongsTo(Program, {
  as: "program",
  foreignKey: "program_id",
});
Program.hasMany(UniversityProgram, {
  as: "university_programs",
  foreignKey: "program_id",
});
UniversityProgram.belongsTo(Degree, {
  as: "degree",
  foreignKey: "degree_id",
});
Degree.hasMany(UniversityProgram, {
  as: "university_programs",
  foreignKey: "degree_id",
});
University.hasMany(UniversityMember, {
  as: "members",
  foreignKey: "university_id",
});
UniversityMember.belongsTo(University, {
  as: "university",
  foreignKey: "university_id",
});

University.hasMany(UniversityGallery, {
  as: "gallery",
  foreignKey: "university_id",
});
UniversityGallery.belongsTo(University, {
  as: "university",
  foreignKey: "university_id",
});
