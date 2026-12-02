export interface CheckRequest {
  target: string
  proxy: string | null
}

export interface CheckResponse {
  data: any
  creditsRemaining: number
  tier: string
}

export interface AuthRequest {
  authorization: string
}

export interface RateLimitConfig {
  min: number
  max: number
  steps: number[]
}

export interface UserTier {
  id: string
  name: string
  rateLimit: number
  credits: number
  expiresAt: Date | null
}