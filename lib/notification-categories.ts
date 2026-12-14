export const notificationCategories = {
  control: 'Anlık kontrol',
  expiry: 'SKT takibi',
  operation: 'Önemli operasyonlar',
  warehouse: 'Depo yönetimi',
  tips: 'MU ipuçları',
} as const;

export type NotificationCategory = keyof typeof notificationCategories;
