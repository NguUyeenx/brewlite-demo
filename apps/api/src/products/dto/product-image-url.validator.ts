import { registerDecorator, isURL, type ValidationOptions } from 'class-validator';

export const UPLOADED_PRODUCT_IMAGE_PATH_RE =
  /^\/products\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function extractUploadedProductImageId(imageUrl: string): string | null {
  if (!UPLOADED_PRODUCT_IMAGE_PATH_RE.test(imageUrl)) {
    return null;
  }
  return imageUrl.slice('/products/images/'.length);
}

export function isValidProductImageUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return false;
  }
  if (UPLOADED_PRODUCT_IMAGE_PATH_RE.test(value)) {
    return true;
  }
  return isURL(value, { protocols: ['https'], require_protocol: true });
}

export function IsProductImageUrl(validationOptions?: ValidationOptions): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isProductImageUrl',
      target: object.constructor,
      propertyName: String(propertyName),
      options: {
        message: 'imageUrl must be an HTTPS URL or an uploaded /products/images/<uuid> path.',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          return isValidProductImageUrl(value);
        },
      },
    });
  };
}
