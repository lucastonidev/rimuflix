export function renderPlayerSwitcher(players, videoWrapper, onSelectPlayer) {
  let switcherContainer = document.getElementById("livetv-player-switcher");

  if (!players || players.length === 0) {
    if (switcherContainer) switcherContainer.remove();
    return;
  }

  if (!switcherContainer) {
    switcherContainer = document.createElement("div");
    switcherContainer.id = "livetv-player-switcher";
    switcherContainer.className = "player-switcher";
    videoWrapper.appendChild(switcherContainer);
  }

  const header = document.createElement("div");
  header.className = "player-switcher__header";
  header.innerHTML = '<h3><i class="fa-solid fa-rotate"></i> Trocar Player</h3>';

  const list = document.createElement("div");
  list.className = "player-switcher__list";

  players.forEach((player, index) => {
    const btn = document.createElement("button");
    btn.className = `player-option ${index === 0 ? "active" : ""}`;
    btn.type = "button";

    const icon = document.createElement("i");
    icon.className =
      player.type === "m3u" ? "fa-solid fa-tower-broadcast" : "fa-solid fa-server";

    btn.append(icon, document.createTextNode(` ${player.title || `Servidor ${index + 1}`}`));

    btn.addEventListener("click", () => {
      list.querySelectorAll(".player-option").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onSelectPlayer(player);
    });

    list.appendChild(btn);
  });

  switcherContainer.innerHTML = "";
  switcherContainer.append(header, list);
}
