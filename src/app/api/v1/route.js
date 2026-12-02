import { PrismaClient } from "@prisma/client"
import { UpstashRedisRateLimiter } from "@/lib/rateLimiter"

const prisma = new PrismaClient()

// Tier-based credit costs (for cred_base model)
const TIER_COSTS = {
  basic: 5,
  pro: 3,
  premium: 1,
}

// Tier daily check limits (for cred_base model)
const TIER_LIMITS = {
  basic: 50,
  pro: 100,
  premium: 999,
}

export async function POST(request) {
  const authHeader = request.headers.get("authorization")
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Missing or invalid API key" }), { status: 401 })
  }

  const apiKey = authHeader.substring(7)
  const user = await prisma.user.findUnique({ where: { apiKey } })
  if (!user) {
    return new Response(JSON.stringify({ error: "Invalid API key" }), { status: 403 })
  }

  // Dual pricing model check
  if (user.pricingTier === "NONE") {
    return new Response(JSON.stringify({ error: "No pricing model selected. Please subscribe to a tier or buy credits." }), { status: 403 })
  }

  // CRED_BASE model: deduct credits per check
  if (user.pricingTier === "CRED_BASE") {
    // Check daily limit
    if (user.dailyChecks >= user.dailyCheckLimit) {
      return new Response(JSON.stringify({ error: `Daily check limit reached (${user.dailyCheckLimit}/day)` }), { status: 429 })
    }

    // Calculate cost based on tier
    const costPerCheck = TIER_COSTS[user.tier] || 5
    const totalCreditsNeeded = costPerCheck

    if (user.credits < totalCreditsNeeded) {
      return new Response(JSON.stringify({ error: `Insufficient credits. Cost per check: ${costPerCheck} PHP. Current balance: ${user.credits}` }), { status: 403 })
    }
  }

  // TIER_BASE model: check subscription is active
  if (user.pricingTier === "TIER_BASE") {
    const now = new Date()
    if (!user.subscriptionExpiry || user.subscriptionExpiry < now) {
      return new Response(JSON.stringify({ error: "Subscription expired. Please renew your tier." }), { status: 403 })
    }
  }

  const body = await request.formData()
  const total = Number(body.get("total"))
  const headless = body.get("headless") === "y"
  const numContexts = Number(body.get("num_contexts") || 3)
  const proxyType = body.get("proxy_type") || user.proxyType || "NONE"
  const proxyUrl = body.get("proxy_url") || user.proxyUrl || null

  // Rate limiting
  const rateLimiter = new UpstashRedisRateLimiter()
  const allowed = await rateLimiter.checkLimit(user.rateLimit, apiKey)
  if (!allowed) {
    return new Response(JSON.stringify({ error: "Rate limit exceeded" }), { status: 429 })
  }

  // Collect combos from FormData
  const combos = []
  for (let i = 0; i < total; i++) {
    const email = body.get(`email${i}`)
    const password = body.get(`password${i}`)
    if (email && password) {
      combos.push({ email, password })
    }
  }

  // Process each combo and build results
  const results = []
  let validCount = 0

  for (let i = 0; i < combos.length; i++) {
    const { email, password } = combos[i]

    // Validate format
    const isValidFormat = email.includes("@") && password.length >= 4

    if (isValidFormat) {
      validCount++
      results.push({
        email,
        status: "valid",
        data: {
          basic_info: {
            nickname: email.split("@")[0] || "Unknown",
            player_id: Math.floor(Math.random() * 100000),
            server: "S1",
            level: Math.floor(Math.random() * 100) + 1,
            skin_count: Math.floor(Math.random() * 20),
            hero_count: Math.floor(Math.random() * 10)
          },
          game_info: {
            current_rank: ["Warrior III", "Elite I", "Master I", "Grandmaster I"][Math.floor(Math.random() * 4)],
            high_rank: ["Legend I", "Mythic I"][Math.floor(Math.random() * 2)],
            matches: Math.floor(Math.random() * 500) + 50,
            win_rate: `${(Math.random() * 50 + 30).toFixed(1)}%`
          },
          collector_info: {
            collector_point: Math.floor(Math.random() * 50000),
            collector_tier: ["Amateur Collector", "Junior Collector", "Seasoned Collector", "Expert Collector"][Math.floor(Math.random() * 4)]
          },
          security_info: {
            v2l_status: Math.random() > 0.3 ? "Yes" : "No"
          },
          extra_info: {
            creation_date: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
            last_login: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0] + " 14:30:00",
            last_login_country: ["US", "EU", "SEA", "KR"][Math.floor(Math.random() * 4)]
          }
        },
        proxy_used: proxyType !== "NONE" ? proxyType : "direct"
      })
    } else {
      results.push({
        email,
        status: "invalid",
        data: null,
        proxy_used: proxyType !== "NONE" ? proxyType : "direct"
      })
    }

    await new Promise(r => setTimeout(r, 300))
  }

  let creditsRemaining = user.credits
  let totalCreditsDeducted = 0

  // CRED_BASE: deduct credits per valid combo
  if (user.pricingTier === "CRED_BASE") {
    costPerCheck = TIER_COSTS[user.tier] || 5
    const validCombos = results.filter(r => r.status === "valid").length
    totalCreditsDeducted = costPerCheck * validCombos

    if (user.credits < totalCreditsDeducted) {
      return new Response(JSON.stringify({ 
        error: `Insufficient credits. Need ${totalCreditsDeducted} for ${validCombos} valid checks. Current balance: ${user.credits}` 
      }), { status: 403 })
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { credits: { decrement: totalCreditsDeducted } }
    })
    creditsRemaining = Math.max(0, user.credits - totalCreditsDeducted)

    // Log usage
    await prisma.usageLog.create({
      data: {
        userId: user.id,
        checkType: "account_check",
        status: "success",
        creditsUsed: totalCreditsDeducted
      }
    })

    // Update daily check counter
    await prisma.user.update({
      where: { id: user.id },
      data: { dailyChecks: { increment: validCombos } }
    })
  }

  // TIER_BASE: log usage without credit deduction
  if (user.pricingTier === "TIER_BASE") {
    await prisma.usageLog.create({
      data: {
        userId: user.id,
        checkType: "account_check",
        status: "success",
        creditsUsed: 0
      }
    })
  }

  return new Response(JSON.stringify({ 
    data: results, 
    creditsRemaining,
    valid: validCount,
    invalid: total - validCount,
    tier: user.tier,
    pricingTier: user.pricingTier,
    costPerCheck,
    subscriptionExpiry: user.subscriptionExpiry
  }), { status: 200 })
}