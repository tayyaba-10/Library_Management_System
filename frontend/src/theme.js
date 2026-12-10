export const THEMES = [
    { value: "classic", label: "Classic library" },
    { value: "pixel-light", label: "Pixel pastel light" },
    { value: "pixel-dark", label: "Pixel pastel dark" }
];

export function defaultThemeForRole(role) {
    return ["student", "faculty"].includes(role?.toLowerCase()) ? "pixel-light" : "classic";
}

export function themeStorageKey(user) {
    return `library-theme:${user?.role || "guest"}:${user?.id || "current"}`;
}

export function applyTheme(theme) {
    const validTheme = THEMES.some((option) => option.value === theme) ? theme : "classic";
    document.documentElement.dataset.theme = validTheme;
    return validTheme;
}
