export type UserRole = "ADMIN" | "DEVELOPER" | "VIEWER";

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export type Environment = "sandbox" | "fixture";
export type Severity = "P1" | "P2" | "P3" | "P4";
export type IncidentStatus = "OPEN" | "INVESTIGATING" | "REVIEW_REQUIRED" | "MITIGATING" | "RESOLVED";

export interface Service {
  id: string;
  slug: string;
  name: string;
  environment: Environment;
  health: "HEALTHY" | "DEGRADED" | "DOWN" | "UNKNOWN";
  enabled: boolean;
  created_at: string;
}

export interface Incident {
  id: string;
  service_id: string;
  service_slug: string;
  environment: Environment;
  title: string;
  description: string | null;
  severity: Severity;
  status: IncidentStatus;
  origin: "manual" | "auto" | "import";
  window_start: string | null;
  window_end: string | null;
  opened_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  created_by: string | null;
  version: number;
  events?: IncidentEvent[];
}

export interface IncidentEvent {
  id: string;
  event_type: string;
  occurred_at: string;
  actor_id: string | null;
  payload: Record<string, unknown>;
}

export interface IncidentPage {
  items: Incident[];
  next_cursor: string | null;
}

export interface LogEvent {
  id: string;
  service_id: string;
  source: string;
  source_event_key: string;
  timestamp: string;
  level: string;
  logger: string;
  message_redacted: string;
  fingerprint: string;
  trace_id: string | null;
  attributes: Record<string, unknown>;
  ingested_at: string;
}

export interface LogPage {
  items: LogEvent[];
  next_cursor: string | null;
}

export interface IngestionBatch {
  id: string;
  uploader_id: string;
  source_type: string;
  input_digest: string;
  status: "RECEIVED" | "PROCESSING" | "COMPLETED" | "FAILED";
  accepted: number;
  rejected: number;
  duplicates: number;
  sanitized_errors: Array<Record<string, unknown>>;
  idempotency_key: string;
  created_at: string;
}

export interface ApiErrorShape {
  error: {
    code: string;
    message: string;
    request_id: string;
    details: Record<string, unknown>;
  };
}
