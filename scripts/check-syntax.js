/* Syntax-checks every browser script and the Edge Function's JS-compatible parts. Run: npm run check */
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
function walk(d, out) {
  fs.readdirSync(d, { withFileTypes: true }).forEach(function (e) {
    if (e.name === "node_modules" || e.name.startsWith(".")) return;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith(".js")) out.push(p);
  });
  return out;
}
let bad = 0;
walk(root, []).forEach(function (f) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); }
  catch (e) { bad++; console.error("Syntax error in " + path.relative(root, f) + "\n" + e.stderr); }
});
if (bad) process.exit(1);
console.log("All scripts parse.");
