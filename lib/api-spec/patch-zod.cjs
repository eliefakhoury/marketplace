// Post-processes Orval-generated Zod schemas to replace zod.int() (Zod v4 syntax)
// with zod.number() which is compatible with Zod v3.
const fs = require("fs");
const path = require("path");

const apiZodFile = path.resolve(
  __dirname,
  "../../lib/api-zod/src/generated/api.ts"
);

if (fs.existsSync(apiZodFile)) {
  let content = fs.readFileSync(apiZodFile, "utf8");
  // Replace Zod v4-only methods with Zod v3 equivalents
  content = content.replaceAll("zod.int()", "zod.number()");
  content = content.replaceAll("zod.url()", "zod.string()");
  fs.writeFileSync(apiZodFile, content);
  console.log("✅ Patched zod v4 methods → v3 equivalents in generated/api.ts");
}

// Also patch the api-zod barrel to remove types re-export if Orval added it
const indexFile = path.resolve(
  __dirname,
  "../../lib/api-zod/src/index.ts"
);
if (fs.existsSync(indexFile)) {
  let content = fs.readFileSync(indexFile, "utf8");
  // Remove any re-export of generated/types to avoid TS2308 collisions
  content = content
    .split("\n")
    .filter((line) => !line.includes("generated/types"))
    .join("\n");
  fs.writeFileSync(indexFile, content);
  console.log("✅ Removed generated/types re-export from api-zod index.ts");
}
