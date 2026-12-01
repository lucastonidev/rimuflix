import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import ejs from "ejs";

import {
  ensureTrailingSlash,
  normalizeProvider,
  validateProviders,
} from "../src/services/admin/providers.service.js";
import { buildVodEmbedUrl, getSandboxAttribute } from "../src/services/player/player.client.js";
import {
  buildUnifiedLiveTvData,
  cleanCategoryLabel,
  detectStreamType,
  normalizeCategoryKey,
  normalizeProviderChannel,
} from "../src/services/tv/livetv.service.js";
import {
  classifyChannel,
  extractSeasonEpisodeFromTitle,
  parseM3u,
} from "../src/services/tv/m3u.service.js";
import { sanitizeFileName } from "../public/js/utils/list-export.js";
import { isDirectStreamUrl } from "../public/js/components/stream-player.js";

test("Providers: ensureTrailingSlash and normalizeProvider handle base URLs, templates, and legacy url field", () => {
  assert.equal(ensureTrailingSlash("https://superflixapi.boats"), "https://superflixapi.boats/");
  assert.equal(ensureTrailingSlash("https://superflixapi.boats/"), "https://superflixapi.boats/");
  assert.equal(
    ensureTrailingSlash("https://player.exemplo.com/embed/{id}"),
    "https://player.exemplo.com/embed/{id}",
  );
  assert.equal(
    ensureTrailingSlash("https://api.exemplo.com/player.php?id=1"),
    "https://api.exemplo.com/player.php?id=1",
  );

  const normalized = normalizeProvider({
    name: "Legacy",
    url: "https://site.com",
    type: "API",
    sandboxMode: "ads",
  });
  assert.equal(normalized.vodUrl, "https://site.com/");
  assert.equal(normalized.isActive, true);
});

test("Providers: validateProviders accepts base64 image icons, useForLiveTv toggle, and rejects invalid inputs", () => {
  const valid = validateProviders([
    {
      name: "Superflix",
      vodUrl: "https://superflixapi.boats",
      icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==",
      useForLiveTv: false,
      sandboxMode: "ads",
    },
    {
      name: "Rei dos Canais",
      useForLiveTv: true,
      liveChannelsUrl: "https://api.reidoscanais.im/channels",
      liveCategoriesUrl: "https://api.reidoscanais.im/channels/categories",
      sandboxMode: "ads",
      sandboxTokens: [],
    },
  ]);

  assert.equal(valid.length, 2);
  assert.equal(valid[0].useForLiveTv, false);
  assert.equal(valid[0].vodUrl, "https://superflixapi.boats/");
  assert.equal(valid[1].vodUrl, "");
  assert.equal(valid[1].useForLiveTv, true);
  assert.equal(valid[1].liveChannelsUrl, "https://api.reidoscanais.im/channels");

  assert.throws(
    () => validateProviders([{ name: "Sem URL", useForLiveTv: false }]),
    /precisa ter pelo menos/,
  );

  assert.throws(
    () =>
      validateProviders([
        { name: "TV sem URL", vodUrl: "https://site.com", useForLiveTv: true },
      ]),
    /não possui URL de canais/,
  );

  assert.throws(
    () =>
      validateProviders([
        {
          name: "Icone inválido",
          vodUrl: "https://site.com",
          icon: "data:text/html;base64,PHNjcmlwdD4=",
        },
      ]),
    /não é uma imagem válida/,
  );

  assert.throws(
    () =>
      validateProviders([
        {
          name: "Custom inválido",
          vodUrl: "https://site.com",
          sandboxMode: "custom",
          sandboxTokens: [],
        },
      ]),
    /sandbox personalizado/,
  );
});

