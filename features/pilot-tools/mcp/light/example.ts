// A minimal valid example call for an operation: its required arguments only,
// each with a placeholder of the right type. Built from the operation's exact
// JSON Schema, then checked against its strict Zod schema by the tests.

import type { Operation } from "./operations";

type Json = Record<string, unknown>;

/**
 * Examples for the few operations whose rule cannot be read from the schema
 * (an "at least one of" refinement, a cross-field check).
 */
const PERSON = { email: "name@example.com" };
export const EXAMPLE_OVERRIDES: Record<string, Record<string, unknown>> = {
  // "Provide email, linkedin_url, or person_name with a company" — a refinement.
  fullenrich_emails: { linkedin_url: "https://www.linkedin.com/in/example" },
  fullenrich_phones: PERSON,
  fullenrich_identity: PERSON,
  fullenrich_linkedin: PERSON,
  fullenrich_career: PERSON,
  fullenrich_education_skills: PERSON,
  fullenrich_location: PERSON,
  fullenrich_company: { company_domain: "example.com" },
  // Each row needs an email, linkedin_url or instagram_url — a refinement.
  "lists.import_prospect_list_csv": { list_name: "<list_name>", prospects: [PERSON] },
  // "Give session_id OR rep_user_id": nothing is required on its own.
  "meetings.get_coaching_trend": { session_id: "00000000-0000-4000-8000-000000000000" },
  // A record reference is "<kind>:<uuid>", which no schema format describes.
  "memory.get_memory_graph_record": { record: "organization:00000000-0000-4000-8000-000000000000" },
  "memory.create_memory_graph_note": {
    record: "organization:00000000-0000-4000-8000-000000000000",
    body: "<body>",
  },
  "memory.create_memory_graph_relation": {
    type_id: "00000000-0000-4000-8000-000000000000",
    source: "organization:00000000-0000-4000-8000-000000000000",
    target: "person:00000000-0000-4000-8000-000000000001",
  },
};

function pickVariant(schema: Json): Json {
  for (const key of ["anyOf", "oneOf"]) {
    const variants = schema[key];
    if (Array.isArray(variants)) {
      const usable = variants.find((v) => (v as Json)?.type !== "null") as Json | undefined;
      if (usable) return pickVariant(usable);
    }
  }
  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    return pickVariant(Object.assign({}, ...(schema.allOf as Json[])));
  }
  return schema;
}

function sampleString(schema: Json, name: string): string {
  const format = typeof schema.format === "string" ? schema.format : "";
  const pattern = typeof schema.pattern === "string" ? schema.pattern : "";
  let value: string;
  if (format === "email") value = "name@example.com";
  else if (format === "uri" || format === "url") value = "https://example.com";
  else if (format === "uuid") value = "00000000-0000-4000-8000-000000000000";
  else if (format === "date-time") value = "2026-01-15T09:00:00Z";
  else if (format === "date") value = "2026-01-15";
  else if (format === "time") value = "09:00:00";
  else if (/email/i.test(name)) value = "name@example.com";
  else if (/(url|website|link)$/i.test(name)) value = "https://example.com";
  else if (/domain/i.test(name)) value = "example.com";
  else if (/time_?zone/i.test(name)) value = "Europe/Paris";
  else if (pattern.includes("\\d{4}-\\d{2}-\\d{2}")) value = pattern.includes("T") ? "2026-01-15T09:00:00Z" : "2026-01-15";
  else if (pattern.includes("\\d{2}:\\d{2}") || /\[01\]/.test(pattern)) value = "09:00";
  else value = `<${name}>`;
  if (pattern !== "") {
    // A placeholder must still satisfy the field's pattern (an id alphabet, a
    // 3-letter currency code): take the first candidate that does.
    try {
      const re = new RegExp(pattern);
      const candidates = [value, `${name}_1`, name, "example", "EUR", "abc", "123"];
      value = candidates.find((c) => re.test(c)) ?? value;
    } catch {
      // An unusual pattern syntax: keep the placeholder.
    }
  }
  const min = typeof schema.minLength === "number" ? schema.minLength : 0;
  const max = typeof schema.maxLength === "number" ? schema.maxLength : Infinity;
  if (value.length < min) value = value.padEnd(min, "x");
  if (value.length > max) value = value.slice(0, max);
  return value;
}

