export const CheckRequest = {
  target: "",
  proxy: null,
  proxyType: "NONE", // NONE, HTTP, HTTPS, SOCKS5, ROTATING_API
  proxyUrl: "",
}

export const CheckResponse = {
  data: null,
  creditsRemaining: 0,
  tier: "",
  pricingTier: "", // CRED_BASE, TIER_BASE, NONE
  costPerCheck: 0,
  subscriptionExpiry: null,
}

export const AuthRequest = {
  authorization: "",
}

export const RateLimitConfig = {
  min: 1,
  max: 100,
  steps: [5, 10, 20, 50],
}

export const UserTier = {
  id: "",
  name: "",
  rateLimit: 5,
  credits: 0,
  expiresAt: null,
  checkCost: 1,
  dailyCheckLimit: 100,
  pricingTier: "NONE", // CRED_BASE | TIER_BASE | NONE
  subscriptionExpiry: null,
  proxyType: "NONE", // NONE | HTTP | HTTPS | SOCKS5 | ROTATING_API
  proxyUrl: null,
}

export const PricingPlan = {
  id: "",
  name: "",
  type: "", // "cred" | "tier"
  checks: null, // for cred type
  days: null,   // for tier type
  pricePhp: 0,
  isActive: true,
}

export const Subscription = {
  id: "",
  userId: "",
  tier: "", // basic | pro | premium
  days: 0,
  pricePhp: 0,
  startDate: null,
  expiryDate: null,
  isActive: true,
}

export const TelegramUser = {
  id: "",
  telegramId: "",
  userId: null,
  apiKey: null,
  isLinked: false,
}