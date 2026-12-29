window.__ModuleLoader__.load({ id: "dsh-image-gen", factory(require) { const module = { exports: {} };
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ui/plugin.jsx
var plugin_exports = {};
__export(plugin_exports, {
  default: () => plugin_default
});
module.exports = __toCommonJS(plugin_exports);
var import_react7 = __toESM(require("react"), 1);

// ui/Studio.jsx
var import_react5 = __toESM(require("react"), 1);

// lib/venice.js
function veniceLabel(model, specs) {
  const spec = specs?.[model];
  if (!spec) return model;
  const limit = spec.constraints.maxInputImages;
  return (limit ? limit === 1 ? "单图编辑" : "编辑 ≤" + limit + " 张" : "文生图") + " · " + model;
}
function veniceCapabilities(spec, refs) {
  const edit = spec?.type === "inpaint";
  const c = spec?.constraints ?? {};
  const fields = {};
  const defaults = {};
  const limits = {};
  if (c.aspectRatios?.length && (!edit || refs > 1 || c.singleImageAspectRatio)) {
    fields.ratio = c.aspectRatios;
    if (c.defaultAspectRatio) defaults.ratio = c.defaultAspectRatio;
  }
  if (c.resolutions?.length) {
    fields.area = c.resolutions;
    if (c.defaultResolution) defaults.area = c.defaultResolution;
  }
  if (c.qualities?.length) {
    fields.quality = c.qualities;
    if (c.defaultQuality) defaults.quality = c.defaultQuality;
  }
  if (!edit) {
    if (!fields.ratio && !fields.area && c.widthHeightDivisor) {
      limits.size = { divisor: c.widthHeightDivisor, max: 1280 };
      fields.size = ["1024x1024", "1280x768", "768x1280"].filter(
        (s) => s.split("x").every((v) => Number(v) % c.widthHeightDivisor === 0)
      );
    }
    if (c.steps?.max) {
      fields.steps = "integer";
      limits.steps = { min: 1, max: c.steps.max };
      fields.cfg_scale = "number";
      limits.cfg_scale = { min: 0, exclusiveMin: true, max: 20 };
    }
    fields.seed = "integer";
    limits.seed = { min: -999999999, max: 999999999 };
    fields.negative_prompt = "text";
    limits.negative_prompt = { max: Math.min(c.promptCharacterLimit ?? 1500, 7500) };
    if (spec?.supportsWebSearch) fields.enable_web_search = [true, false];
  }
  fields.output_format = ["png", "jpeg", "webp"];
  if (c.supportsTransparentBackground) fields.background = ["opaque", "transparent"];
  fields.prompt_extend = [true, false];
  if (spec?.supportsOptimizePromptThinking) fields.thinking_mode = [true, false];
  return {
    protocol: "venice",
    count: edit ? 1 : 4,
    required: edit,
    maxRefs: edit ? c.maxInputImages : 0,
    length: c.promptCharacterLimit ?? 1500,
    mask: false,
    fields,
    defaults,
    limits
  };
}

// lib/catalog.js
var providers = {
  gpt: {
    label: "GPT Image",
    base: "https://api.openai.com/v1",
    models: [
      "gpt-image-2.6-flare",
      "gpt-image-2.6-sunburst",
      "gpt-image-2.5-flare",
      "gpt-image-2.5-sunburst",
      "gpt-image-2",
      "gpt-image-1.5",
      "gpt-image-1",
      "gpt-image-1-mini"
    ]
  },
  minimax: {
    label: "MiniMax",
    base: "https://api.minimax.cn/v1",
    models: ["MiniMax-H3-Image", "MiniMax-H3-Image-Highspeed", "image-01", "image-01-live"]
  },
  seedream: {
    label: "Seedream",
    base: "https://ark.cn-beijing.volces.com/api/v3",
    models: [
      "doubao-seedream-5-5-261028",
      "doubao-seedream-5-0-pro-260628",
      "doubao-seedream-5-0-flash-260915",
      "doubao-seedream-5-0-260128",
      "doubao-seedream-4-5-251128",
      "doubao-seedream-4-0-250828"
    ]
  },
  wan: {
    label: "万相 Wan",
    base: "https://dashscope.aliyuncs.com/api/v1",
    models: [
      "wan2.7-image",
      "wan2.7-image-pro",
      "wan2.6-t2i",
      "wan2.6-image",
      "wan2.5-t2i-preview",
      "wan2.2-t2i-plus",
      "wan2.2-t2i-flash",
      "wanx2.1-t2i-turbo",
      "wanx2.1-t2i-plus"
    ]
  },
  gemini: {
    label: "Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta",
    auth: "google",
    models: ["gemini-3.1-flash-image", "gemini-3-pro-image", "gemini-2.5-flash-image"]
  },
  venice: { label: "Venice", base: "https://api.venice.ai/api/v1", models: [] },
  grok: {
    label: "Grok Imagine",
    base: "https://api.grok.com/v1",
    models: ["grok-imagine-image-2.0", "grok-imagine-image", "grok-imagine-image-quality"]
  },
  relay: { label: "中转站 · Images", base: "", models: ["gpt-image-2", "gpt-image-1.5", "gpt-image-1"] },
  chat: { label: "中转站 · Chat", base: "", models: ["gemini-3.1-flash-image", "gemini-3-pro-image"] }
};
var labels = {
  size: "尺寸",
  ratio: "画幅",
  area: "分辨率",
  quality: "画质",
  background: "背景",
  output_format: "文件格式",
  response_format: "返回方式",
  output_compression: "压缩质量",
  seed: "随机种子",
  steps: "采样步数",
  cfg_scale: "提示词引导强度（CFG）",
  enable_web_search: "联网搜索（可能额外收费）",
  watermark: "水印",
  prompt_extend: "提示词增强",
  negative_prompt: "反向提示词",
  optimize: "提示词优化",
  thinking_mode: "思考模式",
  input_fidelity: "输入保真度",
  complexity: "推理强度",
  async: "异步任务",
  sequential: "连续组图",
  modalities: "请求图文输出",
  moderation: "审核级别",
  n: "张数"
};
var formats = ["png", "jpeg", "webp"];
var background = ["auto", "opaque", "transparent"];
var response = ["url", "b64_json"];
var ratios = ["1:1", "3:2", "2:3", "16:9", "9:16", "4:3", "3:4", "21:9"];
var squares = ["1024x1024", "1536x1024", "1024x1536"];
var gptSizes = ["auto", ...squares];
var wanSizes = ["1280x1280", "1712x960", "960x1712", "1472x1120", "1120x1472"];
var levels = ["low", "medium", "high"];
var flag = [true, false];
function fitsH3Base64({ size, area = "4K", output_format, n = 1 }) {
  const pixels = size && size !== "auto" ? String(size).split("x").reduce((a, b) => a * b) : (parseInt(area, 10) * 1024) ** 2;
  return n * pixels <= (output_format === "png" ? 2e7 : 8e7);
}
function capabilities(kind, model, refs = 0, opts = {}, spec) {
  if (kind === "venice") return veniceCapabilities(spec, refs);
  let count = 10, maxRefs = 16, required = false, length = 32e3;
  let fields = {};
  let defaultResponse;
  if (kind === "gpt" || kind === "relay") {
    const extended = /gpt-image-2\.[56]/i.test(model);
    fields = {
      size: gptSizes,
      quality: ["auto", ...levels, ...extended ? ["xhigh", "max"] : []],
      output_format: formats,
      background,
      output_compression: "compression",
      moderation: ["auto", "low"]
    };
    if (extended) fields.complexity = levels;
    if (refs && !/gpt-image-2/i.test(model)) fields.input_fidelity = ["high", "low"];
    if (kind === "relay")
      Object.assign(fields, { response_format: response, seed: "integer", negative_prompt: "text" });
  } else if (kind === "minimax") {
    if (/^image-01(-live)?$/i.test(model)) defaultResponse = "base64";
    if (/^MiniMax-H3-Image(-Highspeed)?$/i.test(model)) defaultResponse = fitsH3Base64(opts) ? "b64_json" : "url";
    if (/image-01/i.test(model)) {
      maxRefs = /image-01-live/i.test(model) ? 0 : 1;
      count = 9;
      length = 1500;
      fields = {
        ...maxRefs && { size: squares },
        ratio: maxRefs ? ratios : ratios.slice(0, -1),
        response_format: ["url", "base64"],
        seed: "integer",
        prompt_extend: flag,
        watermark: flag
      };
    } else {
      length = 7e3;
      fields = {
        size: ["auto", ...squares],
        ratio: ["auto", ...ratios],
        area: ["1K", "2K", "4K"],
        output_format: formats,
        response_format: response,
        output_compression: "compression",
        watermark: flag
      };
      if (!refs) fields.prompt_extend = flag;
    }
  } else if (kind === "seedream") {
    const newer = /5[.-](5|0[-.](pro|flash))/i.test(model);
    const older = /4[.-][05]/i.test(model);
    count = newer ? 1 : 15 - refs;
    maxRefs = newer ? 10 : 14;
    fields = {
      size: newer ? ["2K", "1.5K", "1K"] : older ? ["2K", "4K", .../4[.-]0/.test(model) ? ["1K"] : []] : ["2K", "3K"],
      response_format: response,
      watermark: flag,
      optimize: /5[.-]5|flash|4[.-]5/i.test(model) ? ["standard"] : ["standard", "fast"]
    };
    if (!older) fields.output_format = ["png", "jpeg"];
    if (newer || /^ep-/.test(model))
      fields.background = /5[.-]0[-.](pro|flash)/i.test(model) ? refs === 1 ? ["opaque", "transparent"] : ["opaque"] : background;
  } else if (kind === "wan") {
    const modern = /2[.-]7/.test(model);
    const legacy = /wanx|wan2[.-][125]-/i.test(model);
    count = 4;
    length = modern ? 5e3 : 2e3;
    maxRefs = legacy || /t2i/i.test(model) ? 0 : modern ? 9 : 4;
    required = /2[.-]6-image/.test(model);
    const sizes = required ? ["1K", "2K", ...wanSizes] : legacy && !/2[.-]5/.test(model) ? ["1024x1024", "1280x1280", "1280x720", "720x1280"] : wanSizes;
    fields = {
      size: modern ? ["2K", "1K", ...!refs && /pro/i.test(model) && !opts.sequential ? ["4K"] : [], ...wanSizes] : sizes,
      seed: "integer",
      watermark: flag
    };
    if (modern) {
      fields.sequential = flag;
      if (opts.sequential) count = 12;
      if (!refs && !opts.sequential) fields.thinking_mode = flag;
    } else Object.assign(fields, { negative_prompt: "text", prompt_extend: flag });
    if (!legacy) fields.async = flag;
  } else if (kind === "gemini") {
    count = 1;
    maxRefs = 14;
    fields = { ratio: [...ratios, "4:5", "5:4"] };
    if (!model.includes("2.5")) fields.area = ["1K", "2K", "4K"];
  } else if (kind === "grok") {
    const image2 = /^grok-imagine-image-2\.0(?:-|$)/i.test(model);
    maxRefs = 5;
    fields = {
      area: image2 ? ["1K", "1.5K", "2K"] : ["1K", "2K"],
      response_format: response
    };
    if (refs !== 1) fields.ratio = ["auto", ...ratios, "1:2", "2:1", "9:19.5", "19.5:9", "9:20", "20:9", "5:2"];
    if (image2) fields.quality = ["auto", "low", "medium"];
  } else if (kind === "chat") {
    count = 1;
    fields = { ratio: ratios, area: ["1K", "2K", "4K"], modalities: flag };
  }
  return { count, maxRefs, required, fields, length, mask: kind === "gpt" || kind === "relay", defaultResponse };
}
var GENERATE = "image_gen_generate";
var NODE = "dsh-image-gen-result";
var MARK = "图片生成 · 仅本次\n";
var idPattern = /^[a-f0-9]{32}$/;

// ui/shared.jsx
var import_react = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");
var root = new URL("api/dsh-image-gen/", document.baseURI);
var responseURL = (id, stage) => new URL("responses/" + id + "/" + stage, root).href;
var srcFor = (id, preview = false) => idPattern.test(id) ? new URL((preview ? "preview/" : "media/") + id, root).href : void 0;
async function api(route, body, signal) {
  const res = await fetch(new URL(route, root), {
    signal,
    credentials: "same-origin",
    cache: "no-store",
    ...body !== void 0 && {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) {
    const error = new Error(result?.error ?? "插件服务不可用（HTTP " + res.status + "）");
    error.recordId = result?.recordId;
    throw error;
  }
  return result;
}
var paths = {
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
  code: "m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",
  art: "M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8M3 17l5-5 5 5 3-3 5 5M18 2q.5 4 4 4-3.5.5-4 4-.5-3.5-4-4 3.5 0 4-4Z",
  link: "M8 12a5 5 0 0 1 5-5h4a5 5 0 0 1 0 10h-2M16 12a5 5 0 0 1-5 5H7a5 5 0 1 1 0-10h2",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M6 18 18 6",
  history: "M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l4 2",
  down: "m6 9 6 6 6-6",
  back: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  sliders: "M4 7h8m4 0h4M4 17h3m4 0h9M16 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  check: "m5 12 4 4L19 6",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  magic: "m3 18 12-12 3 3L6 21zM11 10l3 3M6 3v5M3.5 5.5h5M19 14v6m-3-3h6M19 2v2m-1-1h2",
  edit: "m15 5 4 4M4 20l4-1L21 6l-3-3L5 16z",
  stack: "m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  eye: "M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  shield: "M12 3 4 6v5q0 7 8 11 8-4 8-11V6zM9 12l2 2 4-5",
  spin: "M21 12a9 9 0 1 1-9-9"
};
function Icon({ name: name2 = "art", size = 16, className = "" }) {
  return /* @__PURE__ */ import_react.default.createElement(
    "svg",
    {
      width: size,
      height: size,
      className: className + (name2 === "spin" ? " ig-spin" : ""),
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.75",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ import_react.default.createElement("path", { d: paths[name2] })
  );
}
function Btn({ title: title2, icon, children, className = "", ...props }) {
  return /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      title: title2,
      "aria-label": title2,
      className: "ig-btn " + (!children ? "ig-square " : "") + className,
      ...props
    },
    icon && /* @__PURE__ */ import_react.default.createElement(Icon, { name: icon }),
    children
  );
}
function ErrorLine({ error }) {
  return error ? /* @__PURE__ */ import_react.default.createElement("div", { className: "ig-error", role: "alert" }, error) : null;
}
function Field({ label, children, wide }) {
  return /* @__PURE__ */ import_react.default.createElement("label", { className: "ig-field" + (wide ? " ig-wide" : "") }, /* @__PURE__ */ import_react.default.createElement("span", null, label), children);
}
function Copy({ text, label = "复制提示词" }) {
  const [status, set] = (0, import_react.useState)("");
  return /* @__PURE__ */ import_react.default.createElement(
    Btn,
    {
      icon: status === "已复制" ? "check" : "copy",
      title: status || label,
      className: "ig-quiet",
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("已复制");
        } catch {
          set("复制失败");
        }
        setTimeout(() => set(""), 1800);
      }
    },
    status
  );
}
function Viewer({ items, index, close, useImage }) {
  const dialog = (0, import_react.useRef)();
  const [i, set] = (0, import_react.useState)(index);
  const item = items[i];
  const prev = () => set((v) => (v + items.length - 1) % items.length);
  const next = () => set((v) => (v + 1) % items.length);
  (0, import_react.useEffect)(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (0, import_react_dom.createPortal)(
    /* @__PURE__ */ import_react.default.createElement(
      "dialog",
      {
        className: "ig ig-view",
        ref: dialog,
        "aria-label": "原图预览",
        onCancel: close,
        onClick: (e) => {
          if (e.target === dialog.current) close();
        },
        onKeyDown: (e) => {
          if (e.key === "ArrowLeft") prev();
          if (e.key === "ArrowRight") next();
        }
      },
      /* @__PURE__ */ import_react.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react.default.createElement("strong", null, "原图预览"), /* @__PURE__ */ import_react.default.createElement("span", { className: "ig-grow" }, i + 1, " / ", items.length, "　", item.size), useImage && /* @__PURE__ */ import_react.default.createElement(
        Btn,
        {
          icon: "plus",
          onClick: () => {
            useImage(item);
            close();
          }
        },
        "用作参考"
      ), /* @__PURE__ */ import_react.default.createElement("a", { href: srcFor(item.id), download: item.name, className: "ig-btn" }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "download" }), "下载"), /* @__PURE__ */ import_react.default.createElement(Btn, { icon: "close", title: "关闭预览", onClick: close })),
      /* @__PURE__ */ import_react.default.createElement("div", { className: "ig-lightbox" }, items.length > 1 && /* @__PURE__ */ import_react.default.createElement(Btn, { title: "上一张", icon: "back", onClick: prev }), /* @__PURE__ */ import_react.default.createElement("img", { key: item.id, src: srcFor(item.id), alt: "原图 " + (i + 1) }), items.length > 1 && /* @__PURE__ */ import_react.default.createElement(Btn, { title: "下一张", icon: "next", onClick: next }))
    ),
    document.body
  );
}
function Picture({ item, i, open, useImage }) {
  const [failed, set] = (0, import_react.useState)(false);
  const src = srcFor(item.id);
  if (failed) return /* @__PURE__ */ import_react.default.createElement(ErrorLine, { error: "原图已移动、删除或无法解码。" });
  return /* @__PURE__ */ import_react.default.createElement("figure", { className: "ig-picture" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "ig-img", onClick: open, title: "查看原图" }, /* @__PURE__ */ import_react.default.createElement("img", { src, loading: "lazy", onError: () => set(true), alt: "生成的图片 " + (i + 1) })), /* @__PURE__ */ import_react.default.createElement("figcaption", { className: "ig-row" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "ig-grow" }, item.size ?? item.name?.split(".").pop()?.toUpperCase()), useImage && /* @__PURE__ */ import_react.default.createElement(Btn, { className: "ig-quiet", icon: "plus", title: "用作参考图", onClick: () => useImage(item) }), /* @__PURE__ */ import_react.default.createElement(
    "a",
    {
      className: "ig-btn ig-square ig-quiet",
      href: src,
      download: item.name,
      title: "下载原图",
      "aria-label": "下载原图"
    },
    /* @__PURE__ */ import_react.default.createElement(Icon, { name: "download" })
  )));
}
function Gallery({ result, useImage }) {
  const [index, set] = (0, import_react.useState)(null);
  const good = result.images.filter((item) => item && idPattern.test(item.id));
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "ig-grid " + (good.length === 1 ? "ig-single" : "") }, good.map((item, i) => /* @__PURE__ */ import_react.default.createElement(Picture, { key: item.id, item, i, useImage, open: () => set(i) }))), result.images.map((img, i) => /* @__PURE__ */ import_react.default.createElement(ErrorLine, { key: i, error: img?.error })), result.notice && /* @__PURE__ */ import_react.default.createElement("p", { className: "ig-note" }, result.notice), index !== null && good[index] && /* @__PURE__ */ import_react.default.createElement(Viewer, { items: good, index, useImage, close: () => set(null) }));
}

