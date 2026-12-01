import NodeCache from "node-cache";

export const channelsCache = new NodeCache({ stdTTL: 3600 });
export const categoryCache = new NodeCache({ stdTTL: 3600 });

export const clearLiveTvCache = () => {
  channelsCache.flushAll();
  categoryCache.flushAll();
};
