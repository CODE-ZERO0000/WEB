import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

// POST: Telegram bot sends UserID, we generate API key and link them
export async function POST(request) {
  try {
    const body = await request.json()
    const { telegramId, action, botToken } = body

    // Verify bot token (simple check - in production, use env var)
    const expectedBotToken = process.env.TELEGRAM_BOT_TOKEN || "mlbb_bot_token_2024"
    if (botToken !== expectedBotToken) {
      return new Response(JSON.stringify({ error: "Invalid bot token" }), { status: 401 })
    }

    if (!telegramId) {
      return new Response(JSON.stringify({ error: "Missing telegramId" }), { status: 400 })
    }

    // Check if telegram user already exists
    let tgUser = await prisma.telegramUser.findUnique({
      where: { telegramId: String(telegramId) },
      include: { user: true }
    })

    if (action === "link") {
      // Generate a new API key for this telegram user
      const apiKey = `ml_tg_${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`

      // Create or update user
      let user
      if (tgUser && tgUser.user) {
        user = await prisma.user.update({
          where: { id: tgUser.userId },
          data: { apiKey }
        })
      } else {
        user = await prisma.user.create({
          data: {
            email: `tg_${telegramId}@telegram.user`,
            apiKey,
            tier: "basic",
            rateLimit: 5,
            credits: 0,
            checkCost: 5,
            dailyCheckLimit: 50,
            pricingTier: "CRED_BASE",
            proxyType: "NONE"
          }
        })

        tgUser = await prisma.telegramUser.create({
          data: {
            telegramId: String(telegramId),
            userId: user.id,
            apiKey,
            isLinked: true
          }
        })
      }

      return new Response(JSON.stringify({
        success: true,
        apiKey: user.apiKey,
        userId: user.id,
        tier: user.tier,
        credits: user.credits,
        message: "API key generated. Use this key to access the web app."
      }), { status: 200 })
    }

    if (action === "verify") {
      // Verify if telegram user is linked
      if (!tgUser || !tgUser.isLinked) {
        return new Response(JSON.stringify({ error: "Telegram user not linked. Please use /start and link first." }), { status: 404 })
      }

      return new Response(JSON.stringify({
        success: true,
        isLinked: true,
        apiKey: tgUser.apiKey,
        userId: tgUser.userId,
        tier: tgUser.user.tier,
        pricingTier: tgUser.user.pricingTier,
        credits: tgUser.user.credits
      }), { status: 200 })
    }

    if (action === "get_key") {
      // Return the API key for this telegram user
      if (!tgUser || !tgUser.apiKey) {
        return new Response(JSON.stringify({ error: "No API key found. Please link first." }), { status: 404 })
      }

      return new Response(JSON.stringify({
        success: true,
        apiKey: tgUser.apiKey,
        userId: tgUser.userId
      }), { status: 200 })
    }

    return new Response(JSON.stringify({ error: "Invalid action. Use: link, verify, or get_key" }), { status: 400 })

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  }
}

// GET: Verify API key validity (for web app frontend)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const apiKey = searchParams.get("apiKey")
    const telegramId = searchParams.get("telegramId")

    if (apiKey) {
      const user = await prisma.user.findUnique({ where: { apiKey } })
      if (!user) {
        return new Response(JSON.stringify({ valid: false, error: "Invalid API key" }), { status: 404 })
      }

      const now = new Date()
      let subscriptionActive = true
      if (user.pricingTier === "TIER_BASE") {
        subscriptionActive = user.subscriptionExpiry && user.subscriptionExpiry > now
      }

      return new Response(JSON.stringify({
        valid: true,
        userId: user.id,
        tier: user.tier,
        pricingTier: user.pricingTier,
        credits: user.credits,
        subscriptionActive,
        subscriptionExpiry: user.subscriptionExpiry,
        proxyType: user.proxyType,
        proxyUrl: user.proxyUrl
      }), { status: 200 })
    }

    if (telegramId) {
      const tgUser = await prisma.telegramUser.findUnique({
        where: { telegramId: String(telegramId) },
        include: { user: true }
      })
      if (!tgUser || !tgUser.isLinked) {
        return new Response(JSON.stringify({ valid: false, error: "Telegram user not linked" }), { status: 404 })
      }

      return new Response(JSON.stringify({
        valid: true,
        apiKey: tgUser.apiKey,
        userId: tgUser.userId,
        tier: tgUser.user.tier,
        pricingTier: tgUser.user.pricingTier,
        credits: tgUser.user.credits
      }), { status: 200 })
    }

    return new Response(JSON.stringify({ error: "Missing apiKey or telegramId parameter" }), { status: 400 })

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  }
}