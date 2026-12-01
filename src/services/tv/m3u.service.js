import { supabaseAdmin } from "../../config/supabase.js";
import crypto from "node:crypto";
import { clearLiveTvCache } from "./livetv.cache.js";

const RESPONSE_TIMEOUT_MS = 30000;
const STREAM_IDLE_TIMEOUT_MS = 60000;
const MAX_PLAYLIST_BYTES = 100 * 1024 * 1024;
const MAX_FAILURES = 3;
const IMPORT_BATCH_SIZE = 1000;
const ALLOWED_IMPORT_MODES = new Set(["all", "live", "movie", "series"]);
const ALLOWED_MEDIA_TYPES = new Set(["live", "movie", "series"]);

const isMissingColumnError = (error) =>
  Boolean(
    error &&
      (error.code === "42703" ||
        error.code === "PGRST204" ||
        /does not exist|schema cache/i.test(String(error.message || ""))),
  );

const parseAttributes = (value) =>
  Object.fromEntries(
    [...value.matchAll(/([A-Za-z0-9-]+)="([^"]*)"/g)].map((match) => [
      match[1].toLowerCase(),
      match[2],
    ]),
  );

export const classifyChannel = (url) => {
  const path = String(url || "").toLowerCase();
  if (path.includes("/movie/")) return "movie";
  if (path.includes("/series/")) return "series";
  return "live";
};

export const extractSeasonEpisodeFromTitle = (title) => {
  const match = String(title || "").match(
    /(?:^|[\s._-])(?:S|T)?(\d{1,2})\s*[xXeE]\s*(\d{1,3})(?:$|[\s._-])/,
  );
  if (!match) return { season_number: null, episode_number: null };
  return {
    season_number: Number(match[1]),
    episode_number: Number(match[2]),
  };
};

const normalizeTitleText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toLowerCase();

const parseM3uLine = async (line, state, onChannel) => {
  const normalizedLine = line.trim();
  if (!normalizedLine) return;

  if (!state.hasHeader) {
    if (normalizedLine.toUpperCase() !== "#EXTM3U") {
      throw new Error("O conteúdo informado não é uma playlist M3U válida.");
    }
    state.hasHeader = true;
    return;
  }

  if (normalizedLine.toUpperCase().startsWith("#EXTINF:")) {
    const separator = normalizedLine.indexOf(",");
    const info = separator >= 0 ? normalizedLine.slice(0, separator) : normalizedLine;
    const title = separator >= 0 ? normalizedLine.slice(separator + 1).trim() : "Canal";
    const attributes = parseAttributes(info);
    state.metadata = {
      name: title || attributes["tvg-name"] || "Canal",
      logo_url: attributes["tvg-logo"] || "",
      categoria: attributes["group-title"] || "Outros",
    };
    return;
  }

  if (!normalizedLine.startsWith("#") && state.metadata) {
    if (/^https?:\/\//i.test(normalizedLine)) {
      const mediaType = classifyChannel(normalizedLine);
      const epInfo =
        mediaType === "series"
          ? extractSeasonEpisodeFromTitle(state.metadata.name)
          : { season_number: null, episode_number: null };

      await onChannel({
        ...state.metadata,
        url: normalizedLine,
        media_type: mediaType,
        ...epInfo,
      });
    }
    state.metadata = null;
  }
};

const parseM3uStream = async (body, onChannel) => {
  const decoder = new TextDecoder();
  const state = { hasHeader: false, metadata: null };
  let pending = "";
  let receivedBytes = 0;

  for await (const chunk of body) {
    receivedBytes += chunk.byteLength;
    if (receivedBytes > MAX_PLAYLIST_BYTES) {
      throw new Error("A playlist excede o tamanho máximo permitido.");
    }

    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || "";
    for (const line of lines) await parseM3uLine(line, state, onChannel);
  }

  pending += decoder.decode();
  if (pending) await parseM3uLine(pending, state, onChannel);

  if (!state.hasHeader) {
    throw new Error("O conteúdo informado não é uma playlist M3U válida.");
  }
};

