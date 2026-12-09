import { parse, type Expr, type QName } from "pgsql-ast-parser";

export const operations = ["SELECT", "INSERT", "UPDATE", "DELETE"] as const;
export const roles = ["anon", "authenticated"] as const;
export type Operation = (typeof operations)[number];
export type Role = (typeof roles)[number];
export type CellState = "EXPOSED_RLS_OFF" | "LOGIC_GAP" | "INTENTIONAL_PUBLIC" | "OWNER_SCOPED" | "DENIED";
export interface Finding {
  line: number;
  state: "EXPOSED_RLS_OFF" | "LOGIC_GAP";
  message: string;
  table: string;
  policy?: string;
  rule: "rls-off" | "implicit-check" | "unscoped-predicate" | "manual-review";
  affected: { role: Role; operation: Operation }[];
}
interface Predicate {
  sql: string;
  ast: Expr;
}
interface PolicyRole {
  name: string;
  keyword?: true;
}
export interface Policy {
  name: string;
  table: QName;
  command: Operation | "ALL";
  roles: PolicyRole[];
  restrictive: boolean;
  using?: Predicate;
  check?: Predicate;
  line: number;
}
export interface TableResult {
  name: string;
  columns: string[];
  ownerColumn?: string;
  rlsEnabled: boolean;
  policies: Policy[];
  cells: Record<Role, Record<Operation, CellState>>;
}
export interface AnalysisResult {
  tables: TableResult[];
  findings: Finding[];
  patch: string;
  error?: { line: number; message: string };
}

interface Token {
  text: string;
  offset: number;
}

// Keep statement boundaries and line offsets intact across comments and SQL literals.
function* statements(sql: string) {
  const pattern = /\s+|--[^\r\n]*|\/\*|\$[a-zA-Z_][\w]*\$|\$\$|[eE]'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|"(?:""|[^"])*"|[a-zA-Z_\u0080-\uffff][\w$\u0080-\uffff]*|[\s\S]/gy;
  let tokens: Token[] = [];
  while (pattern.lastIndex < sql.length) {
    const match = pattern.exec(sql)!;
    const [text] = match;
    if (text === "\\" && !tokens.length) {
      const line = sql.slice(match.index).match(/^\\(?:un)?restrict[ \t]+[a-zA-Z0-9]+[ \t]*(?=\r?$)/m);
      if (line?.index === 0) {
        pattern.lastIndex = match.index + line[0].length;
        continue;
      }
    }
    if (text === "/*") {
      let depth = 1;
      while (depth && pattern.lastIndex < sql.length) {
        const pair = sql.slice(pattern.lastIndex, pattern.lastIndex + 2);
        if (pair === "/*") depth++;
        if (pair === "*/") depth--;
        pattern.lastIndex += pair === "/*" || pair === "*/" ? 2 : 1;
      }
      if (depth) throw new SqlError(match.index, "Unclosed block comment.");
      continue;
    }
    if (/^\s|^--/.test(text)) continue;
    if (text === ";") {
      if (tokens.length) yield tokens;
      tokens = [];
      continue;
    }
    if (text.startsWith("$") && text.endsWith("$") && text.length > 1) {
      const end = sql.indexOf(text, pattern.lastIndex);
      if (end < 0) throw new SqlError(match.index, "Unclosed dollar-quoted string.");
      pattern.lastIndex = end + text.length;
    }
    if (text === "'" || text === '"') throw new SqlError(match.index, "Unclosed quoted value.");
    tokens.push({ text: sql.slice(match.index, pattern.lastIndex), offset: match.index });
  }
  if (tokens.length) yield tokens;
}

class SqlError extends Error {
  constructor(readonly offset: number, message: string) { super(message); }
}

