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

class ManWaBa extends ComicSource {
  // Note: The fields which are marked as [Optional] should be removed if not used

  // name of the source
  name = "漫蛙吧";

  // unique id of the source
  key = "manwaba";

  version = "1.2.5";

  tags = ["A级", "18+", "韩漫", "中文"];

  minAppVersion = "1.4.0";

  // update url
  url = "https://yujunluo.github.io/venera-sources/manwaba.js";

  // mwuu.cc -> manwauu.cc -> www.manwacs.cc -> www.mwli.cc（避免 POST 遇 301 被转为 GET 触发 405）
  baseHost = "https://www.mwli.cc";
  api = "https://www.mwli.cc/api";
  IMAGE_ROUTES = [
    "https://52.128.238.250:5367",
    "https://38.147.106.154:8088",
    "https://38.246.114.12:8067",
    "https://mwtusi.cc",
    "https://tu.mwzu.cc",
  ];

  settings = {
    mirrorSite: {
      title: "分流站点选择",
      type: "select",
      options: [
        { value: "https://www.mwli.cc", text: "www.mwli.cc (漫蛙吧API·直连/代理双通)" },
        { value: "https://manwaun.cc", text: "manwaun.cc (正牌漫蛙镜像1·仅国内直连)" },
        { value: "https://manwaur.cc", text: "manwaur.cc (正牌漫蛙镜像2·仅国内直连)" },
        { value: "https://manwaul.cc", text: "manwaul.cc (正牌漫蛙镜像3·仅国内直连)" },
        { value: "https://manwaus.cc", text: "manwaus.cc (正牌漫蛙镜像4·仅国内直连)" },
      ],
      default: "https://www.mwli.cc",
    },
    customMirror: {
      title: "自定义正牌漫蛙镜像域名（选填，发布页 manwajs.vip）",
      type: "input",
      default: "",
    },
    imgHostParam: {
      title: "正牌漫蛙图床线路",
      type: "select",
      options: [
        { value: "?img_host=1", text: "加速图床1 (推荐)" },
        { value: "?img_host=2", text: "加速图床2" },
        { value: "", text: "默认图床" },
      ],
      default: "?img_host=1",
    },
  };

