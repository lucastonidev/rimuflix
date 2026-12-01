import { getM3uChannels } from "./m3u.service.js";
import { getLiveTvProviders } from "../player/player.client.js";
import { channelsCache, categoryCache } from "./livetv.cache.js";

const LIVETV_TIMEOUT_MS = 12000;

export const normalizeChannelName = (name) => {
  if (!name || typeof name !== "string") return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
};

export const normalizeCategoryKey = (category) => {
  if (!category || typeof category !== "string") return "outros";
  const cleaned = category
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "outros";
};

export const cleanCategoryLabel = (rawCategory) => {
  if (!rawCategory) return "Outros";
  const text =
    typeof rawCategory === "object"
      ? rawCategory.name ||
        rawCategory.nome ||
        rawCategory.categoria ||
        rawCategory.title ||
        ""
      : String(rawCategory);
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (
    !trimmed ||
    trimmed.toLowerCase().includes("requisições") ||
    trimmed.toLowerCase().includes("erro")
  ) {
    return "Outros";
  }
  return trimmed;
};

export const extractArray = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === "object") {
    for (const key of [
      "canais",
      "channels",
      "results",
      "data",
      "categories",
      "items",
    ]) {
      if (Array.isArray(data[key])) return data[key];
    }
    for (const key of Object.keys(data)) {
      if (Array.isArray(data[key])) return data[key];
    }
    return Object.values(data).filter(
      (item) => item !== null && typeof item === "object",
    );
  }
  return [];
};

export const detectStreamType = (url) => {
  const lower = String(url || "").toLowerCase();
  if (
    /\.(m3u8|mp4|mkv|webm|ts)(\?.*)?$/i.test(lower) ||
    lower.includes("/live/") ||
    lower.includes("/movie/") ||
    lower.includes("/series/")
  ) {
    return "m3u";
  }
  return "iframe";
};

const fetchJsonWithTimeout = async (url) => {
  if (!url) return null;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(LIVETV_TIMEOUT_MS),
      headers: { Accept: "application/json, text/plain, */*" },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error(`[LiveTV] Falha ao consultar ${url}:`, error.message);
    return null;
  }
};

const extractEpgFromChannel = (ch) => {
  if (Array.isArray(ch.epg) && ch.epg.length > 0) {
    return ch.epg;
  }

  if (ch.now_playing_has_guide && Array.isArray(ch.now_playing_next_programmes)) {
    const epgList = [];

    if (ch.now_playing_title) {
      const now = new Date();
      const currentHour =
        now.getHours().toString().padStart(2, "0") +
        ":" +
        now.getMinutes().toString().padStart(2, "0");
      epgList.push({
        title: ch.now_playing_title,
        start: currentHour,
        stop: "...",
      });
    }

    ch.now_playing_next_programmes.forEach((prog) => {
      if (!prog) return;
      const startString = prog.start ? String(prog.start).substring(11, 16) : "";
      const stopString = prog.end ? String(prog.end).substring(11, 16) : "";
      epgList.push({
        title: prog.title || "",
        start: startString,
        stop: stopString,
      });
    });

    return epgList;
  }

  return [];
};

const extractPlayersFromChannel = (ch, provider) => {
  const players = [];
  const sandbox = provider.sandbox || "";

  if (Array.isArray(ch.embeds) && ch.embeds.length > 0) {
    ch.embeds.forEach((embedItem, index) => {
      if (!embedItem) return;
      const embedUrl =
        typeof embedItem === "string"
          ? embedItem
          : embedItem.embed_url || embedItem.url || embedItem.embed;
      if (!embedUrl) return;
      const suffix = ch.embeds.length > 1 ? ` #${index + 1}` : "";
      const label = embedItem.title || embedItem.name || `${provider.name}${suffix}`;
      players.push({
        title: label,
        url: embedUrl,
        type: detectStreamType(embedUrl),
        sandbox,
      });
    });
    return players;
  }

  const singleUrl =
    ch.embed_url || ch.player || ch.url || ch.link || ch.embed || ch.stream_url;
  if (singleUrl) {
    players.push({
      title: provider.name,
      url: singleUrl,
      type: detectStreamType(singleUrl),
      sandbox,
    });
  }

  return players;
};

export const normalizeProviderChannel = (ch, provider) => {
  if (!ch || typeof ch !== "object") return null;

  const rawName = ch.nome || ch.name || ch.title || ch.canal;
  const normName = normalizeChannelName(rawName);
  if (!normName) return null;

  const extractedPlayers = extractPlayersFromChannel(ch, provider);
  if (extractedPlayers.length === 0) return null;

  const categoria = cleanCategoryLabel(
    ch.category || ch.categoria || ch.grupo || ch.group || ch.category_name,
  );

  return {
    id: ch.id || normName,
    name: String(rawName).trim(),
    logo_url: ch.logo_url || ch.logo || ch.img || ch.imagem || ch.image || "",
    categoria,
    categoryKey: normalizeCategoryKey(categoria),
    extractedPlayers,
    epg: extractEpgFromChannel(ch),
  };
};

