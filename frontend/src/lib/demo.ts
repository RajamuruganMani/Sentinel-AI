import { ApiError } from "./api";
import type {
  Incident,
  IngestionBatch,
  LogEvent,
  Service,
} from "./types";
import type { SentinelDataClient as DataClient } from "./api";

export type DemoRole = "ADMIN" | "DEVELOPER" | "VIEWER";

interface DemoState {
  version: 1;
  services: Service[];
  incidents: Incident[];
  logs: LogEvent[];
  batches: IngestionBatch[];
}

const STATE_KEY = "sentinel-ai.demo-state.v1";
const ROLE_KEY = "sentinel-ai.demo-role.v1";
const seedNow = "2027-01-02T06:00:00.000Z";

const seedServices: Service[] = [
  { id: "svc-order", slug: "order-processing", name: "Order Processing Service", environment: "sandbox", health: "DEGRADED", enabled: true, created_at: seedNow },
  { id: "svc-payment", slug: "payment-gateway", name: "Payment Gateway", environment: "sandbox", health: "DOWN", enabled: true, created_at: seedNow },
  { id: "svc-inventory", slug: "inventory", name: "Inventory Service", environment: "fixture", health: "HEALTHY", enabled: true, created_at: seedNow },
  { id: "svc-notification", slug: "notification", name: "Notification Service", environment: "sandbox", health: "HEALTHY", enabled: true, created_at: seedNow },
  { id: "svc-api", slug: "customer-api", name: "Customer API", environment: "sandbox", health: "DEGRADED", enabled: true, created_at: seedNow },
];

function seedIncidents(): Incident[] {
  const definitions = [
    ["inc-001", "svc-payment", "Payment request timeout spike", "P1", "MITIGATING", "import", "Payment authorization requests are timing out after the synthetic dependency outage."],
    ["inc-002", "svc-order", "Database connection pool exhaustion", "P1", "INVESTIGATING", "auto", "Synthetic order workers are waiting for JDBC connections."],
    ["inc-003", "svc-inventory", "Scheduled batch failure", "P2", "OPEN", "manual", "The fixture inventory reconciliation batch failed during validation."],
    ["inc-004", "svc-api", "Elevated API latency", "P2", "REVIEW_REQUIRED", "auto", "P95 latency is elevated in synthetic customer API traffic."],
    ["inc-005", "svc-notification", "Notification queue backlog", "P3", "OPEN", "import", "Delivery notifications are waiting in the synthetic queue."],
    ["inc-006", "svc-order", "Recovered connection pool saturation", "P3", "RESOLVED", "auto", "Synthetic pool utilization returned to normal after the fixture redeployment."],
    ["inc-007", "svc-payment", "External dependency unavailable", "P2", "INVESTIGATING", "auto", "The synthetic payment dependency is not returning healthy responses."],
    ["inc-008", "svc-inventory", "Low stock projection mismatch", "P4", "RESOLVED", "manual", "The fixture report was reconciled successfully."],
    ["inc-009", "svc-api", "Authentication latency regression", "P3", "REVIEW_REQUIRED", "import", "Synthetic login requests show a localized latency increase."],
    ["inc-010", "svc-notification", "Recovered delivery retries", "P4", "RESOLVED", "manual", "Synthetic delivery retries are back within the expected range."],
  ] as const;
  return definitions.map((item, index) => {
    const service = seedServices.find((entry) => entry.id === item[1])!;
    const opened = `2027-01-02T${String(4 - (index % 4)).padStart(2, "0")}:${String((index * 7) % 60).padStart(2, "0")}:00.000Z`;
    const resolved = item[4] === "RESOLVED" ? opened : null;
    return {
      id: item[0],
      service_id: item[1],
      service_slug: service.slug,
      environment: service.environment,
      title: item[2],
      description: item[6],
      severity: item[3],
      status: item[4],
      origin: item[5],
      window_start: opened,
      window_end: resolved ?? "2027-01-02T06:00:00.000Z",
      opened_at: opened,
      last_seen_at: "2027-01-02T06:00:00.000Z",
      resolved_at: resolved,
      created_by: "demo-admin",
      version: 1,
      events: [
        { id: `${item[0]}-created`, event_type: "created", occurred_at: opened, actor_id: "demo-admin", payload: { title: item[2], status: item[4] } },
        { id: `${item[0]}-state`, event_type: "state_changed", occurred_at: "2027-01-02T05:45:00.000Z", actor_id: "demo-admin", payload: { from: "OPEN", to: item[4] } },
      ],
    };
  });
}

