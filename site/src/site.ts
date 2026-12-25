const theme = document.querySelector<HTMLButtonElement>("#theme");
const system = matchMedia("(prefers-color-scheme: dark)");
const root = document.documentElement;
if (theme) {
  theme.hidden = false;
  const dark = () => (root.dataset.theme ?? (system.matches ? "dark" : "light")) === "dark";
  const update = () => {
    theme.ariaLabel = dark() ? "Switch to light theme" : "Switch to dark theme";
    theme.title = theme.ariaLabel;
  };
  theme.addEventListener("click", () => {
    const next = dark() ? "light" : "dark";
    root.dataset.theme = next;
    update();
    try {
      localStorage.setItem("keywright-theme", next);
    } catch {
      // Switching themes still works on this page.
    }
  });
  system.addEventListener("change", update);
  update();
}

const toggle = document.querySelector<HTMLButtonElement>("#nav-toggle");
if (toggle) {
  toggle.hidden = false;
  const close = () => {
    toggle.ariaExpanded = "false";
  };
  toggle.addEventListener("click", () => {
    toggle.ariaExpanded = String(toggle.ariaExpanded !== "true");
    if (toggle.ariaExpanded === "true") document.querySelector<HTMLElement>("#nav a")?.focus();
  });
  document.addEventListener("focusin", (event) => {
    if (event.target instanceof Element && !event.target.closest("#nav, #nav-toggle")) close();
  });
  document.addEventListener("click", (event) => {
    if (event.target instanceof Node && !toggle.contains(event.target)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.ariaExpanded === "true") {
      close();
      toggle.focus();
    }
  });
}

const viewer = document.querySelector<HTMLDialogElement>("#viewer");
const full = viewer?.querySelector("img");
if (viewer && full) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a.capture")) {
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      full.src = link.href;
      full.alt = link.querySelector("img")?.alt ?? "";
      viewer.showModal();
    });
  }
  viewer.addEventListener("click", () => viewer.close());
}
