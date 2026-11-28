import { NextRequest, NextResponse } from 'next/server';
import { getBackendBaseUrl, getBackendUrl } from '@/config/backend.config';
import { securityMiddleware } from '@/lib/security-middleware';

/**
 * Proxy số liệu THẬT từ backend.
 * Việc cộng statsBoost (ảo) do Sidebar / frontend đảm nhiệm.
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

    const backendResponse = await fetch(getBackendUrl('/api/server/stats'), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const text = await backendResponse.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { success: false, message: 'Backend trả về không phải JSON' };
    }

    return NextResponse.json(payload, {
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
