/** Whether the view is dark, which the SDK says on the page's root as the shell's theme changes. */
const root = document.documentElement;
const isDark = () => root.style.colorScheme === "dark";

export const theme = $state({ dark: isDark() });
new MutationObserver(() => (theme.dark = isDark())).observe(root, { attributes: true, attributeFilter: ["style"] });
