import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

const TIER_LIMITS = {
  basic: 50,
  pro: 100,
  premium: 999,
}

const TIER_COSTS = {
  basic: 5,
  pro: 3,
  premium: 1,
}

// Default pricing plans (cred packages)
const DEFAULT_PRICING_PLANS = [
  { name: "100K Checks", type: "cred", checks: 100000, days: null, pricePhp: 400 },
  { name: "500K Checks", type: "cred", checks: 500000, days: null, pricePhp: 2000 },
  { name: "1M Checks", type: "cred", checks: 1000000, days: null, pricePhp: 4000 },
]

// Default tier subscriptions
const DEFAULT_SUBSCRIPTIONS = [
  { tier: "basic", days: 1, pricePhp: 1500 },
  { tier: "pro", days: 3, pricePhp: 2500 },
  { tier: "premium", days: 7, pricePhp: 5000 },
]

export async function GET(request) {
  const authHeader = request.headers.get("authorization")
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 })
  }

  const apiKey = authHeader.substring(7)
  const owner = await prisma.user.findUnique({ where: { apiKey } })
  if (!owner) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })
  }

  // Owner tier check - only owner tier can access admin
  if (owner.tier !== "owner") {
    return new Response(JSON.stringify({ error: "Owner access required" }), { status: 403 })
  }

  const buyers = await prisma.user.findMany({ where: { tier: { not: "owner" } } })
  const apiKeys = await prisma.apiKey.findMany({ where: { isActive: true } })
  const pricingPlans = await prisma.pricingPlan.findMany({ where: { isActive: true } })
  const subscriptions = await prisma.subscription.findMany({ include: { user: true } })
  const telegramUsers = await prisma.telegramUser.findMany({ include: { user: true } })

  // Get usage stats
  const usageStats = await prisma.usageLog.groupBy({
    by: ["status", "checkType"],
    _count: { id: true },
    _sum: { creditsUsed: true },
  })

  return new Response(JSON.stringify({ 
    buyers, 
    apiKeys, 
    pricingPlans,
    subscriptions,
    telegramUsers,
    usageStats 
  }), { status: 200 })
}

export async function POST(request) {
  const authHeader = request.headers.get("authorization")
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 })
  }

  const apiKey = authHeader.substring(7)
  const owner = await prisma.user.findUnique({ where: { apiKey } })
  if (!owner) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })
  }

  // Owner tier check - only owner tier can access admin
  if (owner.tier !== "owner") {
    return new Response(JSON.stringify({ error: "Owner access required" }), { status: 403 })
  }

  const body = await request.json()
  const { action } = body

  // Initialize default pricing plans if none exist
  const existingPlans = await prisma.pricingPlan.count()
  if (existingPlans === 0) {
    for (const plan of DEFAULT_PRICING_PLANS) {
      await prisma.pricingPlan.create({ data: plan })
    }
  }

  // Initialize default subscriptions if none exist
  const existingSubs = await prisma.subscription.count()
  if (existingSubs === 0) {
    for (const sub of DEFAULT_SUBSCRIPTIONS) {
      await prisma.subscription.create({ data: sub })
    }
  }

  // ACTION: Create new user with pricing tier
  if (action === "create_user") {
    const { email, tier, pricingTier, credits, dailyCheckLimit, proxyType } = body

    const dailyLimit = dailyCheckLimit || (TIER_LIMITS[tier] || 100)
    const costPerCheck = TIER_COSTS[tier] || 5

    const newUser = await prisma.user.create({
      data: {
        email,
        apiKey: `ml_${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`,
        tier,
        rateLimit: 5,
        credits: credits || 0,
        checkCost: costPerCheck,
        dailyCheckLimit: dailyLimit,
        pricingTier: pricingTier || "NONE",
        proxyType: proxyType || "NONE"
      },
    })

    await prisma.apiKey.create({
      data: {
        key: `ml_key_${Math.random().toString(36).substring(2, 20)}`,
        userId: newUser.id,
        tier,
        rateLimit: 5,
        expiresAt: null,
      },
    })

    return new Response(JSON.stringify({ user: newUser }), { status: 201 })
  }

  // ACTION: Create pricing plan
  if (action === "create_pricing_plan") {
    const { name, type, checks, days, pricePhp } = body

    const plan = await prisma.pricingPlan.create({
      data: { name, type, checks, days, pricePhp }
    })

    return new Response(JSON.stringify({ plan }), { status: 201 })
  }

  // ACTION: Create subscription for user
  if (action === "create_subscription") {
    const { userId, tier, days, pricePhp } = body

    const now = new Date()
    const expiryDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

    const subscription = await prisma.subscription.create({
      data: {
        userId,
        tier,
        days,
        pricePhp,
        expiryDate
      }
    })

    // Update user's tier and subscription expiry
    await prisma.user.update({
      where: { id: userId },
      data: {
        tier,
        pricingTier: "TIER_BASE",
        subscriptionExpiry: expiryDate,
        credits: 0 // Tier base users start with 0 credits
      }
    })

    return new Response(JSON.stringify({ subscription }), { status: 201 })
  }

  // ACTION: Buy credits for user
  if (action === "buy_credits") {
    const { userId, checks, pricePhp } = body

    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      return new Response(JSON.stringify({ error: "User not found" }), { status: 404 })
    }

    const costPerCheck = TIER_COSTS[user.tier] || 5
    const creditsToAdd = checks

    await prisma.user.update({
      where: { id: userId },
      data: {
        credits: { increment: creditsToAdd },
        pricingTier: "CRED_BASE"
      }
    })

    await prisma.usageLog.create({
      data: {
        userId,
        checkType: "credit_purchase",
        status: "success",
        creditsUsed: -creditsToAdd // Negative = credit added
      }
    })

    return new Response(JSON.stringify({ success: true, creditsAdded: creditsToAdd }), { status: 200 })
  }

  // ACTION: Link Telegram user
  if (action === "link_telegram") {
    const { telegramId, userId } = body

    const tgUser = await prisma.telegramUser.upsert({
      where: { telegramId: String(telegramId) },
      update: { userId, isLinked: true },
      create: { telegramId: String(telegramId), userId, isLinked: true }
    })

    return new Response(JSON.stringify({ telegramUser: tgUser }), { status: 200 })
  }

  // ACTION: Update user proxy settings
  if (action === "update_proxy") {
    const { userId, proxyType, proxyUrl } = body

    const user = await prisma.user.update({
      where: { id: userId },
      data: { proxyType, proxyUrl }
    })

    return new Response(JSON.stringify({ user }), { status: 200 })
  }

  return new Response(JSON.stringify({ error: "Invalid action" }), { status: 400 })
}