test("VOD Player URL builder handles trailing slashes, placeholders, MegaEmbed, and sandbox", () => {
  assert.equal(
    buildVodEmbedUrl("https://superflixapi.boats", { id: "550", mediaType: "movie" }),
    "https://superflixapi.boats/filme/550",
  );
  assert.equal(
    buildVodEmbedUrl("https://superflixapi.boats/", {
      id: "1396",
      mediaType: "tv",
      season: 2,
      episode: 5,
    }),
    "https://superflixapi.boats/serie/1396/2/5",
  );
  assert.equal(
    buildVodEmbedUrl("https://custom.tv/watch/{tmdb_id}/{season}/{episode}", {
      id: "1396",
      mediaType: "tv",
      season: 2,
      episode: 5,
    }),
    "https://custom.tv/watch/1396/2/5",
  );
  assert.equal(
    buildVodEmbedUrl("https://megaembed.com/embed/", {
      id: "550",
      mediaType: "movie",
      name: "MegaEmbed",
    }),
    "https://megaembed.com/embed/550",
  );
  assert.equal(
    getSandboxAttribute({ sandboxMode: "ads", sandboxTokens: [] }),
    "allow-scripts allow-same-origin",
  );
});

test("LiveTV: normalizes all 3 provider formats, merges M3U, and prevents empty categories", () => {
  const providerResults = [
    {
      provider: { name: "Superflix", sandbox: "allow-scripts allow-same-origin" },
      rawChannels: [
        {
          id: "globo",
          nome: "Globo SP",
          categoria: "TV Aberta",
          embed_url: "https://superflixapi.boats/canal/globo",
        },
        {
          id: "sem-link",
          nome: "Canal Quebrado",
          categoria: "Vazia",
        },
      ],
    },
    {
      provider: { name: "Rei dos Canais", sandbox: "" },
      rawChannels: [
        {
          name: "Globo SP",
          category: "tv aberta ",
          embeds: [{ embed_url: "https://rdcanais.net/globosp" }],
        },
      ],
    },
    {
      provider: { name: "Rei dos Embeds", sandbox: "allow-scripts" },
      rawChannels: [
        {
          name: "ESPN",
          category: "Esportes",
          embed_url: "https://reidosembeds.lat/espn",
          now_playing_has_guide: true,
          now_playing_title: "SportsCenter",
          now_playing_next_programmes: [{ title: "Linha de Passe", start: "2026-12-01T21:00:00", end: "2026-12-01T22:00:00" }],
        },
      ],
    },
  ];

  const m3uChannels = [
    {
      id: "m3u-1",
      name: "Globo SP",
      categoria: "IPTV",
      extractedPlayers: [
        { title: "IPTV (M3U)", url: "https://cdn.iptv.test/live/globo.m3u8", type: "m3u" },
      ],
    },
    {
      id: "m3u-2",
      name: "Canal Anime 24h",
      categoria: "Animes IPTV",
      extractedPlayers: [
        { title: "IPTV (M3U)", url: "https://cdn.iptv.test/live/anime.m3u8", type: "m3u" },
      ],
    },
  ];

  const categoryHints = ["Vazia", "Categoria Inexistente", "Esportes", "TV Aberta"];

  const unified = buildUnifiedLiveTvData(providerResults, m3uChannels, categoryHints);

  // Canal sem link foi descartado; Globo SP foi mesclado em 1 só com 3 fontes
  assert.equal(unified.channels.length, 3);
  const globo = unified.channels.find((c) => c.name === "Globo SP");
  assert.equal(globo.extractedPlayers.length, 3);
  assert.equal(globo.extractedPlayers[2].type, "m3u");

  const espn = unified.channels.find((c) => c.name === "ESPN");
  assert.equal(espn.epg.length, 2);

  // Categorias vazias ("Vazia", "Categoria Inexistente") NÃO podem aparecer!
  const categoryNames = unified.categories.map((c) => c.name);
  assert.deepEqual(categoryNames, ["Esportes", "TV Aberta", "Animes IPTV"]);
  assert.ok(unified.categories.every((c) => c.count > 0));

  assert.equal(cleanCategoryLabel("  Esportes  "), "Esportes");
  assert.equal(normalizeCategoryKey("TV Aberta "), "tv aberta");
  assert.equal(detectStreamType("https://a.com/stream.m3u8"), "m3u");
  assert.equal(detectStreamType("https://a.com/embed/123"), "iframe");
  assert.equal(normalizeProviderChannel({ name: "Sem URL" }, { name: "X" }), null);
});

