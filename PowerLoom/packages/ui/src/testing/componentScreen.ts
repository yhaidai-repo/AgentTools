import { createElement, Fragment, isValidElement, type ReactNode } from "react";
import type { ScreenNode } from "../models/ScreenNode";

/** Components without a DOM: `reactPort` keeps their state between renders (load them with it as "react"), and `render`
 *  expands an element into the host elements it shows, whose handlers a test calls. As in React, state belongs to a
 *  component's place and key, and is forgotten once the component is no longer rendered. */
export function componentScreen() {
  const states = new Map<string, unknown>();
  let rendered = new Set<string>();
  let component = "";
  let nextHook = 0;

  function useState(initial: unknown) {
    const slot = `${component}#${nextHook++}`;

    rendered.add(slot);

    if (!states.has(slot)) {
      states.set(slot, initial);
    }

    return [states.get(slot), (value: unknown) => {
      states.set(slot, value);
    }];
  }

  async function render(element: ReactNode): Promise<ScreenNode[]> {
    rendered = new Set();

    const nodes = await expand(element, "");

    forgetUnmounted();

    return nodes;
  }

  function forgetUnmounted() {
    for (const slot of [...states.keys()].filter((slot) => !rendered.has(slot))) {
      states.delete(slot);
    }
  }

  async function expand(element: ReactNode, place: string): Promise<ScreenNode[]> {
    if (Array.isArray(element)) {
      return expandAll(element, place);
    }

    if (typeof element === "string" || typeof element === "number") {
      return [{ tag: "#text", props: {}, text: String(element), children: [] }];
    }

    if (!isValidElement(element)) {
      return [];
    }

    const { type, key, props } = element as { type: unknown; key: string | null; props: Record<string, any> };
    const own = `${place}/${key ?? ""}:${typeof type === "function" ? type.name : String(type)}`;

    if (typeof type === "function") {
      return expandComponent(type as (props: unknown) => ReactNode, props, own);
    }

    if (type === Fragment || typeof type !== "string") {
      return expand(props.children, own);
    }

    return [{ tag: type, props, text: "", children: await expand(props.children, own) }];
  }

  // The component runs before anything else does, so its hooks are counted under its own place.
  async function expandComponent(type: (props: unknown) => ReactNode, props: unknown, place: string): Promise<ScreenNode[]> {
    component = place;
    nextHook = 0;

    const output = type(props);

    return expand(await output, place);
  }

  async function expandAll(elements: ReactNode[], place: string): Promise<ScreenNode[]> {
    const nodes: ScreenNode[] = [];

    for (const [index, element] of elements.entries()) {
      nodes.push(...await expand(element, `${place}/${index}`));
    }

    return nodes;
  }

  // A form's action stays the one it was given, so a test can call it and see which action the form posts to.
  const useActionState = (action: unknown) => [null, action, false];
  // A store read gives the server's snapshot: the screen is a first render, before anything hydrates.
  const useSyncExternalStore = (_subscribe: unknown, _snapshot: unknown, serverSnapshot: () => unknown) => serverSnapshot();
  const reactPort = { useState, useActionState, useRef: () => ({ current: null }), useEffect: () => {}, useSyncExternalStore };

  return { reactPort, render };
}

/** The framework's Link as the anchor it renders. */
export const linkPort = { __esModule: true, default: (props: Record<string, unknown>) => createElement("a", props) };

/** Every element, hidden ones too. */
export function all(nodes: ScreenNode[]): ScreenNode[] {
  return nodes.flatMap((node) => [node, ...all(node.children)]);
}

/** Every element a person sees: what is under a hidden one is left out. */
export function shown(nodes: ScreenNode[]): ScreenNode[] {
  return nodes.filter((node) => !node.props.hidden).flatMap((node) => [node, ...shown(node.children)]);
}

/** The names of the fields among these elements, hidden inputs included, in page order. */
export function namesOf(nodes: ScreenNode[]): string[] {
  return nodes.flatMap((node) => typeof node.props.name === "string" ? [node.props.name] : []);
}

/** The names of the fields a person sees, hidden inputs included, in page order. */
export function fieldNames(nodes: ScreenNode[]): string[] {
  return namesOf(shown(nodes));
}

export function textOf(node: ScreenNode): string {
  return node.text + node.children.map(textOf).join("");
}

/** The shown element of this tag that matches; a test fails when there is none. */
export function find(nodes: ScreenNode[], tag: string, matches: (node: ScreenNode) => boolean): ScreenNode {
  const found = shown(nodes).find((node) => node.tag === tag && matches(node));

  if (!found) {
    throw new Error(`No <${tag}> on the screen matches.`);
  }

  return found;
}
