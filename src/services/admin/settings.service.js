import { supabaseAdmin } from "../../config/supabase.js";

export const getSettings = async () => {
  const { data, error } = await supabaseAdmin
    .from("app_settings")
    .select("ads_blocker, default_theme")
    .eq("id", "global")
    .single();

  if (error && error.code !== "PGRST116") throw new Error(error.message);

  return (
    data || {
      ads_blocker: true,
      default_theme: "dark",
    }
  );
};

export const updateSettings = async (settingsData) => {
  const payload = {
    id: "global",
    default_theme: settingsData.default_theme || "dark",
    updated_at: new Date(),
  };

  if (typeof settingsData.ads_blocker === "boolean") {
    payload.ads_blocker = settingsData.ads_blocker;
  }

  const { data, error } = await supabaseAdmin
    .from("app_settings")
    .upsert([payload], { onConflict: "id" })
    .select("ads_blocker, default_theme")
    .single();

  if (error) throw new Error(error.message);
  return data;
};