// ui/Connections.jsx
var import_react2 = __toESM(require("react"), 1);
function blank(kind = "gpt") {
  const p = providers[kind];
  return {
    kind,
    name: p.label,
    base: p.base,
    auth: p.auth ?? "bearer",
    edits: "multipart",
    path: "",
    models: p.base ? p.models.slice(0, 1) : []
  };
}
function Form({ current, save, cancel }) {
  const [draft, set] = (0, import_react2.useState)(current ?? blank());
  const [manual, edit] = (0, import_react2.useState)("");
  const [fetched, replace] = (0, import_react2.useState)([]);
  const [error, fail] = (0, import_react2.useState)("");
  const [busy, work] = (0, import_react2.useState)(false);
  const [reveal, show] = (0, import_react2.useState)(false);
  const [filter, search] = (0, import_react2.useState)("");
  const patch = (fields) => set((prev) => ({ ...prev, ...fields }));
  const provider = providers[draft.kind];
  const same = current?.base === draft.base && current?.auth === draft.auth;
  const venice = draft.kind === "venice";
  const discover = (source, publicOnly = false) => act(async () => {
    const { id, revision, base, kind, auth, key } = source;
    const request = publicOnly ? { kind, base, auth: "none" } : { id, revision, base, kind, auth, key: key?.trim() };
    const { models, specs } = await api("models", { draft: request });
    if (kind === "venice") {
      const defaults = ["image", "inpaint"].map((type) => models.find((m) => specs[m].type === type)).filter(Boolean);
      patch({ specs, models: source.models.length ? source.models : defaults });
    }
    replace(models);
    search("");
  });
  const choices = [.../* @__PURE__ */ new Set([...fetched, ...provider.models])].filter(
    (m) => !draft.models.includes(m) && m.toLowerCase().includes(filter.toLowerCase())
  );
  function changeKind(kind) {
    const next = blank(kind);
    set({ ...next, id: current?.id, revision: current?.revision });
    replace([]);
    edit("");
    fail("");
    show(false);
    if (kind === "venice") discover(next, true);
  }
  const add = (ids) => patch({ models: [.../* @__PURE__ */ new Set([...draft.models, ...ids])] });
  const pending = manual.split(/[\s,，]+/).filter(Boolean);
  async function act(fn) {
    if (busy) return;
    fail("");
    work(true);
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      work(false);
    }
  }
  return /* @__PURE__ */ import_react2.default.createElement(
    "form",
    {
      className: "ig-stack",
      onSubmit: (e) => {
        e.preventDefault();
        const models = [.../* @__PURE__ */ new Set([...draft.models, ...pending])];
        act(
          () => save({
            ...draft,
            key: draft.key?.trim(),
            models,
            ...venice && { specs: Object.fromEntries(models.map((m) => [m, draft.specs?.[m]])) },
            action: "save"
          })
        );
      }
    },
    /* @__PURE__ */ import_react2.default.createElement("header", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement(Btn, { className: "ig-quiet", title: "返回连接", icon: "back", onClick: cancel, disabled: busy }), /* @__PURE__ */ import_react2.default.createElement("strong", null, current ? "编辑连接" : "添加连接")),
    /* @__PURE__ */ import_react2.default.createElement("fieldset", { className: "ig-stack", disabled: busy }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-pair" }, /* @__PURE__ */ import_react2.default.createElement(Field, { label: "接口协议" }, /* @__PURE__ */ import_react2.default.createElement("select", { value: draft.kind, onChange: (e) => changeKind(e.target.value) }, Object.entries(providers).map(([k, p]) => /* @__PURE__ */ import_react2.default.createElement("option", { value: k, key: k }, p.label)))), /* @__PURE__ */ import_react2.default.createElement(Field, { label: "连接名称" }, /* @__PURE__ */ import_react2.default.createElement(
      "input",
      {
        required: true,
        maxLength: 60,
        value: draft.name,
        onChange: (e) => patch({ name: e.target.value })
      }
    ))), /* @__PURE__ */ import_react2.default.createElement(Field, { label: "接口地址 · Base URL" }, /* @__PURE__ */ import_react2.default.createElement(
      "input",
      {
        type: "url",
        required: true,
        value: draft.base,
        placeholder: "https://example.com/v1",
        onChange: (e) => {
          patch({ base: e.target.value, ...venice && { specs: void 0 } });
          replace([]);
        }
      }
    )), /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, venice ? "自动读取文生图和编辑模型，各预选首个可用模型。可搜索添加，保存后按所选模型显示参数。" : draft.kind === "grok" ? "使用 xAI API Key，支持文生图和最多五张参考图编辑。" : draft.kind === "wan" ? "支持百炼地域或工作空间专属地址，保留 /api/v1。" : draft.kind === "minimax" ? "国际站可填 https://api.minimax.io/v1。" : draft.kind === "relay" ? "适用于 /images/generations 及 /images/edits。" : draft.kind === "chat" ? "适用于 /chat/completions 返回的图片或 Markdown 图片。" : "中转站也可使用此协议，按服务商要求填写版本路径。"), draft.auth !== "none" && /* @__PURE__ */ import_react2.default.createElement(Field, { label: "API Key" }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement(
      "input",
      {
        type: reveal ? "text" : "password",
        autoComplete: "off",
        className: "ig-grow",
        spellCheck: false,
        required: !(same && current.hasKey),
        value: draft.key ?? "",
        onChange: (e) => patch({ key: e.target.value }),
        placeholder: same && current.hasKey ? "已保存，留空保持不变" : "由 DSH 凭据服务保存"
      }
    ), /* @__PURE__ */ import_react2.default.createElement(
      Btn,
      {
        title: reveal ? "隐藏密钥" : "显示密钥",
        icon: "eye",
        "aria-pressed": reveal,
        onClick: () => show((v) => !v)
      }
    ))), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-stack ig-tight" }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement("b", { className: "ig-grow" }, "可用模型"), /* @__PURE__ */ import_react2.default.createElement("span", { className: "ig-note" }, "首个为默认")), draft.models.map((model, i) => /* @__PURE__ */ import_react2.default.createElement("div", { key: model, className: "ig-row ig-model-tag" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "ig-grow" }, venice && !draft.specs?.[model] ? "待核对 · " + model : veniceLabel(model, draft.specs)), i > 0 && /* @__PURE__ */ import_react2.default.createElement(
      Btn,
      {
        className: "ig-quiet",
        onClick: () => patch({ models: [model, ...draft.models.filter((m) => m !== model)] })
      },
      "置顶"
    ), /* @__PURE__ */ import_react2.default.createElement(
      Btn,
      {
        className: "ig-quiet",
        title: "移除 " + model,
        icon: "close",
        onClick: () => patch({ models: draft.models.filter((m) => m !== model) })
      }
    ))), !venice && /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement(
      "input",
      {
        className: "ig-grow",
        "aria-label": "自定义模型 ID",
        placeholder: "输入模型 ID，多个用逗号分隔",
        value: manual,
        onChange: (e) => edit(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            add(pending);
            edit("");
          }
        }
      }
    ), /* @__PURE__ */ import_react2.default.createElement(
      Btn,
      {
        title: "添加模型",
        disabled: !pending.length,
        icon: "plus",
        onClick: () => {
          add(pending);
          edit("");
        }
      }
    )), venice && draft.models.some((m) => !draft.specs?.[m]) && /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, "请重新读取模型目录，移除已下线或不在目录中的模型。"), fetched.length > 8 && /* @__PURE__ */ import_react2.default.createElement("input", { value: filter, placeholder: "搜索站点模型", onChange: (e) => search(e.target.value) }), /* @__PURE__ */ import_react2.default.createElement("select", { "aria-label": "添加预设模型", value: "", onChange: (e) => add([e.target.value]) }, /* @__PURE__ */ import_react2.default.createElement("option", { value: "", disabled: true }, venice ? "添加 Venice 图片模型" : fetched.length ? "从站点和预设中添加" : "从预设中添加模型"), choices.map((m) => /* @__PURE__ */ import_react2.default.createElement("option", { key: m, value: m }, veniceLabel(m, draft.specs)))), /* @__PURE__ */ import_react2.default.createElement(
      Btn,
      {
        className: "ig-quiet",
        disabled: !draft.base || draft.auth !== "none" && !draft.key && !same && !(venice && draft.base === provider.base),
        onClick: () => discover(draft, venice && draft.base === provider.base && !draft.key && !same)
      },
      venice && busy ? "正在处理…" : "从站点读取模型",
      fetched.length ? "（" + fetched.length + "）" : ""
    )), /* @__PURE__ */ import_react2.default.createElement("details", { className: "ig-details", hidden: draft.kind === "grok" }, /* @__PURE__ */ import_react2.default.createElement("summary", null, "高级连接选项", /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "down" })), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-stack" }, /* @__PURE__ */ import_react2.default.createElement(Field, { label: "鉴权" }, /* @__PURE__ */ import_react2.default.createElement("select", { value: draft.auth, onChange: (e) => patch({ auth: e.target.value, key: "" }) }, /* @__PURE__ */ import_react2.default.createElement("option", { value: "bearer" }, "Authorization · Bearer"), /* @__PURE__ */ import_react2.default.createElement("option", { value: "google" }, "x-goog-api-key"), /* @__PURE__ */ import_react2.default.createElement("option", { value: "key" }, "api-key"), /* @__PURE__ */ import_react2.default.createElement("option", { value: "xkey" }, "x-api-key"), /* @__PURE__ */ import_react2.default.createElement("option", { value: "none" }, "无需密钥"))), ["gpt", "relay"].includes(draft.kind) && /* @__PURE__ */ import_react2.default.createElement(Field, { label: "编辑接口" }, /* @__PURE__ */ import_react2.default.createElement("select", { value: draft.edits, onChange: (e) => patch({ edits: e.target.value }) }, /* @__PURE__ */ import_react2.default.createElement("option", { value: "multipart" }, "表单上传（multipart）"), /* @__PURE__ */ import_react2.default.createElement("option", { value: "json" }, "JSON（images 数组）"))), !venice && /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement(Field, { label: "固定请求路径（可选）" }, /* @__PURE__ */ import_react2.default.createElement(
      "input",
      {
        value: draft.path,
        placeholder: "/images/generations",
        onChange: (e) => patch({ path: e.target.value })
      }
    )), /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, "留空按协议自动选择。填写后固定拼接在接口地址之后，生成和编辑共用。")))), /* @__PURE__ */ import_react2.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement(Btn, { className: "ig-grow", onClick: cancel }, "取消"), /* @__PURE__ */ import_react2.default.createElement(Btn, { type: "submit", icon: busy ? "spin" : "check", className: "ig-primary ig-grow" }, "保存连接")))
  );
}
function Storage({ config, pickDirectory }) {
  const [active, setActive] = (0, import_react2.useState)(config);
  const [draft, setDraft] = (0, import_react2.useState)(config.directory ?? "");
  const [busy, work] = (0, import_react2.useState)(false);
  const [error, fail] = (0, import_react2.useState)("");
  const [saved, done] = (0, import_react2.useState)(false);
  function sync(data) {
    setActive(data);
    setDraft(data.directory);
  }
  (0, import_react2.useEffect)(() => {
    const ctrl = new AbortController();
    work(true);
    api("storage", void 0, ctrl.signal).then(sync).catch(() => {
      if (!ctrl.signal.aborted) fail("无法读取保存位置。如果刚更新插件，请完全退出并重启 DSH。");
    }).finally(() => {
      if (!ctrl.signal.aborted) work(false);
    });
    return () => ctrl.abort();
  }, []);
  function edit(value) {
    setDraft(value);
    fail("");
    done(false);
  }
  async function pick() {
    work(true);
    try {
      const path = await pickDirectory();
      if (typeof path === "string" && path) edit(path);
    } catch {
      fail("无法打开目录选择器，请直接输入本机文件夹的绝对路径。");
    } finally {
      work(false);
    }
  }
  async function save() {
    work(true);
    fail("");
    try {
      sync(await api("storage", { directory: draft === active.defaultDirectory ? "" : draft.trim() }));
      done(true);
    } catch (e) {
      fail(e.message);
    } finally {
      work(false);
    }
  }
  const changed = draft.trim() !== active.directory;
  const disabled = busy || !active.defaultDirectory;
  return /* @__PURE__ */ import_react2.default.createElement("section", { className: "ig-box ig-stack ig-tight ig-storage", "aria-label": "图片保存位置" }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement("b", { className: "ig-grow" }, "图片保存位置"), /* @__PURE__ */ import_react2.default.createElement(Copy, { text: active.directory, label: "复制当前目录" })), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement(
    "input",
    {
      className: "ig-grow",
      "aria-label": "图片保存目录",
      placeholder: "输入本机绝对路径",
      spellCheck: false,
      value: draft,
      disabled,
      onChange: (e) => edit(e.target.value)
    }
  ), /* @__PURE__ */ import_react2.default.createElement(Btn, { disabled, icon: "folder", onClick: pick }, "选择文件夹")), /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, "侧栏和会话共用此目录。保存时可新建文件夹，已有图片保留在原位置。"), changed && /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, "当前目录　", active.directory), /* @__PURE__ */ import_react2.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row ig-storage-buttons" }, /* @__PURE__ */ import_react2.default.createElement(
    Btn,
    {
      className: "ig-quiet",
      disabled: disabled || draft === active.defaultDirectory,
      onClick: () => edit(active.defaultDirectory)
    },
    "恢复默认"
  ), /* @__PURE__ */ import_react2.default.createElement("span", { className: "ig-note ig-grow", role: "status" }, saved && "已保存"), /* @__PURE__ */ import_react2.default.createElement(Btn, { className: "ig-primary", disabled: disabled || !changed || !draft.trim(), onClick: save }, "保存目录")));
}
function Connections({ config, update, back, pickDirectory }) {
  const [current, set] = (0, import_react2.useState)(config.profiles.length ? false : null);
  const [removing, remove] = (0, import_react2.useState)(null);
  const [error, fail] = (0, import_react2.useState)("");
  const [busy, work] = (0, import_react2.useState)(false);
  async function change(body) {
    const result = await api("config", body);
    update(result);
    set(false);
    remove(null);
    fail("");
    if (body.action === "save" && back) back(result.savedId);
  }
  function action(p, action2) {
    work(true);
    change({ id: p.id, revision: p.revision, action: action2 }).catch((e) => fail(e.message)).finally(() => work(false));
  }
  if (current !== false)
    return /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-stack" }, /* @__PURE__ */ import_react2.default.createElement(Form, { current, save: change, cancel: () => set(false) }), !config.profiles.length && /* @__PURE__ */ import_react2.default.createElement(Storage, { config, pickDirectory }));
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-stack" }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement("strong", { className: "ig-grow" }, "服务连接"), /* @__PURE__ */ import_react2.default.createElement(Btn, { icon: "plus", onClick: () => set(null) }, "添加连接")), /* @__PURE__ */ import_react2.default.createElement("p", { className: "ig-note" }, "会话生图默认使用标记的连接及其首个模型，每次都要单独批准。"), config.profiles.map((p) => /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-box ig-stack ig-tight", key: p.id }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement("strong", { className: "ig-grow" }, p.name), p.id === config.defaultId ? /* @__PURE__ */ import_react2.default.createElement("span", { className: "ig-count" }, "默认") : /* @__PURE__ */ import_react2.default.createElement(Btn, { className: "ig-quiet", disabled: busy, onClick: () => action(p, "default") }, "设为默认"), /* @__PURE__ */ import_react2.default.createElement(Btn, { icon: "edit", title: "编辑连接", className: "ig-quiet", onClick: () => set(p) }), /* @__PURE__ */ import_react2.default.createElement(Btn, { icon: "trash", title: "删除连接", className: "ig-quiet", onClick: () => remove(p.id) })), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-note" }, p.base), /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-models" }, p.models.join(" · ")), removing === p.id && /* @__PURE__ */ import_react2.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "ig-grow" }, "删除连接及密钥？"), /* @__PURE__ */ import_react2.default.createElement(Btn, { onClick: () => remove(null) }, "取消"), /* @__PURE__ */ import_react2.default.createElement(Btn, { disabled: busy, className: "ig-danger", onClick: () => action(p, "remove") }, "确认删除")))), /* @__PURE__ */ import_react2.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react2.default.createElement(Storage, { config, pickDirectory }));
}