const fetchPlaylist = async (url, onChannel) => {
  const controller = new AbortController();
  const responseTimeoutId = setTimeout(
    () => controller.abort(new Error("O servidor não respondeu em 30 segundos.")),
    RESPONSE_TIMEOUT_MS,
  );

  let response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain" },
    });
  } finally {
    clearTimeout(responseTimeoutId);
  }

  if (!response.ok) {
    throw new Error(`A playlist retornou HTTP ${response.status}.`);
  }

  if (!response.body) {
    throw new Error("O servidor não forneceu a playlist em formato de stream.");
  }

  const reader = response.body.getReader();
  const stream = (async function* () {
    try {
      while (true) {
        let timeoutId;
        const result = await Promise.race([
          reader.read(),
          new Promise((_, reject) => {
            timeoutId = setTimeout(
              () => reject(new Error("A playlist ficou sem enviar dados por 60 segundos.")),
              STREAM_IDLE_TIMEOUT_MS,
            );
          }),
        ]).finally(() => clearTimeout(timeoutId));

        if (result.done) return;
        yield result.value;
      }
    } catch (error) {
      await reader.cancel(error).catch(() => {});
      throw error;
    }
  })();

  return parseM3uStream(stream, onChannel);
};

export const parseM3u = async (content) => {
  const channels = [];
  const state = { hasHeader: false, metadata: null };
  for (const line of content.split(/\r?\n/)) {
    await parseM3uLine(line, state, (channel) => channels.push(channel));
  }
  if (!state.hasHeader || channels.length === 0) {
    throw new Error("A playlist M3U não contém canais válidos.");
  }
  return channels;
};

const normalizeUrl = (value, label = "playlist M3U") => {
  let parsed;
  try {
    parsed = new URL(String(value || "").trim());
  } catch {
    throw new Error(`Informe uma URL válida para ${label}.`);
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`A ${label} precisa usar uma URL HTTP ou HTTPS.`);
  }
  return parsed.toString();
};

const normalizeImportMode = (mode) => {
  const value = String(mode || "all").trim().toLowerCase();
  if (!ALLOWED_IMPORT_MODES.has(value)) {
    throw new Error("Modo de importação inválido. Use all, live, movie ou series.");
  }
  return value;
};

export const createM3uPlaylist = async ({ name, url, importMode = "all" }) => {
  const normalizedUrl = normalizeUrl(url, "a playlist M3U");
  const safeImportMode = normalizeImportMode(importMode);
  const cleanName =
    String(name || "Playlist IPTV").trim().slice(0, 120) || "Playlist IPTV";

  const basePayload = {
    name: cleanName,
    url: normalizedUrl,
    last_checked_at: new Date().toISOString(),
  };

  let { data, error } = await supabaseAdmin
    .from("m3u_playlists")
    .insert({ ...basePayload, import_mode: safeImportMode })
    .select("id, name, url, import_mode, is_active, last_checked_at")
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabaseAdmin
      .from("m3u_playlists")
      .insert(basePayload)
      .select("id, name, url, is_active, last_checked_at")
      .single());
  }

  if (error) throw new Error(error.message);

  try {
    await importM3uPlaylist(data.id, normalizedUrl, safeImportMode);
  } catch (importError) {
    await supabaseAdmin.from("m3u_playlists").delete().eq("id", data.id);
    throw importError;
  }

  let { data: imported, error: importedError } = await supabaseAdmin
    .from("m3u_playlists")
    .select("id, name, url, import_mode, imported_count, import_status, last_checked_at")
    .eq("id", data.id)
    .single();

  if (importedError && isMissingColumnError(importedError)) {
    ({ data: imported, error: importedError } = await supabaseAdmin
      .from("m3u_playlists")
      .select("id, name, url, imported_count, import_status, last_checked_at")
      .eq("id", data.id)
      .single());
  }

  if (importedError) throw new Error(importedError.message);

  clearLiveTvCache();
  return imported;
};

