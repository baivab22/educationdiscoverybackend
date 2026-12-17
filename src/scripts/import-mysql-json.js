import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { modelRegistry } from "../utils/mongoose-orm.js";

function assertValidUri(uri) {
  try {
    const parsed = new URL(uri);
    if (!["mongodb:", "mongodb+srv:"].includes(parsed.protocol)) {
      throw new Error("Unsupported protocol");
    }
  } catch {
    throw new Error(
      "MONGODB_URI must be a valid MongoDB connection string (mongodb:// or mongodb+srv://).",
    );
  }
}

async function loadModels(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await loadModels(entryPath);
    else if (entry.isFile() && entry.name.endsWith(".model.js"))
      await import(pathToFileURL(entryPath).href);
  }
}

function readTables(input) {
  const tables = input?.tables ?? input;
  if (!tables || Array.isArray(tables) || typeof tables !== "object") {
    throw new Error(
      "The JSON export must contain an object of table names mapped to row arrays.",
    );
  }

  return Object.entries(tables).map(([name, rows]) => {
    if (!/^[A-Za-z0-9_]+$/.test(name) || name.startsWith("system_")) {
      throw new Error(`Unsupported table name: ${name}`);
    }
    if (!Array.isArray(rows) || rows.some((row) => !row || Array.isArray(row) || typeof row !== "object")) {
      throw new Error(`Table ${name} must contain an array of row objects.`);
    }
    const model =
      modelRegistry.getModelByCollection(name) ??
      modelRegistry.getModelByName(name);
    const collection = model?._collectionName ?? name;
    const documents = model
      ? rows.map((row) =>
          new model._mongoose(model.normalizeImport(row)).toObject({
            virtuals: false,
          }),
        )
      : rows;
    return { name, collection, model, documents };
  });
}

async function run() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const source = args.find((arg) => !arg.startsWith("--"));
  if (!source) {
    throw new Error(
      "Usage: npm run db:import:local -- ./mysql-export.json [--apply]",
    );
  }

  const inputPath = path.resolve(source);
  const input = JSON.parse(await readFile(inputPath, "utf8"));
  const modelDirectory = path.resolve("src/models");
  await loadModels(modelDirectory);
  const tables = readTables(input);

  console.log(
    `${apply ? "Applying" : "Dry run"} import: ${tables
      .map(({ name, documents }) => `${name} (${documents.length})`)
      .join(", ")}`,
  );
  if (!apply) {
    console.log("No database connection or writes performed. Pass --apply to import.");
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Provide a MongoDB Atlas (or other MongoDB) connection string to import.",
    );
  }
  assertValidUri(uri);
  await mongoose.connect(uri, {
    dbName: process.env.MONGODB_DB || undefined,
  });

  try {
    let imported = 0;
    for (const { name, collection, model, documents } of tables) {
      if (!documents.length) continue;
      if (model) await model._mongoose.createIndexes();
      const result = await mongoose.connection
        .collection(collection)
        .insertMany(documents, { ordered: true });
      imported += result.insertedCount;
      console.log(`${name}: imported ${result.insertedCount} rows`);
    }
    console.log(`Import complete: ${imported} rows inserted.`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error(`Local database import failed: ${error.message}`);
  process.exitCode = 1;
});
