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
    set className(val) {
      classSet.clear();
      for (const cls of String(val || "").split(/\s+/).filter(Boolean)) {
        classSet.add(cls);
      }
    },
    get className() {
      return Array.from(classSet).join(" ");
    },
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

test("Cmd+/ / Ctrl+/ opens overlay (and toggles closed on repeat), stops propagation, closes open dialogs, and focuses input", () => {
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
    { metaKey: true, shiftKey: false, key: "/", code: "Slash" },
    { ctrlKey: true, shiftKey: false, key: "/", code: "Slash" },
    // Non-US keyboard layout (e.g. German QWERTZ where '/' is Shift+7)
    { metaKey: true, shiftKey: true, key: "/", code: "Digit7" },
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

  // Toggle: pressing Cmd+/ while overlay is already open closes it cleanly
  assert.equal(overlayApp.classList.contains("show"), true);
  assert.equal(
    XlinkSearch.handleBookmarkSearchKeydown({ metaKey: true, key: "/", code: "Slash" }, mockDoc),
    true
  );
  assert.equal(overlayApp.classList.contains("show"), false);

  // Plain '/' and Cmd+K / Ctrl+K belong to docs search, never hijacked by xlink search
  for (const nonXlink of [
    { key: "/", metaKey: false, ctrlKey: false },
    { metaKey: true, shiftKey: false, key: "k" },
    { ctrlKey: true, shiftKey: false, key: "k" },
  ]) {
    let otherPrevented = false;
    const handledOther = XlinkSearch.handleBookmarkSearchKeydown(
      {
        ...nonXlink,
        preventDefault() {
          otherPrevented = true;
        },
      },
      mockDoc
    );
    assert.equal(handledOther, false);
    assert.equal(otherPrevented, false);
  }
});

test("Site-wide Cmd+/ works without an embedded directive when global index is available", () => {
  const input = {
    value: "",
    focused: false,
    selected: false,
    focus() {
      this.focused = true;
    },
    select() {
      this.selected = true;
    },
    addEventListener() {},
  };
  const selectEl = {
    value: "10",
    options: [{ value: "10" }],
    addEventListener() {},
  };
  const tbodyRows = [];
  const tbodyEl = {
    innerHTML: "",
    appendChild(tr) {
      tbodyRows.push(tr);
    },
    querySelectorAll() {
      return tbodyRows;
    },
  };
  const infoEl = { textContent: "" };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };

  const appended = [];
  const makeChild = (tag) => {
    const c = makeMockElement(tag.toUpperCase());
    c.children = [];
    c.dataset = {};
    c.style = {};
    c.textContent = "";
    c.addEventListener = () => {};
    c.appendChild = (ch) => c.children.push(ch);
    return c;
  };
  const doc = {
    documentElement: makeMockElement("HTML", { attrs: { "data-color-scheme": "light" } }),
    addEventListener() {},
    body: {
      appendChild(el) {
        appended.push(el);
      },
    },
    createElement(tag) {
      if (tag !== "div" || appended.length > 0) {
        return makeChild(tag);
      }
      const el = makeMockElement("DIV");
      el.style = {};
      el.addEventListener = () => {};
      el.querySelector = (sel) => {
        if (sel === ".xlink-search-input") return input;
        if (sel === ".xlink-autocomplete-dropdown") return { innerHTML: "", style: {}, querySelectorAll: () => [] };
        if (sel === ".xlink-search-pagesize") return selectEl;
        if (sel === "tbody") return tbodyEl;
        if (sel === ".xlink-search-info") return infoEl;
        if (sel === ".xlink-search-toast") return toastEl;
        if (sel === ".xlink-search-close") return { addEventListener() {} };
        return null;
      };
      return el;
    },
    querySelectorAll(sel) {
      if (sel === ".xlink-search-app") return appended;
      return [];
    },
    querySelector() {
      return null;
    },
  };
  const win = {
    __DOXTR_XLINK_SEARCH_INDEX__: {
      links: [{ id: "sphinx", title: "Sphinx", url: "https://www.sphinx-doc.org", tags: ["docs"] }],
      tags: ["docs"],
      tag_defs: {},
      config: { title: "Site XLinks", results: [10, 25] },
    },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)" }),
  };

  let prevented = false;
  const ok = XlinkSearch.handleBookmarkSearchKeydown(
    {
      metaKey: true,
      key: "/",
      code: "Slash",
      preventDefault() {
        prevented = true;
      },
    },
    doc,
    win
  );
  assert.equal(ok, true);
  assert.equal(prevented, true);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].classList.contains("show"), true);
  assert.equal(input.focused, true);
  assert.match(appended[0].innerHTML, /Site XLinks/);
  assert.equal(tbodyRows.length, 1);
  assert.equal(tbodyRows[0].dataset.lid, "sphinx");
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
