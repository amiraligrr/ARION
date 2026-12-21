/** Shared client-side types for the ARION ecosystem APIs (identity, portal, gamification, support). */

export interface ArionPrivacy {
  leaderboard_opt_in: boolean;
  public_profile: boolean;
}

export interface ArionUser {
  id: number;
  user_id: string;
  username: string;
  first_name: string;
  last_name: string;
  display_name: string;
  full_name: string;
  avatar_url: string;
  city: string | null;
  gender: string;
  phone_verified: boolean;
  points_balance: number;
  created_at: string;
  phone?: string;
  privacy?: ArionPrivacy;
  status?: string;
  last_login_at?: string | null;
  deletion_requested_at?: string | null;
}

export interface PublicApp {
  app_id: string;
  name: string;
  package_name: string;
  description: string | null;
  category: string | null;
  icon_url: string;
  current_version: string | null;
  release_status: string;
  myket_url: string | null;
  bazaar_url: string | null;
  website_url: string | null;
}

export interface AppCompact {
  app_id: string;
  name: string;
  icon_url: string;
}

export interface PermissionItem {
  scope: string;
  label: string;
  description: string;
}

export interface ConnectedApp {
  app_id: string;
  name: string;
  package_name: string;
  icon_url: string;
  category: string | null;
  current_version: string | null;
  client_id: string;
  status: string;
  connected_at: string | null;
  last_activity_at: string | null;
  last_connected_at: string | null;
  usage: {
    has_usage_data: boolean;
    usage_seconds: number | null;
    sessions: number;
    events: number;
    achievements: number;
  };
  permissions: PermissionItem[];
  granted_at: string | null;
  links: { myket_url: string | null; bazaar_url: string | null; website_url: string | null };
}

export interface PortalOverview {
  user: ArionUser;
  stats: {
    connected_apps: number;
    usage_seconds: number | null;
    has_usage_data: boolean;
    sessions: number;
    events: number;
    active_days: number;
    points: number;
    achievements_unlocked: number;
    achievements_total: number;
    open_tickets: number;
    total_tickets: number;
  };
  connected_apps: ConnectedApp[];
  usage_by_app: Array<{
    app_id: string;
    name: string;
    icon_url: string;
    has_usage_data: boolean;
    usage_seconds: number | null;
    sessions: number;
    events: number;
    last_activity_at: string | null;
  }>;
  recent_activity: Array<{
    id: number;
    name: string;
    occurred_at: string;
    properties: Record<string, unknown> | null;
    application: AppCompact | null;
  }>;
  recent_sessions: Array<{
    id: number;
    started_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    events_count: number;
    application: AppCompact | null;
  }>;
  recent_tickets: Array<{ id: number; ticket_no: string; subject: string; status: string; priority: string; updated_at: string }>;
}

export interface PortalActivity {
  range: { from: string; to: string; days: number };
  totals: { has_usage_data: boolean; usage_seconds: number | null; sessions: number; events: number; active_days: number };
  weekly: {
    current: { usage_seconds: number | null; sessions: number; events: number; has_usage_data: boolean };
    previous: { usage_seconds: number | null; sessions: number; events: number; has_usage_data: boolean };
  };
  per_app: Array<{
    app_id: string;
    name: string;
    icon_url: string;
    has_usage_data: boolean;
    usage_seconds: number | null;
    sessions: number;
    events: number;
    last_activity_at: string | null;
  }>;
  daily: Array<{ date: string; usage_seconds: number | null; sessions: number; events: number }>;
  recent_sessions: Array<{
    id: number;
    started_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    events_count: number;
    app_version: string | null;
    device_model: string | null;
    platform: string | null;
    application: AppCompact | null;
  }>;
  recent_events: Array<{
    id: number;
    name: string;
    occurred_at: string;
    properties: Record<string, unknown> | null;
    application: AppCompact | null;
  }>;
}

export interface AchievementItem {
  id: number;
  code: string;
  name: string;
  description: string;
  icon: string;
  points: number;
  active: boolean;
  scope: "global" | "application";
  app_id: string | null;
  app_name: string | null;
  icon_url: string | null;
  unlocked: boolean;
  unlocked_at: string | null;
  progress?: { current: number; target: number };
  progress_current?: number;
  progress_target?: number;
  rule?: { event: string; property?: string; operator?: string; value?: unknown; count?: number };
  unlocked_count?: number;
  created_at?: string;
}

