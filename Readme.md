# KunCollege backend

## Run locally

Install dependencies and configure MongoDB Atlas:

```bash
npm install
cp .env.example .env
npm run start
```

Set `MONGODB_URI` to your MongoDB Atlas connection string (for example:
`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`).
Optionally set `MONGODB_DB` (defaults can be provided in the URI). Multi-document
writes use MongoDB transactions, which Atlas supports on replica-set clusters (the
default). API docs are available at `http://localhost:<port>/api-docs`.

The backend stores data in MongoDB collections. Mongoose schemas retain the existing
model fields and numeric `id` values; referenced records remain separate collections
and are joined by the existing IDs. MongoDB indexes and schema validation are defined
by the model schemas; there is no SQL migration runner.

## Import a MySQL JSON export

The import command accepts a JSON export containing table names mapped to arrays
of row objects. It never connects to MySQL and does not load `.env`. Table names
must match a model collection or model name; unmodeled tables are imported into
collections with the same name. Model field aliases are translated and JSON
columns serialized as strings are decoded.

```json
{
  "tables": {
    "mu_users": [
      {
        "id": 1,
        "first_name": "Example",
        "last_name": "Student",
        "email": "student@example.test",
        "phone_no": "9800000000",
        "password": "replace-with-the-existing-hash",
        "roles": "{\"student\":true}"
      }
    ]
  }
}
```

First review the dry-run table/row counts. Writes require `--apply`. Import inserts
documents only; it does not drop collections or overwrite existing records. Back up
the target MongoDB database before applying a large import.

```bash
npm run db:import:local -- ./mysql-export.json
MONGODB_URI='mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority' \
  MONGODB_DB='kuncollege' \
  npm run db:import:local -- ./mysql-export.json --apply
```

> Note: the script name is kept as `db:import:local` for compatibility, but it now
> works with any valid MongoDB URI (including Atlas).

## Database backups

The admin export and scheduled backup now use `mongodump` and emit a gzipped
MongoDB archive. Install MongoDB Database Tools on the host if these backup
features are enabled.

## Validation

`npm test` runs a dependency-free static audit that checks runtime sources and
manifests for MySQL/Sequelize imports and obsolete migration configuration.