const toMediaRow = (playlistId, channel) => ({
  playlist_id: playlistId,
  external_key: crypto.createHash("sha256").update(channel.url).digest("hex"),
  title: channel.name,
  media_type: channel.media_type,
  stream_url: channel.url,
  poster_url: channel.logo_url || null,
  category: channel.categoria || null,
  season_number: channel.season_number ?? null,
  episode_number: channel.episode_number ?? null,
  is_active: true,
  last_seen_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

export const importM3uPlaylist = async (playlistId, url, importMode = null) => {
  let effectiveMode = importMode;
  if (!effectiveMode) {
    const { data: pl } = await supabaseAdmin
      .from("m3u_playlists")
      .select("import_mode")
      .eq("id", playlistId)
      .maybeSingle();
    effectiveMode = pl?.import_mode || "all";
  }
  const safeImportMode = normalizeImportMode(effectiveMode);

  let importedCount = 0;
  let batch = [];
  const syncStartedAt = new Date().toISOString();

  const flush = async () => {
    if (!batch.length) return;
    const { error } = await supabaseAdmin
      .from("m3u_media")
      .upsert(batch, { onConflict: "playlist_id,external_key" });
    if (error) throw new Error(error.message);
    batch = [];
  };

  await supabaseAdmin
    .from("m3u_playlists")
    .update({ import_status: "importing", imported_count: 0 })
    .eq("id", playlistId);

  try {
    await fetchPlaylist(url, async (channel) => {
      if (safeImportMode !== "all" && channel.media_type !== safeImportMode) {
        return;
      }
      const row = toMediaRow(playlistId, channel);
      batch.push(row);
      importedCount += 1;
      if (batch.length >= IMPORT_BATCH_SIZE) await flush();
    });
    await flush();

    if (importedCount === 0) {
      throw new Error("A playlist M3U não contém itens válidos para o filtro selecionado.");
    }

    const { error: staleError } = await supabaseAdmin
      .from("m3u_media")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("playlist_id", playlistId)
      .lt("last_seen_at", syncStartedAt);
    if (staleError) throw new Error(staleError.message);

    const { error } = await supabaseAdmin
      .from("m3u_playlists")
      .update({
        import_status: "ready",
        imported_count: importedCount,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        failure_count: 0,
      })
      .eq("id", playlistId);
    if (error) throw new Error(error.message);

    clearLiveTvCache();
  } catch (error) {
    await supabaseAdmin
      .from("m3u_playlists")
      .update({ import_status: "failed", last_checked_at: new Date().toISOString() })
      .eq("id", playlistId);
    throw error;
  }

  return importedCount;
};

export const syncM3uPlaylist = async (playlistId) => {
  let { data: playlist, error } = await supabaseAdmin
    .from("m3u_playlists")
    .select("id, name, url, import_mode, failure_count")
    .eq("id", playlistId)
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data: playlist, error } = await supabaseAdmin
      .from("m3u_playlists")
      .select("id, name, url, failure_count")
      .eq("id", playlistId)
      .single());
  }

  if (error || !playlist) {
    throw new Error("Playlist M3U não encontrada.");
  }

  try {
    const count = await importM3uPlaylist(
      playlist.id,
      playlist.url,
      playlist.import_mode || "all",
    );
    return { id: playlist.id, name: playlist.name, imported_count: count };
  } catch (syncError) {
    const failures = Number(playlist.failure_count || 0) + 1;
    if (failures >= MAX_FAILURES) {
      await supabaseAdmin.from("m3u_playlists").delete().eq("id", playlist.id);
      clearLiveTvCache();
      throw new Error(
        `Playlist removida após ${MAX_FAILURES} falhas consecutivas: ${syncError.message}`,
      );
    }

    await supabaseAdmin
      .from("m3u_playlists")
      .update({
        failure_count: failures,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", playlist.id);

    throw syncError;
  }
};

export const getM3uChannels = async () => {
  const { data: activePlaylists, error: plError } = await supabaseAdmin
    .from("m3u_playlists")
    .select("id")
    .eq("is_active", true);

  if (plError) throw new Error(plError.message);

  const activePlaylistIds = new Set((activePlaylists || []).map((p) => p.id));
  const channels = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data: batch, error: channelsError } = await supabaseAdmin
      .from("m3u_media")
      .select("id, title, poster_url, category, stream_url, playlist_id")
      .eq("media_type", "live")
      .eq("is_active", true)
      .range(from, from + pageSize - 1);

    if (channelsError) throw new Error(channelsError.message);
    if (!batch || batch.length === 0) break;
    channels.push(...batch);
    if (batch.length < pageSize) break;
  }

  return channels
    .filter((ch) => !ch.playlist_id || activePlaylistIds.has(ch.playlist_id))
    .map((channel) => ({
      id: `m3u-${channel.id}`,
      name: channel.title,
      logo_url: channel.poster_url || "",
      categoria: channel.category || "IPTV",
      extractedPlayers: [
        {
          title: "IPTV (M3U)",
          url: channel.stream_url,
          type: "m3u",
        },
      ],
      epg: [],
    }));
};

