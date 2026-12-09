import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, extname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { analyzeRlsSchema, type Finding } from "../src/lib/rls-analyzer.js";

const migrations = "supabase/migrations";
const baselineName = ".loophole-baseline.json";
const timestamp = /^(\d{14})_.*\.sql$/i;
const ignored = new Set(["node_modules", ".git", ".next"]);
const patchReview = "⚠ Review auth.uid() column mappings in the generated SQL before applying to production.";

interface Source {
  file: string;
  startLine: number;
}

interface ReportFinding extends Omit<Finding, "table"> {
  schema: string;
  table: string;
  file: string;
  new: boolean;
  blocking: boolean;
  newAffected: Finding["affected"];
}

interface Snapshot {
  version: 1;
  findings: string[];
}

const usage = `Usage: npx loophole-check [path]

  --strict           Also block new logic gaps
  --json             Print a machine-readable report
  --fix              Write a SQL migration in supabase/migrations
  --baseline <file>  Block only findings absent from the baseline
  --save-baseline    Save the current findings to .loophole-baseline.json
  --help             Show this help`;

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const normalizePath = (path: string) => path.replaceAll("\\", "/");

async function isDirectory(path: string) {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function collectSql(path: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const child = join(path, entry.name);
    if (entry.isDirectory()) files.push(...await collectSql(child));
    else if (entry.isFile() && extname(entry.name).toLowerCase() === ".sql") files.push(child);
  }
  return files;
}

async function loadSql(input: string, cwd: string) {
  const files = (await stat(input)).isDirectory() ? await collectSql(input) : [input];
  if (files.some((file) => extname(file).toLowerCase() !== ".sql")) throw new Error("Expected a .sql file or a directory.");
  files.sort((a, b) => {
    const first = basename(a).match(timestamp)?.[1];
    const second = basename(b).match(timestamp)?.[1];
    if (first && second) return compare(first, second) || compare(a, b);
    if (first || second) return first ? 1 : -1;
    return compare(a, b);
  });
  const chunks: string[] = [];
  const sources: Source[] = [];
  let startLine = 1;
  for (const path of files) {
    const text = (await readFile(path, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    sources.push({ file: normalizePath(relative(cwd, path)) || basename(path), startLine });
    // End each file independently, including scripts with a trailing comment
    // or a final statement whose semicolon was omitted.
    const chunk = text + "\n;\n";
    chunks.push(chunk);
    startLine += chunk.split("\n").length - 1;
  }
  return { sql: chunks.join(""), sources, files };
}

function sourceLocation(sources: Source[], line: number) {
  const source = sources.findLast((entry) => entry.startLine <= line);
  return { file: source?.file ?? "<input>", line: line - (source?.startLine ?? 1) + 1 };
}

function fingerprint(finding: Finding, cell: Finding["affected"][number]) {
  return JSON.stringify([finding.table, finding.policy ?? null, finding.rule, cell.role, cell.operation]);
}

async function loadBaseline(path: string): Promise<Set<string>> {
  const snapshot = JSON.parse(await readFile(path, "utf8")) as Partial<Snapshot> | null;
  if (snapshot?.version !== 1 || !Array.isArray(snapshot.findings) || snapshot.findings.some((key) => typeof key !== "string")) {
    throw new Error("Invalid baseline. Expected a version 1 Loophole snapshot.");
  }
  return new Set(snapshot.findings);
}

async function saveBaseline(path: string, snapshot: Snapshot) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot, null, 2) + "\n", { flag: "wx" });
  try {
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch((error) => { if (!isMissing(error)) throw error; });
  }
}

function utcStamp(date: Date) {
  return date.toISOString().slice(0, 19).replace(/[-:T]/g, "");
}

