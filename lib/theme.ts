export function usePalette(theme: 'light' | 'dark') {
  const isDark = theme === 'dark';
  return {
    isDark,
    bg: isDark ? '#18191d' : '#f7f7f7',
    card: isDark ? '#212329' : '#ffffff',
    subtle: isDark ? '#2a2d35' : '#f2f2f2',
    border: isDark ? '#31353f' : '#e5e7eb',
    line: isDark ? '#3f4451' : '#d1d5db',
    ink: isDark ? '#f3f4f6' : '#222222',
    inkSoft: isDark ? '#d1d5db' : '#484848',
    muted: isDark ? '#9ca3af' : '#6a6a6a',
    brand: isDark ? '#f24839' : '#ea3323',
    brandSoft: isDark ? 'rgba(242,72,57,0.16)' : '#fff1f0',
    successText: isDark ? '#6ee7b7' : '#047857',
  };
}
