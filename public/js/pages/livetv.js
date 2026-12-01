import {
  renderCategoryMenu,
  renderChannelList,
} from "../components/livetv-sidebar.js";
import { renderPlayerSwitcher } from "../components/livetv-switcher.js";
import { updateEPG } from "../components/livetv-epg.js";
import { StreamPlayer } from "../components/stream-player.js";

const normalizeKey = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

class LiveTV {
  constructor() {
    this.allChannels = [];
    this.categories = [];
    this.currentCategory = null;
    this.currentCategoryChannels = [];
    this.currentChannelIndex = 0;

    this.elements = {
      sidebarHeader: document.querySelector(".category-header"),
      searchInput: document.getElementById("livetvSearchInput"),
      channelList: document.getElementById("channelList"),
      playerContainer: document.getElementById("livePlayerContainer"),
      videoWrapper: document.querySelector(".video-wrapper"),
      epgChannelName: document.getElementById("epgChannelName"),
      epgList: document.getElementById("epgList"),

      mobileView: document.getElementById("mobilePlayerView"),
      closeMobileBtn: document.getElementById("closeMobilePlayer"),
      mobileVideoSlot: document.getElementById("mobileVideoContainerSlot"),
      mobileEpgSlot: document.getElementById("mobileEpgSlot"),
      desktopVideoContainer: document.getElementById("desktopVideoContainer"),
      desktopEpgContainer: document.getElementById("desktopEpgContainer"),
    };

    this.streamPlayer = new StreamPlayer(this.elements.playerContainer);
  }

  async init() {
    this.setupGlobalEventListeners();

    try {
      const [channelsRes, categoriesRes] = await Promise.all([
        fetch("/api/v1/livetv").then((res) => res.json()),
        fetch("/api/v1/livetv/categories").then((res) => res.json()),
      ]);

      if (channelsRes.success) {
        this.allChannels = Array.isArray(channelsRes.data) ? channelsRes.data : [];
      }

      if (categoriesRes.success && Array.isArray(categoriesRes.data)) {
        this.categories = categoriesRes.data.filter((cat) => {
          const catKey = cat.key || normalizeKey(cat.name || cat);
          return this.allChannels.some(
            (ch) =>
              (ch.categoryKey || normalizeKey(ch.categoria || ch.category)) ===
              catKey,
          );
        });
      }

      if (this.categories.length === 0 && this.allChannels.length > 0) {
        const map = new Map();
        this.allChannels.forEach((ch) => {
          const label = ch.categoria || ch.category || "Outros";
          const key = ch.categoryKey || normalizeKey(label);
          if (!map.has(key)) map.set(key, { name: label, key, count: 0 });
          map.get(key).count += 1;
        });
        this.categories = Array.from(map.values());
      }

      this.showCategories();
    } catch (error) {
      console.error("Erro ao inicializar TV:", error);
      this.elements.channelList.innerHTML =
        '<div style="text-align:center; padding:20px; color:#ff6b6b;">Erro de conexão ao carregar a TV.</div>';
    }
  }

  setupGlobalEventListeners() {
    if (this.elements.searchInput) {
      this.elements.searchInput.addEventListener("input", () => {
        this.applySearchFilter();
      });
    }

    if (this.elements.closeMobileBtn) {
      this.elements.closeMobileBtn.addEventListener("click", () =>
        this.closeMobilePlayer(),
      );
    }

    window.addEventListener("resize", () => {
      if (window.innerWidth > 768) {
        const sidebar = document.querySelector(".livetv-sidebar");
        if (sidebar) sidebar.classList.remove("collapsed");
      }
      if (
        this.elements.mobileView &&
        window.innerWidth >= 768 &&
        !this.elements.mobileView.classList.contains("hidden")
      ) {
        this.closeMobilePlayer();
      }
    });
  }

  applySearchFilter() {
    const query = normalizeKey(this.elements.searchInput?.value || "");

    if (!query) {
      if (this.currentCategory) {
        this.showChannels(this.currentCategory);
      } else {
        this.showCategories();
      }
      return;
    }

    // Quando há busca digitada, filtra diretamente nos canais da categoria atual (ou em todos se estiver no menu de categorias)
    const pool = this.currentCategory
      ? this.allChannels.filter((ch) => {
          const catKey =
            this.currentCategory.key ||
            normalizeKey(this.currentCategory.name || this.currentCategory);
          return (
            (ch.categoryKey || normalizeKey(ch.categoria || ch.category)) ===
            catKey
          );
        })
      : this.allChannels;

    const filtered = pool.filter((ch) =>
      normalizeKey(ch.name || ch.nome || "").includes(query),
    );

    this.currentCategoryChannels = filtered;
    this.currentChannelIndex = 0;

    renderChannelList(
      filtered,
      this.elements.sidebarHeader,
      this.elements.channelList,
      {
        onMenuClick: () => {
          if (this.elements.searchInput) this.elements.searchInput.value = "";
          this.showCategories();
        },
        onNavigate: (dir) => this.navigateChannels(dir),
        onChannelSelect: (ch, index, el) => this.selectChannel(ch, index, el),
      },
    );
  }

