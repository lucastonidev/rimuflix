import { getLiveTvCatalogData } from "./livetv.service.js";
import { categoryCache } from "./livetv.cache.js";

export const GetCategoriesLiveTvService = async () => {
  if (categoryCache.has("tv_categories")) {
    return categoryCache.get("tv_categories");
  }

  try {
    const { categories } = await getLiveTvCatalogData();
    return categories;
  } catch (error) {
    console.error("Erro ao agregar categorias de TV:", error);
    return [];
  }
};
