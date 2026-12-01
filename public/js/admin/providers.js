import { escapeHtml, showAdminToast } from "./toast.js";

const DEFAULT_LIVETV_PRESETS = [
  {
    name: "Superflix",
    type: "API",
    vodUrl: "https://superflixapi.boats/",
    useForLiveTv: true,
    liveChannelsUrl: "https://superflixapi.boats/lista?category=canais&format=json",
    liveCategoriesUrl:
      "https://superflixapi.boats/lista?category=channel_categories&format=json",
    sandboxMode: "ads",
    sandboxTokens: [],
    isActive: true,
  },
  {
    name: "Rei dos Canais",
    type: "API",
    vodUrl: "",
    useForLiveTv: true,
    liveChannelsUrl: "https://api.reidoscanais.im/channels",
    liveCategoriesUrl: "https://api.reidoscanais.im/channels/categories",
    sandboxMode: "ads",
    sandboxTokens: [],
    isActive: true,
  },
  {
    name: "Rei dos Embeds",
    type: "API",
    vodUrl: "",
    useForLiveTv: true,
    liveChannelsUrl: "https://reidosembeds.lat/api/channels",
    liveCategoriesUrl: "https://reidosembeds.lat/api/channels/categories",
    sandboxMode: "ads",
    sandboxTokens: [],
    isActive: true,
  },
];

const shouldAutoAppendSlash = (rawUrl) => {
  const value = String(rawUrl || "").trim();
  if (!value) return false;
  if (
    value.includes("{") ||
    value.includes("?") ||
    value.includes("#") ||
    /\.(php|html?|json|m3u8?|txt)(\/.*)?$/i.test(value)
  ) {
    return false;
  }
  return !value.endsWith("/");
};

const ensureTrailingSlash = (rawUrl) => {
  const value = String(rawUrl || "").trim();
  if (!value) return "";
  return shouldAutoAppendSlash(value) ? `${value}/` : value;
};

class AdminProviders {
  constructor() {
    this.providers = [];
    this.editingIndex = null;

    this.form = document.getElementById("form-add-provider");
    this.formTitle = document.getElementById("provider-form-title");
    this.grid = document.getElementById("providers-grid");
    this.btnSubmit = document.getElementById("btn-submit-provider");
    this.btnCancelEdit = document.getElementById("btn-cancel-edit");
    this.btnSeedDefaults = document.getElementById("btn-seed-livetv-defaults");

    this.nameInput = document.getElementById("provider_name");
    this.vodUrlInput = document.getElementById("provider_vod_url");
    this.useLiveTvCheckbox = document.getElementById("provider_use_livetv");
    this.liveTvFields = document.getElementById("provider_livetv_fields");
    this.liveChannelsInput = document.getElementById("provider_live_channels_url");
    this.liveCategoriesInput = document.getElementById("provider_live_categories_url");
    this.iconInput = document.getElementById("provider_url_icon");
    this.typeSelect = document.getElementById("provider_type");
    this.sandboxModeSelect = document.getElementById("provider_sandbox_mode");
    this.sandboxTokensInput = document.getElementById("provider_sandbox_tokens");
    this.sandboxCustomGroup = document.getElementById("provider_sandbox_custom_group");
    this.isActiveCheckbox = document.getElementById("provider_is_active");

    this.slashHint = document.getElementById("vod-url-slash-hint");
    this.btnFixSlash = document.getElementById("btn-fix-slash");

    this.init();
  }

  async init() {
    await this.fetchProviders();
    this.setupListeners();
    this.updateSlashIndicator();
    this.syncLiveTvVisibility();
  }

  syncLiveTvVisibility() {
    if (!this.liveTvFields || !this.useLiveTvCheckbox) return;
    this.liveTvFields.hidden = !this.useLiveTvCheckbox.checked;
  }

