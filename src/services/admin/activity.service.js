import NodeCache from "node-cache";
import { supabaseAdmin } from "../../config/supabase.js";
import * as tmdbClient from "../tmdb/tmdb.client.js";

const mediaMetaCache = new NodeCache({ stdTTL: 86400 });

const resolveMediaMetadata = async (mediaType, tmdbId) => {
  const safeType = mediaType === "tv" ? "tv" : "movie";
  const cacheKey = `${safeType}:${tmdbId}`;
  if (mediaMetaCache.has(cacheKey)) {
    return mediaMetaCache.get(cacheKey);
  }

  try {
    const data = await tmdbClient.tmdbGet(`/${safeType}/${tmdbId}`);
    const meta = {
      title: data?.title || data?.name || `TMDB #${tmdbId}`,
      poster_path: data?.poster_path || null,
    };
    mediaMetaCache.set(cacheKey, meta);
    return meta;
  } catch {
    return {
      title: `TMDB #${tmdbId}`,
      poster_path: null,
    };
  }
};

export const getUsersActivityService = async ({ userId = "", limit = 150 } = {}) => {
  const safeLimit = Math.min(300, Math.max(10, Number(limit) || 150));

  let historyQuery = supabaseAdmin
    .from("watch_history")
    .select("id, user_id, tmdb_id, media_type, season_number, episode_number, stopped_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(safeLimit);

  if (userId) {
    historyQuery = historyQuery.eq("user_id", userId);
  }

  const [usersRes, historyRes, listsRes, reviewsRes, authUsersRes] =
    await Promise.all([
      supabaseAdmin
        .from("users")
        .select("id, name, email, role, is_active, avatar_url, created_at")
        .order("created_at", { ascending: false }),
      historyQuery,
      supabaseAdmin.from("custom_lists").select("id, user_id"),
      supabaseAdmin.from("reviews").select("id, user_id"),
      supabaseAdmin.auth.admin
        .listUsers({ perPage: 1000 })
        .catch(() => ({ data: { users: [] } })),
    ]);

  if (usersRes.error) throw new Error(usersRes.error.message);
  if (historyRes.error && historyRes.error.code !== "PGRST205") {
    throw new Error(historyRes.error.message);
  }

  const users = usersRes.data || [];
  const historyRows = historyRes.data || [];
  const listsRows = listsRes.data || [];
  const reviewsRows = reviewsRes.data || [];
  const authUsers = authUsersRes?.data?.users || [];

  const authMap = new Map(authUsers.map((u) => [u.id, u.last_sign_in_at || null]));
  const usersMap = new Map(users.map((u) => [u.id, u]));

  const listsCountMap = new Map();
  listsRows.forEach((l) => {
    listsCountMap.set(l.user_id, (listsCountMap.get(l.user_id) || 0) + 1);
  });

  const reviewsCountMap = new Map();
  reviewsRows.forEach((r) => {
    reviewsCountMap.set(r.user_id, (reviewsCountMap.get(r.user_id) || 0) + 1);
  });

  const watchedCountMap = new Map();
  const lastActivityMap = new Map();
  historyRows.forEach((item) => {
    watchedCountMap.set(item.user_id, (watchedCountMap.get(item.user_id) || 0) + 1);
    const prev = lastActivityMap.get(item.user_id);
    if (!prev || new Date(item.updated_at) > new Date(prev)) {
      lastActivityMap.set(item.user_id, item.updated_at);
    }
  });

  // Resolve metadados únicos do TMDB com cache
  const uniqueMediaKeys = new Map();
  historyRows.forEach((row) => {
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (!uniqueMediaKeys.has(key)) {
      uniqueMediaKeys.set(key, {
        mediaType: row.media_type,
        tmdbId: row.tmdb_id,
      });
    }
  });

  const resolvedEntries = await Promise.all(
    Array.from(uniqueMediaKeys.entries()).map(async ([key, entry]) => [
      key,
      await resolveMediaMetadata(entry.mediaType, entry.tmdbId),
    ]),
  );
  const mediaMetaMap = new Map(resolvedEntries);

  const enrichedHistory = historyRows.map((row) => {
    const user = usersMap.get(row.user_id);
    const meta = mediaMetaMap.get(`${row.media_type}:${row.tmdb_id}`) || {
      title: `TMDB #${row.tmdb_id}`,
      poster_path: null,
    };

    return {
      id: row.id,
      user_id: row.user_id,
      user_name: user?.name || "Usuário",
      user_email: user?.email || "",
      user_avatar: user?.avatar_url || "",
      tmdb_id: row.tmdb_id,
      media_type: row.media_type,
      media_title: meta.title,
      poster_path: meta.poster_path,
      season_number: row.season_number,
      episode_number: row.episode_number,
      stopped_at: row.stopped_at || "00:00:00",
      updated_at: row.updated_at,
    };
  });

  const enrichedUsers = users.map((u) => ({
    ...u,
    last_sign_in_at: authMap.get(u.id) || null,
    last_watch_at: lastActivityMap.get(u.id) || null,
    watched_count: watchedCountMap.get(u.id) || 0,
    lists_count: listsCountMap.get(u.id) || 0,
    reviews_count: reviewsCountMap.get(u.id) || 0,
  }));

  const now = Date.now();
  const oneDayAgo = now - 24 * 60 * 60 * 1000;
  const activeLast24h = enrichedUsers.filter((u) => {
    const lastSeen = u.last_watch_at || u.last_sign_in_at;
    return lastSeen && new Date(lastSeen).getTime() >= oneDayAgo;
  }).length;

  return {
    summary: {
      totalUsers: users.length,
      activeLast24h,
      totalHistoryRecords: enrichedHistory.length,
      totalReviews: reviewsRows.length,
    },
    users: enrichedUsers,
    history: enrichedHistory,
  };
};
