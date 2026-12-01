import * as sagaService from "../../services/admin/saga.service.js";

export const getSagaController = async (req, res) => {
  try {
    const result = await sagaService.getSagaService();

    if (result.success === false) {
      throw new Error(result.error || "Erro ao buscar sagas.");
    }

    return res.status(200).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const addSagaController = async (req, res) => {
  try {
    const { id, name, type, image } = req.body;

    if (!id || !name || !type) {
      return res
        .status(400)
        .json({ success: false, error: "ID, Nome e Tipo são obrigatórios." });
    }

    const result = await sagaService.addSagaService(id, name, type, image);

    if (!result.success) {
      throw new Error(result.error || "Erro ao salvar saga.");
    }

    return res.status(200).json({
      success: true,
      message: result.message || "Saga salva com sucesso!",
      data: result.data,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const deleteSagaController = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await sagaService.deleteSagaService(id);

    if (!result.success) {
      const status = result.error === "Saga não encontrada." ? 404 : 500;
      return res.status(status).json({
        success: false,
        error: result.error || "Erro ao remover saga.",
      });
    }

    return res.status(200).json({
      success: true,
      message: result.message || "Saga removida com sucesso!",
      data: result.data,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
