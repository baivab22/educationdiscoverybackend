import mongoose from "mongoose";

const op = (name) => Symbol.for(`mongoose-orm.${name}`);

export const Op = Object.freeze(
  Object.fromEntries(
    [
      "and",
      "or",
      "not",
      "in",
      "notIn",
      "ne",
      "eq",
      "gt",
      "gte",
      "lt",
      "lte",
      "between",
      "like",
      "iLike",
      "substring",
      "contains",
    ].map((name) => [name, op(name)]),
  ),
);
const opNames = new Map(Object.entries(Op).map(([name, symbol]) => [symbol, name]));

const type = (name, args = []) => ({ __mongoType: name, args });
const parameterized = (name) =>
  Object.assign((...args) => type(name, args), { __mongoType: name, args: [] });
export const MongoOrder = Object.freeze({
  nullsLast: (field) => ({ __mongoOrder: "nullsLast", field }),
});

export const DataTypes = Object.freeze({
  STRING: parameterized("String"),
  TEXT: parameterized("String"),
  INTEGER: type("Number"),
  BIGINT: type("Number"),
  FLOAT: type("Number"),
  DOUBLE: type("Number"),
  DECIMAL: parameterized("Number"),
  TINYINT: type("Number"),
  BOOLEAN: type("Boolean"),
  DATE: type("Date"),
  JSON: type("Mixed"),
  UUID: type("String"),
  NOW: type("Now"),
  ENUM: (...values) => type("Enum", values),
});

const associations = new Map();
const modelsByCollection = new Map();
const modelsByName = new Map();

const plainObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value);

const getId = (document) => {
  if (!document) return null;
  const value = typeof document.get === "function" ? document.get("id") : document.id;
  return value ?? document._id;
};

const projectionFor = (ModelClass, attributes) => {
  if (Array.isArray(attributes)) {
    const projection = Object.fromEntries(
      attributes
        .filter((attribute) => typeof attribute === "string")
        .map((attribute) => [mapAttributeName(ModelClass, attribute), 1]),
    );
    if (ModelClass._hasId) projection.id = 1;
    return projection;
  }
  if (plainObject(attributes) && Array.isArray(attributes.exclude)) {
    return Object.fromEntries(
      attributes.exclude.map((attribute) => [
        mapAttributeName(ModelClass, attribute),
        0,
      ]),
    );
  }
  return undefined;
};

const resolveThroughCollection = (association) => {
  if (association.through) return association.through;
  const throughOption = association._throughOption;
  const throughModel = throughOption?.model ?? throughOption;
  const resolved =
    typeof throughOption === "string"
      ? throughOption
      : throughOption?._collectionName ??
        throughOption?.collection?.collectionName ??
        throughModel?._collectionName ??
        throughModel?.collection?.collectionName ??
        (typeof throughModel === "string" ? throughModel : null);
  association.through = resolved;
  return resolved;
};

const decorateAssociations = (ModelClass, document) => {
  for (const association of associations.get(ModelClass) ?? []) {
    if (association.type !== "belongsToMany") continue;
    const alias = association.as[0].toUpperCase() + association.as.slice(1);
    const parentId = getId(document);
    const getCollection = () => {
      const through = resolveThroughCollection(association);
      if (!through) {
        throw new Error(
          `belongsToMany association '${association.as}' is missing a through collection`,
        );
      }
      return mongoose.connection.collection(through);
    };
    document[`set${alias}`] = async (ids) => {
      const collection = getCollection();
      await collection.deleteMany({
        [association.foreignKey]: parentId,
      });
      const rows = [...new Set((ids ?? []).map((item) => item?.id ?? item))]
        .filter((id) => id !== undefined && id !== null)
        .map((id) => ({
          [association.foreignKey]: parentId,
          [association.otherKey]: id,
        }));
      if (rows.length) await collection.insertMany(rows);
      return document;
    };
    const targetName = association.target.name;
    document[`remove${targetName}`] = async (id) => {
      const collection = getCollection();
      await collection.deleteOne({
        [association.foreignKey]: parentId,
        [association.otherKey]: id?.id ?? id,
      });
      return document;
    };
  }
};

