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
