export interface Pagination {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: Pagination & Record<string, unknown>;
}

export interface Owner {
  id: number;
  username: string;
  email: string | null;
  name: string;
  last_login_at: string | null;
  created_at: string | null;
}

export interface AppSummary {
  events_24h: number;
  events_7d: number;
  active_users_7d: number;
  sessions_7d: number;
  schemas_count: number;
  records_count: number;
  open_errors: number;
  enabled_modules: string[];
  reported_modules: string[];
}

export interface Application {
  id: number;
  app_id: string;
  name: string;
  package_name: string;
  description: string | null;
  category: string;
  icon_url: string;
  current_version: string;
  myket_url: string | null;
  bazaar_url: string | null;
  website_url: string | null;
  status: "active" | "disabled";
  client_key_prefix: string;
  client_key_rotated_at?: string | null;
  sdk_version: string | null;
  first_connected_at: string | null;
  last_connected_at: string | null;
  connection_status: "connected" | "idle" | "disconnected" | "never";
  config_version: number;
  catalog_listed: boolean;
  release_status: "released" | "beta" | "coming_soon" | "hidden";
  sort_order: number;
  created_at: string;
  updated_at: string;
  summary?: AppSummary;
  catalog?: { listed: boolean; release_status: string; sort_order: number };
}

export interface ModuleInfo {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  settings: unknown;
  updated_at: string | null;
}

export interface AppDetail extends Application {
  modules: ModuleInfo[];
  verification: {
    sdk_connected: boolean;
    latest_sdk_version: string | null;
    latest_app_version: string | null;
    reported_modules: string[];
    verified_modules: string[];
    pending_modules: string[];
    modules_verified: boolean;
    last_seen_at: string | null;
  };
  sdk_connections: Array<{
    installation_uid: string;
    sdk_version: string | null;
    app_version: string | null;
    platform: string | null;
    os_version: string | null;
    device_model: string | null;
    locale: string | null;
    modules: string[];
    connected_at: string;
    last_seen_at: string;
  }>;
  stats: Record<string, number>;
  recent_events: Array<{
    id: number;
    name: string;
    occurred_at: string;
    app_version: string | null;
    installation_uid: string | null;
    external_user_id: string | null;
  }>;
  recent_errors: Array<{
    id: number;
    message: string;
    app_version: string | null;
    sdk_version: string | null;
    occurred_at: string;
    status: string;
  }>;
  schemas: Array<{
    id: number;
    name: string;
    description: string | null;
    version: number;
    enabled: boolean;
    retention_days: number | null;
    records_count: number;
  }>;
  config: {
    version: number;
    maintenance_mode: boolean;
    branding: Record<string, unknown> | null;
    ad_placements: Record<string, string> | null;
  };
}

export interface SchemaField {
  name: string;
  type: string;
  required?: boolean;
  default?: unknown;
  max_length?: number;
  min_length?: number;
  min?: number;
  max?: number;
  enum?: string[];
  indexed?: boolean;
  description?: string;
}

export interface RecordSchema {
  id: number;
  application_id: number;
  app_id?: string;
  app_name?: string;
  name: string;
  description: string | null;
  fields: SchemaField[];
  retention_days: number | null;
  version: number;
  enabled: boolean;
  records_count?: number;
  created_at: string;
  updated_at: string;
}

export interface DynamicRecord {
  id: number;
  application_id: number;
  app_id: string | null;
  app_name: string | null;
  schema_id: number;
  schema_name: string;
  installation_id: number | null;
  installation_uid: string | null;
  external_user_id: string | null;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface HealthComponent {
  key: string;
  label: string;
  status: "operational" | "warning" | "error" | "unavailable";
  status_label?: string;
  summary: string;
  metrics?: Record<string, unknown>;
}

export interface NotificationItem {
  id: number;
  type: string;
  severity: "info" | "success" | "warning" | "error";
  title: string;
  message: string | null;
  link: string | null;
  read_at: string | null;
  is_read: boolean;
  created_at: string;
}
