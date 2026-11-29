/** The choices only the user makes that a run tried to ask and was refused, each until a call with its title is noted. */
export class RefusedUserChoices {
  private readonly titles = new Set<string>();

  record(title: string, isRefused: boolean): void {
    if (isRefused) {
      this.titles.add(title);
      return;
    }

    this.titles.delete(title);
  }

  get any(): boolean {
    return this.titles.size > 0;
  }
}
