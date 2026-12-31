import { describe, it, expect, vi, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "test_admin_jwt_secret";
process.env.USER_JWT_SECRET = "test_consumer_jwt_secret";
process.env.HLS_DRM_SECRET = "test_hls_encryption_secret";

const { videoRedis } = await import("../config/redis.js");
const { verifyStreamKeyToken } = await import("../middleware/verifyToken.js");
const { getHlsDecryptionKeyService } = await import("../services/video.service.js");

function createMockRes() {
    const res: any = {
        statusCode: 200,
        body: undefined,
        status(code: number) {
            this.statusCode = code;
            return this;
        },
        json(payload: any) {
            this.body = payload;
            return this;
        },
        send(payload: any) {
            this.body = payload;
            return this;
        },
    };
    return res;
}

describe("HLS key auth and profile restrictions", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("returns 401 when no token is provided", async () => {
        const req: any = { headers: {}, cookies: {} };
        const res = createMockRes();
        const next = vi.fn();

        await verifyStreamKeyToken(req, res, next);
        expect(res.statusCode).toBe(401);
        expect(next).not.toHaveBeenCalled();
    });

    it("returns 403 when the consumer account is suspended", async () => {
        const token = jwt.sign({ id: "user-1", role: "consumer" }, process.env.USER_JWT_SECRET!);
        vi.spyOn(videoRedis, "status", "get").mockReturnValue("ready");
        vi.spyOn(videoRedis, "mget").mockResolvedValue(["1", null]);

        const req: any = {
            headers: { authorization: `Bearer ${token}` },
            cookies: {},
        };
        const res = createMockRes();
        const next = vi.fn();

        await verifyStreamKeyToken(req, res, next);
        expect(res.statusCode).toBe(403);
        expect(next).not.toHaveBeenCalled();
    });

    it("returns 403 when a Kids profile requests an 18+ video", async () => {
        const mockPrisma = {
            video: {
                findUnique: vi.fn(async () => ({
                    id: "vid-18plus",
                    status: "READY",
                    publishStatus: "PUBLISHED",
                    publishAt: null,
                    expireAt: null,
                    adminDeletedAt: null,
                    maturityRating: "A 18+",
                })),
            },
        };
        const mockRedis = { status: "close", get: vi.fn() };
        const fetchProfilesFn = vi.fn(async () => [{ id: "prof-kids", isKids: true }]);

        await expect(
            getHlsDecryptionKeyService(
                {
                    videoId: "vid-18plus",
                    user: { id: "user-1", role: "consumer" },
                    profileIdHeader: "prof-kids",
                },
                {
                    prismaClient: mockPrisma as any,
                    redisClient: mockRedis as any,
                    fetchProfilesFn,
                    hlsSecret: process.env.HLS_DRM_SECRET!,
                }
            )
        ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("returns 16-byte AES-128 key for an allowed consumer on a published READY video", async () => {
        const token = jwt.sign({ id: "user-2", role: "consumer" }, process.env.USER_JWT_SECRET!);
        vi.spyOn(videoRedis, "status", "get").mockReturnValue("ready");
        vi.spyOn(videoRedis, "mget").mockResolvedValue([null, null]);

        const req: any = {
            headers: { authorization: `Bearer ${token}` },
            cookies: {},
        };
        const res = createMockRes();
        const next = vi.fn();

        await verifyStreamKeyToken(req, res, next);
        expect(next).toHaveBeenCalledTimes(1);

        const mockPrisma = {
            video: {
                findUnique: vi.fn(async () => ({
                    id: "vid-ok",
                    status: "READY",
                    publishStatus: "PUBLISHED",
                    publishAt: null,
                    expireAt: null,
                    adminDeletedAt: null,
                    maturityRating: "U/A 13+",
                })),
            },
        };
        const mockRedis = { status: "close", get: vi.fn() };
        const fetchProfilesFn = vi.fn(async () => [{ id: "prof-adult", isKids: false }]);

        const key = await getHlsDecryptionKeyService(
            {
                videoId: "vid-ok",
                user: req.user,
                profileIdHeader: "prof-adult",
            },
            {
                prismaClient: mockPrisma as any,
                redisClient: mockRedis as any,
                fetchProfilesFn,
                hlsSecret: process.env.HLS_DRM_SECRET!,
            }
        );

        expect(Buffer.isBuffer(key)).toBe(true);
        expect(key.length).toBe(16);
    });
});
