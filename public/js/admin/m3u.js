import ApiService from "../api.js";
import { escapeHtml, showAdminToast } from "./toast.js";

const IMPORT_MODE_LABELS = {
  all: "Tudo",
  live: "TV ao Vivo",
  movie: "Filmes",
  series: "Séries",
};

const MEDIA_TYPE_LABELS = {
  movie: { label: "Filme", badge: "warning" },
  series: { label: "Série", badge: "info" },
  live: { label: "Ao Vivo", badge: "success" },
};

class AdminM3uManager {
  constructor() {
    this.api = new ApiService();
    this.playlists = [];
    this.items = [];
    this.page = 1;
    this.limit = 30;
    this.total = 0;

    this.formPlaylist = document.getElementById("form-add-playlist");
    this.playlistsBody = document.getElementById("playlists-table-body");
    this.mediaBody = document.getElementById("m3u-media-table-body");
    this.filterSearch = document.getElementById("m3u-filter-search");
    this.filterType = document.getElementById("m3u-filter-type");
    this.filterPlaylist = document.getElementById("m3u-filter-playlist");
    this.btnSearch = document.getElementById("btn-search-m3u-items");
    this.paginationInfo = document.getElementById("m3u-pagination-info");
    this.btnPrev = document.getElementById("btn-m3u-prev");
    this.btnNext = document.getElementById("btn-m3u-next");

    this.modal = document.getElementById("m3u-item-modal");
    this.modalTitle = document.getElementById("m3u-modal-title");
    this.formItem = document.getElementById("form-m3u-item");
    this.itemIdInput = document.getElementById("item_id");
    this.itemTypeSelect = document.getElementById("item_type");
    this.itemTmdbInput = document.getElementById("item_tmdb_id");
    this.itemTitleInput = document.getElementById("item_title");
    this.itemStreamInput = document.getElementById("item_stream_url");
    this.itemCategoryInput = document.getElementById("item_category");
    this.itemPosterInput = document.getElementById("item_poster_url");
    this.itemSeriesFields = document.getElementById("item_series_fields");
    this.itemSeasonInput = document.getElementById("item_season");
    this.itemEpisodeInput = document.getElementById("item_episode");
    this.itemActiveCheckbox = document.getElementById("item_active");

    this.init();
  }

  async init() {
    this.setupListeners();
    await Promise.all([this.fetchPlaylists(), this.fetchMediaItems()]);
  }

