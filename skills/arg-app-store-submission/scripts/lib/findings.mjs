// Shared by scan-project.mjs and check-listing.mjs: the finding shape, the severities, sorting, counting,
// printing, the command-line flags and the exit code policy. No dependencies; Node 18+.
//
// A finding is { severity, store, rule, where, message, fix, ...extra }:
//   severity  blocking | likely | suggestion | unknown (see report-template.md)
//   store     apple | play | both
//   rule      the guideline or policy cited, for example "Apple 5.1.1(v)" or "Google Play Target API level"
//   where     a file:line, a config key, a locale and field, or "project" for a fact about the whole project
import { readFileSync } from "node:fs";

export const SEVERITY_ORDER = ["blocking", "likely", "suggestion", "unknown"];

/** Reads a text file as UTF-8 without a byte order mark and without trailing whitespace. */
export function readText(path) {
  return readFileSync(path, "utf8").replace(/^﻿/, "").replace(/\s+$/, "");
}

/** Line number (1-based) of a character index inside `text`. */
export function lineOfIndex(text, index) {
  let line = 1;
  for (let position = 0; position < index && position < text.length; position += 1) if (text[position] === "\n") line += 1;
  return line;
}

export function sortFindings(findings) {
  return [...findings].sort((first, second) =>
    SEVERITY_ORDER.indexOf(first.severity) - SEVERITY_ORDER.indexOf(second.severity)
    || first.store.localeCompare(second.store)
    || first.where.localeCompare(second.where)
    || first.rule.localeCompare(second.rule));
}

export function countBySeverity(findings) {
  return Object.fromEntries(SEVERITY_ORDER.map((severity) => [severity, findings.filter((finding) => finding.severity === severity).length]));
}

/** Prints the findings in the terminal format shared by both tools, with a summary line. */
export function printFindings(findings, { title, headerLines = [], emptyMessage }) {
  console.log(title);
  for (const line of headerLines) console.log(line);
  console.log("");
  if (findings.length === 0) console.log(emptyMessage);
  for (const finding of findings) {
    console.log(`[${finding.severity}] ${finding.store} ${finding.where} (${finding.rule})`);
    console.log(`    ${finding.message}`);
    console.log(`    Fix: ${finding.fix}`);
  }
  const counts = countBySeverity(findings);
  console.log("");
  console.log(`Findings: ${counts.blocking} blocking, ${counts.likely} likely, ${counts.suggestion} suggestion(s), ${counts.unknown} unknown.`);
}

/**
 * Exit code policy shared by both tools: 2 when nothing could be checked (an unknown layout is not a pass),
 * 1 when --exit-code is set and a blocking or likely finding exists, otherwise 0.
 */
export function exitCodeFor(counts, { exitCode, nothingChecked }) {
  if (nothingChecked) return 2;
  if (exitCode && (counts.blocking > 0 || counts.likely > 0)) return 1;
  return 0;
}

/**
 * Parses `argv` into { positional, options }. `booleanFlags` take no value, `valuedFlags` take the next argument.
 * Flags are given without the leading dashes and come back camel-cased (`exit-code` -> `exitCode`).
 */
export function parseFlags(argv, { booleanFlags = [], valuedFlags = [], usage }) {
  const options = {};
  const positional = [];
  const camel = (flag) => flag.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
  for (const flag of booleanFlags) options[camel(flag)] = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith("--")) {
      positional.push(argument);
      continue;
    }
    const flag = argument.slice(2);
    if (booleanFlags.includes(flag)) options[camel(flag)] = true;
    else if (valuedFlags.includes(flag)) {
      if (index + 1 >= argv.length) throw new Error(`--${flag} needs a value.\n${usage}`);
      options[camel(flag)] = argv[++index];
    } else throw new Error(`Unknown option ${argument}.\n${usage}`);
  }
  return { positional, options };
}
