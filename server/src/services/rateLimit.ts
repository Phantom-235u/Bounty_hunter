export interface RateLimitDecision {
    allowed: boolean;
    retryAfterSeconds: number;
}

export function createRateLimiter(options: {
    maxRequests: number;
    windowMs: number;
}) {
    const hits = new Map<string, number[]>();

    return function check(key: string, nowMs: number = Date.now()): RateLimitDecision {
        const cutoff = nowMs - options.windowMs;
        const recent = (hits.get(key) ?? []).filter((ts) => ts > cutoff);

        if (recent.length >= options.maxRequests) {
            const oldest = recent[0] ?? nowMs;
            const retryAfterMs = Math.max(1_000, oldest + options.windowMs - nowMs);
            hits.set(key, recent);
            return {
                allowed: false,
                retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
            };
        }

        recent.push(nowMs);
        hits.set(key, recent);
        return { allowed: true, retryAfterSeconds: 0 };
    };
}