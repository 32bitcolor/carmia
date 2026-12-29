import { Extension } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/** The part of the editor library that reads the browser's selection. It isn't in the library's types. */
type Reader = { domObserver?: { forceFlush?: () => void; flush?: () => void } };

/**
 * A key pressed right after text gets the focus back moves the caret for good.
 *
 * 20 ms after a focus the library puts back the selection it knows, in case the browser lost it. When the page was busy
 * and a key (End, an arrow) had just moved the caret, that brought the old selection back, and the next letter typed
 * replaced the selected words. So after a key, the library reads where the caret is first: this timer is set just
 * before the library's own, so it runs just before it.
 */
export const KeepCaret = Extension.create({
  name: "keepCaret",
  addProseMirrorPlugins() {
    let pressed = false;
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            focus: (view: EditorView) => {
              pressed = false;
              setTimeout(() => {
                if (!pressed || view.isDestroyed || !view.hasFocus()) return;
                const reader = (view as unknown as Reader).domObserver;
                reader?.forceFlush?.();
                reader?.flush?.();
              }, 20);
              return false;
            },
            keydown: () => {
              pressed = true;
              return false;
            },
          },
        },
      }),
    ];
  },
});