// ui/Inputs.jsx
var import_react3 = __toESM(require("react"), 1);
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("读取图片失败。"));
    reader.readAsDataURL(file);
  });
}
function Prompt({ text, edit, refs, change, max, length, fail, reading, setReading, mask, setMask }) {
  const file = (0, import_react3.useRef)();
  const maskFile = (0, import_react3.useRef)();
  async function importMask(file2) {
    if (!file2 || reading) return;
    if (file2.type !== "image/png" || file2.size >= 4 * 1024 * 1024) return fail("蒙版必须为小于 4 MiB 的 PNG。");
    fail("");
    setReading(true);
    try {
      setMask(await readFile(file2));
    } catch (e) {
      fail(e.message);
    } finally {
      setReading(false);
    }
  }
  const [url, type] = (0, import_react3.useState)("");
  const [show, toggle] = (0, import_react3.useState)(false);
  const [over, drag] = (0, import_react3.useState)(false);
  async function importFiles(list) {
    if (!list?.length || reading) return;
    fail("");
    if (refs.length + list.length > max) return fail("该模型最多支持 " + max + " 张参考图。");
    const files = Array.from(list);
    if (files.some((f) => !/^image\/(png|jpeg|webp)$/.test(f.type)))
      return fail("请选择 PNG、JPEG 或 WebP 图片。");
    if (files.reduce((n, f) => n + f.size, 0) > 45 * 1024 * 1024) return fail("本次添加的图片不能超过 45 MiB。");
    setReading(true);
    try {
      const values = await Promise.all(files.map(readFile));
      change([...refs, ...values]);
    } catch (e) {
      fail(e.message);
    } finally {
      setReading(false);
    }
  }
  function addURL() {
    if (!/^https?:\/\/\S+$/i.test(url.trim())) return fail("请输入公网图片地址。");
    change([...refs, url.trim()]);
    type("");
    toggle(false);
    fail("");
  }
  return /* @__PURE__ */ import_react3.default.createElement(
    "div",
    {
      className: "ig-prompt" + (over ? " ig-over" : ""),
      onDragOver: (e) => {
        e.preventDefault();
        drag(true);
      },
      onDragLeave: () => drag(false),
      onDrop: (e) => {
        e.preventDefault();
        drag(false);
        importFiles(e.dataTransfer.files);
      }
    },
    /* @__PURE__ */ import_react3.default.createElement(
      "textarea",
      {
        "aria-label": "提示词",
        value: text,
        placeholder: "描述想要的画面、光线与风格…",
        rows: 5,
        onChange: (e) => edit(e.target.value),
        onPaste: (e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            importFiles(e.clipboardData.files);
          }
        }
      }
    ),
    refs.length > 0 && /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-thumbs" }, refs.map((ref, i) => {
      const src = ref.startsWith("data:") ? ref : ref.startsWith("asset:") ? srcFor(ref.slice(6)) : null;
      return /* @__PURE__ */ import_react3.default.createElement("div", { key: i, title: src ? "参考图 " + (i + 1) : ref }, src ? /* @__PURE__ */ import_react3.default.createElement("img", { src, alt: "参考图 " + (i + 1) }) : /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "link" }), /* @__PURE__ */ import_react3.default.createElement(
        Btn,
        {
          icon: "close",
          title: "移除参考图 " + (i + 1),
          onClick: () => change(refs.filter((_, j) => j !== i))
        }
      ));
    })),
    refs.length > 0 && setMask && /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-row ig-mask" }, /* @__PURE__ */ import_react3.default.createElement(
      "input",
      {
        hidden: true,
        type: "file",
        accept: "image/png",
        ref: maskFile,
        onChange: (e) => {
          importMask(e.target.files[0]);
          e.target.value = "";
        }
      }
    ), mask && /* @__PURE__ */ import_react3.default.createElement("img", { src: mask, alt: "编辑蒙版" }), /* @__PURE__ */ import_react3.default.createElement(
      Btn,
      {
        className: "ig-quiet",
        icon: mask ? "edit" : "plus",
        disabled: reading,
        onClick: () => maskFile.current.click()
      },
      mask ? "更换" : "添加",
      "蒙版"
    ), /* @__PURE__ */ import_react3.default.createElement("small", { className: "ig-grow" }, "PNG，与首图同尺寸，透明处重绘"), mask && /* @__PURE__ */ import_react3.default.createElement(Btn, { icon: "close", title: "移除蒙版", onClick: () => setMask("") })),
    show && refs.length < max && /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-row ig-url" }, /* @__PURE__ */ import_react3.default.createElement(
      "input",
      {
        type: "url",
        "aria-label": "公网图片地址",
        className: "ig-grow",
        value: url,
        onChange: (e) => type(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addURL();
          }
        },
        placeholder: "https://…"
      }
    ), /* @__PURE__ */ import_react3.default.createElement(Btn, { onClick: addURL }, "添加")),
    /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-row ig-prompt-foot" }, /* @__PURE__ */ import_react3.default.createElement(
      "input",
      {
        hidden: true,
        type: "file",
        accept: "image/png,image/jpeg,image/webp",
        multiple: true,
        ref: file,
        onChange: (e) => {
          importFiles(e.target.files);
          e.target.value = "";
        }
      }
    ), max > 0 && /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement(
      Btn,
      {
        icon: reading ? "spin" : "plus",
        className: "ig-quiet",
        disabled: refs.length >= max || reading,
        title: "添加参考图，也可粘贴或拖入",
        onClick: () => file.current.click()
      },
      "参考图"
    ), /* @__PURE__ */ import_react3.default.createElement(
      Btn,
      {
        icon: "link",
        className: "ig-quiet",
        title: "添加图片链接",
        disabled: refs.length >= max,
        onClick: () => toggle(!show)
      }
    )), /* @__PURE__ */ import_react3.default.createElement("span", { className: "ig-grow" }), /* @__PURE__ */ import_react3.default.createElement("small", { className: text.length > length ? "ig-danger" : "" }, text.length > length * 0.8 ? text.length + " / " + length : text.length || ""), text && /* @__PURE__ */ import_react3.default.createElement(Btn, { title: "清空提示词", icon: "close", className: "ig-quiet", onClick: () => edit("") }))
  );
}
var translations = {
  auto: "自动",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "超高",
  max: "最高",
  opaque: "不透明",
  transparent: "透明",
  true: "开启",
  false: "关闭",
  standard: "标准",
  fast: "快速",
  url: "URL",
  b64_json: "Base64",
  base64: "Base64"
};
function Options({ cap, opts, change }) {
  const [custom, setCustom] = (0, import_react3.useState)(false);
  const fields = cap.fields;
  const venice = cap.protocol === "venice";
  function set(key, value) {
    const next = { ...opts };
    if (value === "" || value === void 0) delete next[key];
    else next[key] = value;
    if (key === "size" && value && value !== "auto") {
      delete next.ratio;
      delete next.area;
    }
    if (key === "output_format" && !["jpeg", "webp"].includes(value)) delete next.output_compression;
    if (venice && key === "background" && value === "transparent" && next.output_format === "jpeg")
      next.output_format = "png";
    if (key === "sequential") {
      delete next.thinking_mode;
      if (!value && next.n > 4) next.n = 4;
      if (value && next.size === "4K") delete next.size;
    }
    change(next);
  }
  function field(key) {
    const values = fields[key];
    const val = opts[key] ?? "";
    const limit = cap.limits?.[key];
    const preset = cap.defaults?.[key];
    if (key === "size" && (custom || val && !values.includes(val)))
      return /* @__PURE__ */ import_react3.default.createElement(Field, { key, label: "自定义尺寸" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react3.default.createElement(
        "input",
        {
          className: "ig-grow",
          placeholder: "宽x高",
          value: val,
          onChange: (e) => set(key, e.target.value.replace(/[×*X]/g, "x"))
        }
      ), /* @__PURE__ */ import_react3.default.createElement(
        Btn,
        {
          icon: "close",
          title: "返回预设尺寸",
          className: "ig-quiet",
          onClick: () => {
            setCustom(false);
            set(key, "");
          }
        }
      )));
    if (key === "output_compression" && !["jpeg", "webp"].includes(opts.output_format)) return null;
    if ((key === "ratio" || key === "area") && opts.size && opts.size !== "auto") return null;
    if (values === "text")
      return /* @__PURE__ */ import_react3.default.createElement(Field, { wide: true, key, label: labels[key] }, /* @__PURE__ */ import_react3.default.createElement(
        "textarea",
        {
          value: val,
          onChange: (e) => set(key, e.target.value),
          rows: 2,
          maxLength: limit?.max,
          placeholder: "不希望出现的内容"
        }
      ));
    return /* @__PURE__ */ import_react3.default.createElement(Field, { key, label: venice && key === "prompt_extend" ? "提示词增强（额外收费）" : labels[key] }, Array.isArray(values) ? /* @__PURE__ */ import_react3.default.createElement(
      "select",
      {
        value: String(val),
        onChange: (e) => {
          const raw = e.target.value;
          if (raw === "custom") {
            setCustom(true);
            set(key, "");
            return;
          }
          set(
            key,
            values.find((v) => String(v) === raw)
          );
        }
      },
      /* @__PURE__ */ import_react3.default.createElement("option", { value: "" }, preset ? "默认 · " + (translations[preset] ?? preset) : key === "response_format" && cap.defaultResponse ? "自动 · " + translations[cap.defaultResponse] : "默认"),
      values.filter((v) => !(venice && opts.background === "transparent" && v === "jpeg")).map((v) => /* @__PURE__ */ import_react3.default.createElement("option", { value: String(v), key: String(v) }, translations[v] ?? String(v).replace("x", " × "))),
      key === "size" && /* @__PURE__ */ import_react3.default.createElement("option", { value: "custom" }, "自定义…")
    ) : /* @__PURE__ */ import_react3.default.createElement(
      "input",
      {
        type: "number",
        value: val,
        min: limit?.min ?? 0,
        step: values === "number" ? "any" : 1,
        max: limit?.max ?? (values === "integer" ? 2147483647 : 100),
        placeholder: limit?.exclusiveMin ? "大于 0，最多 " + limit.max : limit && key !== "seed" ? limit.min + "–" + limit.max : values === "integer" ? "随机" : "0–100",
        onChange: (e) => set(key, e.target.value === "" ? "" : Number(e.target.value))
      }
    ));
  }
  const main = ["size", "ratio", "area", "quality"].filter((k) => fields[k]);
  const extra = Object.keys(fields).filter((k) => !main.includes(k));
  return /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-pair ig-main-" + (main.length + 1) }, main.map(field), /* @__PURE__ */ import_react3.default.createElement(Field, { label: "张数" }, /* @__PURE__ */ import_react3.default.createElement(
    "select",
    {
      value: opts.n ?? 1,
      disabled: cap.count === 1,
      onChange: (e) => set("n", Number(e.target.value))
    },
    Array.from({ length: cap.count }, (_, i) => /* @__PURE__ */ import_react3.default.createElement("option", { value: i + 1, key: i }, i + 1, " 张"))
  ))), extra.length > 0 && /* @__PURE__ */ import_react3.default.createElement("details", { className: "ig-details" }, /* @__PURE__ */ import_react3.default.createElement("summary", null, /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "sliders" }), "更多参数", /* @__PURE__ */ import_react3.default.createElement("span", { className: "ig-grow" }), /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "down" })), /* @__PURE__ */ import_react3.default.createElement("div", { className: "ig-pair" }, extra.map(field))));
}

