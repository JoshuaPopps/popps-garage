/* Pocket Garage landing tests — Dec 20, 2026 improvement sweep.
   Run: node test.js */
"use strict";
const fs = require("fs"), path = require("path");
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log("ok   - " + name); }
  else { failed++; console.log("FAIL - " + name); }
}
const Fam = require("./bike-families.js");
const Hero = require("./bike-hero.js");
const Picker = require("./bike-picker.js");
const Backup = require("./garage-backup.js");

check("families validate clean", Fam.validateFamilies().length === 0);
check("24 WEB facts, all provenance WEB",
  Fam.WEB_FACTS.length === 24 &&
  Fam.WEB_FACTS.every((f) => f.provenance === "WEB" && f.sources.length));
check("unfilled stays named (11)", Fam.WEB_UNFILLED.length === 11);
const tcJet = Fam.factFor("tc88-softail", "carbIgnition.mainJet", 2006);
check("TC88 2006 jetting WEB 190, CA/HDI flagged",
  tcJet.value.includes("190") && tcJet.citation.provenance === "web" &&
  tcJet.value.includes("NOT IN LIBRARY"));
const xlJet = Fam.factFor("sportster-rubber", "carbIgnition.mainJet", 2005);
check("Sportster 2004-06 jetting WEB with conflict",
  xlJet.value.includes("185") && xlJet.value.includes("CONFLICT"));
check("Sportster float stays NOT IN LIBRARY",
  Fam.factFor("sportster-rubber", "carbIgnition.floatHeight", 2005).status === "not-in-library");
const tour = Fam.profileFacts("evo-touring", 1997);
check("MM TPS conflict flag carries method",
  tour.conflicts.some((c) => c.includes("TPS") && c.includes("0.19-0.21") && c.includes("method")));
check("profile webFacts render data present", tour.webFacts.length >= 8);
check("picker/hero photo maps identical",
  JSON.stringify(Picker.PHOTOS) === JSON.stringify(Hero.PHOTOS));
check("Fat Boy trim photo is a Fat Boy",
  Hero.photoFor("evo-softail", "fat-boy").caption.includes("Fat Boy"));
check("demo Fat Boy hero is the Fat Boy trim photo",
  Hero.familyPhotoForBike({ demo: true, model: "Fat Boy" }).caption.includes("Fat Boy"));
check("no Evo Road King photo shipped (TC only found)",
  !Hero.PHOTOS["evo-touring/road-king"] &&
  Hero.photoFor("evo-touring", "road-king").caption.includes("Road Glide"));
check("Electra Glide trim photo present",
  Hero.photoFor("evo-touring", "electra-glide").caption.includes("Electra Glide"));
check("stock Knucklehead + late Shovel family photos",
  Hero.photoFor("knucklehead").caption.includes("stock") &&
  Hero.photoFor("late-shovel").caption.includes("1981"));
check("rubber Sportster 883/1200 trim photos",
  Hero.photoFor("sportster-rubber", "883").caption.includes("883") &&
  Hero.photoFor("sportster-rubber", "1200").caption.includes("1200"));
check("every credited photo file exists in staging",
  Hero.credits().every((c) => fs.existsSync(path.join(__dirname, c.file))));
check("NOTICE credits every photo",
  Hero.credits().every((c) =>
    fs.readFileSync(path.join(__dirname, "NOTICE.md"), "utf8").includes(c.file)));
const backup = Backup.buildBackup(
  { "bike-maintenance-log-v1": JSON.stringify({ bikes: { b1: {} }, entries: [1, 2] }),
    "__fuel_log_probe__": "x" },
  { "garage-build-sheets": { kv: [{ key: "store", value: {} }] } },
  "2026-12-20T00:00:00Z");
const preview = Backup.previewBackup(backup);
check("backup preview counts, probes excluded",
  preview.ok && preview.totalKeys === 1 && preview.totalRecords === 4);
check("backup preview rejects junk",
  Backup.previewBackup({ format: "nope" }).ok === false &&
  Backup.previewBackup(null).ok === false);
const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
check("sw cache v42, garage-backup precached, no duplicate index",
  sw.includes("pocket-garage-v42") && sw.includes("garage-backup.js") &&
  !sw.includes("'index.html'"));
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
check("landing More backup fold present, first screen calm",
  html.includes('id="garage-more"') && html.includes('id="pg-backup-restore"') && html.includes('disabled>Restore previewed backup'));
const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
check("one chrome primary: Add Your Bike, demo secondary, no contradiction copy",
  html.includes('class="add-bike-primary"') && html.includes("bike-chip-demo") &&
  !html.includes("No bike picked yet"));
check("What's New + backup both behind More",
  html.indexOf('id="garage-more"') < html.indexOf('id="whats-new"') &&
  html.indexOf('id="whats-new"') < html.indexOf('class="foot"'));
check("add-bike hit areas floor at 44px, primary 56px",
  css.includes(".add-bike summary { display: flex; align-items: center; min-height: 44px") &&
  css.includes("summary.add-bike-primary") && css.includes("min-height: 56px"));
check("checking-the-garage timeout state present",
  html.includes("read the tools on this phone"));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
