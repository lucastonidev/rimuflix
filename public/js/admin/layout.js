document.addEventListener("DOMContentLoaded", () => {
  const btnMenu = document.getElementById("btn-mobile-menu");
  const btnCloseSidebar = document.getElementById("btn-close-sidebar");
  const sidebar = document.querySelector(".sidebar");
  const overlay = document.getElementById("sidebar-overlay");

  if (btnMenu && sidebar && overlay) {
    btnMenu.addEventListener("click", () => {
      sidebar.classList.add("open");
      overlay.classList.add("active");
    });

    overlay.addEventListener("click", () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("active");
    });

    if (btnCloseSidebar) {
      btnCloseSidebar.addEventListener("click", () => {
        sidebar.classList.remove("open");
        overlay.classList.remove("active");
      });
    }
  }

  // Destaca item ativo no menu lateral
  const currentPath = window.location.pathname.replace(/\/$/, "") || "/admin";
  document.querySelectorAll(".nav-menu .nav-item").forEach((link) => {
    const href = (link.getAttribute("href") || "").replace(/\/$/, "");
    const isExact = href === currentPath;
    const isMediaSubroute =
      href === "/admin/media" && currentPath.startsWith("/admin/media");

    if (isExact || isMediaSubroute) {
      link.classList.add("active");
    } else {
      link.classList.remove("active");
    }
  });

  // Atualiza nome/avatar no rodapé da sidebar
  try {
    const userRaw = localStorage.getItem("rimuflix:user");
    if (userRaw) {
      const user = JSON.parse(userRaw);
      const nameEl = document.getElementById("sidebar-user-name");
      const avatarEl = document.getElementById("sidebar-user-avatar");
      if (nameEl && user.name) nameEl.textContent = user.name;
      if (avatarEl && user.avatar_url) avatarEl.src = user.avatar_url;
    }
  } catch {
    // ignora cache local inválido
  }

  // Logout real da conta no painel admin
  const btnAdminLogout = document.getElementById("btn-admin-logout");
  if (btnAdminLogout) {
    btnAdminLogout.addEventListener("click", async () => {
      btnAdminLogout.disabled = true;
      try {
        await fetch("/api/v1/auth/logout", { method: "POST" });
      } catch (err) {
        console.error("Erro ao encerrar sessão:", err);
      } finally {
        localStorage.removeItem("rimuflix:user");
        localStorage.removeItem("rimuflix:userId");
        window.location.href = "/login";
      }
    });
  }
});
