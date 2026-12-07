export const repository = "https://github.com/Deepraj-dev/react-agent-runtime";

export function sitePath(path: `/${string}`) {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;
}

export const navigation = [
  { href: "/docs", label: "Docs" },
  { href: "/playground", label: "Playground" },
] as const;
