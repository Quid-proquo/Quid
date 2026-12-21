import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const SRC = resolve(process.cwd(), "src");
// "quest" as a word or identifier part, but not "request" or "question".
const OLD_NAME = /(?<![a-z])quest(?!ion)|Quest(?!ion)|(?<![A-Z])QUEST(?!ION)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

describe("FE-086 Quest → Mission rename", () => {
  it("leaves no old-name identifiers, paths or files in src", () => {
    const offenders = walk(SRC).filter((file) => {
      if (OLD_NAME.test(file.slice(SRC.length))) return true;
      if (!/\.(ts|tsx|css|mdx?)$/.test(file) || file.endsWith("rename-and-redirects.test.ts")) return false;
      return OLD_NAME.test(readFileSync(file, "utf8"));
    });
    expect(offenders).toEqual([]);
  });

  it("redirects old creator URLs permanently (308)", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(
      expect.arrayContaining([
        { source: "/creator/quests", destination: "/creator/missions", permanent: true },
        { source: "/creator/quests/:path*", destination: "/creator/missions/:path*", permanent: true },
      ]),
    );
  });
});
