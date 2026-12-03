export const paymentMethods = {
  bank_transfer: 'Havale / EFT',
  paytr: 'Kredi kartı · PayTR',
  iyzico: 'Kredi kartı · iyzico',
  other: 'Diğer',
} as const;
export type PaymentMethod = keyof typeof paymentMethods;
export const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  typeof value === 'string' && Object.hasOwn(paymentMethods, value);
