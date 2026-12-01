import { showAdminToast } from "./toast.js";

class AdminSettings {
  constructor() {
    this.form = document.getElementById("form-settings");
    this.selectTheme = document.getElementById("default_theme");
    this.checkboxAds = document.getElementById("ads_blocker");
    this.btnSave = document.getElementById("btn-save-settings");

    this.init();
  }

  async init() {
    await this.fetchSettings();

    if (this.form) {
      this.form.addEventListener("submit", (e) => this.handleSaveSettings(e));
    }
  }

  async fetchSettings() {
    try {
      const response = await fetch("/api/v1/admin/settings");
      const result = await response.json();

      if (result.success && result.data) {
        if (this.selectTheme) {
          this.selectTheme.value = result.data.default_theme || "dark";
        }
        if (this.checkboxAds) {
          this.checkboxAds.checked = result.data.ads_blocker !== false;
        }
      }
    } catch (error) {
      console.error("Erro ao carregar configurações:", error);
      showAdminToast("Falha ao carregar configurações.", "error");
    }
  }

  async handleSaveSettings(e) {
    e.preventDefault();

    const originalText = this.btnSave ? this.btnSave.innerHTML : "";
    if (this.btnSave) {
      this.btnSave.disabled = true;
      this.btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...';
    }

    const payload = {
      default_theme: this.selectTheme.value,
      ads_blocker: this.checkboxAds ? this.checkboxAds.checked : true,
    };

    try {
      const response = await fetch("/api/v1/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (result.success) {
        showAdminToast("Configurações salvas com sucesso!", "success");
      } else {
        showAdminToast("Erro ao salvar: " + result.error, "error");
      }
    } catch (error) {
      console.error("Erro na comunicação:", error);
      showAdminToast("Falha de conexão ao salvar as configurações.", "error");
    } finally {
      if (this.btnSave) {
        this.btnSave.disabled = false;
        this.btnSave.innerHTML = originalText;
      }
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new AdminSettings();
});