  showCategories() {
    this.currentCategory = null;
    renderCategoryMenu(
      this.categories,
      this.elements.sidebarHeader,
      this.elements.channelList,
      (category) => {
        if (this.elements.searchInput) this.elements.searchInput.value = "";
        this.showChannels(category);
      },
    );
  }

  showChannels(category) {
    this.currentCategory = category;
    const targetKey =
      typeof category === "object"
        ? category.key || normalizeKey(category.name)
        : normalizeKey(category);

    this.currentCategoryChannels = this.allChannels.filter((ch) => {
      const chKey =
        ch.categoryKey || normalizeKey(ch.categoria || ch.category || "Outros");
      return chKey === targetKey;
    });
    this.currentChannelIndex = 0;

    renderChannelList(
      this.currentCategoryChannels,
      this.elements.sidebarHeader,
      this.elements.channelList,
      {
        onMenuClick: () => {
          if (this.elements.searchInput) this.elements.searchInput.value = "";
          this.showCategories();
        },
        onNavigate: (dir) => this.navigateChannels(dir),
        onChannelSelect: (ch, index, el) => this.selectChannel(ch, index, el),
      },
    );
  }

  navigateChannels(direction) {
    if (this.currentCategoryChannels.length === 0) return;

    this.currentChannelIndex += direction;
    if (this.currentChannelIndex < 0)
      this.currentChannelIndex = this.currentCategoryChannels.length - 1;
    else if (this.currentChannelIndex >= this.currentCategoryChannels.length)
      this.currentChannelIndex = 0;

    const nextChannel = this.currentCategoryChannels[this.currentChannelIndex];
    const htmlItems =
      this.elements.channelList.querySelectorAll(".channel-item");
    const targetHtmlItem = htmlItems[this.currentChannelIndex];

    this.selectChannel(nextChannel, this.currentChannelIndex, targetHtmlItem);
    targetHtmlItem?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  playPlayerOption(player) {
    if (!player?.url) return;
    this.streamPlayer.play({
      url: player.url,
      type: player.type || "iframe",
      sandbox: player.sandbox || "",
      iframeId: "livePlayer",
    });
  }

  selectChannel(channel, index, htmlElement) {
    this.currentChannelIndex = index;
    const extractedPlayers = channel.extractedPlayers || [];

    document
      .querySelectorAll(".channel-item")
      .forEach((el) => el.classList.remove("active"));
    if (htmlElement) htmlElement.classList.add("active");

    if (extractedPlayers.length > 0) {
      this.playPlayerOption(extractedPlayers[0]);
    } else {
      this.streamPlayer.showNotice(
        "Canal sem fontes disponíveis",
        "Nenhuma fonte ativa foi encontrada para este canal.",
      );
    }

    updateEPG(channel, this.elements.epgChannelName, this.elements.epgList);
    renderPlayerSwitcher(
      extractedPlayers,
      this.elements.videoWrapper,
      (player) => this.playPlayerOption(player),
    );

    if (window.innerWidth <= 768) {
      const sidebar = document.querySelector(".livetv-sidebar");
      if (sidebar) sidebar.classList.add("collapsed");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  openMobilePlayer() {
    if (!this.elements.mobileView) return;
    this.elements.mobileVideoSlot.appendChild(
      this.elements.desktopVideoContainer,
    );
    const switcher = document.getElementById("livetv-player-switcher");
    if (switcher) this.elements.mobileVideoSlot.appendChild(switcher);

    this.elements.mobileEpgSlot.appendChild(this.elements.epgChannelName);
    this.elements.mobileEpgSlot.appendChild(this.elements.epgList);

    this.elements.mobileView.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    setTimeout(() => this.elements.mobileView.classList.add("active"), 10);
  }

  closeMobilePlayer() {
    if (!this.elements.mobileView) return;
    this.elements.mobileView.classList.remove("active");
    document.body.style.overflow = "";

    setTimeout(() => {
      this.elements.mobileView.classList.add("hidden");
      this.elements.videoWrapper.appendChild(
        this.elements.desktopVideoContainer,
      );
      const switcher = document.getElementById("livetv-player-switcher");
      if (switcher) this.elements.videoWrapper.appendChild(switcher);

      this.elements.desktopEpgContainer.appendChild(
        this.elements.epgChannelName,
      );
      this.elements.desktopEpgContainer.appendChild(this.elements.epgList);
    }, 300);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const liveTv = new LiveTV();
  liveTv.init();
});
