import type { ReleaseNoteSection } from "@powerloom/core";
import { releaseNotesView } from "../lib/releaseNotes";

// What an offered update brings: the newest notes' points, older sections folded under "Earlier".
export function ReleaseNotesBody({ sections }: { sections: ReleaseNoteSection[] }) {
  const view = releaseNotesView(sections);

  if (!view) {
    return <p>A new version of PowerLoom is available.</p>;
  }

  return (
    <>
      <PointList items={view.items} />
      <EarlierNotes sections={view.earlier} />
    </>
  );
}

function PointList({ items }: { items: string[] }) {
  return (
    <ul className="update-notes">
      {items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
    </ul>
  );
}

function EarlierNotes({ sections }: { sections: ReleaseNoteSection[] }) {
  if (sections.length === 0) {
    return null;
  }

  return (
    <details className="update-earlier">
      <summary>Earlier</summary>
      {sections.map((section, index) => (
        <section key={`${index}-${section.heading}`}>
          <h3>{section.heading}</h3>
          <PointList items={section.items} />
        </section>
      ))}
    </details>
  );
}
