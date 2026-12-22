"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BarChart3,
  BookOpen,
  Database,
  Download,
  FileJson,
  FileText,
  Filter,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { cn, daysAgoUtc, formatDateTime, formatDecimal, formatNumber, prettyJson, todayUtc } from "@/lib/utils";
import { useApi, useDebounced } from "@/lib/hooks";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Application, DynamicRecord, RecordSchema, SchemaField } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, CodeBlock, ConfirmDialog, CopyButton, EmptyState, ErrorBlock, Field, JsonBlock, LoadingBlock, Modal, PageHeader, Pagination, Panel, StatusBadge, Tabs, Toggle } from "@/components/ui";

const FIELD_TYPES = ["string", "integer", "decimal", "boolean", "date", "datetime", "json", "enum"] as const;

interface FieldDraft {
  name: string;
  type: string;
  required: boolean;
  indexed: boolean;
  max_length: string;
  min_length: string;
  min: string;
  max: string;
  enum: string;
  default: string;
  description: string;
}

function emptyField(): FieldDraft {
  return { name: "", type: "string", required: false, indexed: false, max_length: "1000", min_length: "", min: "", max: "", enum: "", default: "", description: "" };
}

function fieldToDraft(f: SchemaField): FieldDraft {
  return {
    name: f.name,
    type: f.type,
    required: Boolean(f.required),
    indexed: Boolean(f.indexed),
    max_length: f.max_length !== undefined ? String(f.max_length) : "",
    min_length: f.min_length !== undefined ? String(f.min_length) : "",
    min: f.min !== undefined ? String(f.min) : "",
    max: f.max !== undefined ? String(f.max) : "",
    enum: Array.isArray(f.enum) ? f.enum.join(", ") : "",
    default: f.default !== undefined && f.default !== null ? (typeof f.default === "object" ? JSON.stringify(f.default) : String(f.default)) : "",
    description: f.description ?? "",
  };
}

function draftToField(d: FieldDraft, index: number): { field?: SchemaField; error?: string } {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(d.name)) return { error: `fields.${index}.name` };
  const field: SchemaField = { name: d.name, type: d.type, required: d.required, indexed: d.type === "json" ? false : d.indexed };
  if (d.description.trim()) field.description = d.description.trim();
  if (d.type === "string") {
    if (d.max_length !== "") field.max_length = Number(d.max_length);
    if (d.min_length !== "") field.min_length = Number(d.min_length);
  }
  if (d.type === "integer" || d.type === "decimal") {
    if (d.min !== "") field.min = Number(d.min);
    if (d.max !== "") field.max = Number(d.max);
  }
  if (d.type === "enum") {
    field.enum = d.enum.split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (d.default.trim() !== "") {
    try {
      if (d.type === "integer") field.default = parseInt(d.default, 10);
      else if (d.type === "decimal") field.default = Number(d.default);
      else if (d.type === "boolean") field.default = d.default === "true" || d.default === "1";
      else if (d.type === "json") field.default = JSON.parse(d.default);
      else field.default = d.default;
    } catch {
      return { error: `fields.${index}.default` };
    }
  }
  return { field };
}