export const buildUnifiedLiveTvData = (
  providerResults = [],
  m3uChannels = [],
  categoryHints = [],
) => {
  const channelsMap = new Map();

  const mergeChannel = (incoming) => {
    if (!incoming || !incoming.extractedPlayers?.length) return;
    const normName = normalizeChannelName(incoming.name);
    if (!normName) return;

    if (!channelsMap.has(normName)) {
      channelsMap.set(normName, {
        id: incoming.id || normName,
        name: incoming.name,
        logo_url: incoming.logo_url || "",
        categoria: incoming.categoria || "Outros",
        categoryKey: normalizeCategoryKey(incoming.categoria || "Outros"),
        extractedPlayers: [],
        epg: Array.isArray(incoming.epg) ? incoming.epg : [],
      });
    }

    const existing = channelsMap.get(normName);

    if (!existing.logo_url && incoming.logo_url) {
      existing.logo_url = incoming.logo_url;
    }

    if (
      existing.categoryKey === "outros" &&
      incoming.categoryKey &&
      incoming.categoryKey !== "outros"
    ) {
      existing.categoria = incoming.categoria;
      existing.categoryKey = incoming.categoryKey;
    }

    if ((!existing.epg || existing.epg.length === 0) && incoming.epg?.length > 0) {
      existing.epg = incoming.epg;
    }

    const seenUrls = new Set(existing.extractedPlayers.map((p) => p.url));
    incoming.extractedPlayers.forEach((player) => {
      if (player?.url && !seenUrls.has(player.url)) {
        seenUrls.add(player.url);
        existing.extractedPlayers.push(player);
      }
    });
  };

  providerResults.forEach(({ provider, rawChannels }) => {
    extractArray(rawChannels).forEach((ch) => {
      const normalized = normalizeProviderChannel(ch, provider);
      if (normalized) mergeChannel(normalized);
    });
  });

  (m3uChannels || []).forEach((ch) => {
    const categoria = cleanCategoryLabel(ch.categoria || ch.category || "IPTV");
    const players = (ch.extractedPlayers || []).map((p) => ({
      title: p.title || "IPTV (M3U)",
      url: p.url,
      type: p.type || "m3u",
      sandbox: "",
    }));

    mergeChannel({
      id: ch.id,
      name: ch.name,
      logo_url: ch.logo_url || "",
      categoria,
      categoryKey: normalizeCategoryKey(categoria),
      extractedPlayers: players,
      epg: ch.epg || [],
    });
  });

  const channels = Array.from(channelsMap.values()).filter(
    (ch) => Array.isArray(ch.extractedPlayers) && ch.extractedPlayers.length > 0,
  );

  // Constrói categorias APENAS com base nos canais reais existentes (nunca gera pasta vazia!)
  const categoryStats = new Map();
  channels.forEach((ch) => {
    const key = ch.categoryKey || normalizeCategoryKey(ch.categoria);
    if (!categoryStats.has(key)) {
      categoryStats.set(key, {
        name: ch.categoria || "Outros",
        key,
        count: 0,
      });
    }
    categoryStats.get(key).count += 1;
  });

  const orderedCategories = [];
  const addedKeys = new Set();

  // Se provedores informaram lista de categorias, usa para ordenar — mas SÓ inclui se existir canal nela
  (categoryHints || []).forEach((rawCat) => {
    const label = cleanCategoryLabel(rawCat);
    const key = normalizeCategoryKey(label);
    if (categoryStats.has(key) && !addedKeys.has(key)) {
      orderedCategories.push(categoryStats.get(key));
      addedKeys.add(key);
    }
  });

  const remainingCategories = Array.from(categoryStats.values())
    .filter((cat) => !addedKeys.has(cat.key))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return {
    channels,
    categories: [...orderedCategories, ...remainingCategories],
  };
};

export const getLiveTvCatalogData = async () => {
  if (channelsCache.has("tv_channels") && categoryCache.has("tv_categories")) {
    return {
      channels: channelsCache.get("tv_channels"),
      categories: categoryCache.get("tv_categories"),
    };
  }

  const [liveProviders, m3uChannels] = await Promise.all([
    getLiveTvProviders(),
    getM3uChannels().catch((err) => {
      console.error("[LiveTV] Erro ao carregar canais M3U:", err.message);
      return [];
    }),
  ]);

  const providerFetches = await Promise.all(
    liveProviders.map(async (provider) => {
      const [rawChannels, rawCategories] = await Promise.all([
        fetchJsonWithTimeout(provider.liveChannelsUrl),
        provider.liveCategoriesUrl
          ? fetchJsonWithTimeout(provider.liveCategoriesUrl)
          : Promise.resolve(null),
      ]);
      return { provider, rawChannels, rawCategories };
    }),
  );

  const categoryHints = [];
  providerFetches.forEach(({ rawCategories }) => {
    if (rawCategories) {
      extractArray(rawCategories).forEach((c) => categoryHints.push(c));
    }
  });

  const unified = buildUnifiedLiveTvData(
    providerFetches,
    m3uChannels,
    categoryHints,
  );

  if (unified.channels.length > 0) {
    channelsCache.set("tv_channels", unified.channels);
    categoryCache.set("tv_categories", unified.categories);
  }

  return unified;
};

export const getLiveTvChannelsService = async () => {
  const { channels } = await getLiveTvCatalogData();
  return channels;
};
