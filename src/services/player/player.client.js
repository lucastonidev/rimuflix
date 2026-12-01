import { supabaseAdmin } from "../../config/supabase.js";
import {
  ensureTrailingSlash,
  normalizeProvider,
} from "../admin/providers.service.js";

const hasTemplatePlaceholders = (url) =>
  /\{(id|tmdb_id|season|episode)\}/i.test(url);

export const buildVodEmbedUrl = (
  rawUrl,
  { id, mediaType = "movie", name = "", season = "", episode = "" },
) => {
  const url = String(rawUrl || "").trim();
  if (!url) return "";

  if (hasTemplatePlaceholders(url)) {
    return url
      .replace(/\{id\}/gi, id)
      .replace(/\{tmdb_id\}/gi, id)
      .replace(/\{season\}/gi, season ?? "")
      .replace(/\{episode\}/gi, episode ?? "");
  }

  const baseUrl = ensureTrailingSlash(url);
  const isMegaEmbed = String(name || "").trim().toLowerCase() === "megaembed";

  if (mediaType === "tv") {
    if (season && episode) {
      return isMegaEmbed
        ? `${baseUrl}${id}/${season}/${episode}`
        : `${baseUrl}serie/${id}/${season}/${episode}`;
    }
    return isMegaEmbed ? `${baseUrl}${id}` : `${baseUrl}serie/${id}`;
  }

  return isMegaEmbed ? `${baseUrl}${id}` : `${baseUrl}filme/${id}`;
};

const getProviderIcon = (type, icon) => {
  if (type === "Torrent" && !icon) {
    return '<i class="fa-solid fa-magnet"></i>';
  }
  return icon;
};

export const getSandboxAttribute = (provider) => {
  if (provider.sandboxMode === "ads") {
    return "allow-scripts allow-same-origin";
  }

  if (provider.sandboxMode === "custom" && Array.isArray(provider.sandboxTokens)) {
    return provider.sandboxTokens.join(" ");
  }

  return "";
};

const fetchRawActiveProviders = async () => {
  const { data: appSettings, error } = await supabaseAdmin
    .from("app_settings")
    .select("active_providers")
    .eq("id", "global")
    .maybeSingle();

  if (error) throw error;

  return (appSettings?.active_providers || [])
    .map(normalizeProvider)
    .filter((prov) => prov.isActive !== false);
};

export const getAllProviders = async () => {
  const providers = await fetchRawActiveProviders();

  return providers
    .filter((prov) => Boolean(prov.vodUrl))
    .map((prov) => {
      const hasNoAdsLabel =
        prov.sandboxMode === "ads" &&
        !String(prov.name || "").endsWith("| no Ads");

      return {
        id: prov.id,
        rawName: prov.name,
        title: hasNoAdsLabel ? `${prov.name} | no Ads` : prov.name,
        icon: getProviderIcon(prov.type, prov.icon),
        embed: prov.vodUrl,
        type: prov.type,
        sandbox: getSandboxAttribute(prov),
      };
    });
};

export const getLiveTvProviders = async () => {
  const providers = await fetchRawActiveProviders();

  return providers
    .filter(
      (prov) => prov.useForLiveTv !== false && Boolean(prov.liveChannelsUrl),
    )
    .map((prov) => ({
      id: prov.id,
      name: prov.name,
      icon: prov.icon,
      liveChannelsUrl: prov.liveChannelsUrl,
      liveCategoriesUrl: prov.liveCategoriesUrl,
      sandbox: getSandboxAttribute(prov),
      sandboxMode: prov.sandboxMode,
    }));
};
