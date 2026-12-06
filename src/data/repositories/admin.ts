import type {
  AuditAction,
  AuditEntry,
  EntityName,
  NotificationPrefs,
  OrgSettings,
  Page,
} from "@/types/domain";
import { getDb } from "../instance";
import { NotFoundError, ValidationError, simulate } from "../simulate";
import { matchesSearch, paginate, recordAudit, type PageParams } from "./shared";

export interface AuditListParams extends PageParams {
  search?: string;
  entity?: EntityName;
  action?: AuditAction;
  actorId?: string;
}

export function queryAudit(
  all: readonly AuditEntry[],
  params: AuditListParams = {},
): Page<AuditEntry> {
  const filtered = all
    .filter(
      (e) =>
        matchesSearch(params.search, e.summary, e.entityId) &&
        (!params.entity || e.entity === params.entity) &&
        (!params.action || e.action === params.action) &&
        (!params.actorId || e.actorId === params.actorId),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(filtered, { pageSize: 25, ...params });
}

export const auditRepo = {
  list(params: AuditListParams = {}): Promise<Page<AuditEntry>> {
    return simulate(() => queryAudit(getDb().audit.all(), params));
  },
};

export function validateOrgSettings(settings: OrgSettings): string | null {
  if (!settings.name.trim()) return "Organization name is required";
  if (!/^[A-Z]{3}$/.test(settings.currency)) return "Currency must be a three letter code";
  if (!(settings.onTimeTarget > 0 && settings.onTimeTarget <= 1)) {
    return "On time target must be between 0 and 100 percent";
  }
  if (!Number.isInteger(settings.lateGraceMinutes) || settings.lateGraceMinutes < 0) {
    return "Grace minutes must be zero or more";
  }
  if (!(settings.averageSpeedKph >= 10 && settings.averageSpeedKph <= 120)) {
    return "Average speed must be between 10 and 120 km/h";
  }
  return null;
}

export const settingsRepo = {
  org(): Promise<OrgSettings> {
    return simulate(() => structuredClone(getDb().orgSettings));
  },

  updateOrg(settings: OrgSettings): Promise<OrgSettings> {
    return simulate(
      () => {
        const error = validateOrgSettings(settings);
        if (error) throw new ValidationError(error);
        getDb().orgSettings = structuredClone(settings);
        recordAudit("update", "settings", "org", "Updated organization settings");
        return structuredClone(settings);
      },
      { kind: "mutation" },
    );
  },

  notifications(personId: string): Promise<NotificationPrefs> {
    return simulate(() => {
      const prefs = getDb().notificationPrefs.get(personId);
      if (!prefs) throw new NotFoundError("Notification preferences", personId);
      return structuredClone(prefs);
    });
  },

  updateNotifications(prefs: NotificationPrefs): Promise<NotificationPrefs> {
    return simulate(
      () => {
        getDb().notificationPrefs.set(prefs.personId, structuredClone(prefs));
        recordAudit("update", "settings", prefs.personId, "Updated notification preferences");
        return structuredClone(prefs);
      },
      { kind: "mutation" },
    );
  },
};