class Statement {
  index = 0;
  constructor(readonly sql: string, readonly tokens: Token[], readonly line: number) {}
  peek() { return this.tokens[this.index]?.text.toUpperCase(); }
  eat(word: string) {
    if (this.peek() !== word) return false;
    this.index++;
    return true;
  }
  expect(word: string) { if (!this.eat(word)) this.fail(`Expected ${word}.`); }
  fail(message: string): never {
    throw new SqlError(this.tokens[this.index]?.offset ?? this.tokens.at(-1)!.offset, message);
  }
  identifier() {
    const text = this.tokens[this.index]?.text ?? "";
    if (!/^(?:"(?:[^"]|"")+"|[a-zA-Z_\u0080-\uffff][\w$\u0080-\uffff]*)$/.test(text)) this.fail("Expected an identifier.");
    this.index++;
    return text.startsWith('"') ? text.slice(1, -1).replaceAll('""', '"') : text.toLowerCase();
  }
  table(): QName {
    const name = this.identifier();
    return this.eat(".") ? { schema: name, name: this.identifier() } : { name };
  }
  predicate(): Predicate {
    this.expect("(");
    const start = this.index;
    let depth = 1;
    while (this.peek() !== undefined && depth > 0) {
      if (this.peek() === "(") depth++;
      if (this.peek() === ")") depth--;
      this.index++;
    }
    if (depth || this.index === start + 1) this.fail("Expected a parenthesized policy expression.");
    const first = this.tokens[start];
    const last = this.tokens[this.index - 2];
    const sql = this.sql.slice(first.offset, last.offset + last.text.length);
    return { sql, ast: parseAt(sql, first.offset, () => parse(sql, "expr")) };
  }
  end() { if (this.peek() !== undefined) this.fail("Unexpected token."); }
}

export function normalizePostgresSqlForAst(rawSql: string): string {
  const insertions: number[] = [];
  for (const tokens of statements(rawSql)) {
    const prefix = tokens.slice(0, 3).map(({ text }) => text.toUpperCase()).join(" ");
    if (!/^(?:CREATE (?:(?:TEMP|TEMPORARY|UNLOGGED) )?TABLE|ALTER TABLE|REFERENCES)(?: |$)/.test(prefix)) continue;
    const statement = new Statement(rawSql, tokens, 1);
    for (let index = 0; index < tokens.length - 1; index++) {
      if (tokens[index].text.toUpperCase() !== "REFERENCES") continue;
      statement.index = index + 1;
      statement.table();
      if (statement.peek() === "(") continue;
      const last = tokens[statement.index - 1];
      insertions.push(last.offset + last.text.length);
    }
  }
  // The AST parser requires a target column. PostgreSQL resolves the real
  // primary key when the declaration omits it, and RLS does not use that key.
  let start = 0;
  const parts: string[] = [];
  for (const offset of insertions) {
    parts.push(rawSql.slice(start, offset), "(id)");
    start = offset;
  }
  parts.push(rawSql.slice(start));
  return parts.join("");
}

function parseAt<T>(source: string, offset: number, read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof SqlError) throw new SqlError(offset + error.offset, error.message);
    const message = String(error instanceof Error ? error.message : error);
    const detail = message.match(/(?:Syntax error|invalid syntax) at line (\d+)(?: col(?:umn)? (\d+))?/i);
    if (detail) {
      const lines = source.match(/[^\r\n]*(?:\r\n|\n|\r)/g) ?? [];
      const lineOffset = lines.slice(0, Number(detail[1]) - 1).reduce((total, line) => total + line.length, 0);
      throw new SqlError(offset + lineOffset, `SQL syntax error at column ${detail[2] ?? 1} of the expression or statement line.`);
    }
    throw new SqlError(offset, message.split("\n")[0]);
  }
}

function readPolicy(statement: Statement): Policy {
  const name = statement.identifier();
  statement.expect("ON");
  const table = statement.table();
  let restrictive = false;
  if (statement.eat("AS")) {
    restrictive = statement.eat("RESTRICTIVE");
    if (!restrictive) statement.expect("PERMISSIVE");
  }
  let command: Policy["command"] = "ALL";
  if (statement.eat("FOR")) {
    const value = statement.peek() as Policy["command"];
    if (value !== "ALL" && !operations.includes(value)) statement.fail("Expected a policy operation.");
    command = value;
    statement.index++;
  }
  const targets = statement.eat("TO") ? readPolicyRoles(statement) : [{ name: "PUBLIC", keyword: true as const }];
  const using = statement.eat("USING") ? statement.predicate() : undefined;
  let check: Predicate | undefined;
  if (statement.eat("WITH")) {
    statement.expect("CHECK");
    check = statement.predicate();
  }
  if (command === "INSERT" && using) statement.fail("INSERT policies accept WITH CHECK only.");
  if ((command === "SELECT" || command === "DELETE") && check) statement.fail(`${command} policies accept USING only.`);
  statement.end();
  return { name, table, command, roles: targets, restrictive, using, check, line: statement.line };
}

