// Adapted from React Statelane's MIT-licensed state copier (Copyright 2026 Deepraj).
export type Snapshot<T> = T extends object
  ? { readonly [Key in keyof T]: Snapshot<T[Key]> }
  : T;

export type Data =
  | null
  | boolean
  | number
  | string
  | readonly Data[]
  | { readonly [key: string]: Data };

function readProperty(object: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (!descriptor?.enumerable || !("value" in descriptor)) {
    throw new TypeError("State must contain enumerable data properties.");
  }
  return descriptor.value;
}

function entries(input: unknown): [string, unknown][] {
  if (typeof input !== "object" || input === null) {
    throw new TypeError("Expected a plain state object.");
  }
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Expected a plain state object.");
  }
  return Reflect.ownKeys(input).map((key) => {
    if (typeof key !== "string")
      throw new TypeError("State cannot contain symbol keys.");
    return [key, readProperty(input, key)];
  });
}

export function createStateCopier() {
  const owned = new WeakSet<object>();

  function copy(input: unknown, ancestors: Set<object>): Data {
    if (
      input === null ||
      typeof input === "string" ||
      typeof input === "boolean"
    )
      return input;
    if (typeof input === "number" && Number.isFinite(input))
      return input === 0 ? 0 : input;
    if (typeof input !== "object")
      throw new TypeError("State values must be JSON data.");
    if (owned.has(input)) return input as Data;
    if (ancestors.has(input))
      throw new TypeError("State cannot contain cycles.");

    ancestors.add(input);
    let result: Data;
    try {
      if (Array.isArray(input)) {
        if (
          Object.getPrototypeOf(input) !== Array.prototype ||
          Reflect.ownKeys(input).length !== input.length + 1
        ) {
          throw new TypeError(
            "State arrays must be dense arrays without custom properties.",
          );
        }
        result = Object.freeze(
          Array.from({ length: input.length }, (_, index) =>
            copy(readProperty(input, index), ancestors),
          ),
        );
      } else {
        result = Object.freeze(
          Object.fromEntries(
            entries(input).map(([key, value]) => [key, copy(value, ancestors)]),
          ),
        );
      }
    } finally {
      ancestors.delete(input);
    }
    owned.add(result);
    return result;
  }

  return (input: object): [string, Data][] => {
    const ancestors = new Set([input]);
    return entries(input).map(([key, value]) => [key, copy(value, ancestors)]);
  };
}