// ui/Response.jsx
var import_react4 = __toESM(require("react"), 1);
var import_react_dom2 = require("react-dom");

// ui/response-text.js
var pageLength = 32768;
function viewOf(text, binary) {
  const links = /* @__PURE__ */ new Set();
  if (binary || text.length > 16 * 1024 * 1024) return { links: [] };
  let shortened = false;
  try {
    const json = JSON.parse(text);
    const pretty = JSON.stringify(
      json,
      (key, value) => {
        if (typeof value === "string") {
          if (links.size < 16 && /^https?:\/\/\S+$/i.test(value) && value.length <= 16384) links.add(value);
          if (value.length > 4096 && !links.has(value)) {
            shortened = true;
            return value.slice(0, 60) + "…（共 " + value.length.toLocaleString() + " 字符，切换原文查看）";
          }
        }
        return value;
      },
      2
    );
    return { pretty, shortened, links: [...links] };
  } catch {
    if (/^https?:\/\/\S+$/i.test(text.trim()) && text.length <= 16384) links.add(text.trim());
    return { links: [...links] };
  }
}
function pageOf(text, page) {
  const start = page * pageLength;
  const end = start + pageLength;
  const low = (pos) => /[\uDC00-\uDFFF]/.test(text.charAt(pos));
  return text.slice(low(start) ? start + 1 : start, low(end) ? end + 1 : end);
}