function readAlterPolicy(statement: Statement, policies: Map<string, Table>) {
  const name = statement.identifier();
  statement.expect("ON");
  const table = statement.table();
  const entry = policies.get(tableKey(table));
  const previous = entry?.policies.find((policy) => policy.name === name);
  if (!previous || !entry) statement.fail("ALTER POLICY requires the earlier CREATE POLICY in the scan.");
  const policy = { ...previous, line: statement.line };
  if (statement.eat("RENAME")) {
    statement.expect("TO");
    policy.name = statement.identifier();
    if (entry.policies.some((other) => other !== previous && other.name === policy.name)) statement.fail("Duplicate policy name on this table.");
  } else {
    if (!["TO", "USING", "WITH"].includes(statement.peek() ?? "")) statement.fail("Expected TO, USING, or WITH CHECK.");
    if (statement.eat("TO")) policy.roles = readPolicyRoles(statement);
    if (statement.eat("USING")) policy.using = statement.predicate();
    if (statement.eat("WITH")) {
      statement.expect("CHECK");
      policy.check = statement.predicate();
    }
    if (policy.command === "INSERT" && policy.using) statement.fail("INSERT policies accept WITH CHECK only.");
    if ((policy.command === "SELECT" || policy.command === "DELETE") && policy.check) statement.fail(`${policy.command} policies accept USING only.`);
  }
  statement.end();
  entry.policies[entry.policies.indexOf(previous)] = policy;
}

