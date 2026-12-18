/**
 * 動漫戲說 (comic.acgn.cc) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现页、33 个题材分类 + A-Z 字母索引、Google CSE 全站搜索（含国内直连站内索引自动回退）、详情推荐与高清正文章节阅读。
 */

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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换节点或完成验证后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前网络触发防爬拦截，建议切换直连或代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发源站限流（HTTP 429），请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Acgn extends ComicSource {
    name = "動漫戲說";

    key = "acgn";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "日漫", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/acgn.js";

    HOST = "https://comic.acgn.cc";

    CSE_CX = "008124722090293425135:k7bx4juliog";

    CSE_CALLBACK = "google.search.cse.api1";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    _cseConfig = null;

    _cseStartMap = {};

    // 简繁常用检索词双向映射（供国内直连无法连接 Google CSE 时站内检索使用）
    S2T_PAIRS = [
        ["恋", "戀"], ["爱", "愛"], ["漫", "漫"], ["画", "畫"], ["热", "熱"],
        ["后", "後"], ["宫", "宮"], ["历", "歷"], ["战", "戰"], ["争", "爭"],
        ["疗", "療"], ["愈", "癒"], ["励", "勵"], ["武", "武"], ["侠", "俠"],
        ["机", "機"], ["乐", "樂"], ["职", "職"], ["场", "場"], ["单", "單"],
        ["冒", "冒"], ["险", "險"], ["斗", "鬥"], ["侦", "偵"], ["竞", "競"],
        ["东", "東"], ["园", "園"], ["亲", "親"], ["伪", "偽"], ["悬", "懸"],
        ["异", "異"], ["转", "轉"], ["剑", "劍"], ["龙", "龍"], ["魔", "魔"],
        ["神", "神"], ["女", "女"], ["少", "少"], ["王", "王"], ["学", "學"]
    ];

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-TW,zh-CN;q=0.9,zh;q=0.8,en;q=0.7",
            "Referer": referer || (this.HOST + "/")
        };
    }

    async getHtml(pathOrUrl, referer) {
        const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        const res = await Network.get(target, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("源站返回空页面，请稍后重试");
        }
        return res.body;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absUrl(raw) {
        const u = String(raw || "").trim();
        if (!u) return "";
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf("//") === 0) return "https:" + u;
        if (u.indexOf("/") === 0) return this.HOST + u;
        return this.HOST + "/" + u;
    }

    extractSlug(href) {
        const s = String(href || "").trim();
        const m = s.match(/(?:^|\/)manhua-([A-Za-z0-9_-]+)\.htm(?:[?#].*)?$/i);
        if (m) return m[1];
        if (/^[A-Za-z0-9_-]+$/.test(s)) return s;
        return "";
    }

    extractChapterId(href) {
        const s = String(href || "").trim();
        const m = s.match(/(?:^|\/)view-(\d+)\.htm(?:[?#].*)?$/i);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        return "";
    }

    toTraditional(str) {
        let out = String(str || "");
        for (let i = 0; i < this.S2T_PAIRS.length; i++) {
            const s = this.S2T_PAIRS[i][0];
            const t = this.S2T_PAIRS[i][1];
            if (s !== t && out.indexOf(s) !== -1) {
                out = out.split(s).join(t);
            }
        }
        return out;
    }

    parseHomeCards(doc) {
        const comics = [];
        const seen = new Set();
        const items = doc.querySelectorAll(".tabs-panel li");
        for (const li of items) {
            const link = li.querySelector("div > a") || li.querySelector("a[href*='manhua-']");
            if (!link) continue;
            const id = this.extractSlug(link.attributes?.href);
            if (!id || seen.has(id)) continue;
            const title = String(link.attributes?.title || "").trim() || this.text(link);
            const cover = this.absUrl(li.querySelector("img")?.attributes?.src);
            if (!title || !cover) continue;
            seen.add(id);
            comics.push(new Comic({
                id: id,
                title: title,
                cover: cover,
                tags: []
            }));
        }
        return comics;
    }

    parseListBlocks(doc) {
        const comics = [];
        const seen = new Set();
        const blocks = doc.querySelectorAll("#display .content_block");
        for (const el of blocks) {
            const link = el.querySelector(".list_r h2 a") || el.querySelector("a[href*='manhua-']");
            if (!link) continue;
            const id = this.extractSlug(link.attributes?.href);
            if (!id || seen.has(id)) continue;
            const title = String(link.attributes?.title || "").trim() || this.text(link);
            const img = el.querySelector("img.thumb") || el.querySelector("img");
            const cover = this.absUrl(img?.attributes?.src);
            if (!title || !cover) continue;
            const desc = this.text(el.querySelector(".list_r p"));
            seen.add(id);
            comics.push(new Comic({
                id: id,
                title: title,
                cover: cover,
                description: desc,
                tags: []
            }));
        }
        const hasNext = doc.querySelector(".pager a[rel='next']") != null ||
            doc.querySelector(".pagination a[rel='next']") != null;
        let maxPage = 1;
        for (const a of doc.querySelectorAll(".pager a, .pagination a")) {
            const href = String(a.attributes?.href || "");
            const m = href.match(/[?&]page=(\d+)/);
            if (m) {
                const n = parseInt(m[1], 10);
                if (n > maxPage) maxPage = n;
            }
        }
        return { comics, hasNext, maxPage };
    }

    explore = [
        {
            title: "動漫戲說",
            type: "singlePageWithMultiPart",
            load: async () => {
                const html = await this.getHtml("/");
                const doc = new HtmlDocument(html);
                try {
                    const panels = doc.querySelectorAll(".tabs-panel");
                    const result = {};
                    const sectionNames = ["熱門推薦", "最新人氣", "精選連載", "完結推薦"];
                    if (panels.length > 1) {
                        let idx = 0;
                        for (const panel of panels) {
                            const list = [];
                            const seen = new Set();
                            for (const li of panel.querySelectorAll("li")) {
                                const link = li.querySelector("div > a") || li.querySelector("a[href*='manhua-']");
                                if (!link) continue;
                                const id = this.extractSlug(link.attributes?.href);
                                if (!id || seen.has(id)) continue;
                                const title = String(link.attributes?.title || "").trim() || this.text(link);
                                const cover = this.absUrl(li.querySelector("img")?.attributes?.src);
                                if (!title || !cover) continue;
                                seen.add(id);
                                list.push(new Comic({ id, title, cover, tags: [] }));
                            }
                            if (list.length > 0) {
                                const secTitle = sectionNames[idx] || ("推薦專區 " + (idx + 1));
                                result[secTitle] = list;
                                idx++;
                            }
                        }
                    }
                    if (Object.keys(result).length === 0) {
                        const comics = this.parseHomeCards(doc);
                        if (!comics.length) throw new Error("首页推荐列表为空，源站结构可能已变更");
                        result["熱門推薦"] = comics;
                    }
                    return result;
                } finally {
                    doc.dispose();
                }
            }
        }
    ];

    category = {
        title: "動漫戲說",
        parts: [
            {
                name: "題材分類",
                type: "fixed",
                itemType: "category",
                categories: [
                    "冒險", "熱血", "愛情", "搞笑", "校園", "後宮", "科幻", "魔法",
                    "格鬥", "偵探", "懸疑", "恐怖", "治癒", "萌系", "百合", "耽美",
                    "歷史", "戰爭", "武俠", "機戰", "競技", "勵志", "美食", "職場",
                    "西方魔幻", "東方神鬼", "宅男腐女", "生活親情", "音樂舞蹈", "四格",
                    "偽娘", "高清單行本", "其他"
                ],
                categoryParams: [
                    "cate-1.htm", "cate-19.htm", "cate-5.htm", "cate-2.htm", "cate-10.htm", "cate-20.htm", "cate-4.htm", "cate-8.htm",
                    "cate-3.htm", "cate-6.htm", "cate-17.htm", "cate-11.htm", "cate-25.htm", "cate-23.htm", "cate-15.htm", "cate-18.htm",
                    "cate-21.htm", "cate-22.htm", "cate-27.htm", "cate-28.htm", "cate-7.htm", "cate-26.htm", "cate-30.htm", "cate-31.htm",
                    "cate-32.htm", "cate-9.htm", "cate-24.htm", "cate-14.htm", "cate-29.htm", "cate-13.htm",
                    "cate-16.htm", "cate-33.htm", "cate-12.htm"
                ]
            },
            {
                name: "字母索引",
                type: "fixed",
                itemType: "category",
                categories: [
                    "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
                    "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "0-9"
                ],
                categoryParams: [
                    "pinyin-a.htm", "pinyin-b.htm", "pinyin-c.htm", "pinyin-d.htm", "pinyin-e.htm", "pinyin-f.htm", "pinyin-g.htm",
                    "pinyin-h.htm", "pinyin-i.htm", "pinyin-j.htm", "pinyin-k.htm", "pinyin-l.htm", "pinyin-m.htm", "pinyin-n.htm",
                    "pinyin-o.htm", "pinyin-p.htm", "pinyin-q.htm", "pinyin-r.htm", "pinyin-s.htm", "pinyin-t.htm", "pinyin-u.htm",
                    "pinyin-v.htm", "pinyin-w.htm", "pinyin-x.htm", "pinyin-y.htm", "pinyin-z.htm", "pinyin-0-9.htm"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const targetPath = "/" + String(param || "cate-1.htm").replace(/^\//, "") + "?page=" + p;
            const html = await this.getHtml(targetPath);
            const doc = new HtmlDocument(html);
            try {
                const { comics, hasNext, maxPage } = this.parseListBlocks(doc);
                return {
                    comics: comics,
                    maxPage: hasNext ? Math.max(maxPage, p + 1) : p
                };
            } finally {
                doc.dispose();
            }
        },
        optionList: []
    };

    async fetchCseConfig(searchPageUrl) {
        const jsUrl = "https://cse.google.com/cse.js?cx=" + encodeURIComponent(this.CSE_CX);
        const res = await Network.get(jsUrl, {
            "User-Agent": this.UA,
            "Referer": searchPageUrl
        });
        if (res.status !== 200 || typeof res.body !== "string") {
            throw new Error("CSE unavailable");
        }
        const tokM = res.body.match(/"cse_token":\s*"([^"]+)"/);
        const libM = res.body.match(/"cselibVersion":\s*"([^"]+)"/);
        const expM = res.body.match(/"exp":\s*(\[[^\]]*\])/);
        if (!tokM || !libM || !expM) {
            throw new Error("CSE config parse failed");
        }
        const expArr = JSON.parse(expM[1]);
        return {
            token: tokM[1],
            libVersion: libM[1],
            exp: Array.isArray(expArr) ? expArr.join(",") : ""
        };
    }

    async searchViaCse(keyword, page) {
        const searchPage = this.HOST + "/searchcse?q=" + encodeURIComponent(keyword);
        if (!this._cseConfig || page === 1) {
            this._cseConfig = await this.fetchCseConfig(searchPage);
        }
        const cfg = this._cseConfig;
        let start = page === 1 ? 0 : (this._cseStartMap[keyword + ":" + page] ?? null);
        if (start === null) {
            return { comics: [], maxPage: page - 1 };
        }
        while (true) {
            const params = [
                "rsz=filtered_cse",
                "num=20",
                "hl=zh-TW",
                "source=gcsc",
                start > 0 ? ("start=" + start) : "",
                "cselibv=" + encodeURIComponent(cfg.libVersion),
                "cx=" + encodeURIComponent(this.CSE_CX),
                "q=" + encodeURIComponent(keyword),
                "safe=off",
                "cse_tok=" + encodeURIComponent(cfg.token),
                "sort=",
                "exp=" + encodeURIComponent(cfg.exp),
                "callback=" + encodeURIComponent(this.CSE_CALLBACK),
                "rurl=" + encodeURIComponent(searchPage)
            ].filter(Boolean).join("&");

            const apiUrl = "https://cse.google.com/cse/element/v1?" + params;
            const res = await Network.get(apiUrl, {
                "User-Agent": this.UA,
                "Referer": searchPage
            });
            if (res.status !== 200 || typeof res.body !== "string") {
                throw new Error("CSE element API HTTP " + res.status);
            }
            const prefix = this.CSE_CALLBACK + "(";
            const pIdx = res.body.indexOf(prefix);
            const lIdx = res.body.lastIndexOf(")");
            if (pIdx === -1 || lIdx <= pIdx) {
                throw new Error("CSE JSONP format error");
            }
            const dto = JSON.parse(res.body.slice(pIdx + prefix.length, lIdx));
            if (dto.error) {
                throw new Error("Google CSE 拒绝了搜索请求");
            }
            const comics = [];
            const seen = new Set();
            for (const item of (dto.results || [])) {
                const u = String(item.unescapedUrl || "");
                if (u.indexOf("comic.acgn.cc/") === -1) continue;
                const slug = this.extractSlug(u);
                if (!slug || seen.has(slug)) continue;
                const meta = item.richSnippet?.metatags;
                if (!meta || !meta.ogTitle) continue;
                let title = String(meta.ogTitle);
                if (title.indexOf("《") !== -1 && title.indexOf("》") !== -1) {
                    title = title.split("《")[1].split("》")[0];
                }
                const cover = this.absUrl(meta.ogImage);
                if (!title || !cover) continue;
                seen.add(slug);
                comics.push(new Comic({
                    id: slug,
                    title: title.trim(),
                    cover: cover,
                    tags: []
                }));
            }
            const pages = dto.cursor?.pages || [];
            let nextStart = null;
            for (const pg of pages) {
                const st = parseInt(pg.start, 10);
                if (!isNaN(st) && st > start) {
                    nextStart = st;
                    break;
                }
            }
            if (comics.length > 0 || nextStart === null) {
                if (nextStart !== null) {
                    this._cseStartMap[keyword + ":" + (page + 1)] = nextStart;
                }
                return {
                    comics: comics,
                    maxPage: nextStart !== null ? (page + 1) : page
                };
            }
            start = nextStart;
        }
    }

    // 国内直连无法访问 Google CSE 时的站内索引回退检索
    async searchViaSiteFallback(keyword, page) {
        if (page > 1) return { comics: [], maxPage: 1 };
        const kwRaw = String(keyword || "").trim().toLowerCase();
        const kwTrad = this.toTraditional(keyword).trim().toLowerCase();

        const candidatePaths = ["/"];
        if (/^[a-z]/i.test(kwRaw)) {
            candidatePaths.push("/pinyin-" + kwRaw[0].toLowerCase() + ".htm?page=1");
        } else if (/^\d/.test(kwRaw)) {
            candidatePaths.push("/pinyin-0-9.htm?page=1");
        }

        const cateHints = [
            [["恋", "戀", "爱", "愛", "少女", "甜"], "/cate-5.htm?page=1"],
            [["热", "熱", "血", "少", "战"], "/cate-19.htm?page=1"],
            [["校", "园", "園", "学", "學", "青春"], "/cate-10.htm?page=1"],
            [["萌", "少女", "可爱"], "/cate-23.htm?page=1"],
            [["百", "合", "橘"], "/cate-15.htm?page=1"],
            [["后", "後", "宫", "宮"], "/cate-20.htm?page=1"],
            [["冒", "险", "險", "异", "異"], "/cate-1.htm?page=1"],
            [["搞", "笑", "喜"], "/cate-2.htm?page=1"],
            [["魔", "法", "奇幻"], "/cate-32.htm?page=1"],
            [["悬", "懸", "疑", "侦", "偵", "探"], "/cate-17.htm?page=1"],
            [["恐", "怖", "鬼"], "/cate-11.htm?page=1"],
            [["耽", "美", "腐"], "/cate-18.htm?page=1"]
        ];
        let matchedCatePath = null;
        for (const [keys, cpath] of cateHints) {
            if (keys.some(k => kwRaw.indexOf(k) !== -1 || kwTrad.indexOf(k) !== -1)) {
                matchedCatePath = cpath;
                candidatePaths.push(cpath);
            }
        }
        if (candidatePaths.length === 1) {
            candidatePaths.push("/cate-5.htm?page=1", "/cate-1.htm?page=1");
        }

        const pool = [];
        const seen = new Set();
        for (const p of candidatePaths.slice(0, 3)) {
            try {
                const html = await this.getHtml(p);
                const doc = new HtmlDocument(html);
                try {
                    const list = p === "/" ? this.parseHomeCards(doc) : this.parseListBlocks(doc).comics;
                    for (const c of list) {
                        if (!seen.has(c.id)) {
                            seen.add(c.id);
                            pool.push({ comic: c, fromMatchedCate: p === matchedCatePath });
                        }
                    }
                } finally {
                    doc.dispose();
                }
            } catch (_) {}
        }

        const exact = [];
        const cateFallback = [];
        const isGeneric = kwRaw === "漫画" || kwTrad === "漫畫" || kwRaw === "comic" || kwRaw === "manga";
        for (const entry of pool) {
            const hay = (entry.comic.title + " " + (entry.comic.description || "") + " " + entry.comic.id).toLowerCase();
            const hayTrad = this.toTraditional(hay).toLowerCase();
            if (isGeneric || hay.indexOf(kwRaw) !== -1 || hay.indexOf(kwTrad) !== -1 || hayTrad.indexOf(kwTrad) !== -1) {
                exact.push(entry.comic);
            } else if (entry.fromMatchedCate) {
                cateFallback.push(entry.comic);
            }
        }
        return {
            comics: exact.length > 0 ? exact : cateFallback,
            maxPage: 1
        };
    }

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) throw new Error("请输入搜索关键词");
            const p = page || 1;
            try {
                return await this.searchViaCse(q, p);
            } catch (_) {
                return await this.searchViaSiteFallback(q, p);
            }
        },
        optionList: []
    };

    getFieldSpan(doc, label) {
        const items = doc.querySelectorAll(".load01_r li.mss");
        for (const li of items) {
            const fullText = this.text(li);
            if (fullText.indexOf(label) === 0) {
                return li.querySelector("span");
            }
        }
        return null;
    }

    comic = {
        loadInfo: async (id) => {
            const slug = this.extractSlug(id);
            if (!slug) throw new Error("无效的漫画 ID: " + id);
            const mangaPath = "/manhua-" + slug + ".htm";
            const html = await this.getHtml(mangaPath);
            const doc = new HtmlDocument(html);
            try {
                const titleNode = doc.querySelector(".list_navbox h3 a[href*='/manhua-']") || doc.querySelector(".list_navbox h3");
                const title = this.text(titleNode);
                if (!title) throw new Error("该作品在源站不存在或已被移除");

                const cover = this.absUrl(doc.querySelector(".gameshows img")?.attributes?.src);
                if (!cover) throw new Error("漫画封面解析失败");

                const authorSpan = this.getFieldSpan(doc, "漫畫作者");
                const authors = authorSpan
                    ? authorSpan.querySelectorAll("a").map(a => this.text(a)).filter(Boolean)
                    : [];
                const authorStr = authors.join(", ");

                const statusText = this.text(this.getFieldSpan(doc, "漫畫狀態"));
                const typeText = this.text(this.getFieldSpan(doc, "漫畫類型"));
                const cateSpan = this.getFieldSpan(doc, "漫畫分類");
                const cates = cateSpan ? cateSpan.querySelectorAll("a").map(a => this.text(a)).filter(Boolean) : [];
                const tagText = this.text(this.getFieldSpan(doc, "漫畫標籤"));
                const extraTags = tagText ? tagText.split(",").map(s => s.trim()).filter(Boolean) : [];

                const latestSpan = this.getFieldSpan(doc, "最新收錄");
                const dateMatch = this.text(latestSpan).match(/\d{4}-\d{2}-\d{2}/);
                const updateTime = dateMatch ? dateMatch[0] : "";

                const dds = doc.querySelectorAll(".gameshows dd");
                let description = dds.length > 0 ? this.text(dds[dds.length - 1]) : "";
                description = description.replace(/^[　\s]+/, "");
                if (description.indexOf(title + "漫畫") === 0) {
                    description = description.slice((title + "漫畫").length).replace(/^[\s，,：:]+/, "");
                }

                const tags = {};
                if (authors.length) tags["作者"] = authors;
                if (statusText) tags["狀態"] = [statusText];
                const allGenres = [...new Set([typeText, ...cates, ...extraTags].filter(Boolean))];
                if (allGenres.length) tags["題材"] = allGenres;

                const rawChapters = [];
                const seenCh = new Set();
                for (const a of doc.querySelectorAll("#comic_chapter li a")) {
                    const cid = this.extractChapterId(a.attributes?.href);
                    const chTitle = this.text(a);
                    if (!cid || !chTitle || seenCh.has(cid)) continue;
                    seenCh.add(cid);
                    rawChapters.push({ cid, num: Number(cid), title: chTitle });
                }
                if (!rawChapters.length) {
                    throw new Error("未获取到任何章节列表");
                }
                // 按上传 ID 升序排列（最早章节 -> 最新章节）
                rawChapters.sort((a, b) => a.num - b.num);
                const chapters = new Map();
                for (const ch of rawChapters) {
                    chapters.set(ch.cid, ch.title);
                }

                const recommend = [];
                const seenRec = new Set();
                for (const a of doc.querySelectorAll(".danji li a[href*='/manhua-']")) {
                    const rid = this.extractSlug(a.attributes?.href);
                    if (!rid || rid === slug || seenRec.has(rid)) continue;
                    const rTitle = String(a.attributes?.title || "").trim() || this.text(a);
                    const rCover = this.absUrl(a.querySelector("img")?.attributes?.src);
                    if (rTitle && rCover) {
                        seenRec.add(rid);
                        recommend.push(new Comic({ id: rid, title: rTitle, cover: rCover, tags: [] }));
                    }
                }

                return new ComicDetails({
                    title: title,
                    subtitle: authorStr,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    recommend: recommend,
                    updateTime: updateTime,
                    url: this.HOST + mangaPath
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const slug = this.extractSlug(comicId);
            const cid = this.extractChapterId(epId);
            if (!cid) throw new Error("无效的章节 ID: " + epId);
            const referer = slug ? (this.HOST + "/manhua-" + slug + ".htm") : (this.HOST + "/");
            const html = await this.getHtml("/view-" + cid + ".htm", referer);
            const doc = new HtmlDocument(html);
            try {
                const images = [];
                for (const el of doc.querySelectorAll("#pic_list .pic[_src], #pic_list [_src]")) {
                    const u = this.absUrl(el.attributes?._src);
                    if (u) images.push(u);
                }
                if (!images.length) {
                    throw new Error("未在章节页解析到正文图片");
                }
                return { images: images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            const cid = this.extractChapterId(epId);
            const referer = cid ? (this.HOST + "/view-" + cid + ".htm") : (this.HOST + "/");
            return {
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
                }
            };
        },

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        link: {
            domains: ["comic.acgn.cc"],
            linkToId: (url) => {
                const slug = this.extractSlug(url);
                return slug || null;
            }
        }
    };
}
