import { z } from 'zod';

export const pkPhone = z
  .string()
  .trim()
  .regex(/^(\+92|0)(3\d{2}|[2-9]\d{2,3})-?\d{6,8}$/, 'Enter a valid Pakistani phone number (e.g. +92 300 1234567)');

/** US phone: 10 digits, optional +1 country code and separators — e.g. +1 213 555 0147 */
export const usPhone = z
  .string()
  .trim()
  .regex(/^\+?1?[\s().-]*\d{3}[\s().-]*\d{3}[\s().-]*\d{4}$/, 'Enter a valid US phone number (e.g. +1 213 555 0147)');

export const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland',
  'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire',
  'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania',
  'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington',
  'West Virginia', 'Wisconsin', 'Wyoming',
] as const;

export const cnic = z
  .string()
  .trim()
  .regex(/^\d{5}-?\d{7}-?\d$/, 'Enter a valid CNIC (format: 12345-1234567-1)');

export const iban = z
  .string()
  .trim()
  .regex(/^PK\d{2}[A-Z]{4}\d{16}$/i, 'Enter a valid IBAN (PK + 2 check digits + 4-letter bank code + 16 digits)');

export const password = z.string().min(10, 'Password must be at least 10 characters').max(128);

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  email: z.string().trim().toLowerCase().email(),
  phone: usPhone.optional().or(z.literal('')),
  password,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1, 'Password is required'),
});

export const addressSchema = z.object({
  label: z.string().max(40).optional(),
  recipient: z.string().trim().min(2).max(80),
  phone: usPhone,
  line1: z.string().trim().min(5).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(60),
  province: z.enum(US_STATES),
  postalCode: z.string().trim().max(10).optional(),
  isDefault: z.boolean().optional(),
});

export const vendorApplicationSchema = z.object({
  legalName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  phone: pkPhone,
  storeName: z.string().trim().min(2).max(80),
  description: z.string().trim().min(20, 'Tell customers about your brand (20+ characters)').max(2000),
  cnicNumber: cnic,
  businessAddress: z.string().trim().min(10).max(300),
  bankAccountTitle: z.string().trim().min(2).max(100),
  iban: iban,
  bankName: z.string().trim().min(2).max(80),
  products: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(140),
        description: z.string().trim().min(20).max(5000),
        categoryId: z.string().min(1),
        pricePaisa: z.number().int().min(10000, 'Minimum price $100').max(100_000_000),
        fabric: z.string().trim().min(2).max(120),
        sizes: z.array(z.string().trim().min(1).max(10)).min(1),
        colors: z.array(z.string().trim().min(1).max(20)).min(1),
        stockPerVariant: z.number().int().min(0).max(100000),
        imageKeys: z.array(z.string()).max(8).default([]),
      }),
    )
    .min(1, 'Submit at least one product'),
});

export const productSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(20).max(5000),
  categoryId: z.string().min(1),
  brandLabel: z.string().trim().max(80).optional(),
  pricePaisa: z.number().int().min(10000).max(100_000_000),
  compareAtPaisa: z.number().int().min(0).max(100_000_000).nullable().optional(),
  fabric: z.string().trim().min(2).max(120),
  sizes: z.array(z.string().trim().min(1).max(10)).min(1).max(12),
  colors: z.array(z.string().trim().min(1).max(20)).min(1).max(12),
  variants: z
    .array(
      z.object({
        size: z.string(),
        color: z.string(),
        stock: z.number().int().min(0).max(100000),
        priceDeltaPaisa: z.number().int().min(-10_000_000).max(10_000_000).default(0),
      }),
    )
    .optional(),
  imageUrls: z.array(z.string().max(500)).max(10).default([]),
});

export const checkoutSchema = z.object({
  addressId: z.string().optional(),
  address: addressSchema.optional(),
  paymentMethod: z.enum(['COD', 'BANK_TRANSFER', 'CARD']),
  paymentReference: z.string().max(120).optional(),
  idempotencyKey: z.string().min(8).max(64),
  note: z.string().max(500).optional(),
});

export const cartAddSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(50),
});

export const returnRequestSchema = z.object({
  orderItemId: z.string().min(1),
  quantity: z.number().int().min(1),
  reasonCode: z.enum(['WRONG_SIZE', 'DAMAGED', 'NOT_AS_DESCRIBED', 'DEFECTIVE', 'OTHER']),
  description: z.string().trim().max(2000).optional(),
  evidenceKeys: z.array(z.string()).max(6).default([]),
});
