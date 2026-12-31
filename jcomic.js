/** @type {import('./_venera_.js')} */


// [WorkBuddy] 统一中文状态码与拦截原因格式化
function __wbHttpErr(resOrStatus, extraReason) {
    const isObj = resOrStatus && typeof resOrStatus === "object";
    const status = isObj ? Number(resOrStatus.status || 0) : Number(resOrStatus || 0);
    const body = isObj && typeof resOrStatus.body === "string" ? resOrStatus.body : "";
    const hdrs = (isObj && resOrStatus.headers) || {};
    const cfMitigated = String(hdrs["cf-mitigated"] || hdrs["CF-Mitigated"] || "").toLowerCase();
    const isCfChallenge = cfMitigated.indexOf("challenge") !== -1 ||
        body.indexOf("challenge-platform") !== -1 ||
        body.indexOf("cf-browser-verification") !== -1 ||
        body.indexOf("Just a moment") !== -1 ||
        body.indexOf("__cf_chl_") !== -1;
    const suffix = extraReason ? "（" + String(extraReason).trim() + "）" : "";
    if (status === 401) {
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：临时访问凭证可能已过期，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请点击「完成人机验证」或切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点或分流" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（如共享节点被封禁），请切换代理节点 IP 或稍后再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

const JCOMIC_BASE = "https://jcomic.net";
const JCOMIC_REFERER = JCOMIC_BASE + "/";
const JCOMIC_IMG_HEADERS = {
  Referer: JCOMIC_REFERER,
  "Sec-Fetch-Dest": "image",
  "Sec-Fetch-Mode": "no-cors",
  "Sec-Fetch-Site": "same-site",
};

function trimTitle(raw) {
  if (!raw) return "";
  const idx = raw.lastIndexOf(" (");
  if (idx > 0) return raw.slice(0, idx).trim();
  return raw.trim();
}

function safeDecodeURIComponent(str) {
  if (!str) return "";
  try {
    return decodeURIComponent(str);
  } catch (_) {
    return String(str).replace(/%[0-9A-Fa-f]{2}/g, (m) => {
      try {
        return decodeURIComponent(m);
      } catch (_) {
        return m;
      }
    });
  }
}

function unescapeHtmlAttr(str) {
  if (!str) return "";
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/g, '"')
    .trim();
}

function decodeLockedUrl(lockedStr) {
  if (!lockedStr || typeof lockedStr !== "string") return "";
  if (!lockedStr.startsWith("JCOMIC_TRAPS_")) return "";
  try {
    const cleanStr = lockedStr.substring("JCOMIC_TRAPS_".length);
    const unreversed = cleanStr.split("").reverse().join("");
    // 严禁使用 atob（QuickJS 无 atob），使用 Venera 原生 Convert API
    const decoded = Convert.decodeUtf8(Convert.decodeBase64(unreversed));
    return unescapeHtmlAttr(decoded);
  } catch (_) {
    return "";
  }
}

function normalizeUrl(raw) {
  const s = unescapeHtmlAttr(raw);
  if (!s) return "";
  if (s.startsWith("//")) return "https:" + s;
  if (s.startsWith("/")) return JCOMIC_BASE + s;
  return s;
}

function parseIdFromHref(href) {
  if (!href) return null;
  const u = String(href).split("?")[0];
  const parts = u.split("/").filter(Boolean);
  if (parts.length >= 2) {
    return safeDecodeURIComponent(parts[1]);
  }
  return parts.length ? safeDecodeURIComponent(parts[parts.length - 1]) : null;
}

function parseEpIdFromHref(href) {
  if (!href) return null;
  const u = String(href).split("?")[0];
  const parts = u.split("/").filter(Boolean);
  if (parts.length >= 3) {
    return safeDecodeURIComponent(parts[2]);
  }
  return null;
}

function extractImageUrl(img) {
  if (!img || !img.attributes) return "";
  const raw =
    img.attributes["data-src"] ||
    img.attributes["src"] ||
    img.attributes["data-original"] ||
    img.attributes["data-lazy-src"] ||
    decodeLockedUrl(img.attributes["data-locked"]) ||
    "";
  return normalizeUrl(raw);
}

function extractFallbackImageUrl(img) {
  if (!img || !img.attributes) return "";
  if (img.attributes["data-fallback"]) {
    return normalizeUrl(img.attributes["data-fallback"]);
  }
  const onerr = img.attributes["onerror"] || "";
  const m = /this\.src=['"]([^'"]+)['"]/.exec(onerr);
  return m && m[1] ? normalizeUrl(m[1]) : "";
}

function extractTagTexts(root, prefix) {
  const btns = root.querySelectorAll(`a[href^="${prefix}"] button`);
  if (btns && btns.length) {
    return Array.from(btns)
      .map((b) => (b.text || "").trim())
      .filter(Boolean);
  }
  const anchors = root.querySelectorAll(`a[href^="${prefix}"]`);
  return Array.from(anchors)
    .map((a) => (a.text || "").trim())
    .filter(Boolean);
}

class JComic extends ComicSource {
  name = "jcomic.net";
  key = "jcomic";

  version = "1.0.5";
  tags = ["B级", "18+", "中文"];
  minAppVersion = "1.4.6";

  url = "https://yujunluo.github.io/venera-sources/jcomic.js";

  currentComic = null;
  // canonicalUrl -> { signedUrl: string, ts: number, pagePath: string }
  _fallbackMap = new Map();
  // pagePath -> Promise<void> (防并发重签请求风暴)
  _refreshPromises = new Map();

  _buildUrl(path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    if (!path.startsWith("/")) path = "/" + path;
    return JCOMIC_BASE + path;
  }

  _rememberFallback(primaryUrl, fallbackUrl, pagePath) {
    if (!primaryUrl) return;
    if (this._fallbackMap.size > 3000) {
      const firstKey = this._fallbackMap.keys().next().value;
      if (firstKey !== undefined) this._fallbackMap.delete(firstKey);
    }
    const prev = this._fallbackMap.get(primaryUrl);
    this._fallbackMap.set(primaryUrl, {
      signedUrl: fallbackUrl || prev?.signedUrl || "",
      ts: fallbackUrl ? Date.now() : (prev?.ts || 0),
      pagePath: pagePath || prev?.pagePath || "",
    });
  }

  _harvestFallbacksFromDoc(doc, pagePath) {
    const imgs = doc.querySelectorAll("img.jcomic-img, img.comic-thumb, article.comic-card img, main img");
    Array.from(imgs).forEach((img) => {
      const src = extractImageUrl(img);
      const fb = extractFallbackImageUrl(img);
      if (src && fb) {
        this._rememberFallback(src, fb, pagePath);
      }
    });
  }

  async _refreshPageSignatures(pagePath) {
    if (!pagePath) return;
    const existing = this._refreshPromises.get(pagePath);
    if (existing) {
      await existing;
      return;
    }
    const task = (async () => {
      const resp = await Network.get(this._buildUrl(pagePath), {
        referer: JCOMIC_REFERER,
        "cache-time": "no",
      });
      if (resp.status !== 200) return;
      const doc = new HtmlDocument(resp.body);
      try {
        this._harvestFallbacksFromDoc(doc, pagePath);
      } finally {
        doc.dispose();
      }
    })();
    this._refreshPromises.set(pagePath, task);
    try {
      await task;
    } finally {
      this._refreshPromises.delete(pagePath);
    }
  }

  async _resolveFallbackConfig(primaryUrl, defaultPagePath) {
    let entry = this._fallbackMap.get(primaryUrl);
    const now = Date.now();
    // Cloudflare R2 X-Amz-Expires=60 有效期 60 秒，< 45s 直接复用缓存签名
    if (entry && entry.signedUrl && now - entry.ts < 45000) {
      return {
        url: entry.signedUrl,
        headers: JCOMIC_IMG_HEADERS,
      };
    }
    const pagePath = entry?.pagePath || defaultPagePath;
    if (pagePath) {
      try {
        await this._refreshPageSignatures(pagePath);
        entry = this._fallbackMap.get(primaryUrl);
        if (entry && entry.signedUrl) {
          return {
            url: entry.signedUrl,
            headers: JCOMIC_IMG_HEADERS,
          };
        }
      } catch (_) {}
    }
    return null;
  }

  _parseComicCard(card, listPagePath) {
    try {
      const link = card.querySelector('a[href^="/eps/"], a[href^="/page/"]');
      if (!link) return null;
      const href = link.attributes["href"];
      const id = parseIdFromHref(href);
      if (!id) return null;

      const img = card.querySelector("img.comic-thumb") || card.querySelector("a img") || card.querySelector("img");
      const cover = extractImageUrl(img);
      const fb = extractFallbackImageUrl(img);
      const cardPath = href ? String(href).split("?")[0] : listPagePath;
      if (cover) this._rememberFallback(cover, fb, listPagePath || cardPath);

      const titleEl = card.querySelector("p.comic-title, h2.comic-title, h3.comic-title");
      const rawTitle = titleEl ? titleEl.text.trim() : id;
      const title = trimTitle(rawTitle) || id;

      const authors = extractTagTexts(card, "/author/");
      const subTitle = authors.join(" ");
      const tags = extractTagTexts(card, "/cat/");

      const dateEl = card.querySelector("p.comic-date");
      const description = dateEl ? dateEl.text.trim() : "";

      return new Comic({
        id: String(id),
        title: String(title),
        subTitle: String(subTitle),
        cover: String(cover),
        tags,
        language: "zh-Hant",
        description: String(description),
      });
    } catch (_) {
      return null;
    }
  }

  _parseComicList(doc, listPagePath) {
    const cards = doc.querySelectorAll(
      "article.comic-card, div.row.col-lg-4.col-md-6.col-xs-12, div.row.col-md-6.col-xs-12"
    );
    const result = [];
    const seen = new Set();
    cards.forEach((card) => {
      const c = this._parseComicCard(card, listPagePath);
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        result.push(c);
      }
    });
    return result;
  }

  _parseMaxPage(doc) {
    const pag = doc.querySelector("nav.pagination, ul.pagination");
    if (!pag) return 1;
    const as = pag.querySelectorAll("a");
    let max = 1;
    as.forEach((a) => {
      const t = (a.text || "").trim();
      const n = parseInt(t, 10);
      if (!Number.isNaN(n) && n > max) max = n;
    });
    return max;
  }

  init() {}

  /// explore
  explore = [
    {
      title: "最近更新",
      type: "multiPageComicList",
      load: async (page) => {
        if (!page) page = 1;
        const encoded = encodeURIComponent("最近更新");
        const path = page === 1 ? `/cat/${encoded}` : `/cat/${encoded}/${page}`;
        const url = this._buildUrl(path);

        const resp = await Network.get(url, { referer: JCOMIC_REFERER });
        if (resp.status !== 200) throw new Error(__wbHttpErr(resp));

        const doc = new HtmlDocument(resp.body);
        try {
          const comics = this._parseComicList(doc, path);
          const maxPage = this._parseMaxPage(doc);
          return { comics, maxPage };
        } finally {
          doc.dispose();
        }
      },
    },
  ];

  // 分类列表
  category = {
    title: "jcomic.net",
    parts: [
      {
        name: "分類",
        type: "fixed",
        categories: [
          "最近更新",
          "隨機",
          "全彩",
          "長篇",
          "單行本",
          "同人",
          "短篇",
          "Cosplay",
          "歐美",
          "WEBTOON",
          "圓神領域",
          "碧藍幻想",
          "CG雜圖",
          "英語 ENG",
          "生肉",
          "純愛",
          "百合花園",
          "耽美花園",
          "偽娘哲學",
          "後宮閃光",
          "扶他樂園",
          "姐姐系",
          "妹妹系",
          "SM",
          "性轉換",
          "足の恋",
          "重口地帶",
          "人妻",
          "NTR",
          "強暴",
          "非人類",
          "艦隊收藏",
          "Love Live",
          "SAO 刀劍神域",
          "Fate",
          "東方",
          "禁書目錄",
        ],
        itemType: "category",
        categoryParams: [
          "最近更新",
          "隨機",
          "全彩",
          "長篇",
          "單行本",
          "同人",
          "短篇",
          "Cosplay",
          "歐美",
          "WEBTOON",
          "圓神領域",
          "碧藍幻想",
          "CG雜圖",
          "英語 ENG",
          "生肉",
          "純愛",
          "百合花園",
          "耽美花園",
          "偽娘哲學",
          "後宮閃光",
          "扶他樂園",
          "姐姐系",
          "妹妹系",
          "SM",
          "性轉換",
          "足の恋",
          "重口地帶",
          "人妻",
          "NTR",
          "強暴",
          "非人類",
          "艦隊收藏",
          "Love Live",
          "SAO 刀劍神域",
          "Fate",
          "東方",
          "禁書目錄",
        ],
      },
    ],
    enableRankingPage: false,
  };

  categoryComics = {
    /**
     * @param category {string}
     * @param param {string}
     * @param options {string[]}
     * @param page {number}
     */
    load: async (category, param, options, page) => {
      if (!page) page = 1;
      let rawTarget = param || category || "最近更新";
      let prefix = "/cat";
      if (category === "作者" || String(rawTarget).startsWith("author:")) {
        prefix = "/author";
        if (String(rawTarget).startsWith("author:")) {
          rawTarget = String(rawTarget).substring(7);
        }
      }
      const encoded = encodeURIComponent(rawTarget);
      const path = page === 1 ? `${prefix}/${encoded}` : `${prefix}/${encoded}/${page}`;
      const url = this._buildUrl(path);

      const resp = await Network.get(url, { referer: JCOMIC_REFERER });
      if (resp.status !== 200) throw new Error(__wbHttpErr(resp));

      const doc = new HtmlDocument(resp.body);
      try {
        const comics = this._parseComicList(doc, path);
        const maxPage = this._parseMaxPage(doc);
        return { comics, maxPage };
      } finally {
        doc.dispose();
      }
    },
    optionList: [],
    ranking: null,
  };

  /// 搜索
  search = {
    /**
     * @param keyword {string}
     * @param options {string[]}
     * @param page {number}
     */
    load: async (keyword, options, page) => {
      if (!page) page = 1;
      const kw = (keyword || "").trim();
      if (!kw) {
        return { comics: [], maxPage: 1 };
      }
      const encoded = encodeURIComponent(kw);
      const path = page === 1 ? `/search/${encoded}` : `/search/${encoded}/${page}`;
      const url = this._buildUrl(path);

      const resp = await Network.get(url, { referer: JCOMIC_REFERER });
      if (resp.status !== 200) throw new Error(__wbHttpErr(resp));

      const doc = new HtmlDocument(resp.body);
      try {
        const comics = this._parseComicList(doc, path);
        const maxPage = this._parseMaxPage(doc);
        return { comics, maxPage };
      } finally {
        doc.dispose();
      }
    },
    optionList: [
      {
        type: "select",
        options: ["0-Default"],
        label: "sort",
        default: null,
      },
    ],
    enableTagsSuggestions: false,
  };

  /// 单本漫画
  comic = {
    /**
     * 载入漫画信息和章节列表
     * @param id {string}
     * @returns {Promise<ComicDetails>}
     */
    loadInfo: async (id) => {
      const encodedId = encodeURIComponent(id);
      let pagePath = `/eps/${encodedId}`;
      let url = this._buildUrl(pagePath);
      let resp = await Network.get(url, { referer: JCOMIC_REFERER });
      let fromPageFallback = false;

      if (resp.status !== 200) {
        pagePath = `/page/${encodedId}`;
        const pageUrl = this._buildUrl(pagePath);
        const pageResp = await Network.get(pageUrl, { referer: JCOMIC_REFERER });
        if (pageResp.status !== 200) {
          throw new Error(__wbHttpErr(resp));
        }
        url = pageUrl;
        resp = pageResp;
        fromPageFallback = true;
      }

      const doc = new HtmlDocument(resp.body);
      try {
        const infoBlock = doc.querySelector("section.eps-info, div.row.col-md-6.col-xs-12, article.comic-card");

        let rawTitle = id;
        let cover = "";
        let authors = [];
        let categories = [];
        let uploadTime = "";
        let explicitPages = 0;

        if (infoBlock) {
          const titleEl = infoBlock.querySelector("h1.comic-title, p.comic-title, h1");
          if (titleEl && titleEl.text.trim()) rawTitle = titleEl.text.trim();

          const img = infoBlock.querySelector("img.comic-thumb") || infoBlock.querySelector("a img") || infoBlock.querySelector("img");
          cover = extractImageUrl(img);
          const fb = extractFallbackImageUrl(img);
          if (cover) this._rememberFallback(cover, fb, pagePath);

          authors = extractTagTexts(infoBlock, "/author/");
          categories = extractTagTexts(infoBlock, "/cat/");

          const dateEls = infoBlock.querySelectorAll("p.comic-date");
          for (const de of dateEls) {
            const dt = (de.text || "").trim();
            const pm = /(?:頁數|页数)\s*[:：]\s*(\d+)/.exec(dt);
            if (pm) explicitPages = parseInt(pm[1], 10) || 0;
            if (/\d{4}-\d{2}-\d{2}/.test(dt) || /更新/.test(dt)) {
              uploadTime = dt.replace(/^最後更新\s*[:：]\s*/, "").trim();
            } else if (!uploadTime && dt) {
              uploadTime = dt;
            }
          }
        } else if (fromPageFallback) {
          const h1El = doc.querySelector("h1.list-title, h1.comic-title, h1");
          if (h1El && h1El.text.trim()) rawTitle = h1El.text.trim();
          const firstImg = doc.querySelector("img.jcomic-img, img.comic-thumb, main img");
          cover = extractImageUrl(firstImg);
          const fb = extractFallbackImageUrl(firstImg);
          if (cover) this._rememberFallback(cover, fb, pagePath);
          authors = extractTagTexts(doc, "/author/");
          categories = extractTagTexts(doc, "/cat/");
        } else {
          throw new Error("解析漫画详情失败：源站页面结构可能变化或该作品不存在");
        }

        const title = trimTitle(rawTitle) || String(id);
        let totalPages = explicitPages || 1;
        const pageMatch = /\((\d+)\)/.exec(rawTitle);
        if (pageMatch) {
          totalPages = parseInt(pageMatch[1], 10) || totalPages;
        }

        // 章节列表
        const allPageLinks = doc.querySelectorAll('section.eps-list a[href^="/page/"], a[href^="/page/"]');
        const eps = [];
        const seenEpIds = new Set();

        allPageLinks.forEach((a) => {
          const href = a.attributes["href"];
          const linkComicId = parseIdFromHref(href);
          if (linkComicId === id) {
            const epId = parseEpIdFromHref(href);
            if (epId && !seenEpIds.has(epId)) {
              seenEpIds.add(epId);
              let text = (a.text || "").trim();
              if (!text) {
                const btn = a.querySelector("button");
                if (btn) text = (btn.text || "").trim();
              }
              eps.push({
                id: String(epId),
                title: text || `第${epId}話`,
              });
            }
          }
        });

        const tags = new Map();
        if (authors.length) tags.set("authors", authors);
        if (categories.length) tags.set("categories", categories);

        const chapters = new Map();
        if (eps.length > 0) {
          eps.forEach((ep) => {
            chapters.set(ep.id, ep.title);
          });
        } else {
          // 单话作品无子章节链接时兜底，防止空 Map 导致 0 章节无法阅读
          chapters.set("", "第1話");
        }

        const related = this._parseComicList(doc, pagePath).filter((c) => c.id !== id);

        this.currentComic = {
          id,
          title,
          cover,
          authors,
          categories,
          eps,
        };

        return new ComicDetails({
          title: String(title),
          subTitle: authors.length ? authors.join(" ") : undefined,
          cover: String(cover),
          tags,
          chapters,
          maxPage: totalPages,
          thumbnails: cover ? [cover] : undefined,
          uploadTime: uploadTime || undefined,
          url: String(url),
          recommend: related.length ? related : undefined,
        });
      } finally {
        doc.dispose();
      }
    },

    /**
     * 载入章节图片
     * @param comicId {string}
     * @param epId {string}
     * @returns {Promise<{images: string[]}>}
     */
    loadEp: async (comicId, epId) => {
      const encodedComicId = encodeURIComponent(comicId);
      let path = `/page/${encodedComicId}`;
      if (epId && epId !== "0" && epId !== "__single__") {
        path += "/" + encodeURIComponent(epId);
      }
      const url = JCOMIC_BASE + path;

      // 禁用 7 天响应缓存，确保进章拿到新鲜 60s 有效期的 R2 签名备用地址
      const resp = await Network.get(url, {
        referer: JCOMIC_REFERER,
        "cache-time": "no",
      });
      if (resp.status !== 200) throw new Error(__wbHttpErr(resp));

      const doc = new HtmlDocument(resp.body);
      try {
        let imgs = doc.querySelectorAll("img.jcomic-img");
        if (!imgs || imgs.length === 0) {
          imgs = doc.querySelectorAll("main img");
        }
        if (!imgs || imgs.length === 0) {
          imgs = doc.querySelectorAll("img.comic-thumb, img");
        }
        const images = [];
        Array.from(imgs).forEach((img) => {
          const src = extractImageUrl(img);
          const fb = extractFallbackImageUrl(img);
          const chosen = src || fb;
          if (!chosen || /\/logo|favicon|\.svg(?:[?#]|$)/i.test(chosen)) return;
          if (src) {
            this._rememberFallback(src, fb, path);
            images.push(src);
          } else if (fb) {
            images.push(fb);
          }
        });

        return { images };
      } finally {
        doc.dispose();
      }
    },

    onImageLoad: (url, comicId, epId) => {
      const encodedComicId = comicId ? encodeURIComponent(comicId) : "";
      let epPath = encodedComicId ? `/page/${encodedComicId}` : "";
      if (epPath && epId && epId !== "0" && epId !== "__single__") {
        epPath += "/" + encodeURIComponent(epId);
      }
      return {
        url,
        headers: JCOMIC_IMG_HEADERS,
        onLoadFailed: async () => {
          return await this._resolveFallbackConfig(url, epPath);
        },
      };
    },

    onThumbnailLoad: (url) => {
      return {
        url,
        headers: JCOMIC_IMG_HEADERS,
        onLoadFailed: async () => {
          return await this._resolveFallbackConfig(
            url,
            `/cat/${encodeURIComponent("最近更新")}`
          );
        },
      };
    },

    onClickTag: (namespace, tag) => {
      if (namespace === "authors") {
        return {
          page: "category",
          attributes: {
            category: "作者",
            param: "author:" + tag,
          },
        };
      }
      return {
        page: "category",
        attributes: {
          category: "分類",
          param: tag,
        },
      };
    },

    link: {
      domains: ["jcomic.net"],
      linkToId: (url) => {
        const reg = /https?:\/\/jcomic\.net\/(?:eps|page)\/([^\/?#]+)(?:\/[^\/?#]+)?/;
        const m = reg.exec(url);
        if (!m) throw new Error("无效的 jcomic 漫画链接");
        return safeDecodeURIComponent(m[1]);
      },
    },
  };
}
