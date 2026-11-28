import { NextRequest, NextResponse } from 'next/server';
import { getBackendBaseUrl, getBackendUrl } from '@/config/backend.config';
import { securityMiddleware } from '@/lib/security-middleware';

/**
 * Proxy thống kê server.
 * Backend Windows dùng GET /api/stats (đã = số thật + statsBoost).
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
      console.warn('[api/server/stats] Thiếu BACKEND_API_URL');
      return NextResponse.json(
        { success: false, message: 'Chưa cấu hình BACKEND_API_URL' },
        { status: 503 }
      );
    }

    // Backend đang chạy: /api/stats (không phải /api/server/stats)
    const backendResponse = await fetch(getBackendUrl('/api/stats'), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const text = await backendResponse.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { success: false, message: 'Backend trả về không phải JSON' },
        { status: 502 }
      );
    }

    // Chuẩn hóa key cho Sidebar (accountCount / totalAccounts)
    const data = (payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : {}) as Record<string, unknown>;

    const normalized = {
      success: payload.success !== false,
      message: payload.message,
      meta: payload.meta,
      data: {
        accountCount: Number(data.accountCount ?? data.totalAccounts ?? 0),
        characterCount: Number(data.characterCount ?? data.totalCharacters ?? 0),
        guildCount: Number(data.guildCount ?? data.totalGuilds ?? 0),
        onlineCount: Number(data.onlineCount ?? data.onlinePlayers ?? 0),
        totalAccounts: Number(data.totalAccounts ?? data.accountCount ?? 0),
        totalCharacters: Number(data.totalCharacters ?? data.characterCount ?? 0),
        totalGuilds: Number(data.totalGuilds ?? data.guildCount ?? 0),
        onlinePlayers: Number(data.onlinePlayers ?? data.onlineCount ?? 0),
      },
    };

    return NextResponse.json(normalized, {
      status: backendResponse.ok ? 200 : backendResponse.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[api/server/stats]', error);
    return NextResponse.json(
      { success: false, message: 'Không kết nối được backend thống kê' },
      { status: 502 }
    );
  }
}