export const getM3uPlaylists = async () => {
  const { data, error } = await supabaseAdmin
    .from("m3u_playlists")
    .select(
      "id, name, url, import_mode, import_status, imported_count, is_active, failure_count, last_checked_at, created_at",
    )
    .order("created_at", { ascending: false });

  if (!error) {
    return { data: data || [], migrationPending: false };
  }

  if (isMissingColumnError(error)) {
    const fallback = await supabaseAdmin
      .from("m3u_playlists")
      .select(
        "id, name, url, import_status, imported_count, is_active, failure_count, last_checked_at, created_at",
      )
      .order("created_at", { ascending: false });

    if (fallback.error) throw new Error(fallback.error.message);
    return {
      data: (fallback.data || []).map((row) => ({ ...row, import_mode: "all" })),
      migrationPending: true,
    };
  }

  throw new Error(error.message);
};

export const getM3uCatalog = async ({
  mediaType,
  page = 1,
  limit = 40,
  search = "",
}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit - 1;

  const runQuery = async (includeTmdb) => {
    const cols = includeTmdb
      ? "id, title, media_type, stream_url, poster_url, category, tmdb_id, season_number, episode_number"
      : "id, title, media_type, stream_url, poster_url, category, season_number, episode_number";

    let query = supabaseAdmin
      .from("m3u_media")
      .select(cols, { count: "exact" })
      .eq("is_active", true)
      .eq("media_type", mediaType)
      .order("title", { ascending: true })
      .range(from, to);

    if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);
    return query;
  };

  let { data, count, error } = await runQuery(true);
  if (error && isMissingColumnError(error)) {
    ({ data, count, error } = await runQuery(false));
  }
  if (error) throw new Error(error.message);
  return { data: data || [], page: safePage, limit: safeLimit, total: count || 0 };
};

