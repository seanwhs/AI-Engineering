#!/usr/bin/env node
/**
 * sync-content.mjs — copies suite artifacts into website/public/content so the
 * portal can serve them statically (dev, build, and GitHub Pages alike):
 *   ../books/*.docx + *.pdf  → public/content/books/
 *   ../tutorials/*.md        → public/content/tutorials/
 * Comic images, stories and docs are committed directly under public/content.
 * Safe to run repeatedly; it always rebuilds the target folders fresh.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)); // website/scripts
const website = path.resolve(here, "..");
const repo = path.resolve(website, "..");
const target = path.join(website, "public", "content");

const jobs = [
  { from: path.join(repo, "books"), to: path.join(target, "books"), exts: [".docx", ".pdf"] },
  { from: path.join(repo, "tutorials"), to: path.join(target, "tutorials"), exts: [".md"] },
];

for (const job of jobs) {
  if (!existsSync(job.from)) {
    console.warn(`sync-content: missing ${job.from} (skipping)`);
    continue;
  }
  rmSync(job.to, { recursive: true, force: true });
  mkdirSync(job.to, { recursive: true });
  for (const name of readdirSync(job.from)) {
    if (job.exts.includes(path.extname(name).toLowerCase())) {
      cpSync(path.join(job.from, name), path.join(job.to, name));
    }
  }
  console.log(`sync-content: ${job.from} -> ${job.to}`);
}
console.log("sync-content: done");