test("M3U: classifies movie/series/live, extracts season/episode, and parses M3U content", async () => {
  assert.equal(classifyChannel("http://host/movie/user/pass/123.mp4"), "movie");
  assert.equal(classifyChannel("http://host/series/user/pass/456.mp4"), "series");
  assert.equal(classifyChannel("http://host/user/pass/789.ts"), "live");

  assert.deepEqual(extractSeasonEpisodeFromTitle("Breaking Bad S02E05"), {
    season_number: 2,
    episode_number: 5,
  });

  const sampleM3u = `#EXTM3U
#EXTINF:-1 tvg-logo="https://img.test/tv.png" group-title="Abertos",Globo
https://stream.test/live/globo.m3u8
#EXTINF:-1 tvg-logo="https://img.test/movie.png" group-title="Filmes",Matrix
https://stream.test/movie/u/p/matrix.mp4
#EXTINF:-1 group-title="Séries",Dark S01E03
https://stream.test/series/u/p/dark.mp4`;

  const parsed = await parseM3u(sampleM3u);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].media_type, "live");
  assert.equal(parsed[1].media_type, "movie");
  assert.equal(parsed[2].media_type, "series");
  assert.equal(parsed[2].season_number, 1);
  assert.equal(parsed[2].episode_number, 3);
});

test("Frontend helpers: list export sanitizeFileName and stream detection work properly", () => {
  assert.equal(sanitizeFileName("Meus Animes Favoritos!"), "meus_animes_favoritos");
  assert.equal(isDirectStreamUrl("https://cdn.test/video.m3u8"), true);
  assert.equal(isDirectStreamUrl("https://cdn.test/embed/550"), false);
  assert.equal(isDirectStreamUrl("https://cdn.test/custom", "M3U"), true);
});

test("EJS templates render cleanly without syntax errors", async () => {
  const viewsDir = path.resolve("views");
  const templates = [
    { file: "admin/settings.ejs", data: {} },
    { file: "admin/providers.ejs", data: {} },
    { file: "admin/m3u.ejs", data: {} },
    { file: "admin/activity.ejs", data: {} },
    { file: "admin/sagas.ejs", data: {} },
    { file: "admin/add-media.ejs", data: {} },
    { file: "admin/dashboard.ejs", data: {} },
    { file: "livetv.ejs", data: {} },
    { file: "watch.ejs", data: { id: "1396", type: "tv" } },
    { file: "playlist.ejs", data: {} },
    { file: "mylist.ejs", data: {} },
  ];

  for (const tpl of templates) {
    const html = await ejs.renderFile(path.join(viewsDir, tpl.file), tpl.data);
    assert.ok(html.length > 100, `Expected rendered HTML for ${tpl.file}`);
  }
});

test("Express app boots and controllers validate inputs cleanly", async () => {
  process.env.NODE_ENV = "production";
  const { default: app } = await import("../index.js");
  assert.equal(typeof app, "function");

  const { addSagaController } = await import(
    "../src/controllers/admin/sagas.controller.js"
  );
  const { saveProvidersController } = await import(
    "../src/controllers/admin/providers.controller.js"
  );
  const { addM3uPlaylist } = await import(
    "../src/controllers/admin/m3u.controller.js"
  );

  const makeMockRes = () => {
    const res = { statusCode: 200, body: null };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (payload) => {
      res.body = payload;
      return res;
    };
    return res;
  };

  const sagaRes = makeMockRes();
  await addSagaController({ body: {} }, sagaRes);
  assert.equal(sagaRes.statusCode, 400);
  assert.equal(sagaRes.body.success, false);

  const provRes = makeMockRes();
  await saveProvidersController({ body: { providers: "not-array" } }, provRes);
  assert.equal(provRes.statusCode, 400);
  assert.equal(provRes.body.success, false);

  const m3uRes = makeMockRes();
  await addM3uPlaylist({ body: {} }, m3uRes);
  assert.equal(m3uRes.statusCode, 400);
  assert.equal(m3uRes.body.success, false);
});