// ui/Response.jsx
var sizeOf = (bytes) => bytes < 1024 ? bytes + " B" : bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1048576).toFixed(2) + " MB";
async function readBody(url, binary, signal) {
  const res = await fetch(url, { signal, credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw new Error("响应文件不可用，可能已从历史删除。");
  if (!binary) return res.text();
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(new Error("读取二进制响应失败。"));
    reader.readAsDataURL(blob);
  });
}
function Body({ id, info }) {
  const url = responseURL(id, info.stage);
  const [data, setData] = (0, import_react4.useState)(null);
  const [raw, original] = (0, import_react4.useState)(false);
  const [page, turn] = (0, import_react4.useState)(0);
  const [error, fail] = (0, import_react4.useState)("");
  const [status, report] = (0, import_react4.useState)("");
  (0, import_react4.useEffect)(() => {
    const ctrl = new AbortController();
    readBody(url, info.binary, ctrl.signal).then((text2) => {
      if (!ctrl.signal.aborted) setData({ text: text2, ...viewOf(text2, info.binary) });
    }).catch((e) => {
      if (!ctrl.signal.aborted) fail(e.message);
    });
    return () => ctrl.abort();
  }, [url, info.binary]);
  const text = raw ? data?.text : data?.pretty ?? data?.text;
  const pages = Math.max(1, Math.ceil((text?.length ?? 0) / pageLength));
  async function copy(value, what) {
    try {
      await navigator.clipboard.writeText(value);
      report(what + "已复制");
    } catch {
      report("复制失败，请下载原文。");
    }
  }
  return /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row ig-raw-meta" }, /* @__PURE__ */ import_react4.default.createElement("b", { className: info.status >= 400 ? "ig-danger" : "ig-count" }, "HTTP ", info.status), /* @__PURE__ */ import_react4.default.createElement("span", null, info.type), /* @__PURE__ */ import_react4.default.createElement("span", null, sizeOf(info.bytes)), /* @__PURE__ */ import_react4.default.createElement("span", null, new Date(info.time).toLocaleString())), /* @__PURE__ */ import_react4.default.createElement("p", { className: "ig-note" }, info.redacted && "已遮盖响应中的凭据。", "响应可能含临时签名链接或图片数据，请谨慎分享。"), data && /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row ig-raw-actions" }, data.pretty !== void 0 && /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row ig-format" }, /* @__PURE__ */ import_react4.default.createElement(
    Btn,
    {
      "aria-pressed": !raw,
      onClick: () => {
        original(false);
        turn(0);
      }
    },
    "格式化"
  ), /* @__PURE__ */ import_react4.default.createElement(
    Btn,
    {
      "aria-pressed": raw,
      onClick: () => {
        original(true);
        turn(0);
      }
    },
    "原文"
  )), /* @__PURE__ */ import_react4.default.createElement("span", { className: "ig-note ig-grow" }, info.binary ? "二进制图片 · Base64 预览" : !raw && data.shortened ? "长字段已折叠" : ""), !!data.links.length && /* @__PURE__ */ import_react4.default.createElement(Btn, { icon: "link", onClick: () => copy(data.links.join("\n"), "链接") }, data.links.length > 1 ? "复制链接（" + data.links.length + "）" : "复制链接")), error ? /* @__PURE__ */ import_react4.default.createElement(ErrorLine, { error }) : !data ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row", role: "status" }, /* @__PURE__ */ import_react4.default.createElement(Icon, { name: "spin" }), "正在读取响应…") : /* @__PURE__ */ import_react4.default.createElement("pre", { key: String(raw) + page, className: "ig-raw-text", tabIndex: 0 }, text ? pageOf(text, page) : "（响应正文为空）"), pages > 1 && /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row ig-pages" }, /* @__PURE__ */ import_react4.default.createElement(Btn, { title: "上一页", icon: "back", disabled: !page, onClick: () => turn(page - 1) }), /* @__PURE__ */ import_react4.default.createElement("span", null, "第 ", page + 1, " / ", pages, " 页"), /* @__PURE__ */ import_react4.default.createElement(Btn, { title: "下一页", icon: "next", disabled: page + 1 >= pages, onClick: () => turn(page + 1) })), /* @__PURE__ */ import_react4.default.createElement("footer", { className: "ig-row ig-raw-actions" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "ig-note ig-grow", role: "status" }, status), /* @__PURE__ */ import_react4.default.createElement(Btn, { icon: "copy", disabled: !data, onClick: () => copy(data.text, info.binary ? "Base64" : "原文") }, info.binary ? "复制 Base64" : "复制原文"), /* @__PURE__ */ import_react4.default.createElement("a", { className: "ig-btn ig-primary", href: url, download: true }, /* @__PURE__ */ import_react4.default.createElement(Icon, { name: "download" }), "下载原文")));
}
function Dialog({ id, close }) {
  const ref = (0, import_react4.useRef)();
  const [stages, load] = (0, import_react4.useState)([]);
  const [selected, select] = (0, import_react4.useState)("");
  const [error, fail] = (0, import_react4.useState)("");
  (0, import_react4.useEffect)(() => {
    const modal = ref.current;
    modal.showModal();
    const ctrl = new AbortController();
    api("responses/" + id, void 0, ctrl.signal).then(({ responses }) => {
      if (ctrl.signal.aborted) return;
      if (!responses?.length) return fail("这条记录没有保存原始响应。");
      load(responses);
      select(responses.at(-1).stage);
    }).catch((e) => {
      if (!ctrl.signal.aborted) fail(e.message);
    });
    return () => {
      ctrl.abort();
      modal.close();
    };
  }, [id]);
  const info = stages.find((s) => s.stage === selected);
  return (0, import_react_dom2.createPortal)(
    /* @__PURE__ */ import_react4.default.createElement("dialog", { ref, "aria-label": "原始响应", className: "ig ig-response", onCancel: close }, /* @__PURE__ */ import_react4.default.createElement("header", { className: "ig-row" }, /* @__PURE__ */ import_react4.default.createElement(Icon, { name: "code", size: 19 }), /* @__PURE__ */ import_react4.default.createElement("strong", { className: "ig-grow" }, "原始响应"), /* @__PURE__ */ import_react4.default.createElement(Btn, { icon: "close", title: "关闭原始响应", className: "ig-quiet", onClick: close })), stages.length > 1 && /* @__PURE__ */ import_react4.default.createElement("div", { className: "ig-row ig-format" }, stages.map((s) => /* @__PURE__ */ import_react4.default.createElement(Btn, { key: s.stage, "aria-pressed": s.stage === selected, onClick: () => select(s.stage) }, s.stage === "submit" ? "提交响应" : "最近查询"))), error ? /* @__PURE__ */ import_react4.default.createElement(ErrorLine, { error }) : info ? /* @__PURE__ */ import_react4.default.createElement(Body, { key: selected, id, info }) : /* @__PURE__ */ import_react4.default.createElement(Icon, { name: "spin" })),
    document.body
  );
}
function ResponseButton({ id }) {
  const [open, show] = (0, import_react4.useState)(false);
  if (typeof id !== "string" || !/^\d{13}-[a-f0-9]{32}$/.test(id)) return null;
  return /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement(Btn, { icon: "code", className: "ig-quiet", onClick: () => show(true) }, "原始响应"), open && /* @__PURE__ */ import_react4.default.createElement(Dialog, { id, close: () => show(false) }));
}

// ui/Studio.jsx
function JobDetails({ job }) {
  if (!job.directory && !job.responses?.length && !job.responseWarning) return null;
  return /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row ig-summary-actions" }, job.directory && job.images.some((item) => item.id) && /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-location ig-note ig-grow" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "folder", size: 14 }), /* @__PURE__ */ import_react5.default.createElement("span", { title: job.directory }, job.directory), /* @__PURE__ */ import_react5.default.createElement(Copy, { text: job.directory, label: "复制保存目录" })), /* @__PURE__ */ import_react5.default.createElement(ResponseButton, { id: job.responses?.length ? job.id : void 0 })), /* @__PURE__ */ import_react5.default.createElement(ErrorLine, { error: job.responseWarning }));
}
function History({ reuse, useImage }) {
  const [list, set] = (0, import_react5.useState)([]);
  const [next, cursor] = (0, import_react5.useState)(null);
  const [busy, work] = (0, import_react5.useState)(false);
  const [error, fail] = (0, import_react5.useState)("");
  const [responseId, showResponse] = (0, import_react5.useState)(null);
  const [remove, confirm] = (0, import_react5.useState)("");
  const ctrl = (0, import_react5.useRef)();
  async function act(fn) {
    if (ctrl.current) return;
    const ac = ctrl.current = new AbortController();
    work(true);
    fail("");
    showResponse(null);
    try {
      await fn(ac.signal);
    } catch (e) {
      fail(ac.signal.aborted ? "已停止等待。" : e.message);
      showResponse(e.recordId);
    } finally {
      ctrl.current = null;
      work(false);
    }
  }
  function load(after) {
    act(async (signal) => {
      const data = await api("history" + (after ? "?cursor=" + after : ""), void 0, signal);
      set((prev) => after ? [...prev, ...data.items] : data.items);
      cursor(data.next);
    });
  }
  (0, import_react5.useEffect)(() => {
    load();
    return () => ctrl.current?.abort();
  }, []);
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-stack" }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react5.default.createElement("strong", { className: "ig-grow" }, "创作历史"), busy ? /* @__PURE__ */ import_react5.default.createElement(Btn, { icon: "spin", onClick: () => ctrl.current?.abort() }, "停止等待") : /* @__PURE__ */ import_react5.default.createElement(Btn, { onClick: () => load() }, "刷新")), /* @__PURE__ */ import_react5.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react5.default.createElement(ResponseButton, { id: responseId }), !busy && !list.length && /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-empty" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "history", size: 32 }), /* @__PURE__ */ import_react5.default.createElement("strong", null, "还没有生成记录"), /* @__PURE__ */ import_react5.default.createElement("p", null, "侧栏与会话生成的图片都会保存在这里。")), list.map((job) => /* @__PURE__ */ import_react5.default.createElement("article", { className: "ig-box ig-stack ig-tight", key: job.id }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react5.default.createElement("b", { className: "ig-grow" }, job.model), /* @__PURE__ */ import_react5.default.createElement(Copy, { text: job.opts.prompt }), /* @__PURE__ */ import_react5.default.createElement(Btn, { icon: "trash", title: "删除记录", className: "ig-quiet", onClick: () => confirm(job.id) })), /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-note" }, job.source === "chat" ? "会话" : job.source === "mobile" ? "DSH Go" : "侧栏", " · ", new Date(job.time).toLocaleString()), /* @__PURE__ */ import_react5.default.createElement("p", { className: "ig-summary" }, job.opts.prompt), job.pending && !job.task && /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-note" }, "等待生成结果，请先核对服务端记录，勿重复提交。"), /* @__PURE__ */ import_react5.default.createElement(ErrorLine, { error: job.error }), /* @__PURE__ */ import_react5.default.createElement(JobDetails, { job }), /* @__PURE__ */ import_react5.default.createElement(Gallery, { result: job, useImage }), job.task && /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-note" }, "任务 ", job.task.id), /* @__PURE__ */ import_react5.default.createElement(
    Btn,
    {
      disabled: busy,
      onClick: () => act(async (signal) => {
        const updated = await api("resume", { id: job.id }, signal);
        set((prev) => prev.map((j) => j.id === job.id ? updated : j));
      })
    },
    "继续查询任务"
  )), remove === job.id ? /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement("p", { className: "ig-note" }, "将同时删除这条记录的本地图片和原始响应，会话预览也将失效。已提交的任务不会取消。"), /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react5.default.createElement(Btn, { onClick: () => confirm("") }, "取消"), /* @__PURE__ */ import_react5.default.createElement(
    Btn,
    {
      className: "ig-danger",
      disabled: busy,
      onClick: () => act(async (signal) => {
        await api("remove", { id: job.id }, signal);
        set((old) => old.filter((item) => item !== job));
      })
    },
    "确认删除"
  ))) : /* @__PURE__ */ import_react5.default.createElement(Btn, { icon: "edit", onClick: () => reuse(job) }, "复用提示词和参数"))), next && /* @__PURE__ */ import_react5.default.createElement(Btn, { disabled: busy, onClick: () => load(next) }, "加载更多"));
}
function Welcome({ connect }) {
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-empty" }, /* @__PURE__ */ import_react5.default.createElement("span", { className: "ig-mark" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { size: 30 })), /* @__PURE__ */ import_react5.default.createElement("strong", null, "开始图片创作"), /* @__PURE__ */ import_react5.default.createElement("p", null, "连接图片模型，直接在这里生成，或在会话中让助手为你创作。"), /* @__PURE__ */ import_react5.default.createElement(Btn, { className: "ig-primary", icon: "plus", onClick: connect }, "添加第一个连接"), /* @__PURE__ */ import_react5.default.createElement("small", null, "GPT Image · MiniMax · Seedream · 万相", /* @__PURE__ */ import_react5.default.createElement("br", null), "Gemini · Venice · 自定义中转站"));
}
function Studio({ config, update, pickDirectory }) {
  const [tab, go] = (0, import_react5.useState)("create");
  const [id, select] = (0, import_react5.useState)(config.defaultId);
  const [chosen, pick] = (0, import_react5.useState)("");
  const [opts, options] = (0, import_react5.useState)({});
  const [prompt, edit] = (0, import_react5.useState)("");
  const [refs, images] = (0, import_react5.useState)([]);
  const [mask, setMask] = (0, import_react5.useState)("");
  const [error, setError] = (0, import_react5.useState)("");
  const [responseId, showResponse] = (0, import_react5.useState)(null);
  function fail(message, id2) {
    setError(message);
    showResponse(id2);
  }
  const [result, display] = (0, import_react5.useState)(null);
  const [busy, work] = (0, import_react5.useState)(false);
  const [reading, read] = (0, import_react5.useState)(false);
  const [warning, warn] = (0, import_react5.useState)("");
  const ctrl = (0, import_react5.useRef)();
  const scroll = (0, import_react5.useRef)();
  const output = (0, import_react5.useRef)();
  const p = config.profiles.find((o) => o.id === id) ?? config.profiles.find((o) => o.id === config.defaultId);
  const model = p?.models.includes(chosen) ? chosen : p?.models[0];
  const spec = p?.specs?.[model];
  const cap = p && capabilities(p.kind, model, refs.length, opts, spec);
  const locked = busy || reading;
  function reset(nextId, nextModel = "") {
    select(nextId);
    pick(nextModel);
    setMask("");
    options({});
    fail("");
    warn("");
    display(null);
  }
  function navigate(tab2) {
    go(tab2);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function reuse(job) {
    const target = config.profiles.find((o) => o.id === job.profile && o.models.includes(job.model));
    reset(target?.id ?? p?.id, target ? job.model : "");
    const { prompt: prompt2, ...other } = job.opts;
    edit(prompt2);
    images([]);
    if (target) options(other);
    warn(
      !target ? "原连接或模型不可用，已只填入提示词。" : job.masked ? "请重新添加参考图和编辑蒙版。" : job.refCount ? "请重新添加参考图。" : ""
    );
    navigate("create");
  }
  function changeRefs(next) {
    const updated = { ...opts };
    if (!next.length || next[0] !== refs[0]) setMask("");
    if (p?.kind === "grok" && next.length === 1) delete updated.ratio;
    if (next.length) {
      delete updated.thinking_mode;
      if (p?.kind === "minimax" && !/image-01/i.test(model)) delete updated.prompt_extend;
      if (p?.kind === "wan" && updated.size === "4K") delete updated.size;
    } else delete updated.input_fidelity;
    const nextCap = p && capabilities(p.kind, model, next.length, updated, spec);
    if (p && updated.n > nextCap.count) updated.n = 1;
    if (spec && !nextCap.fields.ratio) delete updated.ratio;
    if (p?.kind !== "venice" && updated.background === "transparent" && /5[.-]0[-.](pro|flash)/i.test(model) && next.length !== 1)
      delete updated.background;
    options(updated);
    images(next);
    warn("");
  }
  function useImage(item) {
    if (!p) return navigate("connections");
    navigate("create");
    fail("");
    if (spec && !cap.required) return fail("请先选择 Venice 编辑模型，再添加历史图片。");
    if (refs.length >= cap.maxRefs) return fail("请更换支持更多参考图的模型或移除已有图片。");
    changeRefs([...refs, "asset:" + item.id]);
  }
  async function generate() {
    if (locked || ctrl.current || !prompt.trim()) return;
    const ac = ctrl.current = new AbortController();
    work(true);
    fail("");
    display(null);
    warn("");
    try {
      const input = { profile: p.id, model, prompt, images: refs, ...mask && { mask }, ...opts };
      if (cap.defaultResponse) input.response_format ??= cap.defaultResponse;
      const result2 = await api(
        "generate",
        { input, revision: p.revision, requestId: crypto.randomUUID() },
        ac.signal
      );
      display(result2);
      requestAnimationFrame(() => output.current?.scrollIntoView({ block: "nearest" }));
    } catch (e) {
      fail(ac.signal.aborted ? "已停止等待，已提交的任务仍可能计费。" : e.message, e.recordId);
    } finally {
      ctrl.current = null;
      work(false);
    }
  }
  const over = cap && refs.length > cap.maxRefs;
  return /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement("nav", { className: "ig-tabs" }, [
    ["create", "art", "创作"],
    ["history", "history", "历史"],
    ["connections", "sliders", "连接"]
  ].map(([k, icon, label]) => /* @__PURE__ */ import_react5.default.createElement(Btn, { key: k, icon, "aria-pressed": tab === k, disabled: locked, onClick: () => navigate(k) }, label))), /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-body", ref: scroll }, tab === "connections" ? /* @__PURE__ */ import_react5.default.createElement(
    Connections,
    {
      config,
      pickDirectory,
      update: (value) => {
        update(value);
        reset(value.defaultId);
      },
      back: (next) => {
        reset(next);
        navigate("create");
      }
    }
  ) : tab === "history" ? /* @__PURE__ */ import_react5.default.createElement(History, { reuse, useImage }) : !p ? /* @__PURE__ */ import_react5.default.createElement(Welcome, { connect: () => navigate("connections") }) : /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-stack" }, /* @__PURE__ */ import_react5.default.createElement("fieldset", { className: "ig-stack", disabled: busy }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-stack ig-tight" }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react5.default.createElement(
    "select",
    {
      className: "ig-grow ig-service",
      "aria-label": "选择连接",
      disabled: reading,
      value: p.id,
      onChange: (e) => reset(e.target.value)
    },
    config.profiles.map((item) => /* @__PURE__ */ import_react5.default.createElement("option", { key: item.id, value: item.id }, item.name))
  ), /* @__PURE__ */ import_react5.default.createElement("span", { className: "ig-note ig-host", title: p.base }, new URL(p.base).host)), /* @__PURE__ */ import_react5.default.createElement(
    "select",
    {
      "aria-label": "选择图片模型",
      value: model,
      disabled: reading,
      onChange: (e) => reset(p.id, e.target.value)
    },
    p.models.map((m) => /* @__PURE__ */ import_react5.default.createElement("option", { key: m, value: m }, veniceLabel(m, p.specs)))
  )), spec && /* @__PURE__ */ import_react5.default.createElement("p", { className: "ig-note" }, cap.required ? (refs.length > 1 ? "多图编辑 · 第一张为底图" : refs.length ? "单图编辑" : "编辑 · 请添加参考图") + "，最多 " + cap.maxRefs + " 张。" : "文生图 · 如需参考图，请选择编辑模型。", cap.limits.size && " 宽高应为 " + cap.limits.size.divisor + " 的倍数，单边最多 1280 像素。"), /* @__PURE__ */ import_react5.default.createElement(
    Prompt,
    {
      text: prompt,
      edit,
      refs,
      change: changeRefs,
      max: cap.maxRefs,
      length: cap.length,
      fail,
      reading,
      setReading: read,
      mask,
      setMask: cap.mask ? setMask : null
    }
  ), (warning || over || !spec && cap.required && !refs.length) && /* @__PURE__ */ import_react5.default.createElement("p", { className: "ig-note" }, over && spec && !cap.required ? "请选择编辑模型或移除参考图。" : over ? "参考图过多，最多可用 " + cap.maxRefs + " 张。" : warning || "此模型需要参考图。"), /* @__PURE__ */ import_react5.default.createElement(Options, { key: p.id + model, cap, opts, change: options })), /* @__PURE__ */ import_react5.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react5.default.createElement(ResponseButton, { id: responseId }), busy ? /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row ig-working", role: "status" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "spin" }), /* @__PURE__ */ import_react5.default.createElement("span", { className: "ig-grow" }, "正在生成图片…"), /* @__PURE__ */ import_react5.default.createElement(Btn, { onClick: () => ctrl.current?.abort() }, "停止等待")) : /* @__PURE__ */ import_react5.default.createElement(
    Btn,
    {
      className: "ig-primary ig-send",
      icon: "magic",
      disabled: reading || !prompt.trim() || over || cap.required && !refs.length,
      onClick: generate
    },
    "生成 ",
    opts.n ?? 1,
    " 张图片"
  ), /* @__PURE__ */ import_react5.default.createElement("p", { className: "ig-note ig-center" }, busy ? "关闭侧栏后可在历史中查看结果。" : "点击后直接提交至所选服务，可能产生费用。"), result && /* @__PURE__ */ import_react5.default.createElement(
    "div",
    {
      ref: output,
      onLoadCapture: () => output.current?.scrollIntoView({ block: "nearest" }),
      className: "ig-stack ig-tight"
    },
    /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react5.default.createElement("b", { className: "ig-grow" }, "生成结果"), /* @__PURE__ */ import_react5.default.createElement(Copy, { text: result.opts.prompt })),
    /* @__PURE__ */ import_react5.default.createElement(JobDetails, { job: result }),
    /* @__PURE__ */ import_react5.default.createElement(Gallery, { key: result.id, result, useImage })
  ))));
}
function Panel({ settings = false, pickDirectory }) {
  const [config, set] = (0, import_react5.useState)(null);
  const [error, fail] = (0, import_react5.useState)("");
  function load() {
    fail("");
    api("config").then(set).catch((e) => fail(e.message));
  }
  (0, import_react5.useEffect)(load, []);
  const update = (value) => set((old) => ({ ...old, ...value }));
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig ig-panel" + (settings ? " ig-settings" : "") }, !config ? /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-body" }, error ? /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement(ErrorLine, { error }), /* @__PURE__ */ import_react5.default.createElement(Btn, { onClick: load }, "重试")) : /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "spin" })) : settings ? /* @__PURE__ */ import_react5.default.createElement("div", { className: "ig-body" }, /* @__PURE__ */ import_react5.default.createElement(Connections, { config, update, pickDirectory })) : /* @__PURE__ */ import_react5.default.createElement(Studio, { config, update, pickDirectory }));
}

