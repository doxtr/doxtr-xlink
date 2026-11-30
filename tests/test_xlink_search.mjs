import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const XlinkSearch = require("../src/doxtr_xlink/static/xlink-search.js");

function makeMockElement(tagName, { classes = [], attrs = {} } = {}) {
  const classSet = new Set(classes);
  const attrMap = { ...attrs };
  return {
    tagName,
    classList: {
      contains: (c) => classSet.has(c),
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
    },
    getAttribute: (k) => (k in attrMap ? attrMap[k] : null),
    setAttribute: (k, v) => {
      attrMap[k] = String(v);
    },
    _classes: classSet,
    _attrs: attrMap,
  };
}

test("Cmd-Shift-K / Ctrl-Shift-K opens overlay, stops propagation, closes open dialogs, and focuses input", () => {
  const state = { active: null };
  const overlayInput = {
    focused: false,
    selected: false,
    focusOpts: null,
    focus(opts) {
      this.focused = true;
      this.focusOpts = opts || null;
      state.active = this;
    },
    select() {
      this.selected = true;
    },
  };
  const inlineInput = {
    focused: false,
    selected: false,
    focus() {
      this.focused = true;
      state.active = this;
    },
    select() {
      this.selected = true;
    },
  };
  const openDialog = {
    open: true,
    closed: false,
    close() {
      this.open = false;
      this.closed = true;
    },
  };
  const overlayApp = {
    ...makeMockElement("DIV", { classes: ["xlink-search-app", "xlink-is-overlay"] }),
    querySelector: (sel) => (sel === ".xlink-search-input" ? overlayInput : null),
  };
  const inlineApp = {
    ...makeMockElement("DIV", { classes: ["xlink-search-app"] }),
    querySelector: (sel) => (sel === ".xlink-search-input" ? inlineInput : null),
  };
  const apps = [inlineApp, overlayApp];
  const mockDoc = {
    documentElement: makeMockElement("HTML", { attrs: { "data-color-scheme": "dark" } }),
    body: makeMockElement("BODY"),
    querySelectorAll(sel) {
      if (sel === ".xlink-search-app") return apps;
      if (sel === "dialog[open]") return [openDialog];
      return [];
    },
    querySelector(sel) {
      if (sel === 'meta[name="color-scheme"]') return null;
      if (sel === ".xlink-search-app .xlink-search-input" || sel === ".xlink-search-input") {
        return inlineInput;
      }
      return null;
    },
  };

  for (const shortcut of [
    { metaKey: true, shiftKey: true, key: "K" },
    { ctrlKey: true, shiftKey: true, key: "k", code: "KeyK" },
  ]) {
    overlayInput.focused = false;
    overlayInput.selected = false;
    inlineInput.focused = false;
    openDialog.open = true;
    openDialog.closed = false;
    overlayApp.classList.remove("show");

    let prevented = false;
    let stopped = false;
    let immStopped = false;
    const ev = {
      ...shortcut,
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
      stopImmediatePropagation() {
        immStopped = true;
      },
    };

    const handled = XlinkSearch.handleBookmarkSearchKeydown(ev, mockDoc);
    assert.equal(handled, true);
    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(immStopped, true);
    assert.equal(openDialog.closed, true);
    assert.equal(overlayApp.classList.contains("show"), true);
    assert.equal(overlayInput.focused, true);
    assert.equal(overlayInput.selected, true);
    assert.equal(state.active, overlayInput);
    assert.equal(inlineInput.focused, false);
    assert.equal(overlayApp.getAttribute("data-xlink-theme"), "dark");
  }

  // Plain Cmd+K / Ctrl+K must NOT be hijacked by bookmark search
  let plainPrevented = false;
  const plainHandled = XlinkSearch.handleBookmarkSearchKeydown(
    {
      metaKey: true,
      shiftKey: false,
      key: "k",
      preventDefault() {
        plainPrevented = true;
      },
    },
    mockDoc
  );
  assert.equal(plainHandled, false);
  assert.equal(plainPrevented, false);
});

test("detectThemeScheme and syncXlinkThemes adapt to Doxtr, PyData, Bootstrap, OS, and arbitrary future themes", () => {
  const mkDoc = ({ htmlAttrs = {}, bodyAttrs = {}, htmlClasses = [], bodyClasses = [], metaContent = null, bg = "" } = {}) => {
    const html = makeMockElement("HTML", { attrs: htmlAttrs, classes: htmlClasses });
    const body = makeMockElement("BODY", { attrs: bodyAttrs, classes: bodyClasses });
    const app = makeMockElement("DIV", { classes: ["xlink-search-app"] });
    const meta = metaContent !== null ? makeMockElement("META", { attrs: { content: metaContent } }) : null;
    const doc = {
      documentElement: html,
      body,
      querySelector: (sel) => (sel === 'meta[name="color-scheme"]' ? meta : null),
      querySelectorAll: (sel) => (sel === ".xlink-search-app" ? [app] : []),
    };
    const win = {
      getComputedStyle: () => ({ backgroundColor: bg }),
      matchMedia: () => ({ matches: false }),
    };
    return { doc, win, app };
  };

  // 1) Doxtr data-color-scheme light <-> dark switching
  {
    const { doc, win, app } = mkDoc({ htmlAttrs: { "data-color-scheme": "dark" } });
    assert.equal(XlinkSearch.syncXlinkThemes(doc, win), "dark");
    assert.equal(app.getAttribute("data-xlink-theme"), "dark");
    doc.documentElement.setAttribute("data-color-scheme", "light");
    assert.equal(XlinkSearch.syncXlinkThemes(doc, win), "light");
    assert.equal(app.getAttribute("data-xlink-theme"), "light");
  }

  // 2) PyData / Furo data-theme & Bootstrap data-bs-theme & class .dark
  assert.equal(XlinkSearch.detectThemeScheme(...Object.values(mkDoc({ htmlAttrs: { "data-theme": "dark" } })).slice(0, 2)), "dark");
  assert.equal(XlinkSearch.detectThemeScheme(...Object.values(mkDoc({ htmlAttrs: { "data-bs-theme": "dark" } })).slice(0, 2)), "dark");
  assert.equal(XlinkSearch.detectThemeScheme(...Object.values(mkDoc({ bodyClasses: ["dark"] })).slice(0, 2)), "dark");
  assert.equal(XlinkSearch.detectThemeScheme(...Object.values(mkDoc({ metaContent: "dark" })).slice(0, 2)), "dark");

  // 3) Unknown future theme detected automatically from computed page background luminance
  {
    const { doc, win } = mkDoc({ metaContent: "light dark", bg: "rgb(17, 16, 21)" });
    assert.equal(XlinkSearch.detectThemeScheme(doc, win), "dark");
  }
  {
    const { doc, win } = mkDoc({ metaContent: "light dark", bg: "rgb(255, 255, 255)" });
    assert.equal(XlinkSearch.detectThemeScheme(doc, win), "light");
  }

  // 4) OS prefers-color-scheme fallback when background is transparent
  {
    const { doc } = mkDoc({ bg: "rgba(0, 0, 0, 0)" });
    const osDarkWin = {
      getComputedStyle: () => ({ backgroundColor: "rgba(0, 0, 0, 0)" }),
      matchMedia: () => ({ matches: true }),
    };
    assert.equal(XlinkSearch.detectThemeScheme(doc, osDarkWin), "dark");
  }
});
