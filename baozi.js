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
        return "需要登录账号：该内容或功能需登录源站账号后才能访问（HTTP 401）" + suffix;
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

class Baozi extends ComicSource {
  // 此漫画源的名称
  name = "包子漫画";

  // 唯一标识符
  key = "baozi";

  version = "1.2.6";

  tags = ["A级", "国漫", "中文"];

  minAppVersion = "1.0.0";

  _activeHost = "";

  MIRROR_HOSTS = [
    "www.twmanga.com",
    "www.baozimhcn.com",
    "tw.baozimhcn.com",
    "www.baozimh.com",
    "www.bzmgcn.com",
  ];

  // 统一浏览器请求头：详情/章节页与图片 CDN 都需要，避免被拦成验证页
  get _headers() {
    const hdrs = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: `${this.baseUrl}/`,
    };
    const tsid = this._resolveTsid();
    if (tsid) {
      hdrs["Cookie"] = `TSID=${tsid}`;
    }
    return hdrs;
  }

  _resolveTsid() {
    const saved = this.loadData("baozi_tsid");
    if (saved && typeof saved === "string" && saved.trim()) return saved.trim();
    const cMap = this.loadData("_cookies");
    if (cMap && typeof cMap === "object" && cMap.TSID) {
      const v = String(cMap.TSID).trim();
      if (v) {
        this.saveData("baozi_tsid", v);
        return v;
      }
    }
    return "";
  }

  async _tryReLogin() {
    const acc = this.loadData("account");
    if (!Array.isArray(acc) || !acc[0] || !acc[1]) return "";
    try {
      await this.account.login(acc[0], acc[1]);
      return this._resolveTsid();
    } catch (_) {
      return "";
    }
  }

  // 更新链接
  url = "https://yujunluo.github.io/venera-sources/baozi.js";

  settings = {
    language: {
      title: "简繁切换",
      type: "select",
      options: [
        { value: "cn", text: "简体" },
        { value: "tw", text: "繁體" },
      ],
      default: "cn",
    },
    domains: {
      title: "主域名",
      type: "select",
      options: [
        { value: "www.twmanga.com", text: "www.twmanga.com (推荐直通)" },
        { value: "www.baozimhcn.com", text: "www.baozimhcn.com (官方镜像1)" },
        { value: "tw.baozimhcn.com", text: "tw.baozimhcn.com (官方镜像2)" },
        { value: "www.baozimh.com", text: "www.baozimh.com (主站)" },
        { value: "www.bzmgcn.com", text: "www.bzmgcn.com (备用)" },
        { value: "www.baozimh.org", text: "www.baozimh.org (备用分站)" },
      ],
      default: "www.twmanga.com",
    },
    cdn_domains: {
      title: "图片资源站域名",
      type: "select",
      options: [
        { value: "as-rsa1-usla.baozicdn.com" },
        { value: "ascn-a3.bzcdn.net" },
        { value: "asgb-a3.bzcdn.net" },
        { value: "as.baozimh.com" },
        { value: "s1.baozicdn.com" },
        { value: "", text: "默认" },
      ],
      default: "",
    },
    image_quality: {
      title: "图片质量",
      type: "select",
      options: [
        {
          value: "/w640",
          text: "640p"
        },
        {
          value: "",
          text: "原图"
        }
      ],
      default: "/w640",
    },
  };

  // 动态生成完整域名（自动升级已停用的旧根域名配置，并在 5xx/403 时自动故障转移）
  get lang() {
    return this.loadSetting("language") || this.settings.language.default;
  }

  _normalizeHost(raw) {
    let d = String(raw || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!d || d === "webmota.com" || d === "kukuc.co" || d === "dinnerku.com") {
      return "www.twmanga.com";
    }
    if (d === "twmanga.com" || d === "baozimhcn.com" || d === "bzmgcn.com" || d === "baozimh.com" || d === "baozimh.org") {
      return "www." + d;
    }
    return d;
  }

  get baseUrl() {
    if (this._activeHost) {
      return `https://${this._activeHost}`;
    }
    const configured = this._normalizeHost(this.loadSetting("domains") || this.settings.domains.default);
    return `https://${configured}`;
  }

  _isRetryableStatus(res) {
    if (!res) return true;
    const st = Number(res.status || 0);
    if (!st || st >= 500 || st === 429) return true;
    if (st === 403) {
      const b = typeof res.body === "string" ? res.body : "";
      if (b.indexOf("__gatekeeper_challenge") !== -1 ||
          b.indexOf("Just a moment") !== -1 ||
          b.indexOf("challenge-platform") !== -1) {
        return true;
      }
    }
    return false;
  }

  async _getWithFailover(pathOrUrl, customHeaders) {
    let relPath = String(pathOrUrl || "");
    const m = relPath.match(/^https?:\/\/[^/]+(\/.*)?$/i);
    if (m) relPath = m[1] || "/";
    if (!relPath.startsWith("/")) relPath = "/" + relPath;

    const primary = this._normalizeHost(this._activeHost || this.loadSetting("domains") || this.settings.domains.default);
    const candidates = [primary];
    for (const h of this.MIRROR_HOSTS) {
      if (candidates.indexOf(h) === -1) candidates.push(h);
    }

    let lastRes = null;
    let lastErr = null;
    for (const host of candidates) {
      const origin = `https://${host}`;
      const finalPath = relPath.replace(/(__amp_source_origin=)https?%3A%2F%2F[^&]+/i, `$1${encodeURIComponent(origin)}`)
        .replace(/(__amp_source_origin=)https?:\/\/[^&]+/i, `$1${origin}`);
      const hdrs = {
        ...this._headers,
        Referer: `${origin}/`,
        ...(customHeaders || {}),
      };
      try {
        const res = await Network.get(`${origin}${finalPath}`, hdrs);
        lastRes = res;
        if (res.status === 200) {
          this._activeHost = host;
          return res;
        }
        if (!this._isRetryableStatus(res)) {
          return res;
        }
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastRes) return lastRes;
    throw lastErr || new Error("网络连接失败：所有包子漫画镜像域名均无法连接，请检查网络或代理设置");
  }

  /// 账号
  /// 设置为null禁用账号功能
  account = {
    /// 登录
    /// 返回任意值表示登录成功
    login: async (account, pwd) => {
      let res = await Network.post(
        `${this.baseUrl}/api/bui/signin`,
        {
          ...this._headers,
          "content-type":
            "multipart/form-data; boundary=----WebKitFormBoundaryFUNUxpOwyUaDop8s",
        },
        '------WebKitFormBoundaryFUNUxpOwyUaDop8s\r\nContent-Disposition: form-data; name="username"\r\n\r\n' +
        account +
        '\r\n------WebKitFormBoundaryFUNUxpOwyUaDop8s\r\nContent-Disposition: form-data; name="password"\r\n\r\n' +
        pwd +
        "\r\n------WebKitFormBoundaryFUNUxpOwyUaDop8s--\r\n"
      );
      if (res.status !== 200) {
        throw (res.status === 400 || res.status === 401) ? "登录失败：包子漫画账号或密码错误（HTTP " + res.status + "）" : __wbHttpErr(res);
      }
      let json = JSON.parse(res.body);
      let token = json.data;
      if (!token) {
        throw "登录失败：未获取到包子漫画有效登录令牌";
      }
      this.saveData("baozi_tsid", String(token));
      const host = this.baseUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
      Network.setCookies(this.baseUrl, [
        new Cookie({
          name: "TSID",
          value: String(token),
          domain: host,
        }),
      ]);
      return "ok";
    },

    // 退出登录时将会调用此函数
    logout: () => {
      this.deleteData("baozi_tsid");
      this.deleteData("_cookies");
      this.deleteData("_localStorage");
      Network.deleteCookies(this.baseUrl);
    },

    get registerWebsite() {
      return `${this.baseUrl}/user/signup`;
    },
  };

  _rewriteCoverUrl(rawUrl, targetHost = "s1.baozicdn.com") {
    if (!rawUrl) return "";
    return String(rawUrl).replace(
      /^https?:\/\/(?:static-tw\.baozimh\.com|as\.baozimh\.com|static-(?:tw|cn)\.[a-z0-9.-]+)/i,
      `https://${targetHost}`
    );
  }

  /// 解析漫画列表
  parseComic(e) {
    let url = e.querySelector("a")?.attributes?.["href"] || "";
    let id = url.split("/").filter(Boolean).pop() || "";
    let title = e.querySelector("h3")?.text?.trim?.() || id;
    let imgEl = e.querySelector("a > amp-img") || e.querySelector("amp-img") || e.querySelector("img");
    let cover = this._rewriteCoverUrl(imgEl?.attributes?.["src"] || imgEl?.attributes?.["data-src"] || "");
    let tags = e.querySelectorAll("div.tabs > span").map((el) => el?.text?.trim?.() || "").filter(Boolean);
    let description = e.querySelector("small")?.text?.trim?.() || "";
    return new Comic({
      id: String(id),
      title: String(title),
      cover: String(cover),
      tags: tags,
      description: String(description),
    });
  }

  parseJsonComic(e) {
    return new Comic({
      id: String(e.comic_id || ""),
      title: String(e.name || ""),
      subTitle: String(e.author || ""),
      cover: `https://s1.baozicdn.com/cover/${e.topic_img}?w=285&h=375&q=100`,
      tags: Array.isArray(e.type_names) ? e.type_names.map((t) => String(t)).filter(Boolean) : [],
    });
  }

  /// 探索页面
  /// 一个漫画源可以有多个探索页面
  explore = [
    {
      title: "全部最新",
      type: "multiPageComicList",
      load: async (page) => this.categoryComics.load("全部", "all", ["all", "all"], page),
    },
    {
      title: "韩漫",
      type: "multiPageComicList",
      load: async (page) => this.categoryComics.load("全部", "all", ["kr", "all"], page),
    },
    {
      title: "日漫",
      type: "multiPageComicList",
      load: async (page) => this.categoryComics.load("全部", "all", ["jp", "all"], page),
    },
    {
      title: "国漫",
      type: "multiPageComicList",
      load: async (page) => this.categoryComics.load("全部", "all", ["cn", "all"], page),
    },
    {
      /// 标题
      /// 标题同时用作标识符, 不能重复
      title: "精选推荐",

      /// singlePageWithMultiPart 或者 multiPageComicList
      type: "singlePageWithMultiPart",

      load: async () => {
        var res = await this._getWithFailover("/");
        if (res.status !== 200) {
          throw __wbHttpErr(res);
        }
        let document = new HtmlDocument(res.body);
        try {
          let parts = document.querySelectorAll("div.index-recommend-items");
          let result = {};
          let idx = 1;
          for (let part of parts) {
            let title =
              part.querySelector(".catalog-title")?.text?.trim?.() ||
              part.querySelector("h2")?.text?.trim?.() ||
              `推荐专区 ${idx++}`;
            let comics = part
              .querySelectorAll("div.comics-card")
              .map((e) => this.parseComic(e))
              .filter((c) => c && c.id);
            // 首页部分栏目的卡片会被重复渲染（同一 id 出现两次），按 id 去重
            let seen = new Set();
            comics = comics.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
            if (comics.length > 0) {
              result[title] = comics;
            }
          }
          return result;
        } finally {
          document.dispose();
        }
      },
    },
  ];

  /// 分类页面
  /// 一个漫画源只能有一个分类页面, 也可以没有, 设置为null禁用分类页面
  category = {
    /// 标题, 同时为标识符, 不能与其他漫画源的分类页面重复
    title: "包子漫画",
    parts: [
      {
        name: "类型",

        // fixed 或者 random
        // random用于分类数量相当多时, 随机显示其中一部分
        type: "fixed",

        // 如果类型为random, 需要提供此字段, 表示同时显示的数量
        // randomNumber: 5,

        categories: [
          "全部",
          "恋爱",
          "纯爱",
          "古风",
          "异能",
          "悬疑",
          "剧情",
          "科幻",
          "奇幻",
          "玄幻",
          "穿越",
          "冒险",
          "推理",
          "武侠",
          "格斗",
          "战争",
          "热血",
          "搞笑",
          "大女主",
          "都市",
          "总裁",
          "后宫",
          "日常",
          "韩漫",
          "少年",
          "其它",
        ],

        // category或者search
        // 如果为category, 点击后将进入分类漫画页面, 使用下方的`categoryComics`加载漫画
        // 如果为search, 将进入搜索页面
        itemType: "category",

        // 若提供, 数量需要和`categories`一致, `categoryComics.load`方法将会收到此参数
        categoryParams: [
          "all",
          "lianai",
          "chunai",
          "gufeng",
          "yineng",
          "xuanyi",
          "juqing",
          "kehuan",
          "qihuan",
          "xuanhuan",
          "chuanyue",
          "mouxian",
          "tuili",
          "wuxia",
          "gedou",
          "zhanzheng",
          "rexie",
          "gaoxiao",
          "danuzhu",
          "dushi",
          "zongcai",
          "hougong",
          "richang",
          "hanman",
          "shaonian",
          "qita",
        ],
      },
    ],
    enableRankingPage: false,
  };

  /// 分类漫画页面, 即点击分类标签后进入的页面
  categoryComics = {
    load: async (category, param, options, page) => {
      const optVal = (v) => String(v == null ? "" : v).split("-")[0];
      let res = await this._getWithFailover(
        `/api/bzmhq/amp_comic_list?type=${param}&region=${optVal(options[0])}&state=${optVal(options[1])}&filter=%2a&page=${page}&limit=36&language=${this.lang}&__amp_source_origin=${encodeURIComponent(this.baseUrl)}`
      );
      if (res.status !== 200) {
        throw __wbHttpErr(res);
      }
      let maxPage = null;
      let json = JSON.parse(res.body);
      if (!json.next) {
        maxPage = page;
      }
      let items = Array.isArray(json.items) ? json.items : [];
      return {
        comics: items.map((e) => this.parseJsonComic(e)).filter((c) => c && c.id),
        maxPage: maxPage,
      };
    },
    // 提供选项
    optionList: [
      {
        options: ["all-全部", "cn-国漫", "jp-日本", "kr-韩国", "en-欧美"],
      },
      {
        options: ["all-全部", "serial-连载中", "pub-已完结"],
      },
    ],
  };

  /// 搜索
  search = {
    load: async (keyword, options, page) => {
      let res = await this._getWithFailover(
        `/search?q=${encodeURIComponent(keyword || "")}`
      );
      if (res.status !== 200) {
        throw __wbHttpErr(res);
      }
      let document = new HtmlDocument(res.body);
      try {
        let comics = document
          .querySelectorAll("div.comics-card")
          .map((e) => this.parseComic(e))
          .filter((c) => c && c.id);
        return {
          comics: comics,
          maxPage: 1,
        };
      } finally {
        document.dispose();
      }
    },

    // 提供选项
    optionList: [],
  };

  /// 收藏
  favorites = {
    /// 是否为多收藏夹
    multiFolder: false,
    /// 添加或者删除收藏
    addOrDelFavorite: async (comicId, folderId, isAdding) => {
      if (!this._resolveTsid()) await this._tryReLogin();
      const opUrl = !isAdding
        ? `${this.baseUrl}/user/operation_v2?op=del_bookmark&comic_id=${comicId}`
        : `${this.baseUrl}/user/operation_v2?op=set_bookmark&comic_id=${comicId}&chapter_slot=0`;
      let res = await Network.post(opUrl, this._headers);
      if (res.status === 401 && await this._tryReLogin()) {
        res = await Network.post(opUrl, this._headers);
      }
      if (!res.status || res.status >= 400) {
        throw __wbHttpErr(res);
      }
      return "ok";
    },
    // 加载收藏夹, 仅当multiFolder为true时有效
    // 当comicId不为null时, 需要同时返回包含该漫画的收藏夹
    loadFolders: null,
    /// 加载漫画
    loadComics: async (page, folder) => {
      if (!this._resolveTsid()) await this._tryReLogin();
      let res = await this._getWithFailover(`/user/my_bookshelf`);
      if (res.status === 401 && await this._tryReLogin()) {
        res = await this._getWithFailover(`/user/my_bookshelf`);
      }
      if (res.status !== 200) {
        throw __wbHttpErr(res);
      }
      let document = new HtmlDocument(res.body);
      function parseComic(e) {
        let title = e.querySelector("h4 > a").text.trim();
        let url = e.querySelector("h4 > a").attributes["href"];
        let id = url.split("/").pop();
        let author = e
          .querySelector("div.info > ul")
          .children[1].text.split("：")[1]
          .trim();
        let description = e
          .querySelector("div.info > ul")
          .children[4].children[0].text.trim();

        return {
          id: id,
          title: title,
          subTitle: author,
          description: description,
          cover: e.querySelector("amp-img").attributes["src"],
        };
      }
      let comics = document
        .querySelectorAll("div.bookshelf-items")
        .map((e) => parseComic(e));
      document.dispose();
      return {
        comics: comics,
        maxPage: 1,
      };
    },
  };

  /// 单个漫画相关
  comic = {
    // 加载漫画信息
    loadInfo: async (id) => {
      let res = await this._getWithFailover(`/comic/${id}`);
      if (res.status !== 200) {
        throw __wbHttpErr(res);
      }
      let document = new HtmlDocument(res.body);

      // The site sometimes serves an AMP shell / anti-bot page without any
      // detail nodes. Guard every selector so a missing node throws a clear
      // error instead of "cannot read property 'text' of null".
      const pickText = (selectors) => {
        for (const sel of selectors) {
          const t = document.querySelector(sel)?.text?.trim?.();
          if (t) return t;
        }
        return "";
      };
      const pickAttr = (selectors, name) => {
        for (const sel of selectors) {
          const v = document.querySelector(sel)?.attributes?.[name];
          if (v) return v;
        }
        return "";
      };

      let title = pickText([
        "h1.comics-detail__title",
        "h1.comics-detail__title > span",
        "h1",
        "title",
      ]);
      if (!title) {
        throw "无法获取漫画详情：站点未返回详情页（可能是验证页或域名被拦），请重试或切换域名";
      }
      let cover = this._rewriteCoverUrl(pickAttr(
        [
          "div.l-content > div > div > amp-img",
          "amp-img",
          "div.comics-detail__cover > img",
          "img",
        ],
        "src"
      ));
      let author = pickText(["h2.comics-detail__author", ".comics-detail__author"]) || "未知";
      let tags = document
        .querySelectorAll("div.tag-list > span")
        .map((e) => e?.text?.trim?.() ?? "");
      tags = [...tags.filter((e) => e !== "")];
      let updateTime = document
        .querySelector("div.supporting-text > div > span > em")
        ?.text?.trim?.()
        ?.replace("(", "")
        ?.replace(")", "");
      if (!updateTime) {
        const getLastChapterText = () => {
          // 合并所有章节容器（处理可能存在多个列表的情况）
          const containers = [
            ...document.querySelectorAll(
              "#chapter-items, #chapters_other_list"
            ),
          ];
          let allChapters = [];
          containers.forEach((container) => {
            const chapters = container.querySelectorAll(".comics-chapters > a");
            allChapters.push(...Array.from(chapters));
          });
          const lastChapter = allChapters[allChapters.length - 1];
          return (
            lastChapter?.querySelector("div > span")?.text.trim() ||
            "暂无更新信息"
          );
        };
        updateTime = getLastChapterText();
      }
      let description = pickText([
        "p.comics-detail__desc",
        ".comics-detail__desc",
      ]);
      let chapters = new Map();
      let i = 0;
      for (let c of document.querySelectorAll(
        "div#chapter-items > div.comics-chapters > a > div > span"
      )) {
        chapters.set(i.toString(), c?.text?.trim?.() ?? "");
        i++;
      }
      for (let c of document.querySelectorAll(
        "div#chapters_other_list > div.comics-chapters > a > div > span"
      )) {
        chapters.set(i.toString(), c?.text?.trim?.() ?? "");
        i++;
      }
      if (i === 0) {
        // 将倒序的最新章节反转
        const spans = Array.from(
          document.querySelectorAll("div.comics-chapters > a > div > span")
        ).reverse();
        for (let c of spans) {
          chapters.set(i.toString(), c?.text?.trim?.() ?? "");
          i++;
        }
      }
      let recommend = [];
      for (let c of document.querySelectorAll("div.recommend--item")) {
        if (c.querySelectorAll("div.tag-comic").length > 0) {
          const itemTitle = c.querySelector("span")?.text?.trim?.() ?? "";
          const itemCover = this._rewriteCoverUrl(c.querySelector("amp-img")?.attributes?.["src"] ?? "");
          const url = c.querySelector("a")?.attributes?.["href"] ?? "";
          if (!itemTitle || !url) continue;
          let id = url.split("/").pop();
          recommend.push({
            id: id,
            title: itemTitle,
            cover: itemCover,
          });
        }
      }
      // updateTime 将 Y年 M月 D日 转化为 Y-M-D
      let updateDate = (updateTime || "暂无更新信息")
        .replace(/年/g, "-")
        .replace(/月/g, "-")
        .replace(/日/g, "");
      document.dispose();

      return new ComicDetails({
        title: title,
        cover: cover,
        description: description,
        tags: {
          作者: [author],
          标签: tags,
        },
        chapters: chapters,
        recommend: recommend,
        updateTime: updateDate,
      });
    },
    loadEp: async (comicId, epId) => {
      const images = [];
      const seenUrls = new Set();
      const seenPages = new Set();
      const cdnSetting = this.loadSetting("cdn_domains") || "";
      const qualitySetting = this.loadSetting("image_quality") ?? "";

      let currentPageUrl = `${this.baseUrl}/comic/chapter/${comicId}/0_${epId}.html`;
      const subPageRegex = new RegExp(`/0_${epId}_\\d+\\.html(?:[?#]|$)`);

      for (let guard = 0; guard < 20 && currentPageUrl && !seenPages.has(currentPageUrl); guard++) {
        seenPages.add(currentPageUrl);
        const res = await this._getWithFailover(currentPageUrl);
        if (res.status !== 200) {
          if (images.length > 0) break;
          throw __wbHttpErr(res);
        }

        const doc = new HtmlDocument(res.body);
        const itemNodes = doc.querySelectorAll(
          ".comic-contain .comic-contain__item, .comic-contain amp-img"
        );
        for (const item of itemNodes) {
          let imgUrl =
            item?.attributes?.["data-src"] || item?.attributes?.["src"];
          if (!imgUrl || imgUrl.includes("/cover/")) continue;
          const match = imgUrl.match(
            /^(https?:\/\/)?([^/\s:]+)(:\d+)?(\/[a-z]comic\/.*)/
          );
          if (match) {
            const proto = match[1] || "https://";
            const domain = cdnSetting === "" ? match[2] : cdnSetting;
            imgUrl = `${proto}${domain}${qualitySetting}${match[4]}`;
          }
          if (!seenUrls.has(imgUrl)) {
            seenUrls.add(imgUrl);
            images.push(imgUrl);
          }
        }

        const nextHref =
          doc.querySelector("a#next-chapter")?.attributes?.["href"] || "";
        doc.dispose();
        if (nextHref && subPageRegex.test(nextHref)) {
          currentPageUrl = nextHref.startsWith("http")
            ? nextHref
            : `${this.baseUrl}${nextHref.startsWith("/") ? "" : "/"}${nextHref}`;
        } else {
          break;
        }
      }

      return { images: images };
    },
    // 图片 CDN 防盗链：请求带来源站 Referer 与浏览器 UA，
    // 避免站点返回 HTML 验证页被当成图片（Invalid image data）。
    onImageLoad: (url, comicId, epId) => {
      return {
        headers: this._headers,
      };
    },
    onThumbnailLoad: (url) => {
      const mirrors = ["s1.baozicdn.com", "static-tw.baozimhcn.com", "static-tw.bzmgcn.com"];
      const buildCfg = (idx) => {
        const target = this._rewriteCoverUrl(url, mirrors[idx]);
        return {
          url: target,
          headers: this._headers,
          onLoadFailed: idx + 1 < mirrors.length ? () => buildCfg(idx + 1) : undefined,
        };
      };
      return buildCfg(0);
    },
  };
}
