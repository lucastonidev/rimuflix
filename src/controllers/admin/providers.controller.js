import * as providersService from "../../services/admin/providers.service.js";

export const getProvidersController = async (req, res) => {
  try {
    const data = await providersService.getProviders();
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const saveProvidersController = async (req, res) => {
  try {
    const { providers } = req.body;

    if (!Array.isArray(providers)) {
      return res
        .status(400)
        .json({ success: false, error: "Formato de provedores inválido." });
    }

    const saved = await providersService.saveProviders(providers);

    return res.status(200).json({
      success: true,
      message: "Provedores atualizados com sucesso!",
      data: saved,
    });
  } catch (error) {
    const status = error.message?.includes("inválid") || error.message?.includes("precisa")
      ? 400
      : 500;
    return res.status(status).json({ success: false, error: error.message });
  }
};