function seedLogs(): LogEvent[] {
  const levels = ["INFO", "WARN", "ERROR", "INFO", "DEBUG", "WARN", "ERROR"];
  const sources = ["fixture", "collector", "simulator"];
  const result: LogEvent[] = [];
  const serviceSeedCounts = new Map<string, number>();
  for (let index = 0; index < 70; index += 1) {
    const service = seedServices[index % seedServices.length];
    const serviceSeedCount = (serviceSeedCounts.get(service.id) ?? 0) + 1;
    serviceSeedCounts.set(service.id, serviceSeedCount);
    const minute = index % 60;
    const hour = 1 + Math.floor(index / 60);
    const level = levels[index % levels.length];
    const trace = `trace-demo-${String(index + 1).padStart(4, "0")}`;
    const messages: Record<string, string> = {
      "svc-order": "Synthetic JDBC acquisition wait exceeded the configured sample threshold while processing an order request.",
      "svc-payment": "Synthetic payment authorization request timed out while contacting the isolated dependency fixture.",
      "svc-inventory": "Synthetic inventory reconciliation completed a batch record set with a validation warning.",
      "svc-notification": "Synthetic notification delivery queued a retry after the isolated sink returned a temporary fixture error.",
      "svc-api": "Synthetic customer API request exceeded the latency fixture threshold and entered the trace correlation window.",
    };
    const sourceEventKey = serviceSeedCount <= 10
      ? `demo-existing-${service.id}-${String(serviceSeedCount).padStart(3, "0")}`
      : `fixture-${String(index + 1).padStart(4, "0")}`;
    result.push({
      id: `log-${String(index + 1).padStart(4, "0")}`,
      service_id: service.id,
      source: serviceSeedCount <= 10 ? "upload" : sources[index % sources.length],
      source_event_key: sourceEventKey,
      timestamp: `2027-01-02T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`,
      level,
      logger: `${service.slug}.SyntheticHandler`,
      message_redacted: messages[service.id],
      fingerprint: `demo-source-event:${sourceEventKey}`,
      trace_id: trace,
      attributes: { synthetic: true, scenario: index % 5, request_id: `req-demo-${String(index + 1).padStart(4, "0")}` },
      ingested_at: "2027-01-02T06:00:00.000Z",
    });
  }
  return result;
}

function seedState(): DemoState {
  return {
    version: 1,
    services: seedServices.map((service) => ({ ...service })),
    incidents: seedIncidents(),
    logs: seedLogs(),
    batches: [],
  };
}

function validState(value: unknown): value is DemoState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<DemoState>;
  return state.version === 1 && Array.isArray(state.services) && Array.isArray(state.incidents) && Array.isArray(state.logs) && Array.isArray(state.batches);
}

export function loadDemoState(): DemoState {
  if (typeof window === "undefined") return seedState();
  try {
    const stored = window.localStorage.getItem(STATE_KEY);
    if (!stored) {
      const initial = seedState();
      window.localStorage.setItem(STATE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed: unknown = JSON.parse(stored);
    if (validState(parsed)) return parsed;
  } catch {
    // Corrupt or unavailable storage falls back to the deterministic seed.
  }
  const initial = seedState();
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(initial));
  } catch {
    // The demo remains usable for the current session if storage is unavailable.
  }
  return initial;
}

function saveDemoState(state: DemoState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Keep mutations in memory through the returned state object even without storage.
  }
}

export function getDemoRole(): DemoRole {
  if (typeof window === "undefined") return "ADMIN";
  try {
    const role = window.localStorage.getItem(ROLE_KEY);
    if (role === "ADMIN" || role === "DEVELOPER" || role === "VIEWER") return role;
  } catch {
    // Storage unavailable; use the default demo role.
  }
  return "ADMIN";
}

export function setDemoRole(role: DemoRole): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ROLE_KEY, role);
    } catch {
      // Role remains in the auth provider for this session.
    }
  }
}

