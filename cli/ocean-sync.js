#!/usr/bin/env node

"use strict";

const path = require("node:path");
const { createSnapshot } = require("../src/oceanic-core");

const repo = path.resolve(process.argv[2] || process.cwd());

try {
  const snapshot = createSnapshot(repo);
  console.log(snapshot.path);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
