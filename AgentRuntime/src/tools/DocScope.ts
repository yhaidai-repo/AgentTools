import { realpath } from "node:fs/promises";
import { resolveExistingInside, resolveInside, toRelative } from "./safePath";

// What the doc tools may see: inside `root`, not hidden (dot) paths, not the excluded folders.
export class DocScope {
  private readonly exclude: string[];
  private realRootPath: Promise<string> | undefined;

  constructor(
    readonly root: string,
    exclude: string[] = [],
  ) {
    this.exclude = exclude.map((folder) => folder.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "")).filter(Boolean);
  }

  async resolve(path: string): Promise<string> {
    const fullPath = resolveInside(this.root, path);

    if (!this.allows(toRelative(this.root, fullPath))) {
      throw new Error(`Path is not available to agents: ${path}`);
    }

    const canonical = await resolveExistingInside(this.root, path);
    if (!this.allows(toRelative(await this.realRoot(), canonical))) {
      throw new Error(`Path is not available to agents: ${path}`);
    }
    return canonical;
  }

  async isVisible(fullPath: string): Promise<boolean> {
    try {
      await this.resolve(toRelative(await this.realRoot(), fullPath));
      return true;
    } catch {
      return false;
    }
  }

  realRoot(): Promise<string> {
    this.realRootPath ??= realpath(this.root);

    return this.realRootPath;
  }

  allows(relative: string): boolean {
    const isHidden = relative.split("/").some((segment) => segment.startsWith("."));
    const isExcluded = this.exclude.some((folder) => relative === folder || relative.startsWith(`${folder}/`));

    return !isHidden && !isExcluded;
  }

  async relative(fullPath: string): Promise<string> {
    return toRelative(await this.realRoot(), fullPath);
  }
}
