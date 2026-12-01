export function renderCategoryMenu(
  categories,
  headerContainer,
  listContainer,
  onCategoryClick,
) {
  headerContainer.innerHTML = `
    <div class="category-title" style="width:100%; text-align:center; font-size:1.1rem;">
      <i class="fa-solid fa-list"></i> Categorias
    </div>
  `;

  listContainer.innerHTML = "";

  const sidebar = listContainer.closest(".livetv-sidebar");
  if (sidebar) sidebar.classList.remove("collapsed");

  if (!categories || categories.length === 0) {
    listContainer.innerHTML = `
      <div style="padding: 24px; text-align: center; color: #9ca3af; font-size: 0.9rem; line-height: 1.5;">
        <i class="fa-solid fa-tv" style="font-size: 1.8rem; margin-bottom: 10px; display: block; color: #6b7280;"></i>
        Nenhum canal ao vivo disponível. Configure um provedor de TV ao Vivo ou lista IPTV no painel admin.
      </div>
    `;
    return;
  }

  categories.forEach((cat) => {
    const catName = cat.name || cat.nome || cat.categoria || String(cat);
    const count = Number(cat.count || 0);
    const item = document.createElement("div");
    item.className = "channel-item";

    const logoBox = document.createElement("div");
    logoBox.className = "channel-logo-box";
    logoBox.style.background = "var(--accent)";
    logoBox.innerHTML = '<i class="fa-solid fa-folder-open" style="color:white;"></i>';

    const infoBox = document.createElement("div");
    infoBox.style.cssText = "flex:1; min-width:0;";

    const nameEl = document.createElement("div");
    nameEl.className = "channel-name";
    nameEl.style.fontSize = "1rem";
    nameEl.textContent = catName;

    infoBox.appendChild(nameEl);

    if (count > 0) {
      const descEl = document.createElement("div");
      descEl.className = "channel-desc";
      descEl.textContent = `${count} ${count === 1 ? "canal" : "canais"}`;
      infoBox.appendChild(descEl);
    }

    item.append(logoBox, infoBox);
    item.addEventListener("click", () => onCategoryClick(cat));
    listContainer.appendChild(item);
  });
}

export function renderChannelList(
  channels,
  headerContainer,
  listContainer,
  callbacks,
) {
  headerContainer.innerHTML = `
    <button id="mini-btn-prev" class="cat-nav-btn" title="Voltar para Categorias">
      <i class="fa-solid fa-chevron-left"></i> Categorias
    </button>
    <button id="mini-btn-menu" class="cat-nav-btn" title="Ocultar/Mostrar Lista">
      <i class="fa-solid fa-bars"></i> Menu
    </button>
    <button id="mini-btn-next" class="cat-nav-btn" title="Selecionar Canal">
      Selecionar <i class="fa-solid fa-check"></i>
    </button>
  `;

  document
    .getElementById("mini-btn-prev")
    .addEventListener("click", callbacks.onMenuClick);

  document.getElementById("mini-btn-menu").addEventListener("click", () => {
    const sidebar = listContainer.closest(".livetv-sidebar");
    if (sidebar) sidebar.classList.toggle("collapsed");
  });

  document.getElementById("mini-btn-next").addEventListener("click", () => {
    const activeItem =
      listContainer.querySelector(".channel-item.active") ||
      listContainer.querySelector(".channel-item");
    if (activeItem) activeItem.click();
  });

  listContainer.innerHTML = "";

  const sidebar = listContainer.closest(".livetv-sidebar");
  if (sidebar) sidebar.classList.remove("collapsed");

  if (!channels || channels.length === 0) {
    listContainer.innerHTML =
      '<div style="padding: 20px; text-align: center; color: #9ca3af;">Nenhum canal encontrado nesta categoria.</div>';
    return;
  }

  channels.forEach((ch, index) => {
    const name = ch.nome || ch.name || ch.titulo || "Canal";
    const logo = ch.logo_url || ch.img || ch.logo || ch.poster || "";
    const channelId = ch.id || name.replace(/\s+/g, "-");

    const item = document.createElement("div");
    item.className = "channel-item";
    item.setAttribute("data-id", channelId);

    const logoBox = document.createElement("div");
    logoBox.className = "channel-logo-box";
    if (logo) {
      const img = document.createElement("img");
      img.src = logo;
      img.alt = name;
      img.loading = "lazy";
      logoBox.appendChild(img);
    } else {
      const fallback = document.createElement("span");
      fallback.style.cssText = "font-size:10px; font-weight:bold;";
      fallback.textContent = name.substring(0, 3).toUpperCase();
      logoBox.appendChild(fallback);
    }

    const infoBox = document.createElement("div");
    infoBox.style.cssText = "flex:1; min-width:0;";

    const nameEl = document.createElement("div");
    nameEl.className = "channel-name";
    nameEl.textContent = name;

    const descEl = document.createElement("div");
    descEl.className = "channel-desc";
    const totalSources = Array.isArray(ch.extractedPlayers)
      ? ch.extractedPlayers.length
      : 1;
    descEl.textContent = `${totalSources} ${totalSources === 1 ? "fonte" : "fontes"} • Ao vivo`;

    infoBox.append(nameEl, descEl);
    item.append(logoBox, infoBox);

    item.addEventListener("click", () =>
      callbacks.onChannelSelect(ch, index, item),
    );
    listContainer.appendChild(item);
  });
}