  get activeSite() {
    let custom = (this.loadSetting("customMirror") || "").trim();
    if (custom) {
      if (!/^https?:\/\//i.test(custom)) custom = "https://" + custom;
      custom = custom.replace(/\/+$/, "");
      if (custom.includes("manwacs.cc") || custom.includes("mwli.cc")) {
        return { url: "https://www.mwli.cc", isHtmlMirror: false };
      }
      return { url: custom, isHtmlMirror: true };
    }
    let site = (this.loadSetting("mirrorSite") || "https://www.mwli.cc").trim().replace(/\/+$/, "");
    if (!site || site.includes("manwacs.cc") || site.includes("mwli.cc")) {
      return { url: "https://www.mwli.cc", isHtmlMirror: false };
    }
    return { url: site, isHtmlMirror: true };
  }

  _toAbsUrl(href, siteUrl) {
    if (!href) return "";
    href = String(href).trim();
    if (/^https?:\/\//i.test(href)) return href;
    if (href.startsWith("//")) return "https:" + href;
    if (href.startsWith("/")) return siteUrl + href;
    return siteUrl + "/" + href;
  }

  _withMirrorImgHost(url) {
    const hostParam = this.loadSetting("imgHostParam") ?? "?img_host=1";
    if (!hostParam) return url;
    const raw = hostParam.replace(/^\?/, "");
    return url + (url.includes("?") ? "&" : "?") + raw;
  }

  async _fetchMirrorDoc(url, siteUrl, referer) {
    url = this._withMirrorImgHost(url);
    let res = await Network.get(url, {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      "Referer": referer || `${siteUrl}/`,
    });
    if (res.status !== 200) {
      throw __wbHttpErr(res);
    }
    if (typeof res.body === "string" && (res.body.includes("<title>Google</title>") || res.body.includes("www.gstatic.com/images/branding"))) {
      throw "正牌漫蛙镜像已屏蔽海外代理节点（重定向至 Google）：请关闭代理使用国内直连访问，或在源设置中切回默认 www.manwacs.cc 分流";
    }
    return new HtmlDocument(res.body);
  }

  _parseMirrorBookId(href) {
    if (!href) return "";
    let m = String(href).match(/\/book\/(\d+)/);
    return m ? m[1] : String(href).replace(/\/+$/, "").split("/").pop();
  }

  _parseMirrorListItems(doc, selector, titleSelector, siteUrl) {
    let items = doc.querySelectorAll(selector);
    let comics = [];
    for (let el of items) {
      let a = el.localName === "a" ? el : el.querySelector("a[href]");
      let href = a?.attributes?.["href"] || el.attributes?.["href"] || "";
      let id = this._parseMirrorBookId(href);
      if (!id) continue;
      let title = (titleSelector ? el.querySelector(titleSelector)?.text : "") || a?.attributes?.["title"] || el.attributes?.["title"] || a?.text || "";
      title = title.trim();
      if (!title) continue;
      let img = el.querySelector("img");
      let coverRaw = img?.attributes?.["data-original"] || img?.attributes?.["data-src"] || img?.attributes?.["src"] || "";
      let cover = this._toAbsUrl(coverRaw, siteUrl);
      comics.push(new Comic({
        id: String(id),
        title: title,
        cover: cover,
      }));
    }
    return comics;
  }

  init() {
    /**
     * Sends an HTTP request.
     * @param {string} url - The URL to send the request to.
     * @param {string} method - The HTTP method (e.g., GET, POST, PUT, PATCH, DELETE).
     * @param {Object} params - The query parameters to include in the request.
     * @param {Object} headers - The headers to include in the request.
     * @param {string} payload - The payload to include in the request.
     * @returns {Promise<Object>} The response from the request.
     */
    this.fetchJson = async (
      url,
      { method = "GET", params, headers, payload }
    ) => {
      if (params) {
        let params_str = Object.keys(params)
          .map((key) => `${key}=${encodeURIComponent(params[key])}`)
          .join("&");
        url += `${url.includes("?") ? "&" : "?"}${params_str}`;
      }
      const reqHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Referer": `${this.baseHost}/`,
        ...(headers || {}),
      };
      if (method.toUpperCase() === "POST" && !reqHeaders["Content-Type"] && !reqHeaders["content-type"]) {
        reqHeaders["Content-Type"] = "application/json";
      }
      let res = await Network.sendRequest(method, url, reqHeaders, payload);
      if (res.status !== 200) {
        throw __wbHttpErr(res);
      }
      let json = JSON.parse(res.body);
      return json;
    };
    this.logger = {
      error: (msg) => {
        log("error", this.name, msg);
      },
      info: (msg) => {
        log("info", this.name, msg);
      },
      warn: (msg) => {
        log("warning", this.name, msg);
      },
    };
  }

  // explore page list
  explore = [
    {
      // title of the page.
      // title is used to identify the page, it should be unique
      title: this.name,

      /// multiPartPage or multiPageComicList or mixed
      type: "singlePageWithMultiPart",

      /**
       * load function
       * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
       * @returns {{}}
       * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: PageJumpTarget}]
       * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
       * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
       */
      load: async (page) => {
        const site = this.activeSite;
        if (site.isHtmlMirror) {
          let result = {};
          const rankDoc = await this._fetchMirrorDoc(`${site.url}/rank`, site.url);
          const hot = this._parseMirrorListItems(rankDoc, "#rankList_2 > a", null, site.url);
          rankDoc.dispose();
          if (hot.length > 0) result["热门排行"] = hot;
          const listDoc = await this._fetchMirrorDoc(`${site.url}/booklist`, site.url);
          const latest = this._parseMirrorListItems(listDoc, "ul.manga-list-2 > li", "p.manga-list-2-title", site.url);
          listDoc.dispose();
          if (latest.length > 0) result["最新更新"] = latest;
          return result;
        }
        let params = {
          page: 1,
          pageSize: 6,
          type: "",
          flag: false,
        };
        const url = `${this.api}/home`;
        const data = await this.fetchJson(url, { params }).then(
          (res) => res.data
        );
        let magnaList = {
          热门: data.comicList,
          最新完整版: data.gufengList,
          最新更新: data.xuanhuanList,
          热门收藏: data.xiaoyuanList,
        };
        function parseComic(comic) {
          return new Comic({
            id: comic.id.toString(),
            title: comic.title,
            subTitle: comic.author,
            cover: comic.pic,
            tags: comic.tags.split(","),
          });
        }
        let result = {};
        for (let key in magnaList) {
          result[key] = magnaList[key].map(parseComic);
        }
        return result;
      },
    },
  ];

  // categories
  category = {
    /// title of the category page, used to identify the page, it should be unique
    title: this.name,
    parts: [
      {
        // title of the part
        name: "类型",

        // fixed or random or dynamic
        // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
        // if dynamic, need to provide `loader` field, which indicates the function to load comics
        type: "fixed",

        // Remove this if type is dynamic
        categories: [
          "全部",
          "热血",
          "玄幻",
          "恋爱",
          "冒险",
          "古风",
          "都市",
          "穿越",
          "奇幻",
          "其他",
          "搞笑",
          "少男",
          "战斗",
          "重生",
          "逆袭",
          "爆笑",
          "少年",
          "后宫",
          "系统",
          "BL",
          "韩漫",
          "完整版",
          "19r",
          "台版",
        ],

        itemType: "category",
        categoryParams: [
          "",
          "热血",
          "玄幻",
          "恋爱",
          "冒险",
          "古风",
          "都市",
          "穿越",
          "奇幻",
          "其他",
          "搞笑",
          "少男",
          "战斗",
          "重生",
          "逆袭",
          "爆笑",
          "少年",
          "后宫",
          "系统",
          "BL",
          "韩漫",
          "完整版",
          "19r",
          "台版",
        ],
      },
    ],
    // enable ranking page
    enableRankingPage: false,
  };

  /// category comic loading related
  categoryComics = {
    /**
     * load comics of a category
     * @param category {string} - category name
     * @param param {string?} - category param
     * @param options {string[]} - options from optionList
     * @param page {number} - page number
     * @returns {Promise<{comics: Comic[], maxPage: number}>}
     */
    load: async (category, param, options, page) => {
      const site = this.activeSite;
      if (site.isHtmlMirror) {
        const end = options?.[0] === "0" ? "2" : options?.[0] === "1" ? "1" : "";
        const sort = options?.[2] === "4" ? "1" : options?.[2] === "1" ? "2" : "-1";
        let qUrl = `${site.url}/booklist?end=${end}&sort=${sort}${page > 1 ? `&page=${page}` : ""}`;
        if (param && param !== "全部") {
          qUrl = `${site.url}/search?keyword=${encodeURIComponent(param)}${page > 1 ? `&page=${page}` : ""}`;
        }
        const doc = await this._fetchMirrorDoc(qUrl, site.url);
        let comics = this._parseMirrorListItems(doc, "ul.manga-list-2 > li", "p.manga-list-2-title", site.url);
        if (comics.length === 0) {
          comics = this._parseMirrorListItems(doc, "ul.book-list > li", "p.book-list-info-title", site.url);
        }
        const pages = doc.querySelectorAll("ul.pagination2 > li");
        const hasNext = pages.length > 0 && pages[pages.length - 1].text.includes("下一页");
        doc.dispose();
        return {
          comics,
          maxPage: hasNext ? page + 1 : page,
        };
      }
      let pathMap = {
        "": "/cate",
        "热血": "/cate/hotblooded",
        "玄幻": "/cate/xuanhuan",
        "恋爱": "/cate/romance",
        "冒险": "/cate/adventure",
        "古风": "/cate/historical",
        "都市": "/cate/urban",
        "穿越": "/cate/transmigration",
        "奇幻": "/cate/fantasy",
        "搞笑": "/cate/comedy",
        "少男": "/cate/shounen",
        "战斗": "/cate/action",
        "重生": "/cate/rebirth",
        "逆袭": "/cate/counterattack",
        "爆笑": "/cate/hilarious",
        "少年": "/cate/youth",
        "系统": "/cate/system",
        "BL": "/cate/bl",
        "韩漫": "/cate/manhwa",
        "完整版": "/cate/fullversion",
        "19r": "/cate/19plus",
        "台版": "/cate/taiwanver",
      };
      let url = this.api + (pathMap[param] || "/cate");
      let payload = JSON.stringify({
        page: {
          page: page,
          pageSize: 10,
        },
        category: "comic",
        sort: parseInt(options[2]),
        comic: {
          status: parseInt(options[0] == "2" ? -1 : options[0]),
          day: parseInt(options[1]),
          tag: param,
          level: 0,
          areaId: 0,
        },
        video: {
          year: 0,
          typeId: 0,
          typeId1: 0,
          area: "",
          lang: "",
          status: -1,
          day: 0,
        },
        novel: {
          status: -1,
          day: 0,
          sortId: 0,
        },
      });

      let data = await this.fetchJson(url, {
        method: "POST",
        payload,
      }).then((res) => res.data.list);

      function parseComic(comic) {
        return new Comic({
          id: comic.url.split("/").pop(),
          title: comic.title,
          subTitle: comic.author,
          cover: comic.pic,
          tags: comic.tags.split(","),
          description: comic.intro,
          status: comic.status == 0 ? "连载中" : "已完结",
        });
      }
      return {
        comics: data.map(parseComic),
        maxPage: 100,
      };
    },
    // provide options for category comic loading
    optionList: [
      {
        options: ["2-全部", "0-连载中", "1-已完结"],
      },
      {
        options: [
          "0-全部",
          "1-周一",
          "2-周二",
          "3-周三",
          "4-周四",
          "5-周五",
          "6-周六",
          "7-周日",
        ],
      },
      {
        options: ["0-更新", "1-新作", "2-畅销", "3-热门", "4-收藏"],
      },
    ],
  };

  /// search related
  search = {
    /**
     * load search result
     * @param keyword {string}
     * @param options {string[]} - options from optionList
     * @param page {number}
     * @returns {Promise<{comics: Comic[], maxPage: number}>}
     */
    load: async (keyword, options, page) => {
      const site = this.activeSite;
      if (site.isHtmlMirror) {
        const sUrl = `${site.url}/search?keyword=${encodeURIComponent(keyword)}${page > 1 ? `&page=${page}` : ""}`;
        const doc = await this._fetchMirrorDoc(sUrl, site.url);
        let comics = this._parseMirrorListItems(doc, "ul.book-list > li", "p.book-list-info-title", site.url);
        if (comics.length === 0) {
          comics = this._parseMirrorListItems(doc, "ul.manga-list-2 > li", "p.manga-list-2-title", site.url);
        }
        const pages = doc.querySelectorAll("ul.pagination2 > li");
        const hasNext = pages.length > 0 && pages[pages.length - 1].text.includes("下一页");
        doc.dispose();
        return {
          comics,
          maxPage: hasNext ? page + 1 : page,
        };
      }
      const pageSize = 20;
      let url = `${this.api}/search`;
      let params = {
        keyword,
        type: "mh",
        page,
        pageSize,
      };
      let data = await this.fetchJson(url, { params }).then((res) => res.data);
      let total = data.total;
      let comics = data.list.map((item) => {
        return new Comic({
          id: item.id.toString(),
          title: item.title,
          subTitle: item.author,
          cover: item.cover,
          tags: item.tags.split(","),
          description: item.description,
          status: item.status == 0 ? "连载中" : "已完结",
        });
      });
      let maxPage = Math.ceil(total / pageSize);
      return {
        comics,
        maxPage,
      };
    },
  };

  /// single comic related
  comic = {
    /**
     * load comic info
     * @param id {string}
     * @returns {Promise<ComicDetails>}s
     */
    loadInfo: async (id) => {
      const site = this.activeSite;
      if (site.isHtmlMirror) {
        const mUrl = `${site.url}/book/${id}`;
        const doc = await this._fetchMirrorDoc(mUrl, site.url);
        const title = doc.querySelector(".detail-main-info-title")?.text?.trim() || String(id);
        const coverEl = doc.querySelector("div.detail-main-cover > img");
        const cover = this._toAbsUrl(coverEl?.attributes?.["data-original"] || coverEl?.attributes?.["src"] || "", site.url);
        const author = doc.querySelector("p.detail-main-info-author span.detail-main-info-value a")?.text?.trim() || "";
        const tagList = doc.querySelectorAll("div.detail-main-info-class > a.info-tag").map(a => a.text.trim()).filter(Boolean);
        const desc = doc.querySelector("#detail > p.detail-desc")?.text?.trim() || doc.querySelector("p.detail-desc")?.text?.trim() || "";
        const updateRaw = doc.querySelector(".detail-list-title-3")?.text || "";
        const updateTime = updateRaw.includes("更新") ? updateRaw.split("更新")[0].trim() : updateRaw.trim();
        const chapters = new Map();
        for (let a of doc.querySelectorAll("ul#detail-list-select > li > a")) {
          const href = a.attributes?.["href"] || "";
          const cm = href.match(/\/chapter\/(\d+)/);
          const chId = cm ? cm[1] : href.replace(/\/+$/, "").split("/").pop();
          if (chId) {
            chapters.set(String(chId), a.text.trim() || String(chId));
          }
        }
        doc.dispose();
        return new ComicDetails({
          title,
          subTitle: author,
          cover,
          tags: {
            类型: tagList,
          },
          chapters: chapters.size > 0 ? chapters : null,
          description: desc,
          updateTime,
        });
      }
      let url = `${this.api}/comic/${id}`;
      let data = await this.fetchJson(url, { payload: undefined }).then(
        (res) => res.data
      );
      this.logger.warn(`loadInfo: ${data}`);
      let chapterId = data.id;
      let chapterApi = `${this.api}/comic/chapter`;
      let params = {
        comicId: chapterId,
        page: 1,
        pageSize: 1,
      };
      let pageRes = await this.fetchJson(chapterApi, { params });
      let total = pageRes.pagination.total;

      let chapterRes = await this.fetchJson(chapterApi, {
        params: {
          ...params,
          pageSize: total,
        },
      });
      let chapterList = chapterRes.data;
      let chapters = new Map();
      chapterList.forEach((item) => {
        chapters.set(item.id.toString(), item.title.toString());
      });

      return new ComicDetails({
        title: data.title.toString(),
        subTitle: data.author.toString(),
        cover: data.cover,
        tags: {
          类型: data.tags ? data.tags.split(",").filter(Boolean) : [],
          状态: [data.status == 0 ? "连载中" : "已完结"],
        },
        chapters,
        description: data.intro,
        updateTime: new Date(data.editTime * 1000).toLocaleDateString(),
      });
    },
    /**
     * load images of a chapter
     * @param comicId {string}
     * @param epId {string?}
     * @returns {Promise<{images: string[]}>}
     */
    loadEp: async (comicId, epId) => {
      const site = this.activeSite;
      if (site.isHtmlMirror) {
        try {
          await Network.get(`${site.url}/static/images/pv.gif`, { "Referer": `${site.url}/book/${comicId}` });
        } catch (e) {}
        const chUrl = `${site.url}/chapter/${epId}`;
        const doc = await this._fetchMirrorDoc(chUrl, site.url, `${site.url}/book/${comicId}`);
        const images = doc.querySelectorAll("#cp_img img[data-r-src]")
          .map(img => this._toAbsUrl(img.attributes?.["data-r-src"] || "", site.url))
          .filter(Boolean);
        doc.dispose();
        if (images.length === 0) {
          throw "未解析到章节图片：请尝试在源设置中切换正牌漫蛙图床线路或分流站点";
        }
        return { images };
      }
      let imgApi = `${this.api}/comic/image/${epId}`;
      let params = {
        page: 1,
        pageSize: 1,
        imageSource: this.IMAGE_ROUTES[0],
      };
      let pageNum = await this.fetchJson(imgApi, {
        params,
      }).then((res) => res.data.pagination.total);
      let imageRes = await this.fetchJson(imgApi, {
        params: {
          ...params,
          page_size: pageNum,
        },
      }).then((res) => res.data.images);
      let images = imageRes.map((item) => item.url);
      return {
        images,
      };
    },

    /**
     * 漫蛙的图片是 AES-256-CBC 加密的 WebP：
     * 前 16 字节是 IV，后面是密文，密钥固定取前端 AES_KEY 的前 32 个字符。
     * 解密逻辑对齐站点 base.js 的 getSecureImageUrl。
     */
    onImageLoad: (url, comicId, epId) => {
      const site = this.activeSite;
      const refererHost = site.isHtmlMirror ? site.url : this.baseHost;
      const rawUrl = String(url || "");
      const isManwaV2022 = rawUrl.includes("v=20220724");
      const AES_KEY = "0B6666A0-BB59-1381-B746-a0E4C9AC";
      const pathMatch = !site.isHtmlMirror ? rawUrl.match(/^https?:\/\/[^/]+(\/en_images\/.*)$/i) : null;
      const relImgPath = pathMatch ? pathMatch[1] : "";
      const routes = this.IMAGE_ROUTES;
      const decryptFn = function (buffer) {
        const bytes = new Uint8Array(buffer);
        if (bytes.length < 16) return buffer;
        const isImage =
          (bytes[0] === 0xff && bytes[1] === 0xd8) ||
          (bytes[0] === 0x89 && bytes[1] === 0x50) ||
          (bytes[0] === 0x47 && bytes[1] === 0x49) ||
          (bytes[0] === 0x52 && bytes[1] === 0x49);
        if (isImage) return buffer;
        if (isManwaV2022) {
          const key16 = Convert.encodeUtf8("my2ecret782ecret");
          const blkLen = Math.floor(bytes.length / 16) * 16;
          if (blkLen === bytes.length) {
            return Convert.decryptAesCbc(buffer, key16, key16);
          }
          const decHead = new Uint8Array(Convert.decryptAesCbc(buffer.slice(0, blkLen), key16, key16));
          const out = new Uint8Array(bytes.length);
          out.set(decHead, 0);
          out.set(bytes.subarray(blkLen), blkLen);
          return out.buffer;
        }
        if (bytes.length < 32) return buffer;
        const key = Convert.encodeUtf8(AES_KEY).slice(0, 32);
        const iv = buffer.slice(0, 16);
        const cipher = buffer.slice(16);
        return Convert.decryptAesCbc(cipher, key, iv);
      };
      const buildCfg = (routeIdx) => {
        const targetUrl = (routeIdx === 0 || !relImgPath)
          ? rawUrl
          : (routes[routeIdx] + relImgPath);
        return {
          url: targetUrl,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
            "Referer": `${refererHost}/`,
          },
          onResponse: decryptFn,
          onLoadFailed: (relImgPath && routeIdx + 1 < routes.length)
            ? () => buildCfg(routeIdx + 1)
            : undefined,
        };
      };
      return buildCfg(0);
    },
    onThumbnailLoad: (url) => {
      const site = this.activeSite;
      const refererHost = site.isHtmlMirror ? site.url : this.baseHost;
      const isManwaV2022 = String(url || "").includes("v=20220724");
      const AES_KEY = "0B6666A0-BB59-1381-B746-a0E4C9AC";
      return {
        url: url,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
          "Referer": `${refererHost}/`,
        },
        onResponse: function (buffer) {
          const bytes = new Uint8Array(buffer);
          if (bytes.length < 16) return buffer;
          const isImage =
            (bytes[0] === 0xff && bytes[1] === 0xd8) ||
            (bytes[0] === 0x89 && bytes[1] === 0x50) ||
            (bytes[0] === 0x47 && bytes[1] === 0x49) ||
            (bytes[0] === 0x52 && bytes[1] === 0x49);
          if (isImage) return buffer;
          if (isManwaV2022) {
            const key16 = Convert.encodeUtf8("my2ecret782ecret");
            const blkLen = Math.floor(bytes.length / 16) * 16;
            if (blkLen === bytes.length) {
              return Convert.decryptAesCbc(buffer, key16, key16);
            }
            const decHead = new Uint8Array(Convert.decryptAesCbc(buffer.slice(0, blkLen), key16, key16));
            const out = new Uint8Array(bytes.length);
            out.set(decHead, 0);
            out.set(bytes.subarray(blkLen), blkLen);
            return out.buffer;
          }
          if (bytes.length < 32) return buffer;
          const key = Convert.encodeUtf8(AES_KEY).slice(0, 32);
          const iv = buffer.slice(0, 16);
          const cipher = buffer.slice(16);
          return Convert.decryptAesCbc(cipher, key, iv);
        },
      };
    },
  };
}
