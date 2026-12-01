import { escapeHtml, showAdminToast } from "./toast.js";

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

class AdminActivity {
  constructor() {
    this.data = { summary: {}, users: [], history: [] };

    this.searchInput = document.getElementById("activity-search");
    this.userFilter = document.getElementById("activity-user-filter");
    this.btnRefresh = document.getElementById("btn-refresh-activity");
    this.historyBody = document.getElementById("activity-history-body");
    this.usersBody = document.getElementById("activity-users-body");

    this.init();
  }

  async init() {
    this.setupListeners();
    await this.fetchActivity();
  }

  setupListeners() {
    this.searchInput?.addEventListener("input", () => this.render());
    this.userFilter?.addEventListener("change", () => this.fetchActivity());
    this.btnRefresh?.addEventListener("click", () => this.fetchActivity());
  }

  async fetchActivity() {
    this.historyBody.innerHTML =
      '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-secondary);"><i class="fa-solid fa-spinner fa-spin fa-2x"></i></td></tr>';

    const params = new URLSearchParams();
    if (this.userFilter?.value) {
      params.set("userId", this.userFilter.value);
    }

    try {
      const response = await fetch(`/api/v1/admin/activity?${params.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Falha ao carregar atividade.");
      }

      this.data = result.data || { summary: {}, users: [], history: [] };
      this.populateUserSelect();
      this.render();
    } catch (error) {
      showAdminToast(error.message, "error");
      this.historyBody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;color:var(--danger);">Erro ao carregar atividade.</td></tr>';
    }
  }

  populateUserSelect() {
    if (!this.userFilter) return;
    const current = this.userFilter.value;
    this.userFilter.innerHTML = '<option value="">Todos os usuários</option>';
    (this.data.users || []).forEach((user) => {
      const opt = document.createElement("option");
      opt.value = user.id;
      opt.textContent = `${user.name || "Sem nome"} (${user.email})`;
      this.userFilter.appendChild(opt);
    });
    this.userFilter.value = current;
  }

  render() {
    const summary = this.data.summary || {};
    document.getElementById("act-stat-users").textContent = summary.totalUsers || 0;
    document.getElementById("act-stat-24h").textContent = summary.activeLast24h || 0;
    document.getElementById("act-stat-history").textContent =
      summary.totalHistoryRecords || 0;
    document.getElementById("act-stat-reviews").textContent = summary.totalReviews || 0;

    const term = (this.searchInput?.value || "").trim().toLowerCase();
    const selectedUserId = this.userFilter?.value || "";

    const filteredHistory = (this.data.history || []).filter((row) => {
      if (!term) return true;
      return (
        String(row.user_name || "").toLowerCase().includes(term) ||
        String(row.user_email || "").toLowerCase().includes(term) ||
        String(row.media_title || "").toLowerCase().includes(term)
      );
    });

    const filteredUsers = (this.data.users || []).filter((user) => {
      if (selectedUserId && user.id !== selectedUserId) return false;
      if (!term) return true;
      return (
        String(user.name || "").toLowerCase().includes(term) ||
        String(user.email || "").toLowerCase().includes(term)
      );
    });

    this.renderHistory(filteredHistory);
    this.renderUsersSummary(filteredUsers);
  }

  renderHistory(rows) {
    if (rows.length === 0) {
      this.historyBody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-secondary);">Nenhuma atividade registrada.</td></tr>';
      return;
    }

    this.historyBody.innerHTML = rows
      .map((row) => {
        const typeBadge =
          row.media_type === "movie"
            ? '<span class="badge warning">Filme</span>'
            : '<span class="badge info">Série</span>';
        const epLabel =
          row.media_type === "tv" && (row.season_number || row.episode_number)
            ? `T${row.season_number || 1} / E${row.episode_number || 1}`
            : "-";
        const poster = row.poster_path
          ? `https://image.tmdb.org/t/p/w92${row.poster_path}`
          : "/img/fallback.png";

        return `
          <tr>
            <td>
              <strong>${escapeHtml(row.user_name)}</strong>
              <div style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(row.user_email)}</div>
            </td>
            <td>
              <div class="media-mini-cell">
                <img src="${escapeHtml(poster)}" alt="" class="media-mini-poster" loading="lazy" />
                <div>
                  <strong>${escapeHtml(row.media_title)}</strong>
                  <div style="font-size:0.72rem;color:var(--text-secondary);font-family:monospace;">TMDB: ${escapeHtml(row.tmdb_id)}</div>
                </div>
              </div>
            </td>
            <td>${typeBadge}</td>
            <td>${escapeHtml(epLabel)}</td>
            <td style="font-family:monospace;">${escapeHtml(row.stopped_at || "00:00:00")}</td>
            <td style="color:var(--text-secondary);">${escapeHtml(formatDateTime(row.updated_at))}</td>
          </tr>
        `;
      })
      .join("");
  }

  renderUsersSummary(users) {
    if (users.length === 0) {
      this.usersBody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-secondary);">Nenhum usuário encontrado.</td></tr>';
      return;
    }

    this.usersBody.innerHTML = users
      .map((user) => {
        const initial = escapeHtml((user.name || "U").substring(0, 2).toUpperCase());
        return `
          <tr>
            <td>
              <div class="user-mini-cell">
                ${
                  user.avatar_url
                    ? `<img src="${escapeHtml(user.avatar_url)}" class="user-mini-avatar" alt="" />`
                    : `<span class="user-mini-avatar" style="background: var(--accent);">${initial}</span>`
                }
                <div>
                  <strong>${escapeHtml(user.name || "Usuário")}</strong>
                  <div style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(user.email)}</div>
                </div>
              </div>
            </td>
            <td>${Number(user.watched_count || 0)}</td>
            <td>${Number(user.lists_count || 0)}</td>
            <td>${Number(user.reviews_count || 0)}</td>
            <td style="color:var(--text-secondary);">${escapeHtml(formatDateTime(user.last_watch_at))}</td>
            <td style="color:var(--text-secondary);">${escapeHtml(formatDateTime(user.last_sign_in_at))}</td>
          </tr>
        `;
      })
      .join("");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new AdminActivity();
});
