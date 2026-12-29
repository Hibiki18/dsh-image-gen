(() => {
  // ui/go/layout.js
  var pageNames = {
    create: "文生图",
    ref: "参考图编辑",
    review: "参数确认",
    detail: "生成结果",
    history: "创作历史",
    connections: "连接管理",
    add: "添加连接"
  };
  var pages = Object.entries(pageNames);
  var actionIs = (row, id) => {
    var _a;
    return ((_a = row == null ? void 0 : row.action) == null ? void 0 : _a.id) === id;
  };
  function analyze(view) {
    var _a, _b;
    const [nav, ...body] = view.children;
    const area = (_a = nav.items.find((item) => item.icon === "check")) == null ? void 0 : _a.action.id;
    const form2 = body.find((n) => n.type === "form");
    const has = (id) => body.some((n) => {
      var _a2, _b2;
      return (_b2 = (_a2 = n.items) == null ? void 0 : _a2.some) == null ? void 0 : _b2.call(_a2, (item) => actionIs(item, id));
    });
    const isAdding = body.some((n) => {
      var _a2;
      return n.type === "text" && ((_a2 = n.text) == null ? void 0 : _a2.startsWith("添加 · "));
    });
    const scene = has("responseBack") ? "response" : area === "history" ? has("reuse") ? "detail" : "history" : area === "connections" ? isAdding ? "add" : "connections" : has("submit") ? "review" : has("clearRefs") ? "ref" : "create";
    const isCreator = ((_b = form2 == null ? void 0 : form2.submit) == null ? void 0 : _b.id) === "review";
    const source = isCreator ? body.find((n) => n.type === "list" && actionIs(n.items[0], "profiles")) : null;
    return { nav, body, scene, form: form2, source, area, isCreator };
  }
  var value = (item) => typeof item === "object" ? item.value : item;
  var label = (item) => typeof item === "object" ? item.label : item;
  var modelName = (name) => name.replace(/^grok-imagine-image/i, "Grok Imagine").replace(/^Grok Imagine-/, "Grok Imagine ");
  function parameterLabel(fields2, values2) {
    const selected = fields2.map((f) => {
      var _a, _b, _c;
      const chosen = (_b = values2 == null ? void 0 : values2[(_a = f.bind) == null ? void 0 : _a.split(".").pop()]) != null ? _b : f.value;
      const option = (_c = f.options) == null ? void 0 : _c.find((item) => value(item) === chosen);
      return option && chosen !== "_default" ? label(option) : null;
    }).filter(Boolean);
    return "参数 · " + (selected.slice(0, 2).join(" / ") || "默认设置");
  }
  function compactDetail(body) {
    const imageAt = body.findIndex((n) => n.type === "image");
    const info = body[imageAt + 1];
    const web = body.find((n) => n.type === "actions" && actionIs(n.items[0], "web"));
    const hint = web && body[body.indexOf(web) - 1];
    const merge = imageAt >= 0 && (info == null ? void 0 : info.type) === "text" && (web == null ? void 0 : web.items.length) === 1 && (hint == null ? void 0 : hint.tone) === "muted" && hint.text.includes("网页版");
    return body.map((n, i) => {
      if (merge) {
        if (i === imageAt) return { ...n, caption: void 0 };
        if (n === info) return {
          type: "imageInfo",
          caption: body[imageAt].caption,
          text: info.text,
          item: web.items[0],
          hint: hint.text
        };
        if (n === hint || n === web) return null;
      }
      if (n.type === "actions" && n.items.length > 1)
        return { ...n, bar: actionIs(n.items[0], "reference") ? "image-tools" : "text-tools" };
      return n;
    }).filter(Boolean);
  }
  function compactView(view, values2) {
    const { nav, area, scene, isCreator, source, body, form: form2 } = analyze(view);
    const tabs = { type: "tabNav", items: nav.items, active: area };
    let content = body;
    if (isCreator && source) {
      const [account, model] = source.items;
      const header = { type: "list", items: [{
        title: modelName(model.title),
        subtitle: account.title,
        icon: "layers",
        action: model.action
      }] };
      const middle = body.slice(body.indexOf(source) + 1, body.indexOf(form2));
      const pick2 = middle.filter((n) => {
        var _a;
        return !actionIs((_a = n.items) == null ? void 0 : _a[0], "sequence");
      });
      const more = middle.filter((n) => !pick2.includes(n));
      const prompt = form2.children.find((n) => n.bind === "data.form.prompt");
      const count = form2.children.find((n) => n.bind === "data.form.n");
      const others = form2.children.filter((n) => n !== prompt && n !== count).reduce((all, n) => all.concat(n.type === "collapsible" ? n.children : n), []);
      const refs = pick2.find((n) => n.type === "gallery");
      const refLabel = refs ? "参考图 · " + refs.items.length + " 张" : "参考图 · 相册或历史";
      const config = {
        type: "collapsible",
        label: parameterLabel(others, values2),
        children: others.map((n) => ({ ...n, compact: true }))
      };
      const add = {
        type: "collapsible",
        label: refs ? "管理" + refLabel : refLabel,
        expanded: pick2.some((n) => n.type === "callout"),
        children: pick2.filter((n) => n !== refs).map((n) => n.type === "actions" ? { ...n, bar: "text-tools ref-tools" } : n)
      };
      const quantity = count && { ...count, compact: true };
      const media = pick2.length && quantity ? { type: "referenceRow", children: [{ ...add, paired: true }, quantity] } : pick2.length ? add : quantity;
      const controls = [{ ...prompt, minLines: 3 }, refs, media, others.length && config].filter(Boolean);
      content = [
        ...body.slice(0, body.indexOf(source)),
        header,
        ...more,
        { ...form2, submitLabel: "核对生成参数", children: controls }
      ];
    } else if (scene === "detail") {
      content = compactDetail(body);
    } else if (area === "connections" || scene === "response") {
      content = body.map((n) => n.type === "actions" && n.items.length === 2 ? { ...n, bar: "text-tools" } : n);
    } else if (scene === "history") {
      const tiles = body.find((n) => n.type === "gallery");
      if (tiles) content = body.map((n) => n.type === "list" && tiles.items.length === n.items.length ? { type: "collapsible", label: "全部记录", children: [n] } : n);
    }
    return { ...view, scene, children: [tabs, ...content] };
  }

  // ui/go/icons.js
  var paths = {
    palette: "M12 21a9 9 0 1 1 9-9c0 3-2 4-4.5 4H15a2 2 0 0 0-1.6 3.2c.8 1.1.3 1.8-1.4 1.8ZM7 11h.5M10 7.5h.5M14.5 7.5h.5M17 11h.5",
    image: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 0 0 .01",
    gallery: "M7 5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1ZM7 14l4-4 3 3 2-2 5 5M16 7h.2M3 7v12a2 2 0 0 0 2 2h12",
    edit: "M15 4l5 5M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16ZM14 21h7",
    history: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5M12 7v5l3 2",
    link: "M9 15l6-6M7 11l-2 2a4.3 4.3 0 0 0 6 6l2-2M11 7l2-2a4.3 4.3 0 0 1 6 6l-2 2",
    plugin: "M9 5a3 3 0 0 1 6 0v1h5v5a3 3 0 1 0 0 6v4H5v-5H4a3 3 0 1 1 0-6h1V6h4Z",
    phone: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM10 18.5h4",
    layers: "M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5",
    back: "M20 12H4m7-7-7 7 7 7",
    right: "m9 5 7 7-7 7",
    down: "m6 9 6 6 6-6",
    minus: "M5 12h14",
    add: "M5 12h14M12 5v14",
    expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
    shrink: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
    check: "m3.5 12.5 5.3 5.1L20.5 6",
    close: "m6 6 12 12M6 18 18 6",
    bluetooth: "M6 6l12 12-6 4V2l6 4L6 18",
    compare: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM12 4v16",
    reset: "M3 5v5h5M3 10a9 9 0 1 1 2.3 8",
    moon: "M20.8 14A9 9 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z",
    sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
    shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 11.8l2.4 2.4 4.6-5",
    info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.5",
    copy: "M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2",
    download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
    file: "M6 2h8l5 5v15H5V2ZM13 2v6h6M9 12h6M9 16h6",
    sliders: "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
    checklist: "M9 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-4M9 3h6v4H9ZM8 14l3 3 5-6",
    star: "M12 2l3 6.4 7 .9-5 5 1.2 7L12 18l-6.2 3.3 1.2-7-5-5 7-.9Z",
    globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z",
    spark: "M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6"
  };
  var alternate = { "generate-image": "image", clear: "close", delete: "close", refresh: "reset", save: "check", settings: "sliders", list: "right" };
  function icon(name) {
    var _a, _b;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", (_b = (_a = paths[name]) != null ? _a : paths[alternate[name]]) != null ? _b : paths.image);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.append(path);
    return svg;
  }

  // ui/go/render.js
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label2, symbol, run, cls = "") {
    const b = el("button", cls);
    b.type = "button";
    if (symbol) b.append(icon(symbol));
    if (label2) b.append(el("span", "", label2));
    b.onclick = run;
    return b;
  }
  var pressed = (node, selected) => node.setAttribute("aria-pressed", String(selected));
  var display = (opt) => typeof opt === "object" ? opt.label : opt;
  var rawValue = (opt) => typeof opt === "object" ? opt.value : opt;
  var keyFor = (n) => n.bind === "data.tabs.area" ? "navigation" : n.bind.slice("data.form.".length);
  var keyInput = (node) => {
    var _a;
    return (_a = node.bind) == null ? void 0 : _a.startsWith("data.form.apiKey_");
  };
  function fit(width2, count, maximum, min, gap) {
    return Math.max(1, Math.min(count, maximum, Math.floor((width2 + gap) / (min + gap))));
  }
  function compactField(node, width2, scale) {
    if (!node.compact) return {};
    const estimate = (str) => [...str].reduce((sum, c) => sum + (c.charCodeAt(0) < 128 ? 8 : 13), 0) * scale;
    let type = node.type;
    let need = type === "stepper" ? 148 : 120;
    if (type === "segmented") {
      const cell = Math.max(48, ...node.options.map((opt) => estimate(display(opt)) + 10));
      need = cell * node.options.length + 4;
      if (need > width2 - 2) {
        type = "select";
        need = 120;
      }
    }
    const inline = ["stepper", "select", "segmented"].includes(type) && Math.max(4 * 13 * scale, estimate(node.label)) + 4 + need <= width2 - 2;
    return { type, inline };
  }
  function stretch(field) {
    field.style.height = "auto";
    field.style.height = Math.min(
      field.scrollHeight + 2,
      Number(field.dataset.lines) * parseFloat(getComputedStyle(field).lineHeight) + 26
    ) + "px";
  }
  function drawPanel(root2, view, ui) {
    const { data, send: send2, form: form2, values: values2, textScale: textScale2, edit: edit2, pick: pick2, fold: fold2, inspect: inspect2 } = ui;
    const resolve = (v) => (v == null ? void 0 : v.$) ? v.$.split(".").slice(1).reduce((obj, k) => obj == null ? void 0 : obj[k], data) : v;
    const control = (node, width2) => {
      var _a, _b, _c;
      const layout = compactField(node, width2, textScale2);
      if (layout.type && layout.type !== node.type) node = { ...node, type: layout.type };
      const key = keyFor(node);
      const current = node.bind === "data.tabs.area" ? data.tabs.area : values2[key];
      const box = el("div", "field");
      if (node.compact) box.classList.add("dense-field");
      if (layout.inline) box.classList.add("inline-field");
      box.dataset.key = key;
      const title = el("label", "field-name", node.label + (node.required ? " *" : ""));
      title.htmlFor = ui.id + "-" + key;
      if (node.type !== "toggle") box.append(title);
      const put = (value2) => edit2(node, value2);
      if (node.type === "textField" || node.type === "number") {
        const area = node.multiline;
        const input = el(area ? "textarea" : "input", "box");
        input.id = title.htmlFor;
        if (area) {
          input.rows = (_a = node.minLines) != null ? _a : 1;
          input.dataset.lines = node.maxLines || 4;
        }
        if (node.type === "number") {
          input.type = "number";
          input.min = node.min;
          input.max = node.max;
          input.step = "any";
        }
        input.value = current != null ? current : "";
        input.placeholder = (_b = node.placeholder) != null ? _b : "";
        if (keyInput(node)) {
          if (ui.id === "compact") {
            input.type = "password";
            title.textContent = "API Key";
          }
          if (ui.keyHint && !input.placeholder.includes("留空")) input.placeholder = ui.keyHint;
        }
        input.autocomplete = "off";
        input.setAttribute("spellcheck", "false");
        input.oninput = () => {
          if (node.maxLength && [...input.value].length > node.maxLength)
            input.value = [...input.value].slice(0, node.maxLength).join("");
          if (keyInput(node)) {
            if (ui.mockKey) put(ui.mockKey(input.value));
            if (box.querySelector(".counter")) box.querySelector(".counter").textContent = input.value.length + "/" + node.maxLength;
            return;
          }
          put(node.type === "number" ? input.value === "" ? null : Number(input.value) : input.value);
        };
        box.append(input);
        if (node.maxLength) box.append(el("small", "counter", [...input.value].length + "/" + node.maxLength));
      } else if (node.type === "stepper") {
        const steps = el("div", "stepper box");
        const step = (i) => {
          const b = button("", i < 0 ? "minus" : "add", () => put(Number(values2[key]) + i));
          b.setAttribute("aria-label", (i < 0 ? "减少" : "增加") + node.label);
          b.disabled = i < 0 ? current <= node.min : current >= node.max;
          return b;
        };
        steps.append(step(-1), el("output", "", current), step(1));
        box.append(steps);
      } else if (node.type === "toggle") {
        const toggle = button(node.label, null, () => put(!values2[key]), "toggle");
        toggle.append(el("i"));
        pressed(toggle, current);
        box.append(toggle);
      } else if (node.type === "select") {
        const select = button(
          (_c = display(node.options.find((opt) => rawValue(opt) === current))) != null ? _c : "选择",
          null,
          () => pick2(node, put, root2),
          "select box"
        );
        select.id = title.htmlFor;
        select.append(icon("down"));
        box.append(select);
      } else if (node.type === "segmented") {
        const group = el("div", "segments");
        const length = node.compact ? node.options.length : fit(width2 - 8, node.options.length, 4, 80 * textScale2, 4);
        node.options.forEach((opt, i) => {
          if (i % length === 0) group.append(el("div", "segment-row"));
          const btn = button(display(opt), null, () => put(rawValue(opt)));
          btn.setAttribute("aria-label", node.label + " · " + display(opt));
          btn.dataset.value = rawValue(opt);
          pressed(btn, current === rawValue(opt));
          group.lastChild.append(btn);
        });
        box.append(group);
      }
      return box;
    };
    function render(node, width2 = ui.width) {
      var _a, _b, _c, _d, _e, _f;
      const children = (box, w = width2) => {
        for (const child of node.children) box.append(render(child, w));
        return box;
      };
      const click = (i) => send2(i.action, {}, root2);
      switch (node.type) {
        case "stack":
          return children(el("div", node.scene === "detail" ? "stack compact-detail" : "stack"));
        case "referenceRow": {
          const row = children(el("div", "reference-row"));
          const count = row.querySelector(".stepper");
          count.setAttribute("role", "group");
          count.setAttribute("aria-label", "生成张数");
          return row;
        }
        case "form": {
          const box = children(el("div", "form"));
          const submit = button(node.submitLabel, null, () => form2(node, root2), "primary");
          submit.dataset.submit = node.submit.id;
          box.append(submit);
          return box;
        }
        case "text":
          return el("p", (_a = node.tone) != null ? _a : node.style ? "heading" : "", node.text);
        case "codeBlock":
          return el("pre", "response-body", node.code);
        case "callout":
          return el("div", "callout " + node.tone, node.text);
        case "emptyState": {
          const empty = el("div", "empty");
          empty.append(icon(node.icon), el("b", "", node.title), el("p", "muted", node.message));
          return empty;
        }
        case "keyValue": {
          const info = el("div", "facts");
          for (const [k, v] of node.items) info.append(el("span", "muted", k), el("span", "", v));
          return info;
        }
        case "list": {
          const list = el("div", "list");
          for (const item of node.items) {
            const row = button("", item.icon, () => click(item), "item" + (item.subtitle ? " double" : ""));
            if (item.action) row.dataset.action = item.action.id;
            const head = el("div", "item-label");
            head.append(el("span", "", item.title));
            if (item.subtitle) head.append(el("small", "", item.subtitle));
            row.append(head);
            if (item.trailing) row.append(el("span", "trailing", item.trailing));
            if (item.action) row.append(icon("right"));
            row.title = [item.title, item.subtitle, item.trailing].filter(Boolean).join(" · ");
            list.append(row);
          }
          return list;
        }
        case "actions": {
          const stack = node.items.length > 2 || width2 < 2 * 136 * Math.max(1, textScale2) + 12;
          const container = el("div", node.bar ? "tools-row " + node.bar : stack ? "actions column" : "actions");
          for (const item of node.items) {
            const space = width2 / node.items.length;
            const tight = node.bar && space < item.label.length * 13 * textScale2 + (node.bar === "image-tools" ? 8 : 38);
            const short = { reference: "作参考", attach: "附加", download: "下载", copy: "复制", reuse: "复用" };
            const label2 = tight ? (_b = short[item.action.id]) != null ? _b : item.label : item.label;
            const b = button(label2, item.icon, () => click(item), node.bar ? "tool" : "action");
            if (node.bar) {
              b.title = item.label;
              b.setAttribute("aria-label", item.label);
            }
            b.dataset.action = item.action.id;
            container.append(b);
          }
          return container;
        }
        case "imageInfo": {
          const row = el("div", "image-info");
          const web = button("网页版", node.item.icon, () => click(node.item));
          web.dataset.action = node.item.action.id;
          web.title = node.hint;
          web.setAttribute("aria-label", node.item.label);
          const caption = [resolve(node.caption), node.text].filter(Boolean).join(" · ");
          row.append(el("span", "muted", caption), web);
          return row;
        }
        case "tabNav": {
          const tabs = el("div", "tabs");
          const cols = fit(width2, node.items.length, 4, 80 * textScale2, 0);
          node.items.forEach((item, i) => {
            if (i % cols === 0) tabs.append(el("div", "segment-row"));
            const b = button(item.label, null, () => click(item));
            b.dataset.action = item.action.id;
            pressed(b, node.active === item.action.id);
            tabs.lastChild.append(b);
          });
          return tabs;
        }
        case "collapsible": {
          const details = el("details", "fold");
          const summary = el("summary");
          const title = resolve(node.label);
          const id = title.split(" · ")[0];
          if (node.paired) {
            summary.title = node.label;
            summary.setAttribute("aria-label", node.label);
            summary.append(icon("image"), el("span", "", "参考图"), icon("down"));
          } else summary.append(el("span", "", title), icon("down"));
          details.open = (_c = fold2.get(id)) != null ? _c : !!node.expanded;
          details.ontoggle = () => {
            if (!details.isConnected) return;
            fold2.set(id, details.open);
            if (details.open) details.querySelectorAll("textarea").forEach(stretch);
            ui.measure();
          };
          details.append(summary, children(el("div", "stack"), width2 - 24));
          return details;
        }
        case "image":
        case "gallery": {
          const single = node.type === "image";
          const tiles = el("div", single ? "single" : "tiles");
          tiles.style.setProperty("--cols", fit(width2, 4, (_d = node.columns) != null ? _d : width2 >= 320 ? 3 : 2, 72, 8));
          for (const item of (_e = node.items) != null ? _e : [node]) {
            const src = resolve(item.src);
            const b = button("", null, () => item.action ? click(item) : inspect2(img.getAttribute("src"), root2), "tile");
            const img = el("img");
            if ((_f = item.src) == null ? void 0 : _f.$) img.dataset.picture = item.src.$.split(".").pop();
            if (src) img.src = src;
            img.alt = item.alt || "预览图";
            b.append(img);
            if (item.caption) b.append(el("small", "", resolve(item.caption)));
            tiles.append(b);
          }
          return tiles;
        }
        case "textField":
        case "number":
        case "select":
        case "toggle":
        case "stepper":
        case "segmented":
          return control(node, width2);
        default:
          return el("div", "callout warn", "预览器尚未适配此组件 · " + node.type);
      }
    }
    const content = render(view);
    root2.textContent = "";
    root2.append(content);
    root2.querySelectorAll("textarea").forEach(stretch);
  }
  function updateFields(roots, node, value2) {
    for (const root2 of roots) {
      const box = root2.querySelector('[data-key="' + keyFor(node) + '"]');
      if (!box) continue;
      const input = box.querySelector("input,textarea");
      if (input) {
        if (document.activeElement !== input) input.value = value2 != null ? value2 : "";
        if (input.tagName === "TEXTAREA") stretch(input);
        const counter = box.querySelector(".counter");
        if (counter) counter.textContent = [...input.value].length + "/" + node.maxLength;
      }
      const count = box.querySelector("output");
      if (count) {
        count.textContent = value2;
        count.previousElementSibling.disabled = value2 <= node.min;
        count.nextElementSibling.disabled = value2 >= node.max;
      }
      const toggle = box.querySelector(".toggle");
      if (toggle) pressed(toggle, value2);
      const select = box.querySelector(".select span");
      if (select) select.textContent = display(node.options.find((opt) => rawValue(opt) === value2));
      for (const b of box.querySelectorAll(".segments button")) pressed(b, b.dataset.value === value2);
    }
  }

  // ui/go/app.js
  var api;
  var root = document.querySelector("#studio");
  var retry = document.querySelector("#retry");
  var overlay = document.querySelector(".overlay");
  var message = document.querySelector("#message");
  var fold = /* @__PURE__ */ new Map();
  var size = (value2) => new TextEncoder().encode(JSON.stringify(value2)).length;
  var keySelector = '[data-key^="apiKey_"] input';
  var fields = (node) => {
    var _a;
    return node.bind ? [node] : ((_a = node.children) != null ? _a : []).reduce((a, n) => a.concat(fields(n)), []);
  };
  var frame;
  var values = {};
  var textScale = 1;
  var timer;
  var inFlight;
  var width;
  var dirty = /* @__PURE__ */ new Set();
  function notice(text) {
    clearTimeout(timer);
    message.textContent = text;
    message.hidden = false;
    timer = setTimeout(() => {
      message.hidden = true;
    }, 3200);
  }
  function close() {
    overlay.hidden = true;
    overlay.textContent = "";
  }
  function sheet(title) {
    const box = el("section", "sheet");
    const top = el("div", "sheet-heading");
    const cancel = button("", "close", close);
    cancel.setAttribute("aria-label", "关闭");
    top.append(el("b", "", title), cancel);
    box.append(top);
    overlay.append(box);
    overlay.hidden = false;
    return box;
  }
  function pick(node, put) {
    var _a, _b;
    const box = sheet(node.label);
    for (const opt of node.options) {
      const value2 = (_a = opt.value) != null ? _a : opt;
      const choice = button((_b = opt.label) != null ? _b : opt, null, () => {
        close();
        put(value2);
      }, "option");
      if (values[keyFor(node)] === value2) {
        choice.append(icon("check"));
        pressed(choice, true);
      }
      box.append(choice);
    }
  }
  function inspect(src) {
    if (!src) return notice("缩略图暂不可用，请查看原图。");
    const img = el("img", "large-image");
    img.src = src;
    img.alt = "缩略预览";
    sheet("缩略预览").append(img);
  }
  function edit(node, value2) {
    const key = keyFor(node);
    values[key] = value2;
    dirty.add(key);
    updateFields([root], node, value2);
    if (key === "auth") syncAuth();
    const label2 = [...root.querySelectorAll("summary span")].find((e) => e.textContent.startsWith("参数 · "));
    if (label2) label2.textContent = parameterLabel(fields(frame.view), values);
  }
  function syncAuth() {
    const secret = root.querySelector(keySelector);
    if (!secret) return;
    const none = values.auth === "none";
    secret.closest(".field").hidden = none;
    if (none) secret.value = "";
  }
  async function invoke(id, payload) {
    if (inFlight) return;
    if (size(payload) > 4096) return notice("本次输入超过 4 KiB，请缩短内容。");
    const token = {};
    inFlight = token;
    const watchdog = setTimeout(() => {
      if (token !== inFlight) return;
      retry.hidden = false;
      inFlight = null;
      notice("暂未收到响应，请先查看历史，避免重复提交。");
    }, 15e3);
    try {
      await api.invoke(id, payload);
    } catch (e) {
      retry.hidden = false;
      notice("操作未能确认，请刷新查看。");
    } finally {
      clearTimeout(watchdog);
      if (token === inFlight) inFlight = null;
    }
  }
  function form(node) {
    var _a, _b;
    const entry = {};
    const secret = root.querySelector(keySelector);
    for (const field of fields(node)) {
      const key = keyFor(field);
      const value2 = keyInput(field) ? (_a = secret == null ? void 0 : secret.value) != null ? _a : "" : (_b = values[key]) != null ? _b : null;
      if (field.required && !String(value2 != null ? value2 : "").trim()) {
        const input = document.getElementById("compact-" + key);
        const group = input == null ? void 0 : input.closest("details");
        if (group) group.open = true;
        input == null ? void 0 : input.focus();
        return notice("请填写" + field.label);
      }
      entry[field.bind] = value2;
    }
    const payload = { ...node.submit.args, values: entry };
    if (size(payload) > 4096) return notice("表单超过 4 KiB，请缩短内容。");
    if (inFlight) return;
    if (secret) secret.value = "";
    return invoke(node.submit.id, payload);
  }
  function send(action) {
    const payload = { ...action.args };
    if (dirty.size && ["create", "edit"].includes(frame.screen)) {
      payload.draft = {};
      for (const key of dirty) payload.draft["data.form." + key] = values[key];
    }
    return invoke(action.id, payload);
  }
  function paint(reset) {
    if (!(frame == null ? void 0 : frame.view)) return;
    width = root.clientWidth;
    const old = root.querySelector(keySelector);
    const offset = window.scrollY;
    drawPanel(root, compactView(frame.view, values), {
      id: "compact",
      width,
      textScale,
      data: frame,
      values,
      edit,
      pick,
      send,
      form,
      fold,
      inspect,
      measure() {
      }
    });
    const secret = root.querySelector(keySelector);
    if (old && old.id === (secret == null ? void 0 : secret.id)) secret.value = old.value;
    syncAuth();
    if (reset) window.scrollTo(0, 0);
    else window.scrollTo(0, offset);
  }
  function receive(data) {
    var _a;
    if (data == null ? void 0 : data.error) {
      retry.hidden = false;
      root.textContent = "";
      root.append(el("p", "callout warn", data.error));
      frame = null;
      return;
    }
    if (!(data == null ? void 0 : data.view)) return;
    retry.hidden = true;
    const reset = (frame == null ? void 0 : frame.stamp) !== data.stamp;
    if (!reset && JSON.stringify(data.view) === JSON.stringify(frame.view)) {
      frame = data;
      for (const img of root.querySelectorAll("[data-picture]")) {
        const src = (_a = data.pictures) == null ? void 0 : _a[img.dataset.picture];
        if (src && img.src !== src) img.src = src;
      }
      const label2 = root.querySelector(".image-info .muted");
      const info = compactView(frame.view, values).children.find((n) => n.type === "imageInfo");
      if (label2 && info) label2.textContent = [data.preview, info.text].filter(Boolean).join(" · ");
      return;
    }
    if (reset) {
      fold.clear();
      dirty.clear();
      close();
    }
    frame = data;
    const draft = { ...data.form };
    for (const k of dirty) if (Object.prototype.hasOwnProperty.call(draft, k)) draft[k] = values[k];
    values = draft;
    paint(reset);
  }
  function theme(t) {
    if (!t) return;
    document.body.dataset.theme = t.dark ? "dark" : "light";
    const scale = Math.min(3, Math.max(0.5, Number(t.textScale) || 1));
    if (textScale !== scale) {
      textScale = scale;
      paint(false);
    }
  }
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  window.addEventListener("resize", () => {
    if (width !== root.clientWidth) paint(false);
    else root.querySelectorAll("textarea").forEach(stretch);
  });
  window.startImageStudio((bridge, initialTheme, initialData) => {
    api = bridge;
    retry.onclick = () => invoke("reconnect", {});
    theme(initialTheme);
    receive(initialData);
    api.onTheme(theme);
    api.onPatch((p) => receive(p.data));
    setTimeout(() => {
      if (!frame) {
        retry.hidden = false;
        root.textContent = "正在等待主机数据，请刷新或改用原生面板。";
      }
    }, 4500);
  });
})();
