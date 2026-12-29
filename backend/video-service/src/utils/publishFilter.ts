export type ValidPublishStatus = "DRAFT" | "SCHEDULED" | "PUBLISHED";

export const normalizePublishStatus = (value: unknown): ValidPublishStatus => {
  const upper = String(value || "").trim().toUpperCase();
  if (upper === "DRAFT") return "DRAFT";
  if (upper === "SCHEDULED") return "SCHEDULED";
  return "PUBLISHED";
};

export const parseOptionalDate = (value: unknown): Date | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const buildLiveVisibilityWhere = (now = new Date()) => ({
  AND: [
    {
      OR: [
        { publishStatus: "PUBLISHED" as const },
        {
          AND: [
            { publishStatus: "SCHEDULED" as const },
            {
              OR: [{ publishAt: null }, { publishAt: { lte: now } }],
            },
          ],
        },
      ],
    },
    {
      OR: [{ expireAt: null }, { expireAt: { gt: now } }],
    },
  ],
});

export const buildHeroVisibilityWhere = (now = new Date()) => ({
  AND: [
    buildLiveVisibilityWhere(now),
    {
      OR: [{ heroExpireAt: null }, { heroExpireAt: { gt: now } }],
    },
  ],
});

export const isRecordLive = (
  record: { publishStatus?: string | null; publishAt?: Date | string | null; expireAt?: Date | string | null },
  now = new Date()
): boolean => {
  const status = normalizePublishStatus(record.publishStatus);
  if (status === "DRAFT") return false;
  if (status === "SCHEDULED" && record.publishAt) {
    const pubDate = new Date(record.publishAt);
    if (!Number.isNaN(pubDate.getTime()) && pubDate.getTime() > now.getTime()) {
      return false;
    }
  }
  if (record.expireAt) {
    const expDate = new Date(record.expireAt);
    if (!Number.isNaN(expDate.getTime()) && expDate.getTime() <= now.getTime()) {
      return false;
    }
  }
  return true;
};
