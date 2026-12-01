import { getLiveTvChannelsService, normalizeChannelName } from "./livetv.service.js";

export const getEpgForChannel = async (channelName) => {
  try {
    const channels = await getLiveTvChannelsService();
    const normTarget = normalizeChannelName(channelName);
    const matchedChannel = channels.find(
      (c) => normalizeChannelName(c.name) === normTarget,
    );

    if (matchedChannel && matchedChannel.epg && matchedChannel.epg.length > 0) {
      return matchedChannel.epg;
    }

    return [];
  } catch (error) {
    console.error("Erro ao buscar EPG na lista cacheada:", error);
    return [];
  }
};
