import * as clientPlayer from "./player.client.js";
import { getCustomMediaPlayers } from "../database/mediaDrive.service.js";
import { getM3uPlayersByTitle } from "../tv/m3u.service.js";

export const getAllEmbedLink = async (id, title, idPoster) => {
  const allPlayers = await clientPlayer.getAllProviders();
  const embedLinks = allPlayers.map((player) => ({
    title: player.title,
    embed: clientPlayer.buildVodEmbedUrl(player.embed, {
      id,
      mediaType: "movie",
      name: player.rawName || player.title,
    }),
    icon: player.icon,
    type: player.type,
    sandbox: player.sandbox,
  }));

  const customPlayers = await getCustomMediaPlayers(id, "movie");
  if (customPlayers && customPlayers.length > 0) {
    embedLinks.push(...customPlayers);
  }

  const m3uPlayers = await getM3uPlayersByTitle(title, "movie", idPoster, id);
  embedLinks.push(...m3uPlayers);

  return embedLinks;
};
