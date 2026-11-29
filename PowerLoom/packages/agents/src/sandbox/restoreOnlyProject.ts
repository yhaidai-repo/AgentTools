import { PACKAGE_ID } from "@powerloom/sandbox";
import type { ReferenceLine } from "./models/ReferenceLine";
import type { RestoreOnlyProject } from "./models/RestoreOnlyProject";

// What a stand-in project may take from the agent's file. A package SDK brings build logic of its own, so only the .NET
// SDK's are accepted; no value may hold an MSBuild expression beyond one plain property name.
const SDK = /^Microsoft\.NET\.Sdk(\.(Web|Worker|Razor|BlazorWebAssembly))?$/;
const FRAMEWORKS = /^[A-Za-z0-9.;-]{1,200}$/;
const SWITCH = /^(true|false)$/i;
const VERSION = /^([0-9A-Za-z.+*()[\], -]{1,64}|\$\([A-Za-z_][A-Za-z0-9_]{0,63}\))$/;
const REFERENCE_PATH = /^[A-Za-z0-9_ .()+/-]{1,250}$/;
const PROPERTIES: Array<[string, RegExp]> = [["TargetFramework", FRAMEWORKS], ["TargetFrameworks", FRAMEWORKS], ["UseWPF", SWITCH], ["UseWindowsForms", SWITCH]];
const XML_COMMENT = /<!--[\s\S]*?-->/g;

/** Whether a project's SDK is one of .NET's, the only ones a stand-in can take. */
export function hasDotnetSdk(source: string): boolean {
  return sdkOf(source.replace(XML_COMMENT, "")) !== null;
}

/**
 * A stand-in for a project file the agent added: only its SDK, target frameworks and package and project references,
 * because a restore runs a project's build logic with the network and the feeds' sign-ins. `contained` answers the path
 * a ProjectReference may carry, null to refuse it. Null when its SDK is not one of .NET's.
 */
export function restoreOnlyProject(source: string, contained: (include: string) => string | null): RestoreOnlyProject | null {
  const text = source.replace(XML_COMMENT, "");
  const sdk = sdkOf(text);

  if (sdk === null) {
    return null;
  }

  const packages = elementsOf(text, "PackageReference").map(packageReference);
  const keptPackages = packages.filter((line): line is string => line !== null);
  const projects = elementsOf(text, "ProjectReference").map((element) => projectReference(element, contained));
  const references = [...keptPackages, ...projects.flatMap((project) => (project.line === null ? [] : [project.line]))];
  const xml = [`<Project Sdk="${sdk}">`, "  <PropertyGroup>", ...propertyLines(text), "  </PropertyGroup>", "  <ItemGroup>", ...references, "  </ItemGroup>", "</Project>", ""];

  return {
    text: xml.join("\n"),
    droppedPackages: packages.length - keptPackages.length,
    refusedReferences: projects.flatMap((project) => (project.line === null ? [project.include] : [])),
  };
}

function sdkOf(text: string): string | null {
  const sdk = attributeOf(/<Project\b[^>]*>/.exec(text)?.[0] ?? "", "Sdk");

  return sdk !== null && SDK.test(sdk) ? sdk : null;
}

// Each element of that name: its start tag with, when it has one, its body.
function elementsOf(text: string, name: string): string[] {
  const element = new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`, "g");

  return text.match(element) ?? [];
}

function attributeOf(element: string, name: string): string | null {
  const startTag = element.slice(0, element.indexOf(">") + 1);

  return new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(startTag)?.[2] ?? null;
}

function childOf(element: string, name: string): string | null {
  return new RegExp(`<${name}>([^<]*)</${name}>`).exec(element)?.[1].trim() ?? null;
}

function propertyLines(text: string): string[] {
  return PROPERTIES.flatMap(([name, allowed]) => {
    const value = childOf(text, name);

    return value !== null && allowed.test(value) ? [`    <${name}>${value}</${name}>`] : [];
  });
}

function packageReference(element: string): string | null {
  const id = attributeOf(element, "Include");

  if (id === null || !PACKAGE_ID.test(id)) {
    return null;
  }

  const versions = ["Version", "VersionOverride"].map((name) => ({ name, value: attributeOf(element, name) ?? childOf(element, name) }));
  const declared = versions.filter((version): version is { name: string; value: string } => version.value !== null);

  if (!declared.every((version) => VERSION.test(version.value))) {
    return null;
  }

  return `    <PackageReference Include="${id}"${declared.map((version) => ` ${version.name}="${version.value}"`).join("")} />`;
}

function projectReference(element: string, contained: (include: string) => string | null): ReferenceLine {
  const include = attributeOf(element, "Include") ?? "";
  const path = contained(include);
  const line = path !== null && REFERENCE_PATH.test(path) ? `    <ProjectReference Include="${path}" />` : null;

  return { include, line };
}