async function writePatch(cwd: string, sql: string, files: string[]) {
  const directory = join(cwd, migrations);
  await mkdir(directory, { recursive: true });
  const names = [...files.map((file) => basename(file)), ...await readdir(directory)];
  const latest = names.flatMap((name) => basename(name).match(timestamp)?.[1] ?? []).sort(compare).at(-1);
  let date = new Date();
  if (latest && latest >= utcStamp(date)) {
    const iso = latest.replace(/^(....)(..)(..)(..)(..)(..)$/, "$1-$2-$3T$4:$5:$6Z");
    const millis = Date.parse(iso);
    if (!Number.isFinite(millis)) throw new Error(`Invalid migration timestamp: ${latest}`);
    date = new Date(millis + 1000);
  }
  for (;;) {
    const path = join(directory, `${utcStamp(date)}_loophole_rls_fix.sql`);
    try {
      await writeFile(path, sql + "\n", { flag: "wx" });
      return normalizePath(relative(cwd, path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      date = new Date(date.getTime() + 1000);
    }
  }
}

export async function runCli(args: string[], cwd = process.cwd()): Promise<number> {
  const json = args.includes("--json");
  const color = (text: string, code: number, isTty = process.stdout.isTTY) => isTty && !("NO_COLOR" in process.env)
    ? `\x1b[${code}m${text}\x1b[0m` : text;
  const printError = (message: string, location?: { file: string; line: number }) => {
    if (json) console.log(JSON.stringify({ error: { message, ...location } }, null, 2));
    else console.error(`${color("[ERROR]", 31)} ${location ? `${location.file}:${location.line}  ` : ""}${message}`);
    return 2;
  };

  try {
    const { values, positionals } = parseArgs({
      args, allowPositionals: true,
      options: {
        strict: { type: "boolean" }, json: { type: "boolean" }, fix: { type: "boolean" },
        baseline: { type: "string" }, "save-baseline": { type: "boolean" }, help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      console.log(json ? JSON.stringify({ usage }) : usage);
      return 0;
    }
    if (positionals.length > 1) return printError("Expected at most one SQL file or directory.");
    const input = resolve(cwd, positionals[0] ?? (await isDirectory(join(cwd, migrations)) ? migrations : "."));
    const { sql, sources, files } = await loadSql(input, cwd);
    const result = analyzeRlsSchema(sql);
    if (result.error) return printError(result.error.message, sourceLocation(sources, result.error.line));

    const keys = [...new Set(result.findings.flatMap((finding) => finding.affected.map((cell) => fingerprint(finding, cell))))].sort(compare);
    const baseline = values.baseline !== undefined
      ? await loadBaseline(resolve(cwd, values.baseline))
      : new Set(values["save-baseline"] ? keys : []);
    const findings: ReportFinding[] = result.findings.map((finding) => {
      const [schema, table] = JSON.parse(finding.table) as [string, string];
      const newAffected = finding.affected.filter((cell) => !baseline.has(fingerprint(finding, cell)));
      return { ...finding, ...sourceLocation(sources, finding.line), schema, table, newAffected,
        new: newAffected.length > 0,
        blocking: newAffected.length > 0 && (finding.state === "EXPOSED_RLS_OFF" || Boolean(values.strict)) };
    });
    const blocking = findings.filter((finding) => finding.blocking).length;
    const baselineSaved = values["save-baseline"] ? baselineName : null;
    if (baselineSaved) await saveBaseline(join(cwd, baselineSaved), { version: 1, findings: keys });
    const patchFile = values.fix && result.patch ? await writePatch(cwd, result.patch, files) : null;
    const summary = {
      files: sources.length,
      tables: result.tables.length,
      policies: result.tables.reduce((total, table) => total + table.policies.length, 0),
      blocking,
    };
    if (json) {
      console.log(JSON.stringify({ summary, findings, baselineSaved, patchFile, patchAvailable: Boolean(result.patch) }, null, 2));
      if (patchFile) console.error(color(patchReview, 33, process.stderr.isTTY));
    } else {
      console.log(color("LOOPHOLE // STATIC RLS CHECK", 36));
      console.log(`${summary.files} SQL files · ${summary.tables} tables scanned · ${summary.policies} policies evaluated`);
      for (const finding of findings) {
        const critical = finding.state === "EXPOSED_RLS_OFF";
        const status = finding.blocking ? " [BLOCKING]" : finding.new ? "" : " [BASELINE]";
        console.log(`\n${color(critical ? "[CRITICAL]" : "[WARN]", critical ? 31 : 33)} ${finding.state}${status}  ${finding.file}:${finding.line}`);
        console.log(`  ${finding.message}`);
      }
      console.log(`\n${blocking ? `${blocking} blocking findings` : "No blocking findings"}`);
      if (baselineSaved) console.log(`Baseline saved to ${baselineSaved}`);
      if (patchFile) {
        console.log(`Patch written to ${patchFile}`);
        console.log(color(patchReview, 33));
      } else if (blocking && result.patch) {
        console.log("Generate a patch with npx loophole-check --fix (include the same scan path if specified).");
      }
    }
    return blocking ? 1 : 0;
  } catch (error) {
    return printError(error instanceof Error ? error.message : String(error));
  }
}