export const listM3uMediaAdmin = async ({
  mediaType = "",
  search = "",
  playlistId = "",
  page = 1,
  limit = 30,
}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit - 1;

  const hasFilter = Boolean(
    (mediaType && ALLOWED_MEDIA_TYPES.has(mediaType)) ||
      playlistId ||
      search.trim(),
  );

  const runQuery = async (withV2Columns) => {
    const cols = withV2Columns
      ? "id, playlist_id, title, media_type, stream_url, poster_url, category, tmdb_id, season_number, episode_number, is_active, created_at, updated_at"
      : "id, playlist_id, title, media_type, stream_url, poster_url, category, season_number, episode_number, is_active, created_at, updated_at";

    let query = supabaseAdmin
      .from("m3u_media")
      .select(cols, { count: hasFilter ? "exact" : "estimated" });

    if (hasFilter) {
      query = query.order("title", { ascending: true });
    }

    query = query.range(from, to);

    if (mediaType && ALLOWED_MEDIA_TYPES.has(mediaType)) {
      query = query.eq("media_type", mediaType);
    }
    if (playlistId === "manual") {
      query = query.is("playlist_id", null);
    } else if (playlistId) {
      query = query.eq("playlist_id", playlistId);
    }
    if (search.trim()) {
      const cleanSearch = search.trim().replace(/[,%()]/g, "");
      if (cleanSearch) {
        query = withV2Columns
          ? query.or(`title.ilike.%${cleanSearch}%,tmdb_id.eq.${cleanSearch}`)
          : query.ilike("title", `%${cleanSearch}%`);
      }
    }

    return query;
  };

  let migrationPending = false;
  let { data, count, error } = await runQuery(true);
  if (error && isMissingColumnError(error)) {
    migrationPending = true;
    ({ data, count, error } = await runQuery(false));
  }
  if (error) throw new Error(error.message);

  return {
    data: data || [],
    page: safePage,
    limit: safeLimit,
    total: count || 0,
    migrationPending,
  };
};

const normalizeM3uMediaPayload = (payload = {}) => {
  const title = String(payload.title || "").trim();
  if (!title) throw new Error("O título do item IPTV é obrigatório.");

  const mediaType = String(payload.media_type || "").trim().toLowerCase();
  if (!ALLOWED_MEDIA_TYPES.has(mediaType)) {
    throw new Error("Tipo de mídia inválido. Use movie, series ou live.");
  }

  const streamUrl = normalizeUrl(payload.stream_url, "a URL do stream");
  const posterUrl = payload.poster_url
    ? normalizeUrl(payload.poster_url, "a URL da capa/logo")
    : null;
  const category = String(payload.category || "").trim() || null;
  const tmdbId = String(payload.tmdb_id || "").trim() || null;

  const seasonNumber =
    mediaType === "series" &&
    payload.season_number !== undefined &&
    payload.season_number !== null &&
    payload.season_number !== ""
      ? Number(payload.season_number)
      : null;

  const episodeNumber =
    mediaType === "series" &&
    payload.episode_number !== undefined &&
    payload.episode_number !== null &&
    payload.episode_number !== ""
      ? Number(payload.episode_number)
      : null;

  if (seasonNumber !== null && (!Number.isInteger(seasonNumber) || seasonNumber < 0)) {
    throw new Error("Temporada inválida.");
  }
  if (episodeNumber !== null && (!Number.isInteger(episodeNumber) || episodeNumber < 0)) {
    throw new Error("Episódio inválido.");
  }

  return {
    title,
    media_type: mediaType,
    stream_url: streamUrl,
    poster_url: posterUrl,
    category,
    tmdb_id: tmdbId,
    season_number: seasonNumber,
    episode_number: episodeNumber,
    is_active: payload.is_active !== false,
    updated_at: new Date().toISOString(),
  };
};

export const createM3uMediaItem = async (payload) => {
  const row = {
    ...normalizeM3uMediaPayload(payload),
    playlist_id: null,
    external_key: `manual-${crypto.randomUUID()}`,
    last_seen_at: new Date().toISOString(),
  };

  const { data, error } = await supabaseAdmin
    .from("m3u_media")
    .insert(row)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23502" || isMissingColumnError(error)) {
      throw new Error(
        "Aplique a migração supabase/migrations/20261201000000_v2_schema_updates.sql no Supabase antes de adicionar itens manuais ou vincular TMDB ID.",
      );
    }
    throw new Error(error.message);
  }
  if (data.media_type === "live") clearLiveTvCache();
  return data;
};

