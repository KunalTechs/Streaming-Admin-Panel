import { Request } from "express";

export const isStaffCaller = (req?: Request): boolean =>
  Boolean(req?.user && (req.user.role === "admin" || req.user.role === "superadmin"));

export function omitFilename<T extends Record<string, any>>(record: T): Omit<T, "filename"> {
  if (!record || typeof record !== "object") return record;
  const { filename: _omitted, ...rest } = record;
  return rest;
}

export function sanitizeVideoForCaller<T extends Record<string, any>>(
  video: T,
  isStaff: boolean
): T {
  if (isStaff || !video || typeof video !== "object") return video;
  const sanitized = omitFilename(video) as Record<string, any>;
  if (sanitized.series && Array.isArray(sanitized.series.episodes)) {
    sanitized.series = {
      ...sanitized.series,
      episodes: sanitized.series.episodes.map((ep: Record<string, any>) => omitFilename(ep)),
    };
  }
  return sanitized as T;
}

export function sanitizeSeriesForCaller<T extends Record<string, any>>(
  series: T,
  isStaff: boolean
): T {
  if (isStaff || !series || typeof series !== "object") return series;
  if (!Array.isArray(series.episodes)) return series;
  return {
    ...series,
    episodes: series.episodes.map((ep: Record<string, any>) => omitFilename(ep)),
  };
}
