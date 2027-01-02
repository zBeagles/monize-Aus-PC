import { registerDecorator, ValidationOptions, isUUID } from "class-validator";

const MAX_ENTRIES = 200;
const MAX_KEY_LENGTH = 500;

/**
 * A map of Frollo account key to account id, or '' for an account that is not
 * imported. A key is the JSON array the wizard builds, so it starts with "[";
 * that also refuses `__proto__` and the like.
 */
export function isFrolloAccountMappings(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  return (
    entries.length <= MAX_ENTRIES &&
    entries.every(
      ([key, id]) =>
        key.startsWith("[") &&
        key.length <= MAX_KEY_LENGTH &&
        (id === "" || isUUID(id)),
    )
  );
}

export function IsFrolloAccountMappings(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: "isFrolloAccountMappings",
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must map Frollo accounts to account ids`,
        ...options,
      },
      validator: { validate: isFrolloAccountMappings },
    });
  };
}