function SchemaBuilderModal({
  open,
  onClose,
  schema,
  apps,
  defaultAppId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  schema: RecordSchema | null;
  apps: Application[];
  defaultAppId: string;
  onSaved: () => void;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [appId, setAppId] = useState(defaultAppId);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [retention, setRetention] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [fields, setFields] = useState<FieldDraft[]>([emptyField()]);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setLocalError(null);
    if (schema) {
      setAppId(schema.app_id ?? defaultAppId);
      setName(schema.name);
      setDescription(schema.description ?? "");
      setRetention(schema.retention_days !== null ? String(schema.retention_days) : "");
      setEnabled(schema.enabled);
      setFields(schema.fields.length ? schema.fields.map(fieldToDraft) : [emptyField()]);
    } else {
      setAppId(defaultAppId);
      setName("");
      setDescription("");
      setRetention("");
      setEnabled(true);
      setFields([emptyField()]);
    }
  }, [open, schema, defaultAppId]);

  const updateField = (i: number, patch: Partial<FieldDraft>) => setFields((prev) => prev.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));

  const save = async () => {
    setLocalError(null);
    const payloadFields: SchemaField[] = [];
    const bad: Record<string, string[]> = {};
    fields.forEach((d, i) => {
      const res = draftToField(d, i);
      if (res.error) {
        bad[res.error] = [res.error.endsWith(".default") ? t("dynamic.invalidJson") : t("apps.required")];
      } else if (res.field) payloadFields.push(res.field);
    });
    if (Object.keys(bad).length > 0) {
      setErrors(bad);
      return;
    }
    if (!name.trim() || payloadFields.length === 0) {
      setLocalError(t("dynamic.noFieldsYet"));
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || null,
        fields: payloadFields,
        retention_days: retention.trim() === "" ? null : Number(retention),
      };
      if (schema) {
        body.enabled = enabled;
        await api(`/schemas/${schema.id}`, { method: "PUT", body });
      } else {
        body.application_id = appId;
        await api("/schemas", { method: "POST", body });
      }
      toast.success(t("dynamic.schemaSaved"));
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        setLocalError(err.message);
      } else {
        setLocalError(t("error.generic"));
      }
    } finally {
      setSaving(false);
    }
  };

  const firstError = (key: string) => errors[key]?.join(" ");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={schema ? t("dynamic.editSchema") : t("dynamic.newSchema")}
      subtitle={t("dynamic.subtitle")}
      size="full"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{schema ? t("dynamic.updateSchema") : t("dynamic.createSchemaBtn")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {localError ? <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">{localError}</div> : null}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("dynamic.schemaApp")} required>
            <select className="select" value={appId} onChange={(e) => setAppId(e.target.value)} disabled={Boolean(schema)}>
              <option value="">{t("dynamic.pickApp")}</option>
              {apps.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label={t("dynamic.schemaName")} required hint={t("dynamic.schemaNameHint")} error={firstError("name")}>
            <input className="input font-mono text-xs" dir="ltr" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} placeholder={t("dynamic.schemaNamePlaceholder")} disabled={Boolean(schema)} />
          </Field>
          <Field label={t("dynamic.schemaDescription")} error={firstError("description")}>
            <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label={t("dynamic.retention")} hint={t("dynamic.retentionDaysHint")} error={firstError("retention_days")}>
            <input type="number" min={1} max={3650} className="input" dir="ltr" value={retention} onChange={(e) => setRetention(e.target.value)} placeholder={t("dynamic.retentionDefault")} />
          </Field>
        </div>

        {schema ? (
          <div className="flex items-center justify-between rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
            <Toggle checked={enabled} onChange={setEnabled} label={t("common.enabled")} description={t("dynamic.disabled")} />
            <Badge tone="muted">{t("dynamic.version", { version: schema.version })}</Badge>
          </div>
        ) : null}

        {firstError("fields") ? <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">{firstError("fields")}</div> : null}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-fg">{t("dynamic.fields")}</h3>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setFields((f) => [...f, emptyField()])}>{t("dynamic.addField")}</Button>
          </div>
          <div className="space-y-2.5">
            {fields.map((f, i) => (
              <div key={i} className="rounded-2xl border border-line bg-white/[0.02] p-3.5">
                <div className="grid gap-3 md:grid-cols-12">
                  <Field label={t("dynamic.fieldName")} className="md:col-span-3" error={firstError(`fields.${i}.name`)}>
                    <input className="input font-mono text-xs" dir="ltr" value={f.name} onChange={(e) => updateField(i, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} placeholder={t("dynamic.fieldNamePlaceholder")} />
                  </Field>
                  <Field label={t("dynamic.fieldType")} className="md:col-span-2">
                    <select className="select text-xs" value={f.type} onChange={(e) => updateField(i, { type: e.target.value })}>
                      {FIELD_TYPES.map((ft) => <option key={ft} value={ft}>{ft}</option>)}
                    </select>
                  </Field>
                  <Field label={t("dynamic.defaultValue")} className="md:col-span-2" error={firstError(`fields.${i}.default`)}>
                    <input className="input text-xs" dir="ltr" value={f.default} onChange={(e) => updateField(i, { default: e.target.value })} placeholder={t("common.optional")} />
                  </Field>
                  {f.type === "string" ? (
                    <>
                      <Field label={t("dynamic.maxLength")} className="md:col-span-1">
                        <input type="number" className="input text-xs" dir="ltr" value={f.max_length} onChange={(e) => updateField(i, { max_length: e.target.value })} />
                      </Field>
                      <Field label={t("dynamic.minLength")} className="md:col-span-1">
                        <input type="number" className="input text-xs" dir="ltr" value={f.min_length} onChange={(e) => updateField(i, { min_length: e.target.value })} />
                      </Field>
                    </>
                  ) : null}
                  {f.type === "integer" || f.type === "decimal" ? (
                    <>
                      <Field label={t("dynamic.minValue")} className="md:col-span-1">
                        <input type="number" className="input text-xs" dir="ltr" value={f.min} onChange={(e) => updateField(i, { min: e.target.value })} />
                      </Field>
                      <Field label={t("dynamic.maxValue")} className="md:col-span-1">
                        <input type="number" className="input text-xs" dir="ltr" value={f.max} onChange={(e) => updateField(i, { max: e.target.value })} />
                      </Field>
                    </>
                  ) : null}
                  {f.type === "enum" ? (
                    <Field label={t("dynamic.enumValues")} className="md:col-span-4" hint={t("dynamic.enumHint")} error={firstError(`fields.${i}.enum`)}>
                      <input className="input text-xs" dir="ltr" value={f.enum} onChange={(e) => updateField(i, { enum: e.target.value })} placeholder="coins, gem, none" />
                    </Field>
                  ) : null}
                  <div className="flex items-end gap-2 md:col-span-12 md:justify-between">
                    <div className="flex flex-wrap items-center gap-4">
                      <Toggle checked={f.required} onChange={(v) => updateField(i, { required: v })} label={t("dynamic.requiredField")} />
                      {f.type !== "json" ? <Toggle checked={f.indexed} onChange={(v) => updateField(i, { indexed: v })} label={t("dynamic.indexed")} /> : null}
                      <input className="input !h-8 w-56 text-[0.7rem]" value={f.description} onChange={(e) => updateField(i, { description: e.target.value })} placeholder={t("dynamic.fieldDescription")} />
                    </div>
                    <Button size="sm" variant="ghost" icon={Trash2} className="!text-bad" disabled={fields.length <= 1} onClick={() => setFields((prev) => prev.filter((_, idx) => idx !== i))}>
                      {t("dynamic.removeField")}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function RecordForm({ fields, value, onChange }: { fields: SchemaField[]; value: Record<string, unknown>; onChange: (next: Record<string, unknown>) => void }) {
  const { t } = useI18n();
  const set = (name: string, v: unknown) => onChange({ ...value, [name]: v });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => {
        const raw = value[f.name];
        const str = raw === undefined || raw === null ? "" : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
        const common = `id="rf-${f.name}"`;
        return (
          <Field
            key={f.name}
            label={
              <span className="inline-flex items-center gap-1.5">
                <code className="code">{f.name}</code>
                <span className="text-[0.64rem] text-faint">{f.type}</span>
                {f.required ? <span className="text-bad">*</span> : null}
              </span>
            }
            hint={f.description}
            className={f.type === "json" ? "sm:col-span-2" : ""}
          >
            {f.type === "boolean" ? (
              <select {...(common ? {} : {})} id={`rf-${f.name}`} className="select" value={raw === undefined ? "" : raw ? "true" : "false"} onChange={(e) => set(f.name, e.target.value === "" ? undefined : e.target.value === "true")}>
                <option value="">{t("common.optional")}</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : f.type === "enum" ? (
              <select id={`rf-${f.name}`} className="select" value={str} onChange={(e) => set(f.name, e.target.value === "" ? undefined : e.target.value)}>
                <option value="">{t("common.optional")}</option>
                {(f.enum ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === "json" ? (
              <textarea
                id={`rf-${f.name}`}
                className="textarea font-mono text-xs"
                dir="ltr"
                rows={4}
                value={raw === undefined ? "" : typeof raw === "string" ? raw : JSON.stringify(raw, null, 2)}
                onChange={(e) => {
                  const text = e.target.value;
                  if (text.trim() === "") { const next = { ...value }; delete next[f.name]; onChange(next); return; }
                  try { set(f.name, JSON.parse(text)); } catch { set(f.name, text); }
                }}
                placeholder='{"key": "value"}'
              />
            ) : f.type === "date" ? (
              <input id={`rf-${f.name}`} type="date" className="input text-xs" dir="ltr" value={str} onChange={(e) => set(f.name, e.target.value || undefined)} />
            ) : f.type === "datetime" ? (
              <input id={`rf-${f.name}`} type="datetime-local" className="input text-xs" dir="ltr" value={raw instanceof Date ? "" : str.replace(/Z$/, "").slice(0, 16)} onChange={(e) => set(f.name, e.target.value ? new Date(e.target.value).toISOString() : undefined)} />
            ) : f.type === "integer" || f.type === "decimal" ? (
              <input
                id={`rf-${f.name}`}
                type="number"
                step={f.type === "integer" ? 1 : "any"}
                className="input text-xs"
                dir="ltr"
                value={str}
                min={f.min}
                max={f.max}
                onChange={(e) => {
                  const text = e.target.value;
                  if (text === "") { const next = { ...value }; delete next[f.name]; onChange(next); return; }
                  set(f.name, f.type === "integer" ? parseInt(text, 10) : Number(text));
                }}
              />
            ) : (
              <input id={`rf-${f.name}`} className="input text-xs" dir="ltr" maxLength={f.max_length} value={str} onChange={(e) => set(f.name, e.target.value === "" ? undefined : e.target.value)} />
            )}
            {f.default !== undefined && !f.required ? <p className="hint">{t("dynamic.defaultValue")}: {String(f.default)}</p> : null}
          </Field>
        );
      })}
    </div>
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isObjectArray(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.length > 0 && value.every(isPlainObject);
}

const FIELD_LABELS: Record<string, TranslationKey> = {
  wheel_id: "dynamic.fieldWheelId",
  wheel_name: "dynamic.fieldWheelName",
  wheel_type: "dynamic.fieldWheelType",
  winner: "dynamic.fieldWinner",
  winner_weight: "dynamic.fieldWinnerWeight",
  probability: "dynamic.fieldProbability",
  weighted: "dynamic.fieldWeighted",
  option_count: "dynamic.fieldOptionCount",
  spin_number: "dynamic.fieldSpinNumber",
  duration_ms: "dynamic.fieldDuration",
  total_weight: "dynamic.fieldTotalWeight",
  options: "dynamic.fieldOptions",
  name: "dynamic.optionName",
  weight: "dynamic.optionWeight",
};

const FIELD_PRIORITY = ["winner", "wheel_name", "probability", "spin_number", "option_count", "weighted", "total_weight", "duration_ms", "wheel_type", "wheel_id"];

function fieldLabel(key: string, t: (key: TranslationKey) => string): string {
  const labelKey = FIELD_LABELS[key];
  return labelKey ? t(labelKey) : key;
}

function fieldPriority(key: string): number {
  const index = FIELD_PRIORITY.indexOf(key);
  return index === -1 ? FIELD_PRIORITY.length : index;
}

function formatFriendlyValue(key: string, value: unknown, lang: string, t: (key: TranslationKey) => string): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? t("common.yes") : t("common.no");
  if (typeof value === "number") {
    if (key === "probability") return `${formatNumber(value, lang)}${lang === "fa" ? "٪" : "%"}`;
    if (key === "duration_ms") return `${formatDecimal(value / 1000, lang, 2)}${lang === "fa" ? " ثانیه" : "s"}`;
    return formatNumber(value, lang);
  }
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return formatNumber(value.length, lang);
  if (isPlainObject(value)) return prettyJson(value);
  return String(value);
}

/** Compact summary for the explorer table: readable chips plus the list of options. */
function RecordDataSummary({ data }: { data: Record<string, unknown> }) {
  const { t, lang } = useI18n();
  const entries = Object.entries(data ?? {});
  const scalarEntries = entries
    .filter(([, value]) => value === null || ["string", "number", "boolean"].includes(typeof value))
    .sort((a, b) => fieldPriority(a[0]) - fieldPriority(b[0]));
  const shown = scalarEntries.slice(0, 4);
  const arrayEntries = entries.filter(([, value]) => isObjectArray(value));
  const separator = lang === "fa" ? "، " : ", ";

  return (
    <div className="flex max-w-md flex-wrap gap-1">
      {shown.map(([key, value]) => {
        const label = fieldLabel(key, t);
        const text = formatFriendlyValue(key, value, lang, t);
        return (
          <span
            key={key}
            className={cn(
              "max-w-[200px] truncate rounded-md border px-1.5 py-0.5 text-[0.64rem]",
              key === "winner" ? "border-violet-400/40 bg-violet-500/10 text-violet-200" : "border-line bg-white/[0.03] text-muted",
            )}
            title={`${label}: ${text}`}
          >
            <span className={key === "winner" ? "text-violet-300/70" : "text-faint"}>{label}=</span>
            {text}
          </span>
        );
      })}
      {arrayEntries.map(([key, value]) => {
        const rows = value as Record<string, unknown>[];
        const names = rows.map((row) => (typeof row.name === "string" ? row.name : null)).filter((name): name is string => name !== null);
        const label = fieldLabel(key, t);
        const text = names.length ? names.join(separator) : formatNumber(rows.length, lang);
        return (
          <span
            key={key}
            className="max-w-[340px] truncate rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 text-[0.64rem] text-muted"
            title={`${label}: ${text}`}
          >
            <span className="text-faint">{label}:</span> {text}
          </span>
        );
      })}
      {scalarEntries.length > shown.length ? <span className="text-[0.62rem] text-faint">+{scalarEntries.length - shown.length}</span> : null}
    </div>
  );
}

/** Simple, human-readable record view: scalar fields plus a table for arrays such as wheel options. */
function RecordDataView({ data }: { data: Record<string, unknown> }) {
  const { t, lang } = useI18n();
  const entries = Object.entries(data ?? {});
  const scalarEntries = entries
    .filter(([, value]) => value === null || ["string", "number", "boolean"].includes(typeof value))
    .sort((a, b) => fieldPriority(a[0]) - fieldPriority(b[0]));
  const tableEntries = entries.filter(([, value]) => isObjectArray(value));
  const otherEntries = entries.filter(([, value]) => isPlainObject(value) || (Array.isArray(value) && !isObjectArray(value)));
  const winnerName = typeof data.winner === "string" ? data.winner : null;

  return (
    <div className="space-y-4">
      {scalarEntries.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {scalarEntries.map(([key, value]) => {
            const isWinner = key === "winner";
            const text = formatFriendlyValue(key, value, lang, t);
            return (
              <div
                key={key}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-xs",
                  isWinner ? "border-violet-400/40 bg-violet-500/10" : "border-line bg-white/[0.02]",
                )}
              >
                <div className={cn("text-[0.62rem]", isWinner ? "text-violet-300/70" : "text-faint")}>{fieldLabel(key, t)}</div>
                <div
                  className={cn("mt-0.5 truncate font-medium", isWinner ? "text-violet-200" : "text-fg")}
                  dir={key.endsWith("_id") ? "ltr" : undefined}
                  title={text}
                >
                  {text}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {tableEntries.map(([key, value]) => {
        const rows = value as Record<string, unknown>[];
        const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
        const preferred = ["name", "weight", "probability"].filter((col) => keys.includes(col));
        const columns = [...preferred, ...keys.filter((col) => !preferred.includes(col))];
        const winnerRowIndex = key === "options" && winnerName !== null ? rows.findIndex((row) => row.name === winnerName) : -1;
        return (
          <div key={key}>
            <div className="mb-1.5 flex items-center justify-between text-[0.68rem] font-medium text-faint">
              <span>
                {fieldLabel(key, t)} · {formatNumber(rows.length, lang)}
              </span>
            </div>
            <div className="table-wrap rounded-xl border border-line">
              <table className="table">
                <thead>
                  <tr>
                    <th className="w-10">#</th>
                    {columns.map((column) => (
                      <th key={column}>{fieldLabel(column, t)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const isWinner = index === winnerRowIndex;
                    return (
                      <tr key={index} className={isWinner ? "bg-violet-500/10" : undefined}>
                        <td className="tnum text-faint">{formatNumber(index + 1, lang)}</td>
                        {columns.map((column) => (
                          <td key={column} className={cn("text-[0.75rem]", column === "name" ? "font-medium text-fg" : "text-muted")}>
                            <span className="inline-flex items-center gap-1.5">
                              {formatFriendlyValue(column, row[column], lang, t)}
                              {isWinner && column === "name" ? <Badge tone="purple">{t("dynamic.winnerBadge")}</Badge> : null}
                            </span>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {otherEntries.map(([key, value]) => (
        <div key={key}>
          <div className="mb-1.5 text-[0.68rem] font-medium text-faint">{fieldLabel(key, t)}</div>
          <JsonBlock value={value} className="max-h-60 overflow-y-auto" />
        </div>
      ))}
    </div>
  );
}

function DynamicContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<"explorer" | "schemas">(searchParams.get("tab") === "schemas" ? "schemas" : "explorer");
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const [schemaId, setSchemaId] = useState(searchParams.get("schema") ?? "");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("created_at");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [fieldFilters, setFieldFilters] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  const debouncedSearch = useDebounced(search, 350);

  const apps = useApi<{ items: Application[] }>("/apps");
  const schemas = useApi<{ items: RecordSchema[] }>("/schemas", { app_id: appId || undefined });
  const appsList = apps.data?.items ?? [];
  const schemaList = schemas.data?.items ?? [];
  const selectedSchema = schemaList.find((s) => String(s.id) === schemaId) ?? null;

  const recordQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (appId) p.set("app_id", appId);
    if (schemaId) p.set("schema_id", schemaId);
    if (debouncedSearch) p.set("search", debouncedSearch);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    p.set("sort", sort);
    p.set("order", order);
    p.set("page", String(page));
    p.set("per_page", "15");
    Object.entries(fieldFilters).forEach(([k, v]) => {
      if (v.trim() !== "") p.set(`filters[${k}]`, v.trim());
    });
    return p.toString();
  }, [appId, schemaId, debouncedSearch, from, to, sort, order, page, fieldFilters]);

  const records = useApi<DynamicRecord[]>(tab === "explorer" && refreshKey >= 0 ? "/records" : null, recordQuery);
  const stats = useApi<{ total: number; today: number; unique_external_users: number; last_record_at: string | null; last_7_days: Array<{ date: string; count: number }> }>(
    schemaId ? "/records/stats" : null,
    { schema_id: schemaId },
  );

  const [schemaModal, setSchemaModal] = useState<{ open: boolean; schema: RecordSchema | null }>({ open: false, schema: null });
  const [docsSchema, setDocsSchema] = useState<RecordSchema | null>(null);
  const [docs, setDocs] = useState<{ markdown: string; example: unknown } | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RecordSchema | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statsSchema, setStatsSchema] = useState<RecordSchema | null>(null);
  const [statsData, setStatsData] = useState<{ total: number; today: number; unique_external_users: number; last_record_at: string | null; last_7_days: Array<{ date: string; count: number }> } | null>(null);

  const [recordModal, setRecordModal] = useState<{ open: boolean; record: DynamicRecord | null }>({ open: false, record: null });
  const [viewRecord, setViewRecord] = useState<DynamicRecord | null>(null);
  const [recordMode, setRecordMode] = useState<"form" | "json">("form");
  const [recordData, setRecordData] = useState<Record<string, unknown>>({});
  const [recordJson, setRecordJson] = useState("{}");
  const [recordJsonError, setRecordJsonError] = useState<string | null>(null);
  const [recordErrors, setRecordErrors] = useState<Record<string, string[]>>({});
  const [recordSaving, setRecordSaving] = useState(false);
  const [deleteRecord, setDeleteRecord] = useState<DynamicRecord | null>(null);
  const [recordRefresh, setRecordRefresh] = useState(0);
  const [newRecordTarget, setNewRecordTarget] = useState<{ appId: string; schemaId: string }>({ appId: "", schemaId: "" });

  useEffect(() => {
    setPage(1);
    setFieldFilters({});
  }, [appId, schemaId, debouncedSearch, from, to, sort, order]);

  // When no schema chosen, default stats not shown.
  const refreshAll = useCallback(() => {
    schemas.reload();
    records.reload();
    stats.reload();
    setRefreshKey((k) => k + 1);
  }, [schemas, records, stats]);

  const openDocs = async (schema: RecordSchema) => {
    setDocsSchema(schema);
    setDocs(null);
    setDocsLoading(true);
    try {
      const res = await api<{ markdown: string; example: unknown }>(`/schemas/${schema.id}/docs`);
      setDocs(res.data);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDocsLoading(false);
    }
  };

  const openStats = async (schema: RecordSchema) => {
    setStatsSchema(schema);
    setStatsData(null);
    try {
      const res = await api<{ total: number; today: number; unique_external_users: number; last_record_at: string | null; last_7_days: Array<{ date: string; count: number }> }>(`/schemas/${schema.id}/stats`);
      setStatsData(res.data);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const confirmDeleteSchema = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/schemas/${deleteTarget.id}`, { method: "DELETE", query: { force: 1 } });
      toast.success(t("dynamic.schemaDeleted"));
      setDeleteTarget(null);
      if (String(deleteTarget.id) === schemaId) setSchemaId("");
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeleting(false);
    }
  };

  const openNewRecord = () => {
    const app = appId || appsList[0]?.app_id || "";
    const schema = schemaId || schemaList.find((s) => s.app_id === app)?.id?.toString() || "";
    if (!app || !schema) {
      toast.error(schemaList.length === 0 ? t("dynamic.noSchemasDesc") : t("dynamic.pickSchema"));
      return;
    }
    setNewRecordTarget({ appId: app, schemaId: schema });
    setRecordModal({ open: true, record: null });
    setRecordData({});
    setRecordJson("{}");
    setRecordMode("form");
    setRecordErrors({});
  };

  const openEditRecord = (record: DynamicRecord) => {
    setNewRecordTarget({ appId: record.app_id ?? "", schemaId: String(record.schema_id) });
    setRecordModal({ open: true, record });
    setRecordData(record.data ?? {});
    setRecordJson(prettyJson(record.data ?? {}));
    setRecordMode("form");
    setRecordErrors({});
  };

  const modalSchema = useMemo(() => {
    if (recordModal.record) return schemaList.find((s) => s.id === recordModal.record?.schema_id) ?? null;
    return schemaList.find((s) => String(s.id) === newRecordTarget.schemaId) ?? null;
  }, [recordModal, newRecordTarget, schemaList]);

  const saveRecord = async () => {
    setRecordErrors({});
    let data: unknown = recordData;
    if (recordMode === "json") {
      try {
        data = JSON.parse(recordJson);
        if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("not object");
      } catch {
        setRecordJsonError(t("dynamic.invalidJson"));
        return;
      }
    }
    setRecordJsonError(null);
    setRecordSaving(true);
    try {
      if (recordModal.record) {
        await api(`/records/${recordModal.record.id}`, { method: "PATCH", body: { data } });
      } else {
        await api("/records", { method: "POST", body: { application_id: newRecordTarget.appId, schema_id: Number(newRecordTarget.schemaId), data } });
      }
      toast.success(t("dynamic.recordSaved"));
      setRecordModal({ open: false, record: null });
      setRecordRefresh((k) => k + 1);
      refreshAll();
    } catch (err) {
      if (err instanceof ApiError) {
        setRecordErrors(err.fieldErrors());
        toast.error(err.message);
      } else {
        toast.error(t("error.generic"));
      }
    } finally {
      setRecordSaving(false);
    }
  };

  const confirmDeleteRecord = async () => {
    if (!deleteRecord) return;
    try {
      await api(`/records/${deleteRecord.id}`, { method: "DELETE" });
      toast.success(t("dynamic.recordDeleted"));
      setDeleteRecord(null);
      setRecordRefresh((k) => k + 1);
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const exportRecords = async (format: "csv" | "json") => {
    try {
      const q = new URLSearchParams(recordQuery);
      q.delete("page");
      q.delete("per_page");
      q.set("format", format);
      await downloadFile("/records/export", `arion-records-${format === "csv" ? "export.csv" : "export.json"}`, q.toString());
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const activeSchemaForFilters = selectedSchema ?? (schemaId ? null : null);
  const filterFields = useMemo(() => {
    if (selectedSchema) return selectedSchema.fields.slice(0, 6);
    return [];
  }, [selectedSchema]);

  // When new record app differs from filter, schemas for that app might not be loaded; load on demand via modal local fetch.
  const [modalSchemas, setModalSchemas] = useState<RecordSchema[]>([]);
  useEffect(() => {
    if (!recordModal.open) return;
    api<{ items: RecordSchema[] }>("/schemas", { query: { app_id: newRecordTarget.appId } })
      .then((res) => setModalSchemas(res.data.items))
      .catch(() => setModalSchemas([]));
  }, [recordModal.open, newRecordTarget.appId]);
  const formSchema = recordModal.record ? schemaList.find((s) => s.id === recordModal.record?.schema_id) ?? modalSchemas.find((s) => s.id === recordModal.record?.schema_id) ?? null : modalSchemas.find((s) => String(s.id) === newRecordTarget.schemaId) ?? schemaList.find((s) => String(s.id) === newRecordTarget.schemaId) ?? null;

  const tabs = [
    { key: "explorer" as const, label: t("dynamic.tabExplorer"), icon: Database },
    { key: "schemas" as const, label: t("dynamic.tabSchemas"), icon: FileJson, count: schemaList.length },
  ];

  return (
    <AppShell>
      <PageHeader
        title={t("dynamic.title")}
        subtitle={t("dynamic.subtitle")}
        actions={
          <>
            <Button variant="secondary" icon={Plus} onClick={() => { setTab("schemas"); setSchemaModal({ open: true, schema: null }); }}>{t("dynamic.newSchema")}</Button>
            <Button variant="primary" icon={Plus} onClick={openNewRecord}>{t("dynamic.newRecord")}</Button>
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs tabs={tabs} active={tab} onChange={setTab} className="w-fit" />
        <div className="flex flex-wrap items-center gap-2">
          <select className="select !h-9 w-48 text-xs" value={appId} onChange={(e) => { setAppId(e.target.value); setSchemaId(""); }}>
            <option value="">{t("dynamic.allApps")}</option>
            {appsList.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
          </select>
          {tab === "explorer" ? (
            <select className="select !h-9 w-52 text-xs" value={schemaId} onChange={(e) => setSchemaId(e.target.value)}>
              <option value="">{t("dynamic.allSchemas")}</option>
              {schemaList.map((s) => <option key={s.id} value={String(s.id)}>{s.name}{s.app_name ? ` · ${s.app_name}` : ""}</option>)}
            </select>
          ) : null}
        </div>
      </div>

      {tab === "schemas" ? (
        schemas.loading && !schemas.data ? (
          <LoadingBlock />
        ) : schemaList.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={Database}
              title={t("dynamic.noSchemas")}
              description={t("dynamic.noSchemasDesc")}
              action={<Button variant="primary" icon={Plus} onClick={() => setSchemaModal({ open: true, schema: null })}>{t("dynamic.newSchema")}</Button>}
            />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {schemaList.map((s) => (
              <div key={s.id} className="panel flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-mono text-sm font-semibold text-fg" dir="ltr">{s.name}</h3>
                      <Badge tone="muted">{t("dynamic.version", { version: s.version })}</Badge>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[0.68rem] text-faint">
                      <span>{s.app_name}</span>
                      {!s.enabled ? <Badge tone="muted">{t("dynamic.disabled")}</Badge> : null}
                    </div>
                  </div>
                  <Badge tone="purple">{t("dynamic.recordsCount", { count: formatNumber(s.records_count ?? 0, lang) })}</Badge>
                </div>
                <p className="mt-2 line-clamp-2 min-h-[2.2rem] text-xs leading-5 text-muted">{s.description || "—"}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.fields.slice(0, 5).map((f) => (
                    <span key={f.name} className="inline-flex items-center gap-1 rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 font-mono text-[0.62rem] text-muted" dir="ltr">
                      {f.name}:{f.type}
                      {f.required ? <span className="text-bad">*</span> : null}
                      {f.indexed ? <span className="text-cyan">#</span> : null}
                    </span>
                  ))}
                  {s.fields.length > 5 ? <span className="text-[0.64rem] text-faint">+{s.fields.length - 5}</span> : null}
                </div>
                <div className="mt-3 text-[0.66rem] text-faint">
                  {t("dynamic.retention")}: {s.retention_days !== null ? `${s.retention_days} ${t("common.days")}` : t("dynamic.retentionDefault")}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-3.5">
                  <Button size="sm" variant="secondary" icon={BookOpen} onClick={() => void openDocs(s)}>{t("dynamic.docs")}</Button>
                  <Button size="sm" variant="ghost" icon={BarChart3} onClick={() => void openStats(s)}>{t("dynamic.stats")}</Button>
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setSchemaModal({ open: true, schema: s })}>{t("dynamic.edit")}</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} className="text-bad!" onClick={() => setDeleteTarget(s)}>{t("dynamic.delete")}</Button>
                  <Link href={`/owner/dynamic-data/?tab=explorer&app=${s.app_id ?? ""}&schema=${s.id}`} onClick={() => { setTab("explorer"); setAppId(s.app_id ?? ""); setSchemaId(String(s.id)); }} className="btn btn-ghost btn-sm ms-auto">
                    {t("dynamic.records")} →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <>
          {/* Stats strip when schema selected */}
          {schemaId && stats.data ? (
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="panel px-4 py-3"><div className="text-[0.66rem] text-muted">{t("dynamic.statsTotal")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(stats.data.total, lang)}</div></div>
              <div className="panel px-4 py-3"><div className="text-[0.66rem] text-muted">{t("dynamic.statsToday")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(stats.data.today, lang)}</div></div>
              <div className="panel px-4 py-3"><div className="text-[0.66rem] text-muted">{t("dynamic.statsUsers")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(stats.data.unique_external_users, lang)}</div></div>
              <div className="panel px-4 py-3"><div className="text-[0.66rem] text-muted">{t("dynamic.lastRecord")}</div><div className="mt-1 truncate text-xs font-medium text-fg">{stats.data.last_record_at ? formatDateTime(stats.data.last_record_at, lang) : "—"}</div></div>
            </div>
          ) : null}

          <Panel className="mb-4" bodyClassName="!py-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <label className="label">{t("common.search")}</label>
                <Search size={14} className="pointer-events-none absolute start-3 top-[2.15rem] text-faint" />
                <input className="input ps-8!" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("dynamic.searchRecords")} />
              </div>
              <div><label className="label">{t("dynamic.from")}</label><input type="date" className="input text-xs" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div><label className="label">{t("dynamic.to")}</label><input type="date" className="input text-xs" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} /></div>
              <div>
                <label className="label">{t("dynamic.sortBy")}</label>
                <select className="select" value={`${sort}:${order}`} onChange={(e) => { const [s, o] = e.target.value.split(":"); setSort(s); setOrder(o); }}>
                  <option value="created_at:desc">{t("dynamic.sortCreated")} · {t("dynamic.newestFirst")}</option>
                  <option value="created_at:asc">{t("dynamic.sortCreated")} · {t("dynamic.oldestFirst")}</option>
                  <option value="updated_at:desc">{t("dynamic.sortUpdated")} ↓</option>
                  <option value="id:desc">{t("dynamic.sortId")} ↓</option>
                </select>
              </div>
              <div className="flex items-end gap-1.5">
                <Button size="sm" variant="secondary" icon={Download} onClick={() => void exportRecords("csv")} className="flex-1">{t("common.csv")}</Button>
                <Button size="sm" variant="secondary" icon={Download} onClick={() => void exportRecords("json")} className="flex-1">{t("common.json")}</Button>
              </div>
            </div>
            {schemaId ? (
              <div className="mt-3 border-t border-line/70 pt-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[0.68rem] text-faint">
                  <Filter size={12} /> {t("dynamic.fieldFilters")}
                  {Object.values(fieldFilters).some((v) => v.trim() !== "") ? (
                    <button type="button" className="text-accent hover:underline" onClick={() => setFieldFilters({})}>{t("dynamic.clearFilters")}</button>
                  ) : null}
                </div>
                {filterFields.length === 0 ? (
                  <p className="text-[0.68rem] text-faint">{t("dynamic.allSchemas")}</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                    {filterFields.map((f) => (
                      <input
                        key={f.name}
                        className="input !h-8 text-[0.7rem]"
                        placeholder={`${f.name} (${f.type})`}
                        dir="ltr"
                        value={fieldFilters[f.name] ?? ""}
                        onChange={(e) => setFieldFilters((prev) => ({ ...prev, [f.name]: e.target.value }))}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-[0.68rem] text-faint">{t("dynamic.fieldFiltersHint")}</p>
            )}
          </Panel>

          <Panel bodyClassName="px-0! pb-0!">
            {records.loading && !records.data ? (
              <LoadingBlock />
            ) : records.error && !records.data ? (
              <ErrorBlock message={records.error.message} onRetry={records.reload} />
            ) : (records.data ?? []).length === 0 ? (
              <EmptyState icon={Database} title={t("dynamic.noRecords")} description={t("dynamic.noRecordsDesc")} action={<Button variant="primary" icon={Plus} onClick={openNewRecord}>{t("dynamic.newRecord")}</Button>} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t("dynamic.recordId")}</th>
                        <th>{t("dynamic.schema")}</th>
                        <th>{t("dynamic.user")}</th>
                        <th>{t("dynamic.data")}</th>
                        <th>{t("dynamic.createdAt")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {(records.data ?? []).map((r) => (
                        <tr key={r.id} className="cursor-pointer" onClick={() => setViewRecord(r)}>
                          <td className="font-mono text-[0.7rem] text-faint" dir="ltr">#{r.id}</td>
                          <td>
                            <div className="font-mono text-[0.72rem] text-violet-200" dir="ltr">{r.schema_name}</div>
                            <div className="mt-0.5 max-w-[110px] truncate text-[0.64rem] text-faint">{r.app_name}</div>
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {r.external_user_id ? <Badge tone="purple">{r.external_user_id}</Badge> : <Badge tone="muted">{t("users.anonymous")}</Badge>}
                              {r.installation_uid ? <span className="font-mono text-[0.62rem] text-faint" dir="ltr">{r.installation_uid.slice(0, 8)}…</span> : null}
                            </div>
                          </td>
                          <td>
                            <RecordDataSummary data={r.data ?? {}} />
                          </td>
                          <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatDateTime(r.created_at, lang)}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openEditRecord(r)} aria-label={t("dynamic.editRecord")} />
                              <Button size="sm" variant="ghost" icon={Trash2} className="text-bad!" onClick={() => setDeleteRecord(r)} aria-label={t("dynamic.deleteRecord")} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={records.meta?.page ?? 1} totalPages={records.meta?.total_pages ?? 1} total={records.meta?.total ?? 0} perPage={records.meta?.per_page ?? 15} onChange={setPage} />
              </>
            )}
          </Panel>
        </>
      )}

      {/* Schema builder modal */}
      <SchemaBuilderModal
        open={schemaModal.open}
        onClose={() => setSchemaModal({ open: false, schema: null })}
        schema={schemaModal.schema}
        apps={appsList}
        defaultAppId={appId || appsList[0]?.app_id || ""}
        onSaved={refreshAll}
      />

      {/* Docs modal */}
      <Modal
        open={docsSchema !== null}
        onClose={() => { setDocsSchema(null); setDocs(null); }}
        title={t("dynamic.schemaDocsTitle")}
        subtitle={docsSchema ? `${docsSchema.name} · ${t("dynamic.schemaDocsDesc")}` : undefined}
        size="lg"
        footer={
          <>
            {docs ? <CopyButton text={docs.markdown} label={t("dynamic.copyDocs")} variant="primary" /> : null}
            <Button onClick={() => { setDocsSchema(null); setDocs(null); }}>{t("common.close")}</Button>
          </>
        }
      >
        {docsLoading ? <LoadingBlock /> : docs ? (
          <div dir="ltr" className="prose-arion max-h-[60vh] overflow-y-auto scroll-thin pe-2 text-start">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{docs.markdown}</ReactMarkdown>
          </div>
        ) : null}
      </Modal>

      {/* Schema stats modal */}
      <Modal open={statsSchema !== null} onClose={() => { setStatsSchema(null); setStatsData(null); }} title={t("dynamic.statsTitle", { name: statsSchema?.name ?? "" })} size="md" footer={<Button onClick={() => { setStatsSchema(null); setStatsData(null); }}>{t("common.close")}</Button>}>
        {statsData ? (
          <div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-line bg-white/[0.02] p-3"><div className="text-[0.64rem] text-faint">{t("dynamic.statsTotal")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(statsData.total, lang)}</div></div>
              <div className="rounded-xl border border-line bg-white/[0.02] p-3"><div className="text-[0.64rem] text-faint">{t("dynamic.statsToday")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(statsData.today, lang)}</div></div>
              <div className="rounded-xl border border-line bg-white/[0.02] p-3"><div className="text-[0.64rem] text-faint">{t("dynamic.statsUsers")}</div><div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(statsData.unique_external_users, lang)}</div></div>
            </div>
            <div className="mt-4 flex h-36 items-end gap-2">
              {statsData.last_7_days.map((d) => {
                const max = Math.max(...statsData.last_7_days.map((x) => x.count), 1);
                return (
                  <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="tnum text-[0.62rem] text-muted">{formatNumber(d.count, lang)}</span>
                    <div className="w-full rounded-t-lg bg-gradient-to-t from-violet-600/40 to-fuchsia-400/80" style={{ height: `${Math.max(4, (d.count / max) * 100)}%` }} />
                    <span className="text-[0.58rem] text-faint" dir="ltr">{d.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : <LoadingBlock />}
      </Modal>

      {/* Delete schema confirm */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteSchema()}
        title={t("dynamic.deleteSchemaConfirm", { name: deleteTarget?.name ?? "" })}
        description={
          <div className="space-y-2">
            <p>{t("dynamic.deleteSchemaDesc")}</p>
            {(deleteTarget?.records_count ?? 0) > 0 ? (
              <p className="rounded-xl border border-bad/30 bg-bad/10 px-3 py-2.5 text-bad">{t("dynamic.deleteSchemaWithRecords", { count: formatNumber(deleteTarget?.records_count ?? 0, lang) })}</p>
            ) : null}
          </div>
        }
        confirmLabel={(deleteTarget?.records_count ?? 0) > 0 ? t("dynamic.forceDelete") : t("common.delete")}
        danger
        loading={deleting}
      />

      {/* Record view modal */}
      <Modal
        open={viewRecord !== null}
        onClose={() => setViewRecord(null)}
        title={t("dynamic.recordDetails")}
        subtitle={viewRecord ? `${viewRecord.schema_name} · #${viewRecord.id}` : undefined}
        size="lg"
        footer={
          <>
            {viewRecord ? <Button variant="secondary" icon={Pencil} onClick={() => { const r = viewRecord; setViewRecord(null); openEditRecord(r); }}>{t("dynamic.editRecord")}</Button> : null}
            <Button onClick={() => setViewRecord(null)}>{t("common.close")}</Button>
          </>
        }
      >
        {viewRecord ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                [t("catalog.app"), viewRecord.app_name ?? "—"],
                [t("dynamic.schema"), viewRecord.schema_name],
                [t("users.installationId"), viewRecord.installation_uid ?? "—"],
                [t("users.externalUser"), viewRecord.external_user_id ?? t("users.anonymous")],
                [t("dynamic.createdAt"), formatDateTime(viewRecord.created_at, lang)],
                [t("common.updated"), formatDateTime(viewRecord.updated_at, lang)],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-xs">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="mt-0.5 truncate font-medium text-fg">{String(v)}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[0.68rem] font-medium text-faint">
                <span>{t("dynamic.data")}</span>
                <CopyButton text={prettyJson(viewRecord.data)} label={t("common.copy")} size="sm" variant="ghost" />
              </div>
              <RecordDataView data={viewRecord.data ?? {}} />
              <details className="mt-3 rounded-xl border border-line bg-white/[0.02]">
                <summary className="cursor-pointer select-none px-3 py-2.5 text-[0.68rem] font-medium text-muted">
                  {t("dynamic.jsonMode")}
                </summary>
                <div className="border-t border-line p-2">
                  <JsonBlock value={viewRecord.data} className="max-h-60 overflow-y-auto" />
                </div>
              </details>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Record create/edit modal */}
      <Modal
        open={recordModal.open}
        onClose={() => setRecordModal({ open: false, record: null })}
        title={recordModal.record ? t("dynamic.editRecord") : t("dynamic.newRecord")}
        subtitle={formSchema ? `${formSchema.name} · ${formSchema.app_name ?? ""}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRecordModal({ open: false, record: null })} disabled={recordSaving}>{t("common.cancel")}</Button>
            <Button variant="primary" loading={recordSaving} onClick={() => void saveRecord()}>{t("common.save")}</Button>
          </>
        }
      >
        {!recordModal.record ? (
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Field label={t("dynamic.schemaApp")}>
              <select className="select" value={newRecordTarget.appId} onChange={(e) => setNewRecordTarget({ appId: e.target.value, schemaId: "" })}>
                {appsList.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label={t("dynamic.schemaFilter")}>
              <select className="select" value={newRecordTarget.schemaId} onChange={(e) => setNewRecordTarget((p) => ({ ...p, schemaId: e.target.value }))}>
                <option value="">{t("dynamic.pickSchema")}</option>
                {modalSchemas.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
            </Field>
          </div>
        ) : null}
        {formSchema ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex gap-1 rounded-lg border border-line bg-input p-1 text-[0.7rem]">
                {(["form", "json"] as const).map((m) => (
                  <button key={m} type="button" className={cn("rounded-md px-2.5 py-1 transition", recordMode === m ? "bg-accent text-white" : "text-muted hover:text-fg")} onClick={() => { setRecordMode(m); if (m === "json") setRecordJson(prettyJson(recordData)); else if (!recordJsonError) { try { const parsed = JSON.parse(recordJson); if (parsed && typeof parsed === "object") setRecordData(parsed); } catch { /* keep */ } } }}>
                    {m === "form" ? t("dynamic.formMode") : t("dynamic.jsonMode")}
                  </button>
                ))}
              </div>
              <span className="text-[0.66rem] text-faint">{t("dynamic.fieldsCount", { count: formSchema.fields.length })}</span>
            </div>
            {Object.keys(recordErrors).length > 0 ? (
              <div className="mb-3 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">
                {Object.entries(recordErrors).map(([k, v]) => <div key={k}><span className="font-mono">{k}</span>: {v.join(" ")}</div>)}
              </div>
            ) : null}
            {recordMode === "form" ? (
              <RecordForm fields={formSchema.fields} value={recordData} onChange={setRecordData} />
            ) : (
              <Field label={t("dynamic.jsonMode")} error={recordJsonError ?? undefined}>
                <textarea className="textarea min-h-[240px] font-mono text-xs" dir="ltr" value={recordJson} onChange={(e) => { setRecordJson(e.target.value); setRecordJsonError(null); }} />
              </Field>
            )}
          </>
        ) : (
          <p className="text-xs text-muted">{t("dynamic.noSchemasDesc")}</p>
        )}
      </Modal>

      {/* Delete record confirm */}
      <ConfirmDialog
        open={deleteRecord !== null}
        onClose={() => setDeleteRecord(null)}
        onConfirm={() => void confirmDeleteRecord()}
        title={t("dynamic.confirmDeleteRecord")}
        description={deleteRecord ? `${deleteRecord.schema_name} · #${deleteRecord.id}` : undefined}
        confirmLabel={t("common.delete")}
        danger
      />
    </AppShell>
  );
}

export default function DynamicDataPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <DynamicContent />
    </Suspense>
  );
}
