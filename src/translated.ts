/**
 * Many readers use the translation of their browser. It takes the text out of the page and puts its own elements (<font>) in its place, and React doesn't know about it:
 * it then looks for a text that isn't there any more, throws, and leaves an empty page. This remembers which element stands for which text, so that both can work.
 */
const stands = new WeakMap<Node, Element>();
const isFont = (n: Node | null | undefined): n is Element => n?.nodeName === 'FONT';

export function surviveTranslation() {
  if (typeof MutationObserver === 'undefined') return;
  // When the site changes a text that was translated, the new text goes back into the page. The browser then translates that one.
  const texts = new MutationObserver((all) => {
    for (const { target } of all) { const f = stands.get(target); if (f?.isConnected && !target.parentNode) f.replaceWith(target); stands.delete(target); }
  });
  const seen = new WeakSet<Element>();
  new MutationObserver((all) => {
    for (const r of all) for (const gone of r.removedNodes) {
      if (gone.nodeType !== Node.TEXT_NODE || gone.parentNode) continue;
      const f = [...r.addedNodes, r.previousSibling, r.nextSibling].find((n) => isFont(n) && !seen.has(n)) as Element | undefined;
      if (f) { seen.add(f); stands.set(gone, f); texts.observe(gone, { characterData: true }); }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  const { removeChild, insertBefore } = Node.prototype;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode === this) return removeChild.call(this, child) as T;
    // the text is gone already: take away what stands for it
    const f = stands.get(child);
    if (f?.parentNode) removeChild.call(f.parentNode, f);
    else if (child.parentNode) removeChild.call(child.parentNode, child);
    return child;
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (!before || before.parentNode === this) return insertBefore.call(this, node, before) as T;
    const f = stands.get(before);
    return insertBefore.call(this, node, f?.parentNode === this ? f : null) as T;
  };
}
