/**
 * Centralized application identity and configuration.
 * Change APP_NAME here to rebrand the entire workspace in one place.
 */
export const APP_CONFIG = {
  appName: 'Menba',
  appSubtitle: 'Kişisel Bilgi Alanı',
  heroHeadline: 'Bilgilerin tek yerde, düzenin senin elinde.',
  locale: 'tr-TR',
  schemaVersion: 1,
  storageKeys: {
    workspace: 'atlas_workspace_data_v1',
    theme: 'atlas_theme_v1',
    preferences: 'atlas_preferences_v1',
  },
} as const;