export const updateM3uMediaItem = async (id, payload) => {
  const updates = normalizeM3uMediaPayload(payload);

  let { data, error } = await supabaseAdmin
    .from("m3u_media")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error && isMissingColumnError(error)) {
    const { tmdb_id: _ignored, ...legacyUpdates } = updates;
    ({ data, error } = await supabaseAdmin
      .from("m3u_media")
      .update(legacyUpdates)
      .eq("id", id)
      .select("*")
      .single());
  }

  if (error) throw new Error(error.message);
  clearLiveTvCache();
  return data;
};

export const deleteM3uMediaItem = async (id) => {
  const { error } = await supabaseAdmin.from("m3u_media").delete().eq("id", id);
  if (error) throw new Error(error.message);
  clearLiveTvCache();
  return true;
};

const formatM3uPlayerOption = (item) => {
  const categoryText = String(item.category || "");
  const suffix = categoryText.toLowerCase().includes("legendad")
    ? "Legendado"
    : categoryText
      ? "Dublado"
      : "Stream";

  return {
    type: "M3U",
    title: `IPTV No Ads ${suffix}`,
    embed: item.stream_url,
    icon: "/img/IPTV.png",
  };
};

export const getM3uPlayersByTitle = async (
  title,
  mediaType,
  idPoster = "",
  tmdbId = null,
  season = null,
  episode = null,
) => {
  const targetType = mediaType === "tv" ? "series" : "movie";
  const matchedItems = new Map();

  // 1. Busca direta por TMDB ID (prioritária, criada pelo gerenciador v2.0)
  if (tmdbId) {
    const { data: byTmdb, error: tmdbError } = await supabaseAdmin
      .from("m3u_media")
      .select("id, title, stream_url, poster_url, category, tmdb_id, season_number, episode_number")
      .eq("media_type", targetType)
      .eq("is_active", true)
      .eq("tmdb_id", String(tmdbId))
      .limit(30);

    if (tmdbError && !isMissingColumnError(tmdbError)) {
      throw new Error(tmdbError.message);
    }

    (byTmdb || []).forEach((item) => {
      if (targetType === "series" && season && episode) {
        const sMatch =
          item.season_number === null ||
          Number(item.season_number) === Number(season);
        const eMatch =
          item.episode_number === null ||
          Number(item.episode_number) === Number(episode);
        if (!sMatch || !eMatch) return;
      }
      matchedItems.set(item.id, item);
    });
  }

  // 2. Fallback por título + pôster/título normalizado
  if (title?.trim()) {
    const normalizedTargetTitle = normalizeTitleText(title);
    const searchTerm = title.trim().replace(/[%_]/g, "");

    const { data, error } = await supabaseAdmin
      .from("m3u_media")
      .select("id, title, stream_url, poster_url, category, season_number, episode_number")
      .eq("media_type", targetType)
      .eq("is_active", true)
      .ilike("title", `%${searchTerm}%`)
      .limit(30);

    if (error) throw new Error(error.message);

    (data || []).forEach((item) => {
      if (matchedItems.has(item.id)) return;

      if (targetType === "series" && season && episode) {
        const sMatch =
          item.season_number !== null &&
          item.episode_number !== null &&
          Number(item.season_number) === Number(season) &&
          Number(item.episode_number) === Number(episode);
        const genericMatch =
          item.season_number === null && item.episode_number === null;
        if (!sMatch && !genericMatch) return;
      }

      const posterFilename = item.poster_url
        ? String(item.poster_url).split("/").pop().split(".")[0]
        : "";
      const posterMatches = Boolean(idPoster && posterFilename === idPoster);
      const exactTitleMatches =
        normalizeTitleText(item.title) === normalizedTargetTitle;

      if (posterMatches || exactTitleMatches) {
        matchedItems.set(item.id, item);
      }
    });
  }

  return Array.from(matchedItems.values()).map(formatM3uPlayerOption);
};

export const deleteM3uPlaylist = async (id) => {
  const { error } = await supabaseAdmin.from("m3u_playlists").delete().eq("id", id);
  if (error) throw new Error(error.message);
  clearLiveTvCache();
};