  setupListeners() {
    if (this.form) {
      this.form.addEventListener("submit", (e) => this.handleSaveForm(e));
    }

    if (this.useLiveTvCheckbox) {
      this.useLiveTvCheckbox.addEventListener("change", () =>
        this.syncLiveTvVisibility(),
      );
    }

    if (this.sandboxModeSelect) {
      this.sandboxModeSelect.addEventListener("change", () => {
        this.sandboxCustomGroup.hidden =
          this.sandboxModeSelect.value !== "custom";
      });
    }

    if (this.vodUrlInput) {
      this.vodUrlInput.addEventListener("input", () => this.updateSlashIndicator());
      this.vodUrlInput.addEventListener("blur", () => {
        const val = this.vodUrlInput.value.trim();
        if (val && shouldAutoAppendSlash(val)) {
          this.vodUrlInput.value = `${val}/`;
          this.updateSlashIndicator();
        }
      });
    }

    if (this.btnFixSlash) {
      this.btnFixSlash.addEventListener("click", () => {
        this.vodUrlInput.value = ensureTrailingSlash(this.vodUrlInput.value);
        this.updateSlashIndicator();
      });
    }

    if (this.btnCancelEdit) {
      this.btnCancelEdit.addEventListener("click", () => this.resetFormMode());
    }

    if (this.btnSeedDefaults) {
      this.btnSeedDefaults.addEventListener("click", () =>
        this.handleSeedLiveTvDefaults(),
      );
    }
  }

  updateSlashIndicator() {
    if (!this.slashHint || !this.vodUrlInput || !this.btnFixSlash) return;
    const raw = this.vodUrlInput.value.trim();

    if (!raw) {
      this.slashHint.className = "form-help";
      this.slashHint.innerHTML =
        "Opcional se for apenas TV ao Vivo. URLs base recebem <code>/</code> no final automaticamente.";
      this.btnFixSlash.hidden = true;
      return;
    }

    if (shouldAutoAppendSlash(raw)) {
      this.slashHint.className = "form-help slash-warning";
      this.slashHint.innerHTML =
        '<i class="fa-solid fa-triangle-exclamation"></i> Sem <code>/</code> final detectada — será adicionada automaticamente ao salvar.';
      this.btnFixSlash.hidden = false;
    } else {
      this.slashHint.className = "form-help slash-ok";
      this.slashHint.innerHTML =
        '<i class="fa-solid fa-circle-check"></i> Formato da URL VOD validado.';
      this.btnFixSlash.hidden = true;
    }
  }

  async fetchProviders() {
    this.grid.innerHTML =
      '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-secondary);"><i class="fa-solid fa-spinner fa-spin fa-2x"></i></div>';

    try {
      const response = await fetch("/api/v1/admin/providers");
      const result = await response.json();
      if (result.success) {
        this.providers = result.data || [];
        this.renderProviders();
      } else {
        showAdminToast("Erro ao carregar provedores.", "error");
        this.grid.innerHTML =
          '<p style="color: var(--danger); text-align: center; grid-column: 1/-1;">Falha ao carregar provedores.</p>';
      }
    } catch (error) {
      console.error("Erro ao carregar provedores:", error);
      showAdminToast("Erro de conexão com o servidor.", "error");
      this.grid.innerHTML =
        '<p style="color: var(--danger); text-align: center; grid-column: 1/-1;">Erro de conexão ao carregar dados.</p>';
    }
  }

