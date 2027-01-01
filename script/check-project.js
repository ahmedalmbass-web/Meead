"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const errors = [];
const htmlFiles = fs.readdirSync(root).filter((name) => name.endsWith(".html"));
const sourceFiles = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith(".js")) sourceFiles.push(full);
  }
}

walk(path.join(root, "js"));
walk(path.join(root, "netlify"));

for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) errors.push(`${path.relative(root, file)}: ${result.stderr || result.stdout}`);
}

for (const name of htmlFiles) {
  const file = path.join(root, name);
  const html = fs.readFileSync(file, "utf8");
  const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) errors.push(`${name}: duplicate id "${id}"`);
    seen.add(id);
  }

  const refs = [...html.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  for (const ref of refs) {
    if (!ref || /^(?:https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(ref)) continue;
    const [target, fragment] = ref.split("#", 2);
    if (target) {
      const clean = target.split("?")[0];
      const resolved = path.resolve(root, clean);
      if (!resolved.startsWith(root + path.sep) && resolved !== root) {
        errors.push(`${name}: path escapes project root: ${ref}`);
      } else if (!fs.existsSync(resolved)) {
        errors.push(`${name}: missing local file: ${ref}`);
      }
    }
    if (fragment && !target) {
      if (!seen.has(fragment) && !new RegExp(`\\bid\\s*=\\s*["']${fragment.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}["']`, "i").test(html)) {
        errors.push(`${name}: missing local anchor: #${fragment}`);
      }
    }
  }
}

// API endpoints are same-origin; wildcard CORS would expose authenticated APIs to arbitrary sites.
const functionRoot = path.join(root, "netlify", "functions");
for (const name of fs.readdirSync(functionRoot).filter((n) => n.endsWith(".js"))) {
  const source = fs.readFileSync(path.join(functionRoot, name), "utf8");
  if (/Access-Control-Allow-Origin\s*:\s*["']\*["']/.test(source)) {
    errors.push(`netlify/functions/${name}: wildcard CORS is not allowed`);
  }
}

const netlifyConfig = fs.readFileSync(path.join(root, "netlify.toml"), "utf8");
for (const header of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy", "Strict-Transport-Security"]) {
  if (!netlifyConfig.includes(header)) errors.push(`netlify.toml: missing security header ${header}`);
}

if (errors.length) {
  console.error(`Meead checks failed (${errors.length}):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

console.log(`Meead checks passed: ${sourceFiles.length} JavaScript files and ${htmlFiles.length} HTML pages.`);
