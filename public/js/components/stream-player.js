let hlsLoadPromise = null;

const HLS_CDN_URL = "https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js";

const ensureHlsLoaded = () => {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsLoadPromise) {
    hlsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = HLS_CDN_URL;
      script.async = true;
      script.onload = () => resolve(window.Hls);
      script.onerror = () =>
        reject(new Error("Não foi possível carregar o motor HLS."));
      document.head.appendChild(script);
    });
  }
  return hlsLoadPromise;
};

export const isDirectStreamUrl = (url, type = "") => {
  const normalizedType = String(type || "").toLowerCase();
  if (normalizedType === "m3u" || normalizedType === "hls" || normalizedType === "video") {
    return true;
  }
  const lower = String(url || "").toLowerCase();
  return (
    /\.(m3u8|mp4|mkv|webm|ts)(\?.*)?$/i.test(lower) ||
    lower.includes("/live/") ||
    lower.includes("/movie/") ||
    lower.includes("/series/")
  );
};

const isDirectVideoFile = (url) => /\.(mp4|mkv|webm)(\?.*)?$/i.test(String(url || ""));

export class StreamPlayer {
  constructor(container) {
    this.container = container;
    this.hlsInstance = null;
  }

  destroy() {
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
  }

  showNotice(title, message) {
    this.destroy();
    if (!this.container) return;

    this.container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "stream-player-notice";
    box.style.cssText =
      "display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;min-height:280px;padding:24px;text-align:center;background:#070709;color:#e5e7eb;gap:10px;";

    const icon = document.createElement("i");
    icon.className = "fa-solid fa-triangle-exclamation fa-2x";
    icon.style.color = "#f59e0b";

    const heading = document.createElement("h3");
    heading.style.cssText = "margin:0;color:#fff;font-size:1.1rem;";
    heading.textContent = title;

    const desc = document.createElement("p");
    desc.style.cssText =
      "margin:0;color:#9ca3af;font-size:0.9rem;max-width:460px;line-height:1.5;";
    desc.textContent = message;

    box.append(icon, heading, desc);
    this.container.appendChild(box);
  }

  async play({ url, type = "", sandbox = "", iframeId = "streamFrame" }) {
    if (!this.container || !url) return;

    this.destroy();

    if (
      window.location.protocol === "https:" &&
      String(url).toLowerCase().startsWith("http://")
    ) {
      this.showNotice(
        "Stream HTTP bloqueado pelo navegador",
        "Este stream IPTV usa HTTP sem criptografia e navegadores bloqueiam HTTP em sites HTTPS (Mixed Content). Use uma URL HTTPS ou reproduza pelo app desktop.",
      );
      return;
    }

    if (isDirectStreamUrl(url, type)) {
      await this.playVideoStream(url);
      return;
    }

    this.playIframe(url, sandbox, iframeId);
  }

  playIframe(url, sandbox = "", iframeId = "streamFrame") {
    this.container.innerHTML = "";
    const iframe = document.createElement("iframe");
    iframe.id = iframeId;
    iframe.allowFullscreen = true;
    iframe.setAttribute("allow", "autoplay; encrypted-media");
    iframe.setAttribute("referrerpolicy", "origin");
    if (sandbox) {
      iframe.setAttribute("sandbox", sandbox);
    }
    iframe.src = url;
    this.container.appendChild(iframe);
  }

  async playVideoStream(url) {
    this.container.innerHTML = "";
    const video = document.createElement("video");
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.style.cssText = "width:100%;height:100%;background:#000;display:block;";
    this.container.appendChild(video);

    if (isDirectVideoFile(url)) {
      video.src = url;
      video.addEventListener("error", () => {
        this.showNotice(
          "Falha ao reproduzir vídeo IPTV",
          "O servidor de mídia recusou a conexão, bloqueou CORS ou o formato não é suportado pelo navegador.",
        );
      });
      video.play().catch(() => {});
      return;
    }

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
      video.addEventListener("error", () => {
        this.showNotice(
          "Falha ao carregar transmissão IPTV",
          "Não foi possível iniciar este stream. Tente outro servidor.",
        );
      });
      video.play().catch(() => {});
      return;
    }

    try {
      const Hls = await ensureHlsLoaded();
      if (Hls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
        });
        this.hlsInstance = hls;
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data?.fatal) {
            this.showNotice(
              "Stream IPTV indisponível no navegador",
              "O servidor IPTV não respondeu, exigiu cabeçalhos customizados ou bloqueou CORS. Tente outro servidor.",
            );
          }
        });
        return;
      }
    } catch (error) {
      console.error("[StreamPlayer] Erro ao iniciar HLS:", error);
    }

    video.src = url;
    video.play().catch(() => {});
  }
}
