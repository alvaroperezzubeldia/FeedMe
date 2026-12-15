export interface AppPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  green: string;
  greenSoft: string;
  amber: string;
  amberSoft: string;
  red: string;
  redSoft: string;
  blue: string;
  blueSoft: string;
  lavender: string;
  lavenderSoft: string;
  peach: string;
  peachSoft: string;
}

/**
 * Paleta pastel clara (Impeccable Operate):
 * Fondo crema cálido (#FAF8F5), tarjetas marfil limpias con borde sutil (#EAE5DC),
 * salvia botánico (#3F7D63) con contraste >= 4.5:1 y tintes pastel para semáforo y nutrientes.
 */
export const pastelLightPalette: AppPalette = {
  background: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceElevated: '#F4F1EB',
  border: '#E9E4DA',
  text: '#232B27',
  textSecondary: '#55635C',
  textMuted: '#7B8881',
  primary: '#3F7D63',
  primarySoft: '#E4F3EC',
  primaryText: '#FFFFFF',
  green: '#2A6F52',
  greenSoft: '#E3F5EC',
  amber: '#925617',
  amberSoft: '#FEF1D8',
  red: '#A3373E',
  redSoft: '#FDE6E6',
  blue: '#2D5F94',
  blueSoft: '#E6F1FC',
  lavender: '#5D4496',
  lavenderSoft: '#EFEAFD',
  peach: '#9C4F29',
  peachSoft: '#FDEEE4',
};

export function useAppTheme(): { palette: AppPalette; isDark: boolean } {
  return {
    palette: pastelLightPalette,
    isDark: false,
  };
}
