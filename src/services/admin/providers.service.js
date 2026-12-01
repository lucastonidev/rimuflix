import { supabaseAdmin } from "../../config/supabase.js";
import { clearLiveTvCache } from "../tv/livetv.cache.js";

const SANDBOX_MODES = new Set(["ads", "none", "custom"]);
const SANDBOX_TOKEN_PATTERN = /^[a-z][a-z0-9-]*$/;
const PROVIDER_TYPES = new Set(["API", "Embed", "Torrent"]);
const DATA_IMAGE_HEADER_PATTERN =
  /^data:image\/[a-z0-9.+-]+(?:;charset=[a-z0-9-]+)?(?:;base64)?,/i;
const MAX_ICON_DATA_URI_LENGTH = 150_000;

export const sanitizeIconSource = (rawIcon) => {
  const value = String(rawIcon || "").trim();
  if (!value) return "";
  if (/^data:image\/[^,]+;base64,/i.test(value)) {
    const commaIdx = value.indexOf(",");
    const header = value.slice(0, commaIdx + 1);
    const payload = value.slice(commaIdx + 1).replace(/[\s"',]+$/g, "");
    return `${header}${payload}`;
  }
  return value;
};

export const ensureTrailingSlash = (rawUrl) => {
  const value = String(rawUrl || "").trim();
  if (!value) return "";

  if (
    value.includes("{") ||
    value.includes("?") ||
    value.includes("#") ||
    /\.(php|html?|json|m3u8?|txt)(\/.*)?$/i.test(value)
  ) {
    return value;
  }

  return value.endsWith("/") ? value : `${value}/`;
};

const assertValidHttpUrl = (value, label) => {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} inválida.`);
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`${label} deve usar HTTP ou HTTPS.`);
  }
};

export const assertValidIconSource = (value, label) => {
  const icon = sanitizeIconSource(value);
  if (!icon) return;

  if (icon.toLowerCase().startsWith("data:")) {
    if (icon.length > MAX_ICON_DATA_URI_LENGTH) {
      throw new Error(`${label} em base64 excede o tamanho permitido.`);
    }
    const commaIdx = icon.indexOf(",");
    if (!DATA_IMAGE_HEADER_PATTERN.test(icon) || commaIdx === -1 || !icon.slice(commaIdx + 1).trim()) {
      throw new Error(`${label} em base64 não é uma imagem válida.`);
    }
    return;
  }

  assertValidHttpUrl(icon, label);
};

export const normalizeProvider = (provider = {}) => {
  const rawVodUrl = provider.vodUrl ?? provider.url ?? "";
  const vodUrl = ensureTrailingSlash(rawVodUrl);
  const liveChannelsUrl = String(provider.liveChannelsUrl || "").trim();
  const liveCategoriesUrl = String(provider.liveCategoriesUrl || "").trim();
  const useForLiveTv =
    provider.useForLiveTv !== undefined
      ? Boolean(provider.useForLiveTv)
      : Boolean(liveChannelsUrl);

  return {
    id: String(provider.id || `prov_${Date.now()}`),
    name: String(provider.name || "").trim(),
    icon: sanitizeIconSource(provider.icon),
    type: PROVIDER_TYPES.has(provider.type) ? provider.type : "API",
    vodUrl,
    useForLiveTv,
    liveChannelsUrl,
    liveCategoriesUrl,
    sandboxMode: provider.sandboxMode || "none",
    sandboxTokens: Array.isArray(provider.sandboxTokens)
      ? provider.sandboxTokens.map((t) => String(t).trim()).filter(Boolean)
      : [],
    isActive: provider.isActive !== false,
  };
};

export const validateProviders = (providers) => {
  if (!Array.isArray(providers)) {
    throw new Error("Formato de provedores inválido.");
  }

  return providers.map((rawProvider, index) => {
    if (!rawProvider || typeof rawProvider !== "object") {
      throw new Error(`Provedor inválido na posição ${index + 1}.`);
    }

    const provider = normalizeProvider(rawProvider);

    if (!provider.name) {
      throw new Error(`O provedor na posição ${index + 1} precisa de um nome.`);
    }

    const hasActiveLiveTv =
      provider.useForLiveTv && Boolean(provider.liveChannelsUrl);

    if (provider.useForLiveTv && !provider.liveChannelsUrl) {
      throw new Error(
        `O provedor "${provider.name}" está marcado para TV ao Vivo, mas não possui URL de canais.`,
      );
    }

    if (!provider.vodUrl && !hasActiveLiveTv) {
      throw new Error(
        `O provedor "${provider.name}" precisa ter pelo menos a URL de Filmes/Séries ou TV ao Vivo ativa.`,
      );
    }

    if (provider.vodUrl) {
      assertValidHttpUrl(provider.vodUrl, `URL de Filmes/Séries de "${provider.name}"`);
    }

    if (provider.liveChannelsUrl) {
      assertValidHttpUrl(
        provider.liveChannelsUrl,
        `URL de TV ao Vivo de "${provider.name}"`,
      );
    }

    if (provider.liveCategoriesUrl) {
      assertValidHttpUrl(
        provider.liveCategoriesUrl,
        `URL de Categorias de "${provider.name}"`,
      );
    }

    if (provider.icon) {
      assertValidIconSource(provider.icon, `URL do ícone de "${provider.name}"`);
    }

    if (!SANDBOX_MODES.has(provider.sandboxMode)) {
      throw new Error(`Modo de sandbox inválido no provedor "${provider.name}".`);
    }

    if (
      provider.sandboxTokens.some((token) => !SANDBOX_TOKEN_PATTERN.test(token))
    ) {
      throw new Error(`Tokens de sandbox inválidos no provedor "${provider.name}".`);
    }

    if (provider.sandboxMode === "custom" && provider.sandboxTokens.length === 0) {
      throw new Error(
        `Informe ao menos um atributo de sandbox personalizado em "${provider.name}".`,
      );
    }

    if (provider.sandboxTokens.length > 20) {
      throw new Error(`O provedor "${provider.name}" possui tokens demais.`);
    }

    return provider;
  });
};

export const getProviders = async () => {
  const { data, error } = await supabaseAdmin
    .from("app_settings")
    .select("active_providers")
    .eq("id", "global")
    .single();

  if (error && error.code !== "PGRST116") throw error;

  const list = data?.active_providers || [];
  return list.map(normalizeProvider);
};

export const saveProviders = async (providersArray) => {
  const normalized = validateProviders(providersArray);

  const { data, error } = await supabaseAdmin
    .from("app_settings")
    .upsert([{ id: "global", active_providers: normalized }], {
      onConflict: "id",
    })
    .select("active_providers");

  if (error) throw new Error(error.message);
  clearLiveTvCache();
  return data?.[0]?.active_providers || normalized;
};