  setupListeners() {
    this.formPlaylist?.addEventListener("submit", (e) => this.handleAddPlaylist(e));
    this.btnSearch?.addEventListener("click", () => {
      this.page = 1;
      this.fetchMediaItems();
    });
    this.filterSearch?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        this.page = 1;
        this.fetchMediaItems();
      }
    });
    this.filterType?.addEventListener("change", () => {
      this.page = 1;
      this.fetchMediaItems();
    });
    this.filterPlaylist?.addEventListener("change", () => {
      this.page = 1;
      this.fetchMediaItems();
    });

    this.btnPrev?.addEventListener("click", () => {
      if (this.page > 1) {
        this.page -= 1;
        this.fetchMediaItems();
      }
    });
    this.btnNext?.addEventListener("click", () => {
      const totalPages = Math.ceil(this.total / this.limit) || 1;
      if (this.page < totalPages) {
        this.page += 1;
        this.fetchMediaItems();
      }
    });

    document.getElementById("btn-new-m3u-item")?.addEventListener("click", () => {
      this.openItemModal(null);
    });
    document.getElementById("close-m3u-modal")?.addEventListener("click", () => {
      this.modal.classList.remove("active");
    });
    this.modal?.addEventListener("click", (e) => {
      if (e.target === this.modal) this.modal.classList.remove("active");
    });

    this.itemTypeSelect?.addEventListener("change", () => {
      this.itemSeriesFields.hidden = this.itemTypeSelect.value !== "series";
    });

    document
      .getElementById("btn-item-lookup-tmdb")
      ?.addEventListener("click", () => this.lookupTmdb());

    this.formItem?.addEventListener("submit", (e) => this.handleSaveItem(e));
  }

  async fetchPlaylists() {
    try {
      const response = await fetch("/api/v1/admin/m3u");
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao carregar listas.");
      }

      if (result.migrationPending) {
        const banner = document.getElementById("m3u-migration-warning");
        if (banner) banner.hidden = false;
      }

      this.playlists = result.data || [];
      this.renderPlaylists();
      this.populatePlaylistFilter();
    } catch (error) {
      this.playlistsBody.innerHTML =
        `<tr><td colspan="6" style="text-align:center;color:var(--danger);">${escapeHtml(error.message || "Erro ao carregar listas.")}</td></tr>`;
    }
  }

  populatePlaylistFilter() {
    if (!this.filterPlaylist) return;
    const currentValue = this.filterPlaylist.value;
    this.filterPlaylist.innerHTML =
      '<option value="">Todas as origens</option><option value="manual">Adicionados manualmente</option>';

    this.playlists.forEach((pl) => {
      const opt = document.createElement("option");
      opt.value = pl.id;
      opt.textContent = pl.name;
      this.filterPlaylist.appendChild(opt);
    });
    this.filterPlaylist.value = currentValue;
  }

  renderPlaylists() {
    if (this.playlists.length === 0) {
      this.playlistsBody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);">Nenhuma lista M3U cadastrada.</td></tr>';
      return;
    }

    this.playlistsBody.innerHTML = this.playlists
      .map((pl) => {
        const modeLabel = IMPORT_MODE_LABELS[pl.import_mode] || "Tudo";
        const statusBadge =
          pl.import_status === "ready"
            ? '<span class="badge success">Pronta</span>'
            : pl.import_status === "failed"
              ? '<span class="badge warning">Falhou</span>'
              : '<span class="badge info">Importando</span>';
        const checked = pl.last_checked_at
          ? new Date(pl.last_checked_at).toLocaleString("pt-BR")
          : "-";

        return `
          <tr>
            <td>
              <strong>${escapeHtml(pl.name)}</strong>
              <div class="url-cell" title="${escapeHtml(pl.url)}">${escapeHtml(pl.url)}</div>
            </td>
            <td><span class="badge info">${escapeHtml(modeLabel)}</span></td>
            <td>${statusBadge}</td>
            <td>${Number(pl.imported_count || 0)}</td>
            <td style="color: var(--text-secondary);">${escapeHtml(checked)}</td>
            <td>
              <div class="actions-inline">
                <button type="button" class="btn btn-outline btn-sync-playlist" data-id="${escapeHtml(pl.id)}" style="padding: 6px 10px;" title="Sincronizar agora">
                  <i class="fa-solid fa-rotate" style="margin:0;"></i>
                </button>
                <button type="button" class="btn btn-outline btn-delete-playlist" data-id="${escapeHtml(pl.id)}" style="padding: 6px 10px;" title="Excluir lista">
                  <i class="fa-solid fa-trash" style="color:#ef4444;margin:0;"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    document.querySelectorAll(".btn-sync-playlist").forEach((btn) => {
      btn.addEventListener("click", (e) =>
        this.handleSyncPlaylist(e.currentTarget.dataset.id, e.currentTarget),
      );
    });
    document.querySelectorAll(".btn-delete-playlist").forEach((btn) => {
      btn.addEventListener("click", (e) =>
        this.handleDeletePlaylist(e.currentTarget.dataset.id),
      );
    });
  }

  async handleAddPlaylist(e) {
    e.preventDefault();
    const btn = document.getElementById("btn-submit-playlist");
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importando...';

    try {
      const response = await fetch("/api/v1/admin/m3u", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: document.getElementById("playlist_name").value.trim(),
          url: document.getElementById("playlist_url").value.trim(),
          importMode: document.getElementById("playlist_import_mode").value,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao importar lista.");
      }

      showAdminToast(
        `Lista importada (${result.data?.imported_count || 0} itens)!`,
        "success",
      );
      this.formPlaylist.reset();
      await Promise.all([this.fetchPlaylists(), this.fetchMediaItems()]);
    } catch (error) {
      showAdminToast(error.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  async handleSyncPlaylist(id, btn) {
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="margin:0;"></i>';

    try {
      const response = await fetch(`/api/v1/admin/m3u/${encodeURIComponent(id)}/sync`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao sincronizar.");
      }
      showAdminToast(
        `Sincronização concluída (${result.data?.imported_count || 0} itens).`,
        "success",
      );
      await Promise.all([this.fetchPlaylists(), this.fetchMediaItems()]);
    } catch (error) {
      showAdminToast(error.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  async handleDeletePlaylist(id) {
    if (!confirm("Remover esta lista e todos os itens importados dela?")) return;
    try {
      const response = await fetch(`/api/v1/admin/m3u/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao remover.");
      }
      showAdminToast("Lista removida com sucesso!", "success");
      await Promise.all([this.fetchPlaylists(), this.fetchMediaItems()]);
    } catch (error) {
      showAdminToast(error.message, "error");
    }
  }

  async fetchMediaItems() {
    this.mediaBody.innerHTML =
      '<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-secondary);"><i class="fa-solid fa-spinner fa-spin fa-2x"></i></td></tr>';

    const params = new URLSearchParams({
      page: String(this.page),
      limit: String(this.limit),
    });
    if (this.filterSearch?.value.trim()) {
      params.set("search", this.filterSearch.value.trim());
    }
    if (this.filterType?.value) {
      params.set("mediaType", this.filterType.value);
    }
    if (this.filterPlaylist?.value) {
      params.set("playlistId", this.filterPlaylist.value);
    }

    try {
      const response = await fetch(`/api/v1/admin/m3u/media?${params.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao carregar itens.");
      }

      if (result.migrationPending) {
        const banner = document.getElementById("m3u-migration-warning");
        if (banner) banner.hidden = false;
      }

      this.items = result.data || [];
      this.total = Number(result.total || 0);
      this.renderMediaItems();
    } catch (error) {
      this.mediaBody.innerHTML =
        `<tr><td colspan="8" style="text-align:center;color:var(--danger);">${escapeHtml(error.message || "Erro ao carregar mídias IPTV.")}</td></tr>`;
    }
  }

  renderMediaItems() {
    const totalPages = Math.max(1, Math.ceil(this.total / this.limit));
    this.paginationInfo.textContent = `Página ${this.page} de ${totalPages} (${this.total} itens)`;
    this.btnPrev.disabled = this.page <= 1;
    this.btnNext.disabled = this.page >= totalPages;

    if (this.items.length === 0) {
      this.mediaBody.innerHTML =
        '<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-secondary);">Nenhum item IPTV encontrado.</td></tr>';
      return;
    }

    this.mediaBody.innerHTML = this.items
      .map((item) => {
        const meta = MEDIA_TYPE_LABELS[item.media_type] || {
          label: item.media_type,
          badge: "info",
        };
        const seasonEp =
          item.media_type === "series" &&
          (item.season_number !== null || item.episode_number !== null)
            ? `T${item.season_number ?? "-"} / E${item.episode_number ?? "-"}`
            : "-";

        return `
          <tr>
            <td><strong>${escapeHtml(item.title)}</strong></td>
            <td><span class="badge ${meta.badge}">${escapeHtml(meta.label)}</span></td>
            <td style="color: var(--text-secondary);">${escapeHtml(item.category || "-")}</td>
            <td style="font-family: monospace;">${escapeHtml(item.tmdb_id || "-")}</td>
            <td>${escapeHtml(seasonEp)}</td>
            <td><div class="url-cell" title="${escapeHtml(item.stream_url)}">${escapeHtml(item.stream_url)}</div></td>
            <td>${item.is_active ? '<span class="badge success">Ativo</span>' : '<span class="badge warning">Inativo</span>'}</td>
            <td>
              <div class="actions-inline">
                <button type="button" class="btn btn-outline btn-edit-m3u-item" data-id="${escapeHtml(item.id)}" style="padding: 6px 10px;" title="Editar">
                  <i class="fa-solid fa-pen" style="margin:0;"></i>
                </button>
                <button type="button" class="btn btn-outline btn-delete-m3u-item" data-id="${escapeHtml(item.id)}" style="padding: 6px 10px;" title="Excluir">
                  <i class="fa-solid fa-trash" style="color:#ef4444;margin:0;"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    document.querySelectorAll(".btn-edit-m3u-item").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const item = this.items.find((i) => i.id === e.currentTarget.dataset.id);
        if (item) this.openItemModal(item);
      });
    });

    document.querySelectorAll(".btn-delete-m3u-item").forEach((btn) => {
      btn.addEventListener("click", (e) =>
        this.handleDeleteItem(e.currentTarget.dataset.id),
      );
    });
  }

  openItemModal(item) {
    this.formItem.reset();
    if (item) {
      this.modalTitle.textContent = "Editar Item IPTV";
      this.itemIdInput.value = item.id;
      this.itemTypeSelect.value = item.media_type;
      this.itemTmdbInput.value = item.tmdb_id || "";
      this.itemTitleInput.value = item.title || "";
      this.itemStreamInput.value = item.stream_url || "";
      this.itemCategoryInput.value = item.category || "";
      this.itemPosterInput.value = item.poster_url || "";
      this.itemSeasonInput.value = item.season_number ?? "";
      this.itemEpisodeInput.value = item.episode_number ?? "";
      this.itemActiveCheckbox.checked = item.is_active !== false;
    } else {
      this.modalTitle.textContent = "Adicionar Item IPTV";
      this.itemIdInput.value = "";
      this.itemTypeSelect.value = "movie";
      this.itemActiveCheckbox.checked = true;
    }

    this.itemSeriesFields.hidden = this.itemTypeSelect.value !== "series";
    this.modal.classList.add("active");
  }

  async lookupTmdb() {
    const tmdbId = this.itemTmdbInput.value.trim();
    const mediaType = this.itemTypeSelect.value;
    if (!tmdbId || mediaType === "live") {
      showAdminToast("Informe um TMDB ID válido para filme ou série.", "warning");
      return;
    }

    try {
      const tmdbType = mediaType === "series" ? "tv" : "movie";
      const response = await this.api.GetById(tmdbType, tmdbId);
      const data = response?.data;
      if (!data) throw new Error("Não encontrado.");

      if (!this.itemTitleInput.value.trim()) {
        this.itemTitleInput.value = data.title || data.name || "";
      }
      if (data.poster_path) {
        this.itemPosterInput.value = `https://image.tmdb.org/t/p/w500${data.poster_path}`;
      }
      showAdminToast("Dados preenchidos pelo TMDB!", "success");
    } catch {
      showAdminToast("Mídia não encontrada no TMDB.", "error");
    }
  }

  async handleSaveItem(e) {
    e.preventDefault();
    const id = this.itemIdInput.value;
    const btn = document.getElementById("btn-save-m3u-item");
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...';

    const payload = {
      title: this.itemTitleInput.value.trim(),
      media_type: this.itemTypeSelect.value,
      stream_url: this.itemStreamInput.value.trim(),
      tmdb_id: this.itemTmdbInput.value.trim(),
      category: this.itemCategoryInput.value.trim(),
      poster_url: this.itemPosterInput.value.trim(),
      season_number: this.itemSeasonInput.value,
      episode_number: this.itemEpisodeInput.value,
      is_active: this.itemActiveCheckbox.checked,
    };

    try {
      const endpoint = id
        ? `/api/v1/admin/m3u/media/${encodeURIComponent(id)}`
        : "/api/v1/admin/m3u/media";
      const response = await fetch(endpoint, {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao salvar item.");
      }

      showAdminToast(
        id ? "Item IPTV atualizado com sucesso!" : "Item IPTV adicionado com sucesso!",
        "success",
      );
      this.modal.classList.remove("active");
      await this.fetchMediaItems();
    } catch (error) {
      showAdminToast(error.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  async handleDeleteItem(id) {
    if (!confirm("Remover este item IPTV definitivamente?")) return;
    try {
      const response = await fetch(`/api/v1/admin/m3u/media/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Erro ao remover item.");
      }
      showAdminToast("Item IPTV removido!", "success");
      await this.fetchMediaItems();
    } catch (error) {
      showAdminToast(error.message, "error");
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new AdminM3uManager();
});
