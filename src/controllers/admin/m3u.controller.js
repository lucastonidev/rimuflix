import {
  createM3uMediaItem,
  createM3uPlaylist,
  deleteM3uMediaItem,
  deleteM3uPlaylist,
  getM3uPlaylists,
  listM3uMediaAdmin,
  syncM3uPlaylist,
  updateM3uMediaItem,
} from "../../services/tv/m3u.service.js";

export const addM3uPlaylist = async (req, res) => {
  try {
    const { name, url, importMode } = req.body;
    if (!url) {
      return res
        .status(400)
        .json({ success: false, error: "A URL da playlist é obrigatória." });
    }
    const data = await createM3uPlaylist({ name, url, importMode });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    console.error("[Admin M3U] Erro ao adicionar playlist:", error);
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const listM3uPlaylists = async (_req, res) => {
  try {
    const result = await getM3uPlaylists();
    return res.json({
      success: true,
      data: result.data,
      migrationPending: result.migrationPending,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const syncM3uPlaylistController = async (req, res) => {
  try {
    const data = await syncM3uPlaylist(req.params.id);
    return res.json({
      success: true,
      message: "Playlist sincronizada com sucesso!",
      data,
    });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const removeM3uPlaylist = async (req, res) => {
  try {
    await deleteM3uPlaylist(req.params.id);
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const listM3uMediaController = async (req, res) => {
  try {
    const result = await listM3uMediaAdmin({
      mediaType: req.query.mediaType || "",
      search: req.query.search || "",
      playlistId: req.query.playlistId || "",
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const createM3uMediaController = async (req, res) => {
  try {
    const data = await createM3uMediaItem(req.body);
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const updateM3uMediaController = async (req, res) => {
  try {
    const data = await updateM3uMediaItem(req.params.id, req.body);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const deleteM3uMediaController = async (req, res) => {
  try {
    await deleteM3uMediaItem(req.params.id);
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