  renderProviders() {
    if (this.providers.length === 0) {
      this.grid.innerHTML =
        '<p style="color: var(--text-secondary); grid-column: 1/-1; text-align: center; padding: 20px; background: rgba(255,255,255,0.02); border-radius: 12px;">Nenhum provedor configurado no momento.</p>';
      return;
    }

    this.grid.innerHTML = this.providers
      .map((prov, index) => {
        const vodUrl = prov.vodUrl || prov.url || "";
        const liveUrl = prov.liveChannelsUrl || "";
        const hasLiveTv = prov.useForLiveTv !== false && Boolean(liveUrl);
        const isActive = prov.isActive !== false;

        let badgeColor = "success";
        if (prov.type === "Embed") badgeColor = "warning";
        if (prov.type === "Torrent") badgeColor = "info";

        let icon = "fa-server";
        if (prov.type === "Embed") icon = "fa-play";
        if (prov.type === "Torrent") icon = "fa-magnet";
        if (!vodUrl && hasLiveTv) icon = "fa-tv";

        return `
        <div class="card provider-card ${isActive ? "" : "provider-inactive"}">
          <div class="provider-actions">
            <button class="btn-action btn-edit" data-index="${index}" title="Editar Provedor">
              <i class="fa-solid fa-pen"></i>
            </button>
            <button class="btn-action danger btn-delete" data-index="${index}" title="Remover Provedor">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
          <div class="provider-icon">
            ${prov.icon ? `<img src="${escapeHtml(prov.icon)}" alt="${escapeHtml(prov.name)}" />` : `<i class="fa-solid ${icon}"></i>`}
          </div>
          <div class="provider-title-row">
            <h3>${escapeHtml(prov.name)}</h3>
            ${!isActive ? '<span class="badge warning">Inativo</span>' : ""}
          </div>
          <div class="provider-urls">
            ${
              vodUrl
                ? `<p title="${escapeHtml(vodUrl)}"><strong>VOD:</strong> ${escapeHtml(vodUrl)}</p>`
                : ""
            }
            ${
              hasLiveTv
                ? `<p title="${escapeHtml(liveUrl)}"><strong>TV:</strong> ${escapeHtml(liveUrl)}</p>`
                : ""
            }
          </div>
          <div class="provider-footer">
            <div class="provider-badges">
              ${vodUrl ? `<span class="badge ${badgeColor}">${escapeHtml(prov.type || "API")}</span>` : ""}
              ${hasLiveTv ? '<span class="badge success">TV ao Vivo</span>' : ""}
            </div>
            <span class="badge info">${escapeHtml(this.getSandboxLabel(prov))}</span>
          </div>
        </div>
      `;
      })
      .join("");

    document.querySelectorAll(".btn-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const index = Number(e.currentTarget.getAttribute("data-index"));
        this.startEditProvider(index);
      });
    });

    document.querySelectorAll(".btn-delete").forEach((btn) => {
      btn.addEventListener("click", (e) => this.handleDeleteProvider(e));
    });
  }

  getSandboxLabel(provider) {
    if (provider.sandboxMode === "ads") return "Bloqueia propaganda";
    if (provider.sandboxMode === "custom") return "Sandbox personalizado";
    return "Sem bloqueio";
  }

  startEditProvider(index) {
    const provider = this.providers[index];
    if (!provider) return;

    this.editingIndex = index;
    this.nameInput.value = provider.name || "";
    this.vodUrlInput.value = provider.vodUrl || provider.url || "";
    this.useLiveTvCheckbox.checked =
      provider.useForLiveTv !== undefined
        ? Boolean(provider.useForLiveTv)
        : Boolean(provider.liveChannelsUrl);
    this.liveChannelsInput.value = provider.liveChannelsUrl || "";
    this.liveCategoriesInput.value = provider.liveCategoriesUrl || "";
    this.iconInput.value = provider.icon || "";
    this.typeSelect.value = provider.type || "API";
    this.sandboxModeSelect.value = provider.sandboxMode || "none";
    this.sandboxTokensInput.value = Array.isArray(provider.sandboxTokens)
      ? provider.sandboxTokens.join(", ")
      : "";
    this.sandboxCustomGroup.hidden = this.sandboxModeSelect.value !== "custom";
    this.isActiveCheckbox.checked = provider.isActive !== false;

    this.syncLiveTvVisibility();
    this.formTitle.innerHTML = '<i class="fa-solid fa-pen"></i> Editar Provedor';
    this.btnSubmit.innerHTML = '<i class="fa-solid fa-check"></i> Salvar Alterações';
    this.btnCancelEdit.hidden = false;
    this.updateSlashIndicator();

    this.form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  resetFormMode() {
    this.editingIndex = null;
    this.form.reset();
    this.useLiveTvCheckbox.checked = false;
    this.syncLiveTvVisibility();
    this.isActiveCheckbox.checked = true;
    this.sandboxCustomGroup.hidden = true;
    this.formTitle.innerHTML = '<i class="fa-solid fa-plus"></i> Novo Provedor';
    this.btnSubmit.innerHTML = '<i class="fa-solid fa-save"></i> Adicionar Provedor';
    this.btnCancelEdit.hidden = true;
    this.updateSlashIndicator();
  }

  async handleSaveForm(e) {
    e.preventDefault();

    const name = this.nameInput.value.trim();
    const vodUrl = ensureTrailingSlash(this.vodUrlInput.value);
    const useForLiveTv = this.useLiveTvCheckbox.checked;
    const liveChannelsUrl = this.liveChannelsInput.value.trim();
    const liveCategoriesUrl = this.liveCategoriesInput.value.trim();

    if (!name) {
      showAdminToast("Informe o nome do provedor.", "warning");
      return;
    }

    if (useForLiveTv && !liveChannelsUrl) {
      showAdminToast(
        "Informe a URL de Canais (TV ao Vivo) ou desmarque a opção de TV ao Vivo.",
        "warning",
      );
      return;
    }

    if (!vodUrl && !useForLiveTv) {
      showAdminToast(
        "Preencha a URL de Filmes/Séries ou ative a opção de TV ao Vivo.",
        "warning",
      );
      return;
    }

    const sandboxMode = this.sandboxModeSelect.value;
    const sandboxTokens = this.sandboxTokensInput.value
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);

    if (sandboxMode === "custom" && sandboxTokens.length === 0) {
      showAdminToast("Informe ao menos um atributo personalizado.", "warning");
      return;
    }

    const originalText = this.btnSubmit.innerHTML;
    this.btnSubmit.innerHTML =
      '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...';
    this.btnSubmit.disabled = true;

    const isEditing = this.editingIndex !== null;
    const existing = isEditing ? this.providers[this.editingIndex] : null;

    const payloadProvider = {
      id: existing?.id || `prov_${Date.now()}`,
      name,
      vodUrl,
      useForLiveTv,
      liveChannelsUrl: useForLiveTv ? liveChannelsUrl : existing?.liveChannelsUrl || "",
      liveCategoriesUrl: useForLiveTv
        ? liveCategoriesUrl
        : existing?.liveCategoriesUrl || "",
      icon: this.iconInput.value.trim(),
      type: this.typeSelect.value,
      sandboxMode,
      sandboxTokens,
      isActive: this.isActiveCheckbox.checked,
    };

    const previousSnapshot = [...this.providers];
    if (isEditing) {
      this.providers[this.editingIndex] = payloadProvider;
    } else {
      this.providers.push(payloadProvider);
    }

    const success = await this.saveProvidersToDB();

    if (success) {
      showAdminToast(
        isEditing
          ? "Provedor atualizado com sucesso!"
          : "Provedor adicionado com sucesso!",
        "success",
      );
      this.resetFormMode();
    } else {
      this.providers = previousSnapshot;
      this.renderProviders();
    }

    this.btnSubmit.disabled = false;
    if (!success) {
      this.btnSubmit.innerHTML = originalText;
    }
  }

  async handleSeedLiveTvDefaults() {
    const previousSnapshot = [...this.providers];
    let addedCount = 0;

    DEFAULT_LIVETV_PRESETS.forEach((preset, idx) => {
      const existingIndex = this.providers.findIndex(
        (p) =>
          p.name.trim().toLowerCase() === preset.name.toLowerCase() ||
          (p.liveChannelsUrl && p.liveChannelsUrl === preset.liveChannelsUrl),
      );

      if (existingIndex === -1) {
        this.providers.push({
          id: `prov_${Date.now()}_${idx}`,
          icon: "",
          ...preset,
        });
        addedCount += 1;
      } else {
        const current = this.providers[existingIndex];
        if (!current.liveChannelsUrl || current.useForLiveTv === false) {
          this.providers[existingIndex] = {
            ...current,
            useForLiveTv: true,
            liveChannelsUrl: current.liveChannelsUrl || preset.liveChannelsUrl,
            liveCategoriesUrl:
              current.liveCategoriesUrl || preset.liveCategoriesUrl,
          };
          addedCount += 1;
        }
      }
    });

    if (addedCount === 0) {
      showAdminToast("Os provedores padrão de TV ao Vivo já estão configurados.", "warning");
      return;
    }

    this.btnSeedDefaults.disabled = true;
    const success = await this.saveProvidersToDB();
    this.btnSeedDefaults.disabled = false;

    if (success) {
      showAdminToast(
        `${addedCount} provedor(es) padrão de TV ao Vivo adicionado(s)/atualizado(s)!`,
        "success",
      );
    } else {
      this.providers = previousSnapshot;
      this.renderProviders();
    }
  }

  async handleDeleteProvider(e) {
    if (
      !confirm("Tem certeza que deseja remover este provedor definitivamente?")
    )
      return;

    const button = e.currentTarget;
    const index = Number(button.getAttribute("data-index"));

    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    button.disabled = true;

    const removedProvider = this.providers.splice(index, 1)[0];
    const success = await this.saveProvidersToDB();

    if (success) {
      if (this.editingIndex === index) this.resetFormMode();
      showAdminToast("Provedor removido com sucesso!", "success");
    } else {
      this.providers.splice(index, 0, removedProvider);
      this.renderProviders();
    }
  }

  async saveProvidersToDB() {
    try {
      const response = await fetch("/api/v1/admin/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: this.providers }),
      });

      const result = await response.json();
      if (result.success) {
        if (Array.isArray(result.data)) {
          this.providers = result.data;
        }
        this.renderProviders();
        return true;
      } else {
        showAdminToast("Erro ao salvar: " + result.error, "error");
        return false;
      }
    } catch (error) {
      console.error("Erro na requisição de salvar:", error);
      showAdminToast("Erro de comunicação com o servidor.", "error");
      return false;
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new AdminProviders();
});