function readPolicyRoles(statement: Statement): PolicyRole[] {
  const targets: PolicyRole[] = [];
  do {
    const special = ["PUBLIC", "CURRENT_USER", "CURRENT_ROLE", "SESSION_USER"].find((role) => statement.eat(role));
    targets.push(special ? { name: special, keyword: true } : { name: statement.identifier() });
  } while (statement.eat(","));
  return targets;
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const tableSql = (table: QName) => table.schema ? `${quote(table.schema)}.${quote(table.name)}` : quote(table.name);
const tableKey = (table: QName) => JSON.stringify([table.schema ?? "public", table.name]);
const displayName = (table: QName) => table.schema ? `${table.schema}.${table.name}` : table.name;

export function findOwnerColumn(name: string, columns: string[]) {
  return ["user_id", "owner_id", "author_id", "profile_id", "created_by", ...(["profiles", "users"].includes(name) ? ["id"] : [])]
    .find((column) => columns.includes(column));
}

function constant(expr?: Expr): boolean | undefined {
  if (expr?.type === "boolean") return expr.value;
  if (expr?.type === "null") return false;
  if (expr?.type === "binary") {
    const left = constant(expr.left);
    const right = constant(expr.right);
    if (expr.op === "AND") {
      if (left === false || right === false) return false;
      if (left && right) return true;
    }
    if (expr.op === "OR") {
      if (left || right) return true;
      if (left === false && right === false) return false;
    }
    if (expr.op === "=" && expr.left.type === "integer" && expr.right.type === "integer") return expr.left.value === expr.right.value;
  }
}

function identity(expr: Expr): boolean {
  if (expr.type === "cast") return identity(expr.operand);
  if (expr.type === "select" && expr.columns?.length === 1 && !expr.from?.length && !expr.where) return identity(expr.columns[0].expr);
  if (expr.type === "member" && expr.op === "->>" && expr.member === "sub") {
    return expr.operand.type === "call" && expr.operand.function.schema === "auth"
      && expr.operand.function.name === "jwt" && expr.operand.args.length === 0;
  }
  return expr.type === "call" && expr.function.schema === "auth" && expr.function.name === "uid" && expr.args.length === 0;
}

function columnReference(expr: Expr, columns: string[]): boolean {
  if (expr.type === "cast") return columnReference(expr.operand, columns);
  return expr.type === "ref" && (!columns.length || columns.includes(expr.name));
}

function ownerScoped(expr: Expr | undefined, columns: string[]): boolean {
  if (expr?.type !== "binary") return false;
  if (expr.op === "AND") return ownerScoped(expr.left, columns) || ownerScoped(expr.right, columns);
  if (expr.op === "OR") return (constant(expr.left) === false || ownerScoped(expr.left, columns))
    && (constant(expr.right) === false || ownerScoped(expr.right, columns));
  return expr.op === "=" && (identity(expr.left) && columnReference(expr.right, columns)
    || identity(expr.right) && columnReference(expr.left, columns));
}

function containsIdentity(expr: unknown): boolean {
  if (!expr || typeof expr !== "object") return false;
  if ("type" in expr && identity(expr as Expr)) return true;
  return Object.values(expr).some(containsIdentity);
}

function ownerBypass(expr: Expr | undefined, columns: string[]): boolean {
  if (expr?.type !== "binary" || ownerScoped(expr, columns)) return false;
  if (expr.op === "OR") return containsIdentity(expr);
  return expr.op === "AND" && (ownerBypass(expr.left, columns) || ownerBypass(expr.right, columns));
}

function predicates(policy: Policy, operation: Operation) {
  if (operation === "INSERT") return [policy.check ?? policy.using];
  if (operation === "UPDATE") return [policy.using, policy.check ?? policy.using];
  return [policy.using];
}

function policySql(policy: Policy, using?: string, check?: string) {
  const table = tableSql(policy.table);
  const name = quote(policy.name);
  const targets = policy.roles.map(({ name, keyword }) => keyword ? name : quote(name));
  return [
    `DROP POLICY IF EXISTS ${name} ON ${table};`,
    `CREATE POLICY ${name} ON ${table} AS ${policy.restrictive ? "RESTRICTIVE" : "PERMISSIVE"} FOR ${policy.command} TO ${targets.join(", ")}`,
    using && `  USING (${using})`,
    check && `  WITH CHECK (${check})`,
  ].filter(Boolean).join("\n") + ";";
}

interface Table {
  table: QName;
  columns: string[];
  line: number;
  rlsEnabled: boolean;
  policies: Policy[];
  declared: boolean;
}

export function analyzeRlsSchema(sql: string): AnalysisResult {
  const tables: TableResult[] = [];
  const findings: Finding[] = [];
  const patches: string[] = [];
  const catalog = new Map<string, Table>();
  const lineStarts = [0, ...Array.from(sql.matchAll(/\r\n|\n|\r/g), (match) => match.index + match[0].length)];
  function lineAt(offset: number) {
    let start = 0;
    let end = lineStarts.length;
    while (start + 1 < end) {
      const middle = Math.floor((start + end) / 2);
      if (lineStarts[middle] <= offset) start = middle;
      else end = middle;
    }
    return start + 1;
  }
  function getTable(table: QName, line: number) {
    const key = tableKey(table);
    const existing = catalog.get(key);
    if (existing) return existing;
    const entry: Table = { table, columns: [], line, rlsEnabled: false, policies: [], declared: false };
    catalog.set(key, entry);
    return entry;
  }
  try {
    for (const tokens of statements(sql)) {
      const offset = tokens[0].offset;
      const statement = new Statement(sql, tokens, lineAt(offset));
      // pgsql-ast-parser handles general DDL and expressions. It lacks RLS
      // statement productions, so read the policy and RLS clauses here.
      if (statement.eat("CREATE") && statement.eat("POLICY")) {
        const policy = readPolicy(statement);
        const table = getTable(policy.table, policy.line);
        if (table.policies.some(({ name }) => name === policy.name)) statement.fail("Duplicate policy name on this table.");
        table.policies.push(policy);
        continue;
      }
      statement.index = 0;
      if (statement.eat("DROP") && statement.eat("POLICY")) {
        if (statement.eat("IF")) statement.expect("EXISTS");
        const name = statement.identifier();
        statement.expect("ON");
        const table = statement.table();
        if (!statement.eat("CASCADE")) statement.eat("RESTRICT");
        statement.end();
        const entry = catalog.get(tableKey(table));
        if (entry) entry.policies = entry.policies.filter((policy) => policy.name !== name);
        continue;
      }
      statement.index = 0;
      if (statement.eat("ALTER") && statement.eat("POLICY")) {
        readAlterPolicy(statement, catalog);
        continue;
      }
      statement.index = 0;
      if (statement.eat("DROP") && statement.eat("TABLE")) {
        if (statement.eat("IF")) statement.expect("EXISTS");
        do { catalog.delete(tableKey(statement.table())); } while (statement.eat(","));
        if (!statement.eat("CASCADE")) statement.eat("RESTRICT");
        statement.end();
        continue;
      }
      statement.index = 0;
      if (statement.eat("ALTER") && statement.eat("TABLE")) {
        if (statement.eat("IF")) statement.expect("EXISTS");
        statement.eat("ONLY");
        const table = statement.table();
        const action = statement.peek();
        if (action && ["ENABLE", "DISABLE", "FORCE", "NO"].includes(action)
          && /^(?:ENABLE|DISABLE|FORCE|NO FORCE) ROW LEVEL SECURITY$/i.test(tokens.slice(statement.index).map(({ text }) => text).join(" "))) {
          const entry = getTable(table, statement.line);
          if (action === "ENABLE" || action === "DISABLE") {
            entry.rlsEnabled = action === "ENABLE";
            if (!entry.rlsEnabled) entry.line = statement.line;
          }
          continue;
        }
        if (statement.eat("SET") && statement.eat("SCHEMA")) {
          const renamed = { ...table, schema: statement.identifier() };
          statement.end();
          const entry = catalog.get(tableKey(table));
          if (entry) {
            catalog.delete(tableKey(table));
            entry.table = renamed;
            for (const policy of entry.policies) policy.table = renamed;
            catalog.set(tableKey(renamed), entry);
          }
          continue;
        }
        if (["VALIDATE", "ATTACH", "DETACH", "CLUSTER", "REPLICA"].includes(action ?? "")) continue;
        if (["ADD", "DROP", "RENAME"].includes(action ?? "") && tokens[statement.index + 1]?.text.toUpperCase() === "CONSTRAINT") {
          let depth = 0;
          const multipleActions = tokens.slice(statement.index + 2).some(({ text }) => {
            if (text === "(") depth++;
            if (text === ")") depth--;
            return text === "," && depth === 0;
          });
          if (!multipleActions) continue;
        }
      }
      const words = tokens.slice(0, 6).map(({ text }) => text.toUpperCase()).join(" ");
      // Skip known statements outside the RLS model after lexical splitting.
      if (/^(?:(?:CREATE(?: OR REPLACE)?|ALTER|DROP) (?:EXTENSION|(?:UNIQUE )?INDEX|(?:CONSTRAINT )?TRIGGER|FUNCTION|PROCEDURE|(?:MATERIALIZED )?VIEW|TYPE|DOMAIN|SCHEMA|SEQUENCE|PUBLICATION|SUBSCRIPTION|RULE|COLLATION|AGGREGATE|EVENT TRIGGER|ROLE|USER|DEFAULT PRIVILEGES)|GRANT|REVOKE|COMMENT|SECURITY LABEL|SET|RESET|SELECT|INSERT|UPDATE|DELETE|TRUNCATE|DO|VACUUM|ANALYZE|BEGIN|START TRANSACTION|COMMIT|END)(?: |$)/.test(words)) continue;
      const source = sql.slice(offset, tokens.at(-1)!.offset + tokens.at(-1)!.text.length);
      for (const node of parseAt(source, offset, () => parse(normalizePostgresSqlForAst(source)))) {
        if (node.type === "create table") {
          const entry = getTable(node.name, statement.line);
          if (node.ifNotExists && entry.declared) continue;
          entry.declared = true;
          entry.table = node.name;
          entry.line = statement.line;
          entry.columns = node.columns.flatMap((column) => column.kind === "column" ? [column.name.name] : []);
        } else if (node.type === "alter table") {
          const entry = catalog.get(tableKey(node.table));
          if (!entry) continue;
          for (const change of node.changes) {
            if (change.type === "add column" && !entry.columns.includes(change.column.name.name)) entry.columns.push(change.column.name.name);
            if (change.type === "drop column") entry.columns = entry.columns.filter((column) => column !== change.column.name);
            if (change.type === "rename column") entry.columns = entry.columns.map((column) => column === change.column.name ? change.to.name : column);
            if (change.type === "rename") {
              const renamed = { ...entry.table, name: change.to.name };
              catalog.delete(tableKey(entry.table));
              entry.table = renamed;
              for (const policy of entry.policies) policy.table = renamed;
              catalog.set(tableKey(renamed), entry);
            }
          }
        }
      }
    }
  } catch (error) {
    return { tables, findings, patch: "", error: {
      line: error instanceof SqlError ? lineAt(error.offset) : 1,
      message: error instanceof Error ? error.message : "Unable to parse SQL.",
    } };
  }

  for (const entry of catalog.values()) {
    const { table, columns, rlsEnabled, policies, line } = entry;
    const name = displayName(table);
    const ownerColumn = findOwnerColumn(table.name, columns);
    const owner = `auth.uid() = ${quote(ownerColumn ?? "user_id")}`;
    const needsWriteFix = new Set<Policy>();
    const missingCheck = new Set<Policy>();
    if (!rlsEnabled) {
      findings.push({ line, state: "EXPOSED_RLS_OFF", table: tableKey(table), rule: "rls-off",
        affected: roles.flatMap((role) => operations.map((operation) => ({ role, operation }))),
        message: `${name} has row-level security disabled.` });
      patches.push(`ALTER TABLE ${tableSql(table)} ENABLE ROW LEVEL SECURITY;`);
      if (!ownerColumn) patches.push("-- TODO: verify owner column (user_id)");
      const names = new Set(policies.map((policy) => policy.name));
      for (const command of operations) {
        let name = `loophole_owner_${command.toLowerCase()}`;
        while (names.has(name)) name += "_";
        patches.push(policySql({ name, table, command, roles: [{ name: "authenticated" }], restrictive: false, line },
          command === "INSERT" ? undefined : owner,
          command === "INSERT" || command === "UPDATE" ? owner : undefined));
      }
    }

    function classify(role: Role, operation: Operation): CellState {
      function gap(policy: Policy, rule: Finding["rule"], message: string) {
        if (!rlsEnabled) return;
        const key = tableKey(table);
        const existing = findings.find((item) => item.table === key && item.policy === policy.name && item.rule === rule);
        if (existing) existing.affected.push({ role, operation });
        else findings.push({ line: policy.line, state: "LOGIC_GAP", table: key, policy: policy.name, rule,
          message: `${name} / ${policy.name}: ${message}`, affected: [{ role, operation }] });
      }
      const applicable = policies.filter((policy) => (policy.command === "ALL" || policy.command === operation)
        && policy.roles.some((target) => target.keyword ? target.name === "PUBLIC" : target.name === role));
      const blocked = (policy: Policy) => predicates(policy, operation).some((value) => constant(value?.ast) === false);
      const allowed = applicable.filter((policy) => !policy.restrictive && !blocked(policy));
      if (!allowed.length || applicable.some((policy) => policy.restrictive && blocked(policy))) return "DENIED";
      let warning = false;
      let publicRead = false;
      for (const policy of allowed) {
        const values = predicates(policy, operation);
        if (operation === "UPDATE" && policy.using && !policy.check) {
          missingCheck.add(policy);
          gap(policy, "implicit-check", "WITH CHECK is implicit. PostgreSQL reuses USING for the new row.");
          warning = true;
        }
        if (values.some((value) => ownerBypass(value?.ast, columns))
          || (operation !== "SELECT" && values.some((value) => !value || constant(value.ast) === true))) {
          needsWriteFix.add(policy);
          gap(policy, "unscoped-predicate", "A predicate can allow access without an ownership check.");
          warning = true;
        } else if (operation === "SELECT" && policy.using && constant(policy.using.ast) === true) {
          publicRead = true;
        } else if (!values.every((value) => ownerScoped(value?.ast, columns))) {
          gap(policy, "manual-review", "Review this predicate manually. Ownership could not be verified.");
          warning = true;
        }
      }
      return warning ? "LOGIC_GAP" : publicRead ? "INTENTIONAL_PUBLIC" : "OWNER_SCOPED";
    }

    const roleCells = (role: Role) => Object.fromEntries(operations.map((operation) => {
      const state = classify(role, operation);
      return [operation, rlsEnabled ? state : "EXPOSED_RLS_OFF"];
    })) as Record<Operation, CellState>;
    const cells = { anon: roleCells("anon"), authenticated: roleCells("authenticated") };
    for (const policy of policies) {
      if (needsWriteFix.has(policy)) {
        if (!ownerColumn && rlsEnabled) patches.push("-- TODO: verify owner column (user_id)");
        const tighten = (value?: Predicate) => value && constant(value.ast) !== true ? `(${value.sql}) AND (${owner})` : owner;
        patches.push(policySql(policy,
          policy.command === "INSERT" ? undefined : tighten(policy.using),
          ["INSERT", "UPDATE", "ALL"].includes(policy.command) ? tighten(policy.check ?? policy.using) : undefined));
      } else if (missingCheck.has(policy)) {
        patches.push(policySql(policy, policy.using!.sql, policy.using!.sql));
      }
    }
    tables.push({ name, columns, ownerColumn, rlsEnabled, policies, cells });
  }
  return { tables, findings, patch: patches.length ? ["BEGIN;", ...patches, "COMMIT;"].join("\n\n") : "" };
}
