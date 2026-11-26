export class ScriptLog {
  private readonly lines: string[] = [];

  add(line: string): void {
    this.lines.push(line);
  }

  text(): string {
    return this.lines.join("\n");
  }
}
