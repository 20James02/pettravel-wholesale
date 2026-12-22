import { NextRequest, NextResponse } from "next/server";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const FETCH_TIMEOUT_MS = 8000;

function getAllowedImageHosts(): Set<string> {
  const hosts = new Set<string>([
    "pub-cf3b2c48595b49209c4a6d7b66af0d79.r2.dev",
  ]);
  const envBase = process.env.R2_PUBLIC_MEDIA_URL?.trim();
  if (envBase) {
    try {
      hosts.add(new URL(envBase).hostname.toLowerCase());
    } catch {
      // ignore invalid env URL
    }
  }
  return hosts;
}

/**
 * Same-origin SSRF-safe image proxy for our own R2 public media bucket.
 * Enables HTML5 <canvas> PNG bill export to draw R2 product photos without CORS tainting.
 */
export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url")?.trim() || "";
  if (!rawUrl || rawUrl.length > 1000) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (parsed.protocol !== "https:") {
    return NextResponse.json({ error: "HTTPS only" }, { status: 400 });
  }

  const allowedHosts = getAllowedImageHosts();
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const upstream = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Upstream image error" },
        { status: upstream.status }
      );
    }

    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "Not an image" }, { status: 415 });
    }

    const contentLength = Number(upstream.headers.get("content-length") || 0);
    if (contentLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image too large" }, { status: 413 });
    }

    const buf = await upstream.arrayBuffer();
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image too large" }, { status: 413 });
    }

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch image" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