// ui/conversation.jsx
var import_react6 = __toESM(require("react"), 1);
function selectApproval({ pendingInteraction: pending }) {
  if (pending?.kind !== "approval" || pending.toolName !== GENERATE || typeof pending.reason !== "string" || !pending.reason.startsWith(MARK))
    return null;
  const at = pending.reason.indexOf("\n提示词：", MARK.length);
  if (at < 0) return null;
  try {
    const info = JSON.parse(pending.reason.slice(MARK.length, at));
    const host = new URL(info.target).host;
    return { pending, info, host, prompt: pending.reason.slice(at + 5) };
  } catch {
    return null;
  }
}
function Approval({ matched: { pending, info, host, prompt } }) {
  const [busy, setBusy] = (0, import_react6.useState)(false);
  const [error, setError] = (0, import_react6.useState)("");
  const guard = (0, import_react6.useRef)(false);
  const { n, size, ratio, area, quality, ...more } = info.parameters;
  const extras = Object.entries(more);
  const qualityLabel = {
    low: "低画质",
    medium: "中画质",
    high: "高画质",
    xhigh: "超高画质",
    max: "最高画质",
    auto: "自动画质"
  }[quality];
  async function answer(value) {
    if (guard.current || !pending.answerable) return;
    guard.current = true;
    setBusy(true);
    try {
      await pending.answer(value);
    } catch (e) {
      guard.current = false;
      setBusy(false);
      setError(e.message);
    }
  }
  const disabled = busy || !pending.answerable;
  return /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig ig-review-wrap" }, /* @__PURE__ */ import_react6.default.createElement("section", { className: "ig-review", "aria-label": "图片生成审批" }, /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-review-scroll" }, /* @__PURE__ */ import_react6.default.createElement("header", { className: "ig-row" }, /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-mark" }, /* @__PURE__ */ import_react6.default.createElement(Icon, { name: "art", size: 22 })), /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-grow" }, /* @__PURE__ */ import_react6.default.createElement("strong", null, "允许生成图片？"), /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-destination", title: info.target }, info.name, /* @__PURE__ */ import_react6.default.createElement("span", null, "·"), /* @__PURE__ */ import_react6.default.createElement("bdi", null, host))), /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-count" }, /* @__PURE__ */ import_react6.default.createElement(Icon, { name: "stack", size: 14 }), n, " 张")), /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-tags" }, [info.model, size?.replace("x", " × "), ratio, area, qualityLabel ?? quality].filter(Boolean).map((label, i) => /* @__PURE__ */ import_react6.default.createElement("span", { key: i }, label))), info.feeNotice && /* @__PURE__ */ import_react6.default.createElement("p", { className: "ig-note" }, info.feeNotice), /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-quote" }, /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-row" }, /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-grow" }, "提示词"), /* @__PURE__ */ import_react6.default.createElement(Copy, { text: prompt })), /* @__PURE__ */ import_react6.default.createElement("p", { dir: "auto" }, prompt), more.negative_prompt && /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, null, /* @__PURE__ */ import_react6.default.createElement("small", null, "反向提示词"), /* @__PURE__ */ import_react6.default.createElement("p", { dir: "auto" }, more.negative_prompt))), info.refs.length > 0 && /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-ref-list" }, info.refs.map((ref, i) => /* @__PURE__ */ import_react6.default.createElement("div", { className: "ig-row", key: i }, ref.token ? /* @__PURE__ */ import_react6.default.createElement("img", { alt: "参考图 " + (i + 1), src: srcFor(ref.token, true) }) : /* @__PURE__ */ import_react6.default.createElement(Icon, { name: "link" }), /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-grow" }, ref.label)))), /* @__PURE__ */ import_react6.default.createElement("details", { className: "ig-details" }, /* @__PURE__ */ import_react6.default.createElement("summary", null, "请求详情", /* @__PURE__ */ import_react6.default.createElement(Icon, { name: "down", size: 14 })), /* @__PURE__ */ import_react6.default.createElement("dl", null, /* @__PURE__ */ import_react6.default.createElement("dt", null, "接口"), /* @__PURE__ */ import_react6.default.createElement("dd", null, info.target), extras.filter(([k]) => k !== "negative_prompt").map(([k, v]) => /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, { key: k }, /* @__PURE__ */ import_react6.default.createElement("dt", null, labels[k] ?? k), /* @__PURE__ */ import_react6.default.createElement("dd", null, typeof v === "boolean" ? v ? "开启" : "关闭" : v))))), /* @__PURE__ */ import_react6.default.createElement(ErrorLine, { error })), /* @__PURE__ */ import_react6.default.createElement("footer", { className: "ig-row" }, /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-note ig-grow" }, /* @__PURE__ */ import_react6.default.createElement(Icon, { name: "shield", size: 15 }), "仅授权本次，可能产生费用"), /* @__PURE__ */ import_react6.default.createElement(Btn, { disabled, onClick: () => answer("rejected") }, "拒绝"), /* @__PURE__ */ import_react6.default.createElement(
    Btn,
    {
      disabled,
      className: "ig-primary",
      icon: busy ? "spin" : "check",
      onClick: () => answer("allowed-once")
    },
    "批准本次生成"
  ))));
}
function match(event) {
  const { meta, isError, message } = event.data;
  if (!isError && !message?.isError && meta?.kind === NODE && Array.isArray(meta.images))
    return { id: String(event.seq), role: "start" };
  return null;
}
var resultEvent = {
  kind: NODE,
  target: "chat",
  match: { "tool/result": match, "tool/ptc-dispatch": match },
  start: (_, hit) => hit.event.data.meta,
  update: (ctx) => ctx.state,
  buildViewNode(ctx) {
    if (!ctx.start || !ctx.state) return null;
    return {
      key: ctx.key,
      id: ctx.id,
      kind: NODE,
      target: "chat",
      groupTree: "turn",
      anchorSeq: ctx.start.event.seq,
      location: ctx.start.location,
      visibility: "visible",
      data: ctx.state
    };
  }
};
function Result({ node }) {
  return /* @__PURE__ */ import_react6.default.createElement("section", { className: "ig ig-result", "aria-label": "会话生成图片" }, /* @__PURE__ */ import_react6.default.createElement("header", { className: "ig-row ig-summary-actions" }, /* @__PURE__ */ import_react6.default.createElement(Icon, null), /* @__PURE__ */ import_react6.default.createElement("strong", null, "生成结果"), /* @__PURE__ */ import_react6.default.createElement("span", { className: "ig-note ig-grow" }, node.data.model), /* @__PURE__ */ import_react6.default.createElement(ResponseButton, { id: node.data.responseId })), /* @__PURE__ */ import_react6.default.createElement(Gallery, { result: node.data }));
}