export interface PointHistoryItem {
  id: number;
  points: number;
  reason: string;
  source_type: string;
  source_id: string | null;
  app_id: string | null;
  app_name: string | null;
  created_at: string;
}

export interface PointsSummary {
  balance: number;
  lifetime_earned: number;
  lifetime_spent?: number;
  history: PointHistoryItem[];
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  username: string | null;
  display_name: string;
  avatar_url: string;
  points: number;
  is_current_user?: boolean;
  achievements?: number;
  city?: string | null;
}

export interface LeaderboardData {
  enabled: boolean;
  period: string;
  app_id: string | null;
  window?: { from: string; to: string } | null;
  items: LeaderboardEntry[];
}

export interface SupportAttachment {
  id: number;
  original_name: string;
  mime: string;
  size_bytes: number;
  is_image: boolean;
  url: string;
  created_at?: string | null;
}

export interface SupportMessage {
  id: number;
  sender_type: "user" | "owner" | "system";
  sender_name: string;
  body: string | null;
  created_at: string;
  attachments: SupportAttachment[];
}

export interface SupportTicketSummary {
  id: number;
  ticket_no: string;
  subject: string;
  priority: string;
  status: string;
  application: AppCompact | null;
  messages_count: number;
  last_message_at: string | null;
  last_response_at: string | null;
  created_at: string;
  updated_at?: string;
  user?: { user_id: string; username: string; display_name: string; avatar_url?: string };
  last_message?: string | null;
}

export interface SupportTicketDetail {
  id: number;
  ticket_no: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  application: AppCompact | null;
  user: { user_id: string; username: string; display_name: string; avatar_url: string };
  created_at: string;
  updated_at: string;
  last_response_at: string | null;
  closed_at: string | null;
  messages: SupportMessage[];
}

export interface IdentityOverviewData {
  stats: {
    total_accounts: number;
    active_accounts: number;
    new_today: number;
    new_7d: number;
    active_today: number;
    dau_avg_7d: number;
    mau: number;
    ecosystem_active_7d: number;
    linked_installations: number;
    total_installations: number;
    connected_apps: number;
    active_consents: number;
    oauth_clients: number;
    active_access_tokens: number;
    achievements_unlocked: number;
    points_awarded: number;
    open_tickets: number;
  };
  series: Array<{ date: string; active_users: number }>;
  recent_accounts: ArionUser[];
  recent_auth_events: AuthEventItem[];
}

export interface AuthEventItem {
  id: number;
  actor_type: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface IdentityAccountDetail {
  user: ArionUser;
  stats: {
    achievements: number;
    support_tickets: number;
    points_lifetime?: number;
    [key: string]: number | undefined;
  };
  sessions?: Array<{ id: number; ip_hash?: string; user_agent?: string | null; created_at: string; last_seen_at?: string; expires_at: string; revoked_at?: string | null; is_current?: boolean }>;
  connected_apps?: Array<{ app_id: string; name: string; icon_url: string; scopes?: string[]; last_connected_at?: string | null; status?: string }>;
  connections?: Array<{ app_id: string; app_name: string; icon_url: string; client_id?: string; scopes?: string[]; last_connected_at?: string | null; status?: string }>;
  achievements?: Array<{ id: number; name: string; icon?: string; app_id?: string | null; app_name?: string | null; points?: number; unlocked_at?: string | null; code?: string }>;
  points_history?: PointHistoryItem[];
  tickets?: Array<{ id: number; ticket_no?: string; subject: string; status: string; priority?: string; created_at?: string; updated_at?: string }>;
  consents?: Array<{ id: number; app_id?: string; app_name?: string; scopes?: string[]; granted_at?: string; revoked_at?: string | null; status?: string }>;
}

export interface OAuthClientItem {
  id: number;
  application_id: number;
  app_id: string;
  app_name: string;
  package_name?: string;
  client_id: string;
  name: string;
  redirect_uris: string[];
  allowed_scopes: string[];
  status: string;
  is_public: boolean;
  icon_url?: string;
  active_consents?: number;
  connected_users?: number;
  created_at?: string;
  updated_at?: string;
}

export interface OAuthSigningKey {
  id?: number;
  kid: string;
  alg: string;
  status: string;
  created_at?: string;
  rotated_at?: string | null;
  retired_at?: string | null;
}

export interface ConsentItem {
  id: number;
  user: { user_id: string; username: string; display_name: string; avatar_url: string };
  application: AppCompact;
  client_id: string;
  scopes: string[];
  granted_at: string;
  updated_at: string;
  revoked_at: string | null;
  status: "active" | "revoked";
}
