// Apply the saved choice before loading the stylesheet.
try {
  const saved = localStorage.getItem("keywright-theme");
  if (saved === "dark" || saved === "light") document.documentElement.dataset.theme = saved;
} catch {
  // The stylesheet follows the OS when storage is disabled.
}
