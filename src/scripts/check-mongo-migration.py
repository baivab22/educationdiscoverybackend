#!/usr/bin/env python3
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[2]
source = root / "src"
manifest = json.loads((root / "package.json").read_text())

failures = []
runtime_files = [
    path for path in source.rglob("*")
    if path.is_file() and path.suffix in {".js", ".cjs", ".mjs"}
]

for path in runtime_files:
    text = path.read_text(errors="replace")
    if re.search(r"""(?:from\s*|require\s*\()\s*["'](?:sequelize|mysql2)["']""", text):
        failures.append(f"{path.relative_to(root)} imports a SQL persistence package")
    if re.search(r"\b(?:sequelize\.query|mysqldump|DB_HOST|DB_USER|DB_PASS|DB_NAME|DB_PORT)\b", text):
        failures.append(f"{path.relative_to(root)} retains a MySQL runtime dependency")
    if re.search(
        r"\b(?:MongoQuery|mongooseDatabase\.literal|JSON_(?:EXTRACT|CONTAINS|UNQUOTE))\b",
        text,
    ):
        failures.append(f"{path.relative_to(root)} contains SQL-style database expressions")

dependencies = manifest.get("dependencies", {})
dev_dependencies = manifest.get("devDependencies", {})
if "mongoose" not in dependencies:
    failures.append("package.json is missing mongoose")
for obsolete in ("sequelize", "mysql2"):
    if obsolete in dependencies or obsolete in dev_dependencies:
        failures.append(f"package.json still depends on {obsolete}")
if "sequelize-cli" in dev_dependencies:
    failures.append("package.json still depends on sequelize-cli")
if "db:migrate" in manifest.get("scripts", {}):
    failures.append("package.json still exposes SQL migration scripts")
for lockfile in (root / "package-lock.json", root / "pnpm-lock.yaml"):
    if lockfile.exists() and re.search(
        r"""(?m)^\s*(?:"(?:node_modules/)?(?:mysql2|sequelize|sequelize-cli)"|(?:mysql2|sequelize|sequelize-cli)(?:@[^:\s]+)?)\s*:""",
        lockfile.read_text(errors="replace"),
    ):
        failures.append(f"{lockfile.name} still locks a SQL persistence package")
if (root / ".sequelizerc").exists() or (source / "migrations").exists():
    failures.append("obsolete Sequelize migration configuration/history remains")

env_example = (root / ".env.example").read_text()
if "MONGODB_URI=" not in env_example or "mongodb+srv://" not in env_example:
    failures.append(".env.example does not document MongoDB Atlas configuration")

importer = (source / "scripts" / "import-mysql-json.js").read_text()
if "--apply" not in importer or "assertValidUri" not in importer:
    failures.append("import script lacks its explicit apply/URI validation safeguards")

if failures:
    print("MongoDB migration audit failed:")
    for failure in failures:
        print(f"- {failure}")
    raise SystemExit(1)

print(f"MongoDB migration static audit passed ({len(runtime_files)} runtime files scanned).")
