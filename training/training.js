(() => {
  const key = "lanqiao-theme";
  const button = document.querySelector("#theme-toggle");
  const apply = (theme) => {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    const label = next === "dark" ? "浅色" : "深色";
    button.textContent = label;
    button.setAttribute("aria-label", `切换到${label}主题`);
  };
  apply(document.documentElement.dataset.theme);
  button.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    apply(theme);
    try { window.localStorage.setItem(key, theme); } catch {}
  });
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();
