import { getUsersActivityService } from "../../services/admin/activity.service.js";

export const getActivityController = async (req, res) => {
  try {
    const data = await getUsersActivityService({
      userId: req.query.userId || "",
      limit: req.query.limit || 150,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("[Admin Activity] Erro:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};
