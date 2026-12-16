  // REI_CONTINUOUS_GEOMETRY: preserve the original contain-fit inside native main.
  let reiObservedMain = null;
  let reiResizeObserver = null;
  const syncReiArtGeometry = () => {
    if (THEME.id !== "rei-crimson-ice") return;
    const root = document.documentElement;
    const main = [...document.querySelectorAll('[data-ds-part="main"], [data-ds-part="home"]')]
      .find(node => !node.closest('[data-app-shell-active-page="false"]') &&
        node.getBoundingClientRect().width > 0);
    if (!root || !main) return;
    if (reiObservedMain !== main) {
      reiResizeObserver?.disconnect();
      reiObservedMain = main;
      if (typeof ResizeObserver === "function") {
        reiResizeObserver = new ResizeObserver(syncReiArtGeometry);
        reiResizeObserver.observe(main);
      }
    }
    const rect = main.getBoundingClientRect();
    const style = getComputedStyle(main);
    const border = name => parseFloat(style[name]) || 0;
    const left = border("borderLeftWidth"), right = border("borderRightWidth");
    const top = border("borderTopWidth"), bottom = border("borderBottomWidth");
    const availableWidth = rect.width - left - right;
    const availableHeight = rect.height - top - bottom;
    const ratio = ART_METADATA?.ratio || 16 / 9;
    const width = Math.min(availableWidth, availableHeight * ratio);
    const height = width / ratio;
    const values = {
      left: rect.x + left + (availableWidth - width) / 2,
      top: rect.y + top + (availableHeight - height) / 2,
      width, height
    };
    for (const [name, value] of Object.entries(values)) {
      setStyleProperty(root, `--ds-rei-art-${name}`, `${value.toFixed(3)}px`);
    }
  };
  const reiResizeHandler = () => syncReiArtGeometry();
  if (THEME.id === "rei-crimson-ice") {
    window.addEventListener("resize", reiResizeHandler);
  }