function sample(raw: Json, name: string, depth = 0): unknown {
  const schema = pickVariant(raw);
  if ("const" in schema) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if ("default" in schema) return schema.default;
  const type = Array.isArray(schema.type)
    ? (schema.type as string[]).find((t) => t !== "null")
    : (schema.type as string | undefined);

  if (type === "string") return sampleString(schema, name);
  if (type === "integer" || type === "number") {
    if (typeof schema.minimum === "number") return schema.minimum;
    if (typeof schema.exclusiveMinimum === "number") return schema.exclusiveMinimum + 1;
    if (typeof schema.maximum === "number") return Math.min(1, schema.maximum);
    return 1;
  }
  if (type === "boolean") return true;
  if (type === "array") {
    if (depth > 4) return [];
    const items = (Array.isArray(schema.items) ? schema.items[0] : schema.items) as Json | undefined;
    const singular = name.replace(/ies$/, "y").replace(/s$/, "");
    const count = Math.max(1, typeof schema.minItems === "number" ? schema.minItems : 1);
    return Array.from({ length: count }, () => sample(items ?? {}, singular, depth + 1));
  }
  if (type === "object" || schema.properties) {
    if (depth > 4) return {};
    return sampleObject(schema, depth + 1);
  }
  return `<${name}>`;
}

function sampleObject(schema: Json, depth: number): Record<string, unknown> {
  const properties = (schema.properties ?? {}) as Record<string, Json>;
  const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  const out: Record<string, unknown> = {};
  for (const key of required) {
    if (properties[key]) out[key] = sample(properties[key], key, depth);
  }
  return out;
}

/** Minimal arguments for an operation: required fields only. */
export function exampleArguments(op: Operation): Record<string, unknown> {
  return EXAMPLE_OVERRIDES[op.id] ?? sampleObject(op.inputSchema as Json, 0);
}

/** The example as a dispatcher call. */
export function exampleCall(op: Operation): { operation: string; arguments: Record<string, unknown> } {
  return { operation: op.id, arguments: exampleArguments(op) };
}

/** Short human description of what a field accepts, from its JSON Schema. */
export function describeExpected(raw: Json | undefined): string | undefined {
  if (!raw) return undefined;
  const schema = pickVariant(raw);
  if ("const" in schema) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum)) {
    const values = schema.enum.slice(0, 12).map((v) => JSON.stringify(v)).join(" | ");
    return `one of ${values}${schema.enum.length > 12 ? " | …" : ""}`;
  }
  const type = Array.isArray(schema.type)
    ? (schema.type as string[]).find((t) => t !== "null")
    : (schema.type as string | undefined);
  if (!type) return undefined;
  const parts: string[] = [];
  if (type === "array") {
    const items = (Array.isArray(schema.items) ? schema.items[0] : schema.items) as Json | undefined;
    parts.push(`array of ${describeExpected(items) ?? "values"}`);
    if (typeof schema.minItems === "number" && schema.minItems > 0) parts.push(`at least ${schema.minItems}`);
    if (typeof schema.maxItems === "number") parts.push(`at most ${schema.maxItems}`);
  } else {
    parts.push(typeof schema.format === "string" ? `${type} (${schema.format})` : type);
    if (typeof schema.minimum === "number") parts.push(`>= ${schema.minimum}`);
    if (typeof schema.maximum === "number") parts.push(`<= ${schema.maximum}`);
    if (typeof schema.minLength === "number" && schema.minLength > 1) parts.push(`min length ${schema.minLength}`);
    if (typeof schema.maxLength === "number") parts.push(`max length ${schema.maxLength}`);
  }
  return parts.join(", ");
}

/**
 * The same schema with the noise zod emits removed: the regex that restates a
 * `format` (a 100-character pattern after every "format":"uuid") and integer
 * bounds at the limits of a JS number. Nothing a caller could violate is lost.
 */
export function slimSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(slimSchema) as T;
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === "pattern" && typeof (schema as Json).format === "string") continue;
    if (key === "maximum" && value === Number.MAX_SAFE_INTEGER) continue;
    if (key === "minimum" && value === Number.MIN_SAFE_INTEGER) continue;
    out[key] = slimSchema(value);
  }
  return out as T;
}
