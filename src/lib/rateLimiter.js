import { Redis } from "@upstash/redis"

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_URL,
  token: process.env.UPSTASH_REDIS_TOKEN,
})

export class UpstashRedisRateLimiter {
  async checkLimit(rateLimit, identifier) {
    const key = `rate-limit:${identifier}`
    const now = Date.now()

    const windowSize = 60000 // 1 minute
    const allowed = await redis.incr(key)

    if (allowed === 1) {
      await redis.expire(key, 60)
    }

    const currentRate = rateLimit || 5
    const isAllowed = allowed <= currentRate

    return isAllowed
  }

  async checkDailyLimit(identifier, dailyLimit) {
    const dailyKey = `daily-limit:${identifier}:${Date.now() / 86400000 | 0}`
    const todayStart = Date.now() - (Date.now() % 86400000)
    const todayKey = `daily:${identifier}:${todayStart}`

    const todayUsed = await redis.get(todayKey) || 0
    const allowed = parseInt(todayUsed) < dailyLimit

    if (allowed) {
      await redis.incr(todayKey)
      await redis.expire(todayKey, 86400) // 24 hours
    }

    return allowed
  }
}