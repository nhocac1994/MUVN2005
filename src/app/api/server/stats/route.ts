import { NextRequest, NextResponse } from 'next/server';
import { getBackendBaseUrl, getBackendUrl } from '@/config/backend.config';
import { getLocalSiteConfig } from '@/lib/remote-fallback';
import { securityMiddleware } from '@/lib/security-middleware';

function toNonNegInt(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

function readLocalBoost() {
  const cfg = getLocalSiteConfig() as {
    statsBoost?: {
      totalAccounts?: number;
      totalCharacters?: number;
      totalGuilds?: number;
      onlinePlayers?: number;
    };
  };
  const b = cfg.statsBoost || {};
  return {
    totalAccounts: toNonNegInt(b.totalAccounts),
    totalCharacters: toNonNegInt(b.totalCharacters),
    totalGuilds: toNonNegInt(b.totalGuilds),
    onlinePlayers: toNonNegInt(b.onlinePlayers),
  };
}

function boostOnlyResponse() {
  const boost = readLocalBoost();
  return NextResponse.json({
    success: true,
    data: {
      accountCount: boost.totalAccounts,
      characterCount: boost.totalCharacters,
      guildCount: boost.totalGuilds,
      onlineCount: boost.onlinePlayers,
      boost,
      source: 'boost-only',
    },
  });
}

/**
 * Proxy thống kê server.
 * - Backend mới (có field real/boost): dùng nguyên response (đã cộng).
 * - Backend cũ (chỉ số thật): cộng thêm statsBoost local.
 * - Backend lỗi / thiếu BACKEND_API_URL: chỉ trả boost.
 */
export async function GET(request: NextRequest) {
  try {
    const securityCheck = await securityMiddleware(request, '/api/server/stats');
    if (securityCheck && !securityCheck.allowed) {
      return NextResponse.json(
        { success: false, message: securityCheck.error || 'Request không hợp lệ' },
        { status: securityCheck.statusCode || 400 }
      );
    }

    const base = getBackendBaseUrl();
    if (!base) {
      console.warn('[api/server/stats] Thiếu BACKEND_API_URL — chỉ trả statsBoost local');
      return boostOnlyResponse();
    }

    const backendResponse = await fetch(getBackendUrl('/api/server/stats'), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!backendResponse.ok) {
      console.warn('[api/server/stats] backend HTTP', backendResponse.status);
      return boostOnlyResponse();
    }

    const payload = await backendResponse.json();
    const raw = (payload?.data ?? payload ?? {}) as Record<string, unknown>;
    const alreadyBoosted = raw.real != null || raw.boost != null || raw.source != null;

    if (alreadyBoosted) {
      return NextResponse.json(payload, {
        headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
      });
    }

    const boost = readLocalBoost();
    const real = {
      accountCount: toNonNegInt(raw.accountCount ?? raw.totalAccounts),
      characterCount: toNonNegInt(raw.characterCount ?? raw.totalCharacters),
      guildCount: toNonNegInt(raw.guildCount ?? raw.totalGuilds),
      onlineCount: toNonNegInt(raw.onlineCount ?? raw.onlinePlayers),
    };

    return NextResponse.json(
      {
        success: true,
        data: {
          accountCount: real.accountCount + boost.totalAccounts,
          characterCount: real.characterCount + boost.totalCharacters,
          guildCount: real.guildCount + boost.totalGuilds,
          onlineCount: real.onlineCount + boost.onlinePlayers,
          real,
          boost,
          source: 'api+boost',
        },
      },
      {
        headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
      }
    );
  } catch (error) {
    console.error('[api/server/stats]', error);
    return boostOnlyResponse();
  }
}
