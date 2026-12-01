import * as clientPlayer from "./player.client.js";
import { getCustomMediaPlayers } from "../database/mediaDrive.service.js";
import { getM3uPlayersByTitle } from "../tv/m3u.service.js";

export const getAllEmbedLink = async (
  id,
  season,
  episode,
  title = "",
  idPoster = "",
) => {
  try {
    const providers = await clientPlayer.getAllProviders();
    const embedLinks = (providers || []).map((player) => ({
      title: player.title,
      embed: clientPlayer.buildVodEmbedUrl(player.embed, {
        id,
        mediaType: "tv",
        name: player.rawName || player.title,
        season,
        episode,
      }),
      icon: player.icon,
      type: player.type,
      sandbox: player.sandbox,
    }));

    const customPlayers = await getCustomMediaPlayers(
      id,
      "tv",
      season,
      episode,
    );

    if (customPlayers && customPlayers.length > 0) {
      embedLinks.push(...customPlayers);
    }

    const m3uPlayers = await getM3uPlayersByTitle(
      title,
      "tv",
      idPoster,
      id,
      season,
      episode,
    );
    if (m3uPlayers && m3uPlayers.length > 0) {
      embedLinks.push(...m3uPlayers);
    }

    return embedLinks;
  } catch (error) {
    console.error("Erro ao buscar players de TV:", error);
    return [];
  }
};