const asObject = (document) =>
  typeof document?.toObject === "function"
    ? document.toObject({ virtuals: false, getters: false })
    : document;

const hasPostPredicate = (value) => {
  if (!value || typeof value !== "object") return false;
  return Reflect.ownKeys(value).some(
    (key) =>
      (typeof key === "string" && key.startsWith("$") && key.endsWith("$")) ||
      hasPostPredicate(value[key]),
  );
};

const mapAttributeName = (ModelClass, name) => {
  if (typeof name !== "string" || name.startsWith("$")) return name;
  const [head, ...tail] = name.split(".");
  const mapped =
    ModelClass._fieldAliases?.get(head) ??
    (head === "id" && ModelClass._hasId ? "id" : head);
  return [mapped, ...tail].join(".");
};

const likeExpression = (pattern, insensitive = true) => {
  const escaped = String(pattern)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${escaped}$`, insensitive ? "i" : "");
};

const convertWhere = (ModelClass, where = {}) => {
  if (!plainObject(where)) return where;

  const result = {};
  for (const key of Reflect.ownKeys(where)) {
    const value = where[key];
    if (typeof key === "symbol") {
      if (key === Op.and || key === Op.or || key === Op.not) {
        result[key === Op.and ? "$and" : key === Op.or ? "$or" : "$nor"] =
          Array.isArray(value)
            ? value.map((part) => convertWhere(ModelClass, part))
            : convertWhere(ModelClass, value);
      }
      continue;
    }
    if (key.startsWith("$") && key.endsWith("$")) continue;
    const mappedKey = mapAttributeName(ModelClass, key);

    if (plainObject(value)) {
      const operators = Reflect.ownKeys(value).map((operator) => [
        operator,
        value[operator],
      ]);
      const hasOperator = operators.some(([operator]) =>
        typeof operator === "symbol" && opNames.has(operator),
      );
      if (!hasOperator) {
        result[mappedKey] = convertWhere(ModelClass, value);
        continue;
      }

      const converted = {};
      for (const [operator, operand] of operators) {
        switch (opNames.get(operator)) {
          case "in":
            converted.$in = operand;
            break;
          case "notIn":
            converted.$nin = operand;
            break;
          case "ne":
            converted.$ne = operand;
            break;
          case "eq":
            converted.$eq = operand;
            break;
          case "gt":
            converted.$gt = operand;
            break;
          case "gte":
            converted.$gte = operand;
            break;
          case "lt":
            converted.$lt = operand;
            break;
          case "lte":
            converted.$lte = operand;
            break;
          case "between":
            converted.$gte = operand[0];
            converted.$lte = operand[1];
            break;
          case "like":
          case "iLike":
            converted.$regex = likeExpression(operand, true);
            break;
          case "substring":
            converted.$regex = likeExpression(`%${operand}%`, true);
            break;
          case "contains":
            if (Array.isArray(operand)) converted.$all = operand;
            else converted.$in = [operand];
            break;
          case "not":
            converted.$not = operand;
            break;
          default:
            converted[operator] = operand;
        }
      }
      result[mappedKey] = converted;
      continue;
    }
    result[mappedKey] = value;
  }

  return result;
};

const matchesValue = (actual, expected) => {
  if (plainObject(expected)) {
    const keys = Reflect.ownKeys(expected);
    if (!keys.some((key) => typeof key === "symbol")) {
      return (
        plainObject(actual) &&
        keys.every((key) => matchesValue(actual[key], expected[key]))
      );
    }
    return Reflect.ownKeys(expected).every((operator) => {
      const operand = expected[operator];
      switch (opNames.get(operator)) {
        case "in":
          return Array.isArray(actual)
            ? actual.some((item) => operand.includes(item))
            : operand.includes(actual);
        case "notIn":
          return Array.isArray(actual)
            ? actual.every((item) => !operand.includes(item))
            : !operand.includes(actual);
        case "ne":
          return Array.isArray(actual)
            ? !actual.includes(operand)
            : actual !== operand;
        case "eq":
          return Array.isArray(actual)
            ? actual.includes(operand)
            : actual === operand;
        case "gt":
          return actual > operand;
        case "gte":
          return actual >= operand;
        case "lt":
          return actual < operand;
        case "lte":
          return actual <= operand;
        case "between":
          return actual >= operand[0] && actual <= operand[1];
        case "like":
        case "iLike":
          return likeExpression(operand).test(actual ?? "");
        case "substring":
          return likeExpression(`%${operand}%`).test(actual ?? "");
        case "contains":
          return Array.isArray(actual)
            ? Array.isArray(operand)
              ? operand.every((item) => actual.includes(item))
              : actual.includes(operand)
            : false;
        default:
          return true;
      }
    });
  }
  if (Array.isArray(actual)) return actual.includes(expected);
  return actual === expected;
};

const matchesWhere = (value, where = {}, ModelClass) => {
  if (!plainObject(where)) return true;
  const document = asObject(value);
  for (const [key, expected] of Object.entries(where)) {
    if (key === Op.and) {
      if (!expected.every((part) => matchesWhere(document, part, ModelClass))) return false;
      continue;
    }
    if (key === Op.or) {
      if (!expected.some((part) => matchesWhere(document, part, ModelClass))) return false;
      continue;
    }
    if (key === Op.not) {
      if (matchesWhere(document, expected, ModelClass)) return false;
      continue;
    }
    if (key.startsWith("$") && key.endsWith("$")) {
      const path = key.slice(1, -1).split(".");
      const association = (associations.get(ModelClass) ?? []).find(
        (candidate) => candidate.as === path[0],
      );
      if (association && path.length > 1) {
        path[1] = mapAttributeName(association.target, path[1]);
      }
      const actual = valueAtPath(document, path.join("."));
      if (!matchesValue(actual, expected)) return false;
      continue;
    }
    if (
      !matchesValue(
        valueAtPath(document, mapAttributeName(ModelClass, key)),
        expected,
      )
    ) {
      return false;
    }
  }

  for (const symbol of [Op.and, Op.or, Op.not]) {
    if (!Object.hasOwn(where, symbol)) continue;
    if (
      symbol === Op.and &&
      !where[symbol].every((part) => matchesWhere(document, part, ModelClass))
    )
      return false;
    if (
      symbol === Op.or &&
      !where[symbol].some((part) => matchesWhere(document, part, ModelClass))
    )
      return false;
    if (symbol === Op.not && matchesWhere(document, where[symbol], ModelClass)) return false;
  }
  return true;
};

const schemaType = (attribute) => {
  const rawType = attribute?.type ?? attribute;
  const name = rawType?.__mongoType;
  const types = mongoose.Schema.Types;
  switch (name) {
    case "String":
    case "Enum":
      return String;
    case "Number":
      return Number;
    case "Boolean":
      return Boolean;
    case "Date":
      return Date;
    case "Mixed":
      return types.Mixed;
    case "Now":
      return Date;
    default:
      return types.Mixed;
  }
};

const schemaOptions = (attribute = {}) => {
  const options = { type: schemaType(attribute) };
  if (attribute.allowNull === false) options.required = true;
  if (attribute.unique) options.unique = true;
  if (attribute.defaultValue !== undefined) {
    options.default =
      attribute.defaultValue?.__mongoType === "Now"
        ? Date.now
        : Array.isArray(attribute.defaultValue)
          ? () => [...attribute.defaultValue]
          : plainObject(attribute.defaultValue)
            ? () => ({ ...attribute.defaultValue })
            : attribute.defaultValue;
  }
  if (attribute.type?.__mongoType === "Enum") {
    options.enum = attribute.type.args;
  }
  if (attribute.validate) {
    options.validate = Object.entries(attribute.validate).map(
      ([name, validator]) => {
        if (typeof validator === "function") {
          return { validator, message: "Invalid value" };
        }
        if (name === "isEmail" && validator === true) {
          return {
            validator: (value) =>
              value === null ||
              value === undefined ||
              /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
            message: "Invalid email address",
          };
        }
        throw new TypeError(`Unsupported validator "${name}"`);
      },
    );
  }
  return options;
};

const normalizeInput = (ModelClass, value = {}) => {
  const result = { ...value };
  for (const [field, attribute] of Object.entries(ModelClass._attributes ?? {})) {
    const physicalName = attribute.field;
    if (
      physicalName &&
      physicalName !== field &&
      Object.hasOwn(result, physicalName) &&
      !Object.hasOwn(result, field)
    ) {
      result[field] = result[physicalName];
      delete result[physicalName];
    }
    if (
      attribute.type?.__mongoType === "Mixed" &&
      typeof result[field] === "string"
    ) {
      try {
        result[field] = JSON.parse(result[field]);
      } catch {
        // Keep valid string values that are not serialized JSON.
      }
    }
  }
  return result;
};

const sessionOptions = (options = {}) => {
  const {
    transaction,
    where,
    attributes,
    include,
    order,
    offset,
    limit,
    raw,
    distinct,
    subQuery,
    group,
    having,
    paranoid,
    nest,
    ...rest
  } = options;
  if (transaction?.session) rest.session = transaction.session;
  return rest;
};

const findAssociation = (ModelClass, include) => {
  const name =
    include.as ??
    [...(associations.get(ModelClass) ?? [])].find(
      (association) => association.target === include.model,
    )?.as;
  return [...(associations.get(ModelClass) ?? [])].find(
    (association) => association.as === name,
  );
};

const projectDocument = (document, attributes) => {
  if (!Array.isArray(attributes) || !attributes.length) return document;
  const allowed = new Set(attributes);
  const plain = document.toObject({ virtuals: false });
  for (const key of Object.keys(plain)) {
    if (key !== "id" && !allowed.has(key)) delete plain[key];
  }
  return plain;
};

const populateIncludes = async (ModelClass, documents, includes = [], options = {}) => {
  if (!includes?.length) return documents;
  const list = Array.isArray(includes) ? includes : [includes];
  const retained = [];
  for (const document of documents) {
    let keep = true;
    for (const include of list) {
      if (!include?.model) continue;
      const association = findAssociation(ModelClass, include);
      if (!association) continue;

      let related;
      const parentId = getId(document);
      if (association.type === "belongsTo") {
        related = await association.target.findOne({
          where: { id: document[association.foreignKey] },
          attributes: include.attributes,
          transaction: options.transaction,
        });
      } else if (association.type === "belongsToMany") {
        const through = resolveThroughCollection(association);
        if (!through) {
          throw new Error(
            `belongsToMany association '${association.as}' is missing a through collection`,
          );
        }
        const collection = mongoose.connection.collection(through);
        const joinRows = await collection
          .find(
            { [association.foreignKey]: parentId },
            { session: options.transaction?.session },
          )
          .toArray();
        const ids = joinRows.map((row) => row[association.otherKey]);
        related = ids.length
          ? await association.target.findAll({
              where: { id: { [Op.in]: ids } },
              attributes: include.attributes,
              transaction: options.transaction,
            })
          : [];
      } else {
        const query = {
          where: { [association.foreignKey]: parentId },
          attributes: include.attributes,
          transaction: options.transaction,
        };
        related =
          association.type === "hasOne"
            ? await association.target.findOne(query)
            : await association.target.findAll(query);
      }

      const relatedList = Array.isArray(related)
        ? related
        : related
          ? [related]
          : [];
      if (include.include && relatedList.length) {
        await populateIncludes(
          association.target,
          relatedList,
          include.include,
          options,
        );
      }
      let filtered = include.where
        ? relatedList.filter((row) =>
            matchesWhere(row, include.where, association.target),
          )
        : relatedList;
      if ((include.required ?? Boolean(include.where)) && filtered.length === 0)
        keep = false;
      const value =
        association.type === "belongsTo" || association.type === "hasOne"
          ? filtered[0] ?? null
          : filtered;
      const alias = include.as ?? association.as;
      document.set(alias, value, { strict: false });
    }
    if (keep) retained.push(document);
  }
  return retained;
};

const sortOptions = (order, ModelClass) => {
  if (!Array.isArray(order)) return order;
  return Object.fromEntries(
    order
      .filter(
        (entry) =>
          entry.length === 2 &&
          (typeof entry[0] === "string" ||
            entry[0]?.__mongoColumn),
      )
      .map(([field, direction]) => {
        const name =
          typeof field === "string" ? field : field.__mongoColumn;
        return [
          mapAttributeName(ModelClass, name),
          String(direction).toUpperCase() === "DESC" ? -1 : 1,
        ];
      })
      .filter(([field]) => field),
  );
};

const orderEntry = (entry) => {
  const direction = entry.at(-1);
  const terms = entry.slice(0, -1);
  if (terms.length === 1 && terms[0]?.__mongoOrder === "nullsLast") {
    return { nullsLast: terms[0].field, direction };
  }
  const path = terms
    .map((term) =>
      typeof term === "string"
        ? term
        : term?.as ?? term?.__mongoColumn?.split(".").at(-1),
    )
    .filter(Boolean)
    .join(".");
  return { path, direction };
};

const valueAtPath = (object, path) => {
  const [head, ...tail] = path.split(".");
  const value = object?.[head];
  if (Array.isArray(value)) {
    const nested = value.map((item) =>
      tail.length ? valueAtPath(item, tail.join(".")) : item,
    );
    return nested
      .flat(Infinity)
      .filter((item) => item !== undefined)
      .sort()[0];
  }
  return tail.length ? valueAtPath(value, tail.join(".")) : value;
};

const compareByOrder = (rows, order, ModelClass) => {
  if (!Array.isArray(order)) return rows;
  return rows.sort((a, b) => {
    for (const entry of order) {
      const { nullsLast, path, direction } = orderEntry(entry);
      const descending = String(direction).toUpperCase() === "DESC";
      if (nullsLast) {
        const mappedPath = mapAttributeName(ModelClass, nullsLast);
        const aNull = valueAtPath(a, mappedPath) == null;
        const bNull = valueAtPath(b, mappedPath) == null;
        if (aNull !== bNull)
          return (aNull ? 1 : -1) * (descending ? -1 : 1);
        continue;
      }
      if (!path) continue;
      const mappedPath = mapAttributeName(ModelClass, path);
      const aValue = valueAtPath(a, mappedPath);
      const bValue = valueAtPath(b, mappedPath);
      if (aValue < bValue) return descending ? 1 : -1;
      if (aValue > bValue) return descending ? -1 : 1;
    }
    return 0;
  });
};

const decorateDocument = (ModelClass, document) => {
  if (!document || document.__mongoOrmDecorated) return document;
  Object.defineProperty(document, "__mongoOrmDecorated", { value: true });

  const originalGet = document.get.bind(document);
  const originalSave = document.save.bind(document);
  document.get = (key, ...args) =>
    plainObject(key) && key.plain
      ? document.toJSON()
      : originalGet(key, ...args);
  document.save = (options = {}) => originalSave(sessionOptions(options));
  document.update = async (values, options = {}) => {
    document.set(normalizeInput(ModelClass, values));
    await document.save(options);
    return document;
  };
  document.destroy = async (options = {}) => {
    await document.deleteOne(sessionOptions(options));
    return document;
  };
  document.increment = async (field, options = {}) => {
    await ModelClass._mongoose.updateOne(
      { _id: document._id },
      { $inc: { [mapAttributeName(ModelClass, field)]: 1 } },
      sessionOptions(options),
    );
    document.set(field, Number(document.get(field) || 0) + 1);
    return document;
  };
  document.setDataValue = (field, value) => document.set(field, value, { strict: false });
  decorateAssociations(ModelClass, document);
  return document;
};

const getModel = (ModelClass) => {
  if (!ModelClass._mongoose) {
    throw new Error(`${ModelClass.name} has not been registered as a Mongoose model`);
  }
  return ModelClass._mongoose;
};

const nextId = async (ModelClass) => {
  const collectionName = ModelClass._collectionName;
  const existing = await getModel(ModelClass)
    .findOne()
    .sort({ id: -1 })
    .select({ id: 1 })
    .lean();
  const maxId = Number(existing?.id || 0);
  const counters = mongoose.connection.collection("_migration_counters");
  await counters.updateOne(
    { _id: collectionName },
    { $max: { sequence: maxId } },
    { upsert: true },
  );
  const result = await counters.findOneAndUpdate(
    { _id: collectionName },
    { $inc: { sequence: 1 } },
    { returnDocument: "after" },
  );
  return result?.sequence ?? result?.value?.sequence ?? maxId + 1;
};

export class Model {
  static normalizeImport(document) {
    return normalizeInput(this, document);
  }

  static init(attributes, options = {}) {
    const modelName = options.modelName ?? this.name;
    const collectionName = options.tableName ?? modelName;
    const modelAttributes = Object.hasOwn(attributes, "id")
      ? attributes
      : {
          id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
            allowNull: false,
          },
          ...attributes,
        };
    const fieldAliases = new Map();
    const schemaDefinition = {};

    for (const [name, attribute] of Object.entries(modelAttributes)) {
      if (attribute?.field && attribute.field !== name) {
        fieldAliases.set(attribute.field, name);
      }
      schemaDefinition[name] = schemaOptions(attribute);
    }

    const schema = new mongoose.Schema(schemaDefinition, {
      collection: collectionName,
      timestamps: options.timestamps !== false,
      id: false,
      strict: false,
      versionKey: false,
      minimize: false,
      toJSON: {
        virtuals: false,
        transform(_document, value) {
          delete value._id;
          delete value.__v;
          return value;
        },
      },
    });

    const numericPrimaryKey =
      modelAttributes.id?.primaryKey &&
      schemaType(modelAttributes.id) === Number;
    const uniqueId =
      modelAttributes.id?.unique ||
      modelAttributes.id?.autoIncrement ||
      numericPrimaryKey;
    if (uniqueId) schema.index({ id: 1 }, { unique: true, sparse: true });
    if (options.indexes) {
      for (const index of options.indexes) {
        if (Array.isArray(index)) {
          const [fields, indexOptions = {}] = index;
          schema.index(fields, indexOptions);
          continue;
        }
        const { fields, ...indexOptions } = index;
        const keys = Array.isArray(fields)
          ? Object.fromEntries(fields.map((field) => [field, 1]))
          : fields;
        schema.index(keys, indexOptions);
      }
    }

    this._modelName = modelName;
    this._collectionName = collectionName;
    this._attributes = modelAttributes;
    this._fieldAliases = fieldAliases;
    this._hasId = true;
    this._autoIncrement = Boolean(
      !Object.hasOwn(attributes, "id") ||
        modelAttributes.id?.autoIncrement ||
        numericPrimaryKey,
    );
    this._mongoose =
      mongoose.models[modelName] ??
      mongoose.model(modelName, schema, collectionName);
    modelsByName.set(modelName, this);
    modelsByCollection.set(collectionName, this);
    return this;
  }

  static findAll(options = {}) {
    return this._findAll(options);
  }

  static async _findAll(options = {}) {
    const ModelClass = this;
    const needsPostSort = options.order?.some(
      (entry) => entry[0]?.__mongoOrder === "nullsLast",
    );
    const query = getModel(ModelClass).find(
      convertWhere(ModelClass, options.where),
      projectionFor(ModelClass, options.attributes),
    );
    if (options.order) query.sort(sortOptions(options.order, ModelClass));
    const needsPostFilter =
      Boolean(options.include) || hasPostPredicate(options.where);
    if (!needsPostFilter && !needsPostSort && options.offset)
      query.skip(Number(options.offset));
    if (!needsPostFilter && !needsPostSort && options.limit !== undefined)
      query.limit(Number(options.limit));
    const results = (await query.setOptions(sessionOptions(options))) ?? [];
    let rows = results.map((row) => decorateDocument(ModelClass, row));
    rows = await populateIncludes(ModelClass, rows, options.include, options);
    rows = rows.filter((row) => matchesWhere(row, options.where, ModelClass));
    if (options.order && (options.include || needsPostSort))
      rows = compareByOrder(rows, options.order, ModelClass);
    if (
      (needsPostFilter || needsPostSort) &&
      (options.limit !== undefined || options.offset)
    ) {
      rows = rows.slice(Number(options.offset || 0), options.limit === undefined
        ? undefined
        : Number(options.offset || 0) + Number(options.limit));
    }
    return rows;
  }

  static async findOne(options = {}) {
    const rows = await this._findAll({ ...options, limit: 1 });
    return rows[0] ?? null;
  }

  static findByPk(id, options = {}) {
    return this.findOne({ ...options, where: { id } });
  }

  static async findAndCountAll(options = {}) {
    if (!options.include && !hasPostPredicate(options.where)) {
      const [count, rows] = await Promise.all([
        getModel(this)
          .countDocuments(convertWhere(this, options.where))
          .setOptions(sessionOptions(options)),
        this._findAll(options),
      ]);
      return { count, rows };
    }
    const rows = await this._findAll({ ...options, limit: undefined, offset: undefined });
    const offset = Number(options.offset || 0);
    const pageRows =
      options.limit === undefined
        ? rows.slice(offset)
        : rows.slice(offset, offset + Number(options.limit));
    return { count: rows.length, rows: pageRows };
  }

  static async count(options = {}) {
    if (options.include || hasPostPredicate(options.where)) {
      return (await this._findAll({ ...options, attributes: ["id"] })).length;
    }
    return getModel(this).countDocuments(convertWhere(this, options.where))
      .setOptions(sessionOptions(options));
  }

  static async create(values, options = {}) {
    const ModelClass = this;
    const input = normalizeInput(ModelClass, values);
    if (ModelClass._autoIncrement && input.id === undefined) {
      input.id = await nextId(ModelClass);
    }
    const [document] = await getModel(ModelClass).create(
      [input],
      sessionOptions(options),
    );
    return decorateDocument(ModelClass, document);
  }

  static async bulkCreate(values, options = {}) {
    const rows = [];
    for (const value of values) rows.push(await this.create(value, options));
    return rows;
  }

  static async update(values, options = {}) {
    const update = normalizeInput(this, values);
    const usesMongoOperators = Object.keys(update).some((key) =>
      key.startsWith("$"),
    );
    const updateDocument = usesMongoOperators ? update : { $set: update };
    let where = convertWhere(this, options.where);
    if (hasPostPredicate(options.where)) {
      const matching = await this._findAll({
        where: options.where,
        attributes: ["id"],
        transaction: options.transaction,
      });
      if (!matching.length) return [0, { modifiedCount: 0 }];
      where = { _id: { $in: matching.map((row) => row._id) } };
    }
    const result = await getModel(this).updateMany(
      where,
      updateDocument,
      sessionOptions(options),
    );
    return [result.modifiedCount, result];
  }

  static async destroy(options = {}) {
    let where = convertWhere(this, options.where);
    if (hasPostPredicate(options.where)) {
      const matching = await this._findAll({
        where: options.where,
        attributes: ["id"],
        transaction: options.transaction,
      });
      if (!matching.length) return 0;
      where = { _id: { $in: matching.map((row) => row._id) } };
    }
    const result = await getModel(this).deleteMany(
      where,
      sessionOptions(options),
    );
    return result.deletedCount;
  }

  static async findOrCreate({ where, defaults = {}, ...options }) {
    const existing = await this.findOne({ where, ...options });
    if (existing) return [existing, false];
    return [await this.create({ ...defaults, ...where }, options), true];
  }

  static async upsert(values, options = {}) {
    const input = normalizeInput(this, values);
    if (this._autoIncrement && input.id === undefined) {
      input.id = await nextId(this);
    }
    const query = input.id === undefined ? input : { id: input.id };
    const existed = Boolean(await this.findOne({ where: query }));
    const result = await getModel(this).findOneAndUpdate(
      convertWhere(this, query),
      { $set: input },
      { upsert: true, new: true, ...sessionOptions(options) },
    );
    return [decorateDocument(this, result), !existed];
  }

  static async max(field, options = {}) {
    const row = await getModel(this)
      .findOne(convertWhere(this, options.where))
      .sort({ [mapAttributeName(this, field)]: -1 })
      .select({ [mapAttributeName(this, field)]: 1 })
      .setOptions(sessionOptions(options))
      .lean();
    return row?.[mapAttributeName(this, field)] ?? null;
  }

  static async min(field, options = {}) {
    const row = await getModel(this)
      .findOne(convertWhere(this, options.where))
      .sort({ [mapAttributeName(this, field)]: 1 })
      .select({ [mapAttributeName(this, field)]: 1 })
      .setOptions(sessionOptions(options))
      .lean();
    return row?.[mapAttributeName(this, field)] ?? null;
  }

  static async sum(field, options = {}) {
    const fieldName = mapAttributeName(this, field);
    const [result] = await getModel(this).aggregate([
      { $match: convertWhere(this, options.where) },
      { $group: { _id: null, value: { $sum: `$${fieldName}` } } },
    ]);
    return result?.value ?? null;
  }

  static async increment(field, options = {}) {
    const result = await getModel(this).updateMany(
      convertWhere(this, options.where),
      { $inc: { [mapAttributeName(this, field)]: options.by ?? 1 } },
      sessionOptions(options),
    );
    return [result.modifiedCount];
  }

  static belongsTo(target, options = {}) {
    this._registerAssociation("belongsTo", target, options);
  }

  static hasMany(target, options = {}) {
    this._registerAssociation("hasMany", target, options);
  }

  static hasOne(target, options = {}) {
    this._registerAssociation("hasOne", target, options);
  }

  static belongsToMany(target, options = {}) {
    this._registerAssociation("belongsToMany", target, options);
  }

  static _registerAssociation(type, target, options) {
    const foreignKey = options.foreignKey;
    const throughOption = options.through;
    const throughModel = throughOption?.model ?? throughOption;
    const through =
      typeof throughOption === "string"
        ? throughOption
        : throughOption?._collectionName ??
          throughOption?.collection?.collectionName ??
          throughModel?._collectionName ??
          throughModel?.collection?.collectionName ??
          (typeof throughModel === "string" ? throughModel : null);
    const association = {
      type,
      target,
      as: options.as ?? target.name,
      foreignKey,
      otherKey: options.otherKey,
      through,
      _throughOption: throughOption,
    };
    const list = associations.get(this) ?? [];
    list.push(association);
    associations.set(this, list);
  }
}

export const modelRegistry = Object.freeze({
  define(modelName, attributes, options = {}) {
    class DefinedModel extends Model {}
    DefinedModel.init(attributes, { ...options, modelName });
    return DefinedModel;
  },
  getModels() {
    return [...modelsByCollection.values()];
  },
  getModelByCollection(collection) {
    return modelsByCollection.get(collection);
  },
  getModelByName(name) {
    return modelsByName.get(name);
  },
  model(name) {
    return modelsByName.get(name) ?? modelsByCollection.get(name);
  },
});

export class MongoTransaction {
  constructor(session) {
    this.session = session;
  }

  async commit() {
    try {
      await this.session.commitTransaction();
    } finally {
      await this.session.endSession();
    }
  }

  async rollback() {
    try {
      await this.session.abortTransaction();
    } finally {
      await this.session.endSession();
    }
  }
}

export { mongoose };