// ui/cards.css
var cards_default = ".ig-review-wrap {\n  display: flex;\n  justify-content: center;\n  width: 100%;\n  padding: 8px calc(var(--dsh-composer-side-clearance, 0px) + 14px) 13px;\n}\n.ig-review {\n  width: 100%;\n  max-width: var(--dsh-chat-content-width, 740px);\n  min-width: 0;\n  container-type: inline-size;\n  box-shadow:\n    0 5px 22px #2328480d,\n    0 1px 3px #17204c08;\n  background: var(--ig-bg);\n  border: 1px solid var(--ig-line);\n  border-radius: 18px;\n  overflow: hidden;\n  display: flex;\n  flex-direction: column;\n  max-height: min(62vh, 630px);\n}\n.ig-review-scroll {\n  overflow: auto;\n  min-height: 0;\n  overscroll-behavior: contain;\n  padding: 17px 19px 10px;\n  scrollbar-width: thin;\n}\n.ig-mark,\n.ig-count,\n.ig-tags span {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 5px;\n}\n.ig-mark {\n  width: 39px;\n  height: 39px;\n  border-radius: 12px;\n  background: var(--ig-tint);\n  color: var(--ig-link);\n  flex-shrink: 0;\n}\n.ig-review header {\n  gap: 11px;\n}\n.ig-review strong {\n  font-weight: 640;\n  font-size: 16px;\n}\n.ig-destination {\n  color: var(--ig-muted);\n  font-size: 12px;\n  line-height: 1.45;\n  margin-top: 2px;\n}\n.ig-destination span {\n  margin: 0 6px;\n}\n.ig-count {\n  color: var(--ig-link);\n  background: var(--ig-tint);\n  border-radius: 18px;\n  font-size: 12px;\n  padding: 4px 10px;\n  white-space: nowrap;\n  font-weight: 560;\n}\n.ig-tags {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 6px;\n  margin: 13px 0 10px;\n}\n.ig-tags span {\n  color: var(--ig-muted);\n  font-size: 12px;\n  border: 1px solid var(--ig-line);\n  border-radius: 7px;\n  min-height: 25px;\n  padding: 2px 8px;\n  min-width: 0;\n}\n.ig-quote {\n  padding: 8px 14px 13px;\n  background: var(--ig-soft);\n  border-radius: 12px;\n}\n.ig-quote .ig-row {\n  font-size: 12px;\n  color: var(--ig-muted);\n  font-weight: 500;\n  margin-bottom: 3px;\n}\n.ig-quote p {\n  font-size: 14px;\n  line-height: 1.7;\n  white-space: pre-wrap;\n  user-select: text;\n}\n.ig-quote small {\n  display: block;\n  margin: 8px 0 3px;\n}\n.ig-ref-list {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 9px;\n  margin-top: 10px;\n}\n.ig-ref-list .ig-row {\n  font-size: 12px;\n  color: var(--ig-muted);\n  min-width: 0;\n  max-width: 100%;\n}\n.ig-ref-list img {\n  width: 52px;\n  height: 52px;\n  object-fit: contain;\n  border-radius: 7px;\n  background: var(--ig-soft);\n}\n.ig-review .ig-details {\n  margin-top: 8px;\n}\n.ig-review summary {\n  justify-content: flex-start;\n  font-size: 12px;\n  width: fit-content;\n}\n.ig-review footer {\n  border-top: 1px solid var(--ig-line);\n  padding: 12px 19px;\n  flex-wrap: wrap;\n  justify-content: flex-end;\n}\n.ig-review footer span {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n}\n.ig-review footer .ig-btn {\n  padding: 8px 16px;\n}\n.ig-result {\n  width: 100%;\n  max-width: 620px;\n  padding: 6px 0 14px;\n  container-type: inline-size;\n}\n.ig-result header {\n  margin-bottom: 10px;\n}\n.ig-result header > svg {\n  color: var(--ig-link);\n}\n.ig-result header strong {\n  font-size: 14px;\n}\n.ig-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 10px;\n}\n.ig-grid:empty {\n  display: none;\n}\n.ig-single {\n  grid-template-columns: 1fr;\n}\n.ig-picture {\n  min-width: 0;\n  background: var(--ig-soft);\n  border-radius: 12px;\n  overflow: hidden;\n  border: 1px solid var(--ig-line);\n}\n.ig-img {\n  border: 0;\n  padding: 0;\n  display: block;\n  cursor: zoom-in;\n  width: 100%;\n  background: transparent;\n}\n.ig-img img {\n  width: 100%;\n  height: auto;\n  display: block;\n  object-fit: contain;\n  max-height: min(55vh, 480px);\n}\n.ig-grid:not(.ig-single) .ig-img img {\n  aspect-ratio: 1/1;\n}\n.ig-picture figcaption {\n  background: var(--ig-bg);\n  font-size: 11px;\n  color: var(--ig-muted);\n  padding: 3px 5px 3px 10px;\n  gap: 2px;\n  flex-wrap: wrap;\n}\n.ig-view {\n  background: var(--ig-bg);\n  border-radius: 16px;\n  width: min(94vw, 1320px);\n  height: 90vh;\n  max-height: 90vh;\n  padding: 14px;\n  border: 0;\n  margin: auto;\n}\n.ig-view[open] {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n.ig-view::backdrop {\n  background: #0a0e1bb8;\n}\n.ig-view > .ig-row {\n  flex-wrap: wrap;\n}\n.ig-lightbox {\n  flex: 1;\n  min-height: 0;\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n.ig-lightbox img {\n  flex: 1;\n  min-width: 0;\n  height: 100%;\n  object-fit: contain;\n}\n@container (max-width:420px) {\n  .ig-review-scroll {\n    padding: 13px 13px 8px;\n  }\n  .ig-review footer {\n    padding: 10px 13px;\n  }\n  .ig-review footer span {\n    flex-basis: 100%;\n  }\n  .ig-review footer .ig-btn {\n    flex: 1;\n  }\n}\n@container (max-width:300px) {\n  .ig-body {\n    padding: 12px;\n  }\n  .ig-pair,\n  .ig-grid {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .ig-tabs .ig-btn svg {\n    display: none;\n  }\n  .ig-review footer .ig-btn {\n    padding: 7px;\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .ig .ig-spin {\n    animation: none;\n  }\n}\n";