export function resetDemoState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(seedState()));
    window.localStorage.setItem(ROLE_KEY, "ADMIN");
  } catch {
    // No external state is touched.
  }
}

interface FixtureRow {
  key: string;
  line: number;
  invalidReason?: string;
  level?: string;
  logger?: string;
  message?: string;
  timestamp?: string;
  traceId?: string;
  fingerprint?: string;
}

function fixtureRows(name: string, serviceId: string): FixtureRow[] {
  if (name.includes("duplicate")) {
    return seedLogs()
      .filter((log) => log.service_id === serviceId && log.source === "upload")
      .map((log, index) => ({
        key: log.source_event_key,
        line: index + 1,
        level: log.level,
        logger: log.logger,
        message: log.message_redacted,
        timestamp: log.timestamp,
        traceId: log.trace_id ?? undefined,
        fingerprint: log.fingerprint,
      }));
  }
  if (name.includes("rejected")) {
    return Array.from({ length: 6 }, (_, index) => ({
      key: `rejected-${index + 1}`,
      line: index + 1,
      invalidReason: index % 2 === 0 ? "Missing required logger." : "Timestamp is not a valid ISO-8601 value.",
    }));
  }
  const count = 10;
  return Array.from({ length: count }, (_, index) => {
    const invalidReason = name.includes("partial")
      ? index === 2 ? "Missing required logger."
        : index === 6 ? "Timestamp is not a valid ISO-8601 value."
          : index === 9 ? "Unsupported log level."
            : undefined
      : undefined;
    return {
      key: `${name.includes("partial") ? "partial" : "success"}-${String(index + 1).padStart(3, "0")}`,
      line: index + 1,
      invalidReason,
      level: index % 4 === 0 ? "ERROR" : index % 3 === 0 ? "WARN" : "INFO",
      logger: `${serviceId}.SyntheticImport`,
      message: `Synthetic ${name.includes("partial") ? "partial" : "successful"} fixture record ${index + 1}.`,
      timestamp: `2027-01-02T05:${String(index).padStart(2, "0")}:00.000Z`,
      traceId: `trace-${name}-${index + 1}`,
    };
  });
}

function requireRole(role: DemoRole, allowed: DemoRole[]): void {
  if (!allowed.includes(role)) {
    throw new ApiError(403, "FORBIDDEN", "This simulated role cannot perform that operation.");
  }
}

function slugValid(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2 && slug.length <= 100;
}

