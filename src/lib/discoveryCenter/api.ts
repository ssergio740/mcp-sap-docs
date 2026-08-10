// SAP Discovery Center REST client
// Public API at https://discovery-center.cloud.sap/servicecatalog/api/v1/ (no auth required)
//
// SAP retired the old OData V2 API (`/servicecatalog/GetSearchedServices` etc.) that
// this used to call -- every request under that path now 404s. This is the REST API
// the current discovery-center.cloud.sap frontend uses instead (found by capturing
// its network traffic), verified working as of 2026-08.

import { CONFIG } from "../config.js";
import { TtlCache } from "../softwareHeroes/core.js";

const BASE_URL = "https://discovery-center.cloud.sap/servicecatalog/api/v1";

// Separate caches for different data types with different staleness characteristics
const searchCache = new TtlCache<unknown>(CONFIG.DISCOVERY_CENTER_CACHE_TTL_MS);
const detailsCache = new TtlCache<unknown>(CONFIG.DISCOVERY_CENTER_CACHE_TTL_MS);
const roadmapCache = new TtlCache<unknown>(CONFIG.DISCOVERY_CENTER_CACHE_TTL_MS * 4); // 4h for roadmaps

function buildCacheKey(path: string, params: Record<string, string>): string {
  const sortedParams = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return `${path}|${sortedParams}`;
}

/**
 * Call a Discovery Center REST endpoint (plain JSON, standard query string encoding).
 */
export async function callApi(
  path: string,
  params: Record<string, string> = {},
  cache?: TtlCache<unknown>,
): Promise<unknown> {
  const cacheKey = buildCacheKey(path, params);
  const cacheToUse = cache ?? detailsCache;

  const cached = cacheToUse.get(cacheKey);
  if (cached !== undefined) return cached;

  const queryParts = Object.entries(params).map(
    ([key, value]) => `${key}=${encodeURIComponent(value)}`,
  );
  const query = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  const url = `${BASE_URL}/${path}${query}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.DISCOVERY_CENTER_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Discovery Center API error: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    cacheToUse.set(cacheKey, json);
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

export { searchCache, detailsCache, roadmapCache };
