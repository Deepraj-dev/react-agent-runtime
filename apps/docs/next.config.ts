import process from "node:process";
import type { NextConfig } from "next";

const pages = process.env.GITHUB_PAGES === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const config: NextConfig = {
  basePath,
  ...(pages && {
    output: "export",
    trailingSlash: true,
    images: { unoptimized: true },
  }),
};

export default config;