// ui/style.css
var style_default = ".ig {\n  --ig-bg: var(--dsw-alias-bg-layer-1, #fff);\n  --ig-ink: var(--dsw-alias-label-primary, #202538);\n  --ig-muted: var(--dsw-alias-label-secondary, #646d81);\n  --ig-soft: color-mix(in srgb, var(--ig-ink) 4.5%, var(--ig-bg));\n  --ig-line: color-mix(in srgb, var(--ig-ink) 14%, transparent);\n  --ig-blue: #5053cf;\n  --ig-link: color-mix(in srgb, #7074ff 65%, var(--ig-ink));\n  --ig-tint: color-mix(in srgb, #7c80fa 11%, var(--ig-bg));\n  --ig-red: color-mix(in srgb, #f04953 76%, var(--ig-ink));\n  font-size: 13px;\n  line-height: 1.55;\n  color: var(--ig-ink);\n  overflow-wrap: anywhere;\n  text-align: left;\n  min-width: 0;\n}\n.ig,\n.ig * {\n  box-sizing: border-box;\n}\n.ig p,\n.ig figure,\n.ig dl,\n.ig dd {\n  margin: 0;\n}\n.ig strong {\n  font-size: 15px;\n  line-height: 1.45;\n  font-weight: 620;\n}\n.ig b {\n  font-weight: 550;\n}\n.ig small,\n.ig-note {\n  color: var(--ig-muted);\n  font-size: 12px;\n  line-height: 1.55;\n}\n.ig .ig-center {\n  text-align: center;\n  margin-top: -6px;\n}\n.ig .ig-danger {\n  color: var(--ig-red);\n}\n.ig-error {\n  font-size: 12px;\n  background: color-mix(in srgb, #ea5366 9%, transparent);\n  color: var(--ig-red);\n  padding: 9px 11px;\n  border-radius: 9px;\n}\n.ig svg {\n  flex-shrink: 0;\n  display: block;\n}\n.ig-stack {\n  display: flex;\n  flex-direction: column;\n  gap: 15px;\n  min-width: 0;\n}\n.ig .ig-tight {\n  gap: 8px;\n}\n.ig-row {\n  display: flex;\n  min-width: 0;\n  align-items: center;\n  gap: 8px;\n}\n.ig-grow {\n  flex: 1 1 0%;\n  min-width: 0;\n}\n.ig fieldset {\n  padding: 0;\n  margin: 0;\n  border: 0;\n  min-inline-size: 0;\n}\n.ig .ig-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  min-height: 32px;\n  padding: 6px 12px;\n  border: 1px solid var(--ig-line);\n  border-radius: 9px;\n  color: var(--ig-ink);\n  background: var(--ig-bg);\n  text-decoration: none;\n  font: inherit;\n  line-height: 1.4;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n  transition:\n    background 0.15s,\n    border-color 0.15s,\n    box-shadow 0.15s;\n}\n.ig .ig-btn:hover:not(:disabled) {\n  background: var(--ig-soft);\n  border-color: color-mix(in srgb, var(--ig-ink) 24%, transparent);\n}\n.ig .ig-square {\n  padding: 0;\n  width: 32px;\n  flex-shrink: 0;\n}\n.ig .ig-quiet {\n  padding: 4px 7px;\n  min-height: 27px;\n  color: var(--ig-muted);\n  font-size: 12px;\n  background: transparent;\n  border-color: transparent;\n}\n.ig .ig-quiet.ig-square {\n  width: 27px;\n  padding: 0;\n}\n.ig .ig-quiet:hover:not(:disabled) {\n  color: var(--ig-ink);\n  background: color-mix(in srgb, var(--ig-ink) 7%, transparent);\n  border-color: transparent;\n}\n.ig .ig-primary {\n  color: white;\n  border-color: transparent;\n  background: var(--ig-blue);\n  font-weight: 550;\n}\n.ig .ig-primary:hover:not(:disabled) {\n  background: #4044bb;\n  border-color: transparent;\n  box-shadow: 0 2px 8px #494cd431;\n}\n.ig .ig-btn:disabled,\n.ig fieldset:disabled {\n  opacity: 0.52;\n  cursor: default;\n}\n.ig .ig-btn:focus-visible,\n.ig summary:focus-visible,\n.ig-img:focus-visible {\n  outline: 2px solid #868afa;\n  outline-offset: 1px;\n}\n.ig-launch {\n  display: inline-flex;\n}\n.ig-launch .ig-quiet {\n  font-size: 13px;\n}\n.ig-panel {\n  width: 100%;\n  height: 100%;\n  display: flex;\n  min-height: 0;\n  flex-direction: column;\n  container-type: inline-size;\n  background: var(--ig-bg);\n}\n.ig-panel.ig-settings {\n  max-width: 690px;\n  margin: 0 auto;\n  padding: 12px;\n  height: auto;\n  border-radius: 14px;\n}\n.ig-body {\n  min-height: 0;\n  flex: 1;\n  overflow: auto;\n  overscroll-behavior: contain;\n  padding: 16px 17px 24px;\n  scrollbar-width: thin;\n}\n.ig-tabs {\n  display: flex;\n  gap: 3px;\n  background: var(--ig-soft);\n  margin: 14px 16px 2px;\n  border-radius: 11px;\n  padding: 3px;\n}\n.ig-tabs .ig-btn {\n  flex: 1;\n  color: var(--ig-muted);\n  background: transparent;\n  border-color: transparent;\n  border-radius: 8px;\n  padding: 5px;\n  min-width: 0;\n}\n.ig-tabs .ig-btn[aria-pressed='true'] {\n  background: var(--ig-bg);\n  color: var(--ig-ink);\n  box-shadow: 0 1px 4px #1f26361c;\n  font-weight: 600;\n}\n.ig-tabs .ig-btn[aria-pressed='true'] svg {\n  color: var(--ig-link);\n}\n.ig-pair {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 12px;\n}\n.ig-wide {\n  grid-column: 1/-1;\n}\n.ig-field {\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  font-size: 13px;\n  min-width: 0;\n}\n.ig-field > span {\n  color: var(--ig-muted);\n  font-size: 12px;\n  font-weight: 500;\n}\n.ig :is(input:not([hidden]), select, textarea) {\n  display: block;\n  min-width: 0;\n  width: 100%;\n  font: inherit;\n  line-height: 1.5;\n  box-shadow: none;\n  color: var(--ig-ink);\n  background: var(--ig-bg);\n  padding: 8px 10px;\n  border: 1px solid var(--ig-line);\n  border-radius: 9px;\n  outline: none;\n}\n.ig select {\n  height: 37px;\n  padding: 6px;\n  cursor: pointer;\n  text-overflow: ellipsis;\n}\n/* Electron 的原生弹出菜单可能单独绘制，需同时指定选项的前景和不透明底色。 */\n.ig select option {\n  color: var(--ig-ink);\n  background-color: var(--ig-bg);\n}\n.ig select option:disabled {\n  color: var(--ig-muted);\n}\n.ig select:disabled {\n  color: var(--ig-muted);\n  cursor: default;\n}\n.ig input::placeholder,\n.ig textarea::placeholder {\n  color: color-mix(in srgb, var(--ig-muted) 79%, transparent);\n}\n.ig :is(input, select, textarea):focus,\n.ig .ig-over,\n.ig-prompt:focus-within {\n  border-color: #8489f1;\n  box-shadow: 0 0 0 3px #6b74fa17;\n}\n.ig textarea {\n  resize: vertical;\n}\n.ig select.ig-service {\n  border: 0;\n  padding: 0 2px;\n  height: 28px;\n  font-weight: 600;\n}\n.ig .ig-host {\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  max-width: 52%;\n  font-size: 11px;\n}\n.ig-box,\n.ig-prompt {\n  border: 1px solid var(--ig-line);\n  border-radius: 13px;\n  padding: 12px;\n  min-width: 0;\n}\n.ig-prompt {\n  padding: 0;\n  background: var(--ig-soft);\n  border-color: transparent;\n}\n.ig .ig-prompt textarea,\n.ig .ig-prompt textarea:focus {\n  background: transparent;\n  padding: 13px 14px 4px;\n  font-size: 14px;\n  line-height: 1.65;\n  border: 0;\n  box-shadow: none;\n  min-height: 98px;\n  max-height: 46vh;\n}\n.ig-prompt-foot {\n  padding: 6px 9px 9px;\n  gap: 2px;\n}\n.ig-prompt-foot .ig-btn {\n  background: var(--ig-bg);\n  border-color: var(--ig-line);\n  border-radius: 8px;\n  color: var(--ig-ink);\n}\n.ig-prompt-foot small {\n  margin-right: 6px;\n}\n.ig-url {\n  margin: 8px;\n}\n.ig-mask {\n  padding: 0 10px 6px;\n  flex-wrap: wrap;\n}\n.ig-mask img {\n  width: 40px;\n  height: 40px;\n  object-fit: contain;\n  border: 1px solid var(--ig-line);\n  border-radius: 6px;\n}\n.ig-mask small {\n  min-width: 100px;\n  font-size: 11px;\n}\n.ig-thumbs {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 9px;\n  padding: 8px 12px;\n}\n.ig-thumbs > div {\n  position: relative;\n  display: grid;\n  place-items: center;\n  background: var(--ig-bg);\n  width: 52px;\n  height: 52px;\n  border-radius: 9px;\n}\n.ig-thumbs img {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  border-radius: inherit;\n}\n.ig-thumbs .ig-btn {\n  position: absolute;\n  right: -5px;\n  top: -5px;\n  width: 18px;\n  min-height: 18px;\n  border-radius: 50%;\n  color: white;\n  background: #222b;\n}\n.ig-thumbs .ig-btn:hover:not(:disabled) {\n  background: #222;\n}\n.ig-details > summary {\n  display: flex;\n  gap: 7px;\n  align-items: center;\n  justify-content: space-between;\n  cursor: pointer;\n  list-style: none;\n  color: var(--ig-muted);\n  padding: 4px 0;\n}\n.ig-details > summary::-webkit-details-marker {\n  display: none;\n}\n.ig-details[open] > summary svg:last-child {\n  transform: rotate(180deg);\n}\n.ig-details[open] > summary {\n  margin-bottom: 9px;\n}\n.ig-details dl {\n  display: grid;\n  grid-template-columns: auto minmax(0, 1fr);\n  gap: 6px 14px;\n  font-size: 12px;\n}\n.ig-details dt {\n  color: var(--ig-muted);\n}\n.ig-working,\n.ig .ig-send {\n  font-size: 14px;\n  min-height: 42px;\n  border-radius: 11px;\n}\n.ig-working {\n  color: var(--ig-link);\n  background: var(--ig-tint);\n  padding: 6px 9px;\n}\n.ig-empty {\n  margin: 12cqw auto 0;\n  max-width: 300px;\n  text-align: center;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 14px;\n  color: var(--ig-muted);\n  padding: 22px 12px;\n}\n.ig-empty strong {\n  color: var(--ig-ink);\n  font-size: 18px;\n}\n.ig-empty .ig-btn {\n  padding: 10px 20px;\n}\n.ig-empty .ig-mark {\n  width: 66px;\n  height: 66px;\n  border-radius: 20px;\n}\n.ig-model-tag {\n  background: var(--ig-tint);\n  padding: 4px 5px 4px 10px;\n  border-radius: 9px;\n  font-size: 12px;\n  color: var(--ig-link);\n}\n.ig-models,\n.ig-summary {\n  font-size: 12px;\n  max-height: 100px;\n  overflow: auto;\n  white-space: pre-wrap;\n}\n.ig-spin {\n  animation: ig-turn 1s linear infinite;\n}\n@keyframes ig-turn {\n  to {\n    transform: rotate(360deg);\n  }\n}\n\n@container (min-width:380px) {\n  .ig-main-3 {\n    grid-template-columns: 1.35fr 1fr 0.8fr;\n  }\n}\n";

// ui/response.css
var response_default = ".ig-storage .ig-row:first-child {\n  gap: 4px;\n}\n.ig-storage-buttons,\n.ig-raw-actions,\n.ig-raw-meta {\n  flex-wrap: wrap;\n}\n.ig-response {\n  background: var(--ig-bg);\n  margin: auto;\n  padding: 18px;\n  border: 1px solid var(--ig-line);\n  border-radius: 16px;\n  width: min(800px, 94vw);\n  max-height: 90vh;\n  box-shadow: 0 14px 80px #0002;\n}\n.ig-response[open] {\n  display: flex;\n  flex-direction: column;\n  gap: 11px;\n}\n.ig-response::backdrop {\n  background: #090e1c80;\n}\n.ig-response header > svg {\n  color: var(--ig-link);\n}\n.ig-raw-meta {\n  color: var(--ig-muted);\n  font-size: 12px;\n  gap: 6px 12px;\n}\n.ig-raw-text {\n  flex: 1 1 auto;\n  min-height: 100px;\n  height: 51vh;\n  overflow: auto;\n  padding: 14px;\n  margin: 0;\n  border: 1px solid var(--ig-line);\n  border-radius: 11px;\n  background: var(--ig-soft);\n  color: var(--ig-ink);\n  font:\n    12px/1.7 ui-monospace,\n    Consolas,\n    monospace;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n  overscroll-behavior: contain;\n  user-select: text;\n}\n.ig-format {\n  width: fit-content;\n  padding: 3px;\n  gap: 1px;\n  background: var(--ig-soft);\n  border-radius: 9px;\n}\n.ig .ig-format .ig-btn {\n  padding: 4px 11px;\n  min-height: 27px;\n  border-radius: 7px;\n  border: 0;\n  font-size: 12px;\n}\n.ig .ig-format .ig-btn[aria-pressed='false'] {\n  background: transparent;\n  color: var(--ig-muted);\n}\n.ig .ig-format .ig-btn[aria-pressed='true'] {\n  box-shadow: 0 1px 4px #0001;\n  color: var(--ig-link);\n}\n.ig-pages {\n  justify-content: center;\n  font-size: 12px;\n  color: var(--ig-muted);\n}\n.ig-summary-actions {\n  flex-wrap: wrap;\n  justify-content: space-between;\n  gap: 4px;\n}\n.ig-location {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  min-width: 0;\n}\n.ig-location span {\n  min-width: 0;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n@media (max-width: 460px) {\n  .ig-response {\n    padding: 12px;\n    gap: 8px;\n  }\n  .ig-raw-actions .ig-btn {\n    padding-inline: 8px;\n  }\n  .ig-raw-actions .ig-grow:not(:empty) {\n    flex-basis: 100%;\n    order: 1;\n  }\n  .ig-raw-actions {\n    justify-content: flex-end;\n  }\n}\n@container (max-width:365px) {\n  .ig-storage .ig-row:has(input) {\n    flex-wrap: wrap;\n  }\n  .ig-storage input.ig-grow {\n    flex-basis: 100%;\n  }\n}\n";

// ui/plugin.jsx
var name = "dsh-image-gen";
var title = () => "图片创作";
function apply(ctx) {
  const pickDirectory = async () => {
    const native = globalThis.__DSH_DIRECTORY_PICKER__;
    if (native?.pick) return native.pick();
    const workspace = ctx.get?.("uiWorkspace");
    if (workspace?.pickDirectory) return workspace.pickDirectory();
    throw new Error("当前客户端没有目录选择器。");
  };
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = style_default + cards_default + response_default;
    document.head.append(style);
    return () => style.remove();
  });
  ctx.inject(["sidebarRight", "sidebarRightTabs"], (scope) => {
    scope.effect(
      () => scope.sidebarRightTabs.register({
        id: name,
        kind: name,
        priority: "extension",
        title,
        guide: [
          {
            id: "studio",
            order: 35,
            title,
            description: () => "文生图、参考图编辑和创作历史",
            icon: () => /* @__PURE__ */ import_react7.default.createElement(Icon, { size: 23 })
          }
        ]
      })
    );
    scope.slots.inject(
      "sidebar.right.pane.tab",
      () => scope.slots.register({ name: "sidebar.right.pane.tab", key: name }, () => /* @__PURE__ */ import_react7.default.createElement(Panel, { pickDirectory }))
    );
    scope.slots.inject(
      "conversation.composer.dock",
      () => scope.slots.register({ name: "conversation.composer.dock", id: name, order: 4, label: "图片创作" }, () => /* @__PURE__ */ import_react7.default.createElement("span", { className: "ig ig-launch" }, /* @__PURE__ */ import_react7.default.createElement(
        Btn,
        {
          title: "打开图片创作",
          icon: "art",
          className: "ig-quiet",
          onClick: () => scope.sidebarRight.openTab(name)
        },
        "生图"
      )))
    );
  });
  ctx.slots.inject(
    "settings.section",
    () => ctx.slots.register({ name: "settings.section", id: name, order: 47, label: title }, () => /* @__PURE__ */ import_react7.default.createElement(Panel, { settings: true, pickDirectory }))
  );
  ctx.inject(["uiConversation"], (scope) => {
    scope.uiConversation.events.register(resultEvent);
    scope.slots.inject(
      "conversation.chat.node",
      () => scope.slots.register({ name: "conversation.chat.node", key: NODE }, Result)
    );
  });
  ctx.slots.inject(
    "conversation.composer",
    () => ctx.slots.register({ name: "conversation.composer", priority: 0, select: selectApproval }, (props) => /* @__PURE__ */ import_react7.default.createElement(Approval, { key: props.matched.pending.key, matched: props.matched }))
  );
}
var plugin_default = { name, inject: ["slots"], apply };
return module.exports.default; } });