export const demoApi: DataClient = {
  me: async () => {
    const role = getDemoRole();
    return {
      id: `demo-${role.toLowerCase()}`,
      email: `${role.toLowerCase()}@example.invalid`,
      display_name: `${role.charAt(0)}${role.slice(1).toLowerCase()} Demo`,
      role,
      is_active: true,
      created_at: seedNow,
      last_login_at: seedNow,
    };
  },
  login: async () => ({ user: await demoApi.me() }),
  logout: async () => undefined,
  services: async () => loadDemoState().services,
  incidents: async (params = {}) => {
    let items = loadDemoState().incidents;
    if (params.search) {
      const search = params.search.toLowerCase();
      items = items.filter((item) => `${item.title} ${item.description ?? ""}`.toLowerCase().includes(search));
    }
    if (params.severity) items = items.filter((item) => item.severity === params.severity);
    if (params.status) items = items.filter((item) => item.status === params.status);
    if (params.service) items = items.filter((item) => item.service_id === params.service);
    if (params.environment) items = items.filter((item) => item.environment === params.environment);
    if (params.origin) items = items.filter((item) => item.origin === params.origin);
    if (params.from) items = items.filter((item) => item.opened_at >= params.from);
    if (params.to) items = items.filter((item) => item.opened_at <= params.to);
    items = [...items].sort((left, right) => right.opened_at.localeCompare(left.opened_at));
    const limit = Math.min(Number(params.limit ?? 25) || 25, 100);
    const cursor = Number(params.cursor ?? 0);
    const page = items.slice(cursor, cursor + limit);
    const nextCursor = cursor + page.length < items.length ? String(cursor + page.length) : null;
    return { items: page, next_cursor: nextCursor };
  },
  incident: async (id) => {
    const incident = loadDemoState().incidents.find((item) => item.id === id);
    if (!incident) throw new ApiError(404, "NOT_FOUND", "The simulated incident was not found.");
    return incident;
  },
  createIncident: async (payload, key) => {
    void key;
    requireRole(getDemoRole(), ["ADMIN", "DEVELOPER"]);
    const state = loadDemoState();
    const service = state.services.find((item) => item.id === payload.service_id);
    if (!service || !service.enabled) throw new ApiError(422, "INVALID_SERVICE", "Select an enabled registered service.");
    const title = String(payload.title ?? "").trim();
    if (!title || title.length > 300) throw new ApiError(422, "INVALID_TITLE", "Title is required and cannot exceed 300 characters.");
    if (!["P1", "P2", "P3", "P4"].includes(String(payload.severity))) throw new ApiError(422, "INVALID_SEVERITY", "Unsupported severity.");
    const start = String(payload.window_start ?? "");
    const end = String(payload.window_end ?? "");
    if (!start || !end || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end)) || end < start) {
      throw new ApiError(422, "INVALID_WINDOW", "The evidence window must contain valid ordered timestamps.");
    }
    const incident: Incident = {
      id: `inc-demo-${Date.now()}`,
      service_id: service.id,
      service_slug: service.slug,
      environment: service.environment,
      title,
      description: payload.description ? String(payload.description) : null,
      severity: payload.severity as Incident["severity"],
      status: "OPEN",
      origin: "manual",
      window_start: new Date(start).toISOString(),
      window_end: new Date(end).toISOString(),
      opened_at: seedNow,
      last_seen_at: seedNow,
      resolved_at: null,
      created_by: "demo-admin",
      version: 1,
      events: [{ id: `evt-${Date.now()}-created`, event_type: "created", occurred_at: seedNow, actor_id: "demo-admin", payload: { title, status: "OPEN" } }],
    };
    state.incidents.unshift(incident);
    saveDemoState(state);
    return incident;
  },
  updateIncident: async (id, payload) => {
    requireRole(getDemoRole(), ["ADMIN", "DEVELOPER"]);
    const state = loadDemoState();
    const incident = state.incidents.find((item) => item.id === id);
    if (!incident) throw new ApiError(404, "NOT_FOUND", "The simulated incident was not found.");
    if (payload.version !== incident.version) throw new ApiError(409, "STALE_VERSION", "The incident changed; use the latest version.");
    if (payload.title !== undefined) {
      const title = String(payload.title).trim();
      if (!title || title.length > 300) throw new ApiError(422, "INVALID_TITLE", "Title is required and cannot exceed 300 characters.");
      incident.title = title;
    }
    if (payload.severity !== undefined) {
      if (!["P1", "P2", "P3", "P4"].includes(String(payload.severity))) throw new ApiError(422, "INVALID_SEVERITY", "Unsupported severity.");
      incident.severity = payload.severity as Incident["severity"];
    }
    if (payload.status !== undefined) {
      const allowed: Record<Incident["status"], Incident["status"][]> = {
        OPEN: ["INVESTIGATING"],
        INVESTIGATING: ["REVIEW_REQUIRED"],
        REVIEW_REQUIRED: ["MITIGATING", "INVESTIGATING"],
        MITIGATING: ["RESOLVED", "REVIEW_REQUIRED"],
        RESOLVED: ["OPEN"],
      };
      const next = payload.status as Incident["status"];
      if (!allowed[incident.status].includes(next)) throw new ApiError(409, "INVALID_STATE", `Transition from ${incident.status} to ${next} is not allowed.`);
      if (next === "RESOLVED" && !String(payload.resolution_reason ?? "").trim()) throw new ApiError(409, "RESOLUTION_REASON_REQUIRED", "Resolution requires a documented reason.");
      if (next === "OPEN" && !String(payload.reopen_reason ?? "").trim()) throw new ApiError(409, "REOPEN_REASON_REQUIRED", "Reopening requires a recorded reason.");
      const old = incident.status;
      incident.status = next;
      incident.resolved_at = next === "RESOLVED" ? seedNow : null;
      incident.events = incident.events ?? [];
      incident.events.push({
        id: `evt-${Date.now()}-${next}`,
        event_type: next === "RESOLVED" ? "resolved" : next === "OPEN" ? "reopened" : "state_changed",
        occurred_at: seedNow,
        actor_id: "demo-admin",
        payload: { from: old, to: next, resolution_reason: payload.resolution_reason, reopen_reason: payload.reopen_reason },
      });
    }
    incident.version += 1;
    incident.last_seen_at = seedNow;
    incident.events = incident.events ?? [];
    incident.events.push({ id: `evt-${Date.now()}-modified`, event_type: "modified", occurred_at: seedNow, actor_id: "demo-admin", payload: { title: incident.title, severity: incident.severity, status: incident.status, version: incident.version } });
    saveDemoState(state);
    return incident;
  },
  annotateIncident: async (id, text, key) => {
    void key;
    requireRole(getDemoRole(), ["ADMIN", "DEVELOPER"]);
    const state = loadDemoState();
    const incident = state.incidents.find((item) => item.id === id);
    if (!incident) throw new ApiError(404, "NOT_FOUND", "The simulated incident was not found.");
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000) throw new ApiError(422, "INVALID_ANNOTATION", "Annotation text is required and cannot exceed 2000 characters.");
    incident.events = incident.events ?? [];
    incident.events.push({ id: `evt-${Date.now()}-annotation`, event_type: "annotation", occurred_at: seedNow, actor_id: "demo-admin", payload: { text: trimmed } });
    saveDemoState(state);
    return { id: `evt-${Date.now()}-annotation`, text: trimmed };
  },
  logs: async (params = {}) => {
    let items = loadDemoState().logs;
    if (params.service_id) items = items.filter((item) => item.service_id === params.service_id);
    if (params.level) items = items.filter((item) => item.level === params.level);
    if (params.source) items = items.filter((item) => item.source === params.source);
    if (params.search) {
      const search = params.search.toLowerCase();
      items = items.filter((item) => `${item.message_redacted} ${item.trace_id ?? ""}`.toLowerCase().includes(search));
    }
    if (params.from) items = items.filter((item) => item.timestamp >= params.from);
    if (params.to) items = items.filter((item) => item.timestamp <= params.to);
    items = [...items].sort((left, right) => right.timestamp.localeCompare(left.timestamp));
    const limit = Math.min(Number(params.limit ?? 50) || 50, 100);
    const cursor = Number(params.cursor ?? 0);
    const page = items.slice(cursor, cursor + limit);
    const nextCursor = cursor + page.length < items.length ? String(cursor + page.length) : null;
    return { items: page, next_cursor: nextCursor };
  },
  importLogs: async (form, key) => {
    requireRole(getDemoRole(), ["ADMIN", "DEVELOPER"]);
    const state = loadDemoState();
    const serviceId = String(form.get("service_id") ?? "");
    const file = form.get("file");
    const service = state.services.find((item) => item.id === serviceId);
    if (!service || !service.enabled) throw new ApiError(422, "INVALID_SERVICE", "Select an enabled registered service.");
    if (!(file instanceof File)) throw new ApiError(422, "INVALID_FILE", "Select a bundled synthetic log file.");
    const name = file.name.toLowerCase();
    if (!["success-synthetic", "partial-synthetic", "duplicate-synthetic", "rejected-synthetic"].some((prefix) => name.includes(prefix))) {
      throw new ApiError(422, "INVALID_FIXTURE", "Only bundled synthetic fixtures are available in public demo mode.");
    }
    const records = fixtureRows(name, service.id);
    const batchId = `batch-demo-${Date.now()}-${state.batches.length + 1}`;
    let accepted = 0;
    let rejected = 0;
    let duplicates = 0;
    const errors: Array<Record<string, unknown>> = [];
    const source = String(form.get("source") ?? "fixture");
    const seenKeys = new Set<string>();
    for (const record of records) {
      if (record.invalidReason) {
        rejected += 1;
        errors.push({ line: record.line, code: "INVALID_ROW", message: record.invalidReason });
        continue;
      }
      if (seenKeys.has(record.key) || state.logs.some((log) =>
        log.service_id === service.id &&
        log.source === source &&
        log.source_event_key === record.key
      )) {
        duplicates += 1;
        continue;
      }
      seenKeys.add(record.key);
      if (!record.level || !record.logger || !record.message || !record.timestamp) {
        rejected += 1;
        errors.push({ line: record.line, code: "INVALID_ROW", message: "Required synthetic log fields are missing." });
        continue;
      }
      if (!["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"].includes(record.level)) {
        rejected += 1;
        errors.push({ line: record.line, code: "INVALID_ROW", message: "Unsupported log level." });
        continue;
      }
      if (Number.isNaN(Date.parse(record.timestamp))) {
        rejected += 1;
        errors.push({ line: record.line, code: "INVALID_ROW", message: "Timestamp is not a valid ISO-8601 value." });
        continue;
      }
      const fingerprint = record.fingerprint ?? `demo-source-event:${record.key}`;
      state.logs.unshift({
        id: `log-import-${service.id}-${source}-${record.key}`,
        service_id: service.id,
        source,
        source_event_key: record.key,
        timestamp: record.timestamp,
        level: record.level,
        logger: record.logger,
        message_redacted: record.message,
        fingerprint,
        trace_id: record.traceId ?? null,
        attributes: { synthetic: true, import_fixture: name },
        ingested_at: seedNow,
      });
      accepted += 1;
    }
    const batch: IngestionBatch = {
      id: batchId,
      uploader_id: "demo-admin",
      source_type: String(form.get("source") ?? "fixture"),
      input_digest: `synthetic-${name}`,
      status: "COMPLETED",
      accepted,
      rejected,
      duplicates,
      sanitized_errors: errors,
      idempotency_key: key,
      created_at: seedNow,
    };
    state.batches.unshift(batch);
    saveDemoState(state);
    return { batch_id: batchId, status: "COMPLETED", accepted, rejected, duplicates };
  },
  ingestion: async (id) => {
    const batch = loadDemoState().batches.find((item) => item.id === id);
    if (!batch) throw new ApiError(404, "NOT_FOUND", "The simulated ingestion batch was not found.");
    return batch;
  },
  createService: async (payload) => {
    requireRole(getDemoRole(), ["ADMIN"]);
    const state = loadDemoState();
    const name = String(payload.name ?? "").trim();
    const slug = String(payload.slug ?? "").trim();
    if (!name || name.length > 200) throw new ApiError(422, "INVALID_NAME", "Service name is required and cannot exceed 200 characters.");
    if (!slugValid(slug)) throw new ApiError(422, "INVALID_SLUG", "Use a lowercase slug of 2–100 characters.");
    if (!["sandbox", "fixture"].includes(String(payload.environment))) throw new ApiError(422, "INVALID_ENVIRONMENT", "Unsupported environment.");
    if (state.services.some((item) => item.slug === slug)) throw new ApiError(409, "DUPLICATE_SLUG", "A service with this slug already exists.");
    const service: Service = {
      id: `svc-demo-${Date.now()}`,
      slug,
      name,
      environment: payload.environment as Service["environment"],
      health: "HEALTHY",
      enabled: payload.enabled !== false,
      created_at: seedNow,
    };
    state.services.push(service);
    saveDemoState(state);
    return service;
  },
  updateService: async (id, payload) => {
    requireRole(getDemoRole(), ["ADMIN"]);
    const state = loadDemoState();
    const service = state.services.find((item) => item.id === id);
    if (!service) throw new ApiError(404, "NOT_FOUND", "The simulated service was not found.");
    const name = String(payload.name ?? service.name).trim();
    const slug = String(payload.slug ?? service.slug).trim();
    if (!name || name.length > 200) throw new ApiError(422, "INVALID_NAME", "Service name is required and cannot exceed 200 characters.");
    if (!slugValid(slug)) throw new ApiError(422, "INVALID_SLUG", "Use a lowercase slug of 2–100 characters.");
    if (state.services.some((item) => item.id !== id && item.slug === slug)) throw new ApiError(409, "DUPLICATE_SLUG", "A service with this slug already exists.");
    if (!["sandbox", "fixture"].includes(String(payload.environment ?? service.environment))) throw new ApiError(422, "INVALID_ENVIRONMENT", "Unsupported environment.");
    service.name = name;
    service.slug = slug;
    service.environment = payload.environment as Service["environment"] ?? service.environment;
    service.enabled = payload.enabled !== undefined ? Boolean(payload.enabled) : service.enabled;
    saveDemoState(state);
    return service;
  },
};
