export interface RedisClaimClient {
    set(key: string, value: string, expiryMode: "EX", time: number, setMode: "NX"): Promise<unknown>;
    del(key: string): Promise<unknown>;
}

/**
 * Atomically claims an eventId for a consumer using Redis SET NX + EX.
 * Releases the claim if `fn()` throws so Kafka can redeliver cleanly.
 */
export async function claimEvent<T>(
    redis: RedisClaimClient,
    consumerName: string,
    eventId: string,
    ttlSeconds: number,
    fn: () => Promise<T>
): Promise<{ claimed: boolean; result?: T }> {
    const key = `event:claim:${consumerName}:${eventId}`;
    const acquired = await redis.set(key, "1", "EX", ttlSeconds, "NX");
    if (!acquired) {
        return { claimed: false };
    }
    try {
        const result = await fn();
        return { claimed: true, result };
    } catch (err) {
        await redis.del(key).catch(() => {});
        throw err;
    }
}
