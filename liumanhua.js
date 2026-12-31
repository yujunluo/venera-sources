/**
 * 六漫画 (www.6mh1.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（人气热门 / 最近更新）、题材与完结状态分类筛选、关键词搜索、详情与超清章节阅读。
 * 兼容阅读页 DOM 直出与 MCCMS params (AES-128-CBC) 双模式提取，
 * 并在 onImageLoad / onThumbnailLoad 原生 onResponse 钩子中无损还原 webimg.iqtao.cn 字节混淆原图。
 */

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
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换直连或代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "搜索或请求过于频繁触发源站限流（HTTP 429），请稍候 2 秒再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到六漫画服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

function __liumhDescrambleBytes(data) {
    if (!data) return data;
    const u8 = new Uint8Array(data);
    if (u8.length < 12) return data;
    const isJpeg = u8[0] === 0xFF && u8[1] === 0xD8;
    const isPng = u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47;
    const isGif = u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46;
    const isBmp = u8[0] === 0x42 && u8[1] === 0x4D;
    const isWebp = u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
        u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50;
    const isAvif = u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70;
    if (isJpeg || isPng || isGif || isBmp || isWebp || isAvif) {
        return data;
    }
    const out = new Uint8Array(u8.length);
    for (let i = 0; i < u8.length; i++) {
        out[i] = ((u8[i] - 47) & 255) ^ 0xAB;
    }
    return out.buffer;
}

class Liumanhua extends ComicSource {
    name = "六漫画";

    key = "liumanhua";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/liumanhua.js";

    HOST = "https://www.6mh1.com";

    PARAMS_KEY = "9S8$vJnU2ANeSRoF";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0";

    _lastSearchAt = 0;

    headers(referer, isJson) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isJson
                ? "application/json, text/plain, */*"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        };
        if (referer) h["Referer"] = referer;
        return h;
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s || s.startsWith("data:") || s.startsWith("javascript:")) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return this.HOST + "/" + s;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    cleanComicId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/^\/index\.php/i, "");
        const m = noQuery.match(/(?:^|\/)(\d+)(?:\.html|\/)?$/i);
        if (m) return m[1];
        const m2 = noQuery.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的六漫画作品 ID: " + s);
    }

    cleanEpId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const m = noQuery.match(/(?:^|\/)(\d+)(?:\.html)?$/i);
        if (m) return m[1];
        const seg = noQuery.includes("/") ? noQuery.split("/").pop() : noQuery;
        const cleaned = String(seg || "").replace(/\.html$/i, "").trim();
        if (!cleaned) throw new Error("无效的六漫画章节 ID: " + s);
        return cleaned;
    }

    async getHtml(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, false));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("六漫画返回空页面，请稍后重试");
        }
        if (res.body.indexOf("该漫画不存在或章节已被删除") !== -1) {
            throw new Error("该作品已被原站屏蔽或删除，暂无可用章节");
        }
        return res.body;
    }

    async getJson(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, true));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("六漫画章节接口返回非 JSON 数据，请稍后重试");
        }
    }

    parseComicCard(node) {
        const titleLink = node.querySelector("h3 a") ||
            node.querySelector("p.title a") ||
            node.querySelector("li.title > a") ||
            node.querySelector(".comic__title a") ||
            node.querySelector("a[title]");
        if (!titleLink) return null;

        const imgEl = node.querySelector("a.card-image img") ||
            node.querySelector("img.cover") ||
            node.querySelector("img");
        const title = String(titleLink.attributes?.title || "").trim() ||
            this.text(titleLink) ||
            String(imgEl?.attributes?.alt || "").trim();
        if (!title || /打不开请更新|请更新\s*app/i.test(title)) return null;

        const href = String(
            titleLink.attributes?.href ||
            node.querySelector("a.card-image")?.attributes?.href ||
            node.querySelector("a")?.attributes?.href ||
            ""
        ).trim();
        let id;
        try {
            id = this.cleanComicId(href);
        } catch (_) {
            return null;
        }

        const cover = this.fixUrl(
            imgEl?.attributes?.["data-original"] ||
            imgEl?.attributes?.["data-src"] ||
            imgEl?.attributes?.src ||
            ""
        );
        if (!cover) return null;

        const latest = this.text(node.querySelector("a.chapter-link")) ||
            this.text(node.querySelector("span.msg"));
        const author = this.text(node.querySelector("p.byline")) ||
            this.text(node.querySelector("p.tip a")) ||
            this.text(node.querySelector("p.tip"));

        return new Comic({
            id,
            title,
            subTitle: author || latest,
            cover,
            tags: [],
            description: latest || author || "",
        });
    }

    parseListingDoc(doc, currentPage) {
        const p = currentPage || 1;
        let nodes = doc.querySelectorAll("article.comic-card, .shelf-grid .comic-card, .bookList_3 .item, .bookList_1 .item, .bookList_2 .item");
        if (!nodes || nodes.length === 0) {
            nodes = doc.querySelectorAll("div.cy_list_mh ul, .common-comic-item");
        }
        const comics = [];
        const seen = new Set();
        for (const node of nodes) {
            const c = this.parseComicCard(node);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }

        let maxPage = p;
        const pageLinks = doc.querySelectorAll(".page-pagination a, #Pagination a, .NewPages a, .pagination a, a[href*='/page/'], a[href*='page=']");
        for (const a of pageLinks) {
            const href = String(a.attributes?.href || "");
            const m = href.match(/\/page\/(\d+)/i) || href.match(/[?&]page=(\d+)/i) || href.match(/\/search\/[^/]+\/(\d+)/i);
            if (m) {
                const num = parseInt(m[1], 10);
                if (Number.isInteger(num) && num > maxPage) maxPage = num;
            }
            const t = this.text(a);
            if (/^\d+$/.test(t)) {
                const num = parseInt(t, 10);
                if (Number.isInteger(num) && num > maxPage) maxPage = num;
            }
        }
        if (maxPage <= p && comics.length >= 30) {
            maxPage = p + 1;
        }
        return { comics, maxPage };
    }

    async loadCategoryListing(catParam, sort, page) {
        const p = page || 1;
        const order = sort || "hits";
        const segs = ["/category"];
        if (catParam && String(catParam).trim()) {
            segs.push(String(catParam).trim().replace(/^\/+|\/+$/g, ""));
        }
        segs.push("order/" + order);
        segs.push("page/" + p);
        const path = segs.join("/");
        const html = await this.getHtml(path, this.HOST + "/");
        const doc = new HtmlDocument(html);
        try {
            return this.parseListingDoc(doc, p);
        } finally {
            doc.dispose();
        }
    }

    decryptMccmsParams(literal) {
        let b64 = String(literal || "");
        try {
            b64 = JSON.parse('"' + b64.replace(/"/g, '\\"') + '"');
        } catch (_) {
            b64 = b64.replace(/\\\//g, "/");
        }
        const rawBuf = Convert.decodeBase64(b64.replace(/\s+/g, ""));
        const rawBytes = new Uint8Array(rawBuf);
        if (rawBytes.length <= 16 || (rawBytes.length - 16) % 16 !== 0) {
            throw new Error("阅读页加密图片参数长度异常");
        }
        const iv = rawBuf.slice(0, 16);
        const cipher = rawBuf.slice(16);
        const key = Convert.encodeUtf8(this.PARAMS_KEY);
        const decBuf = Convert.decryptAesCbc(cipher, key, iv);
        const decBytes = new Uint8Array(decBuf);
        let end = decBytes.length;
        if (end > 0) {
            const pad = decBytes[end - 1];
            if (pad >= 1 && pad <= 16 && pad <= end) {
                let validPad = true;
                for (let i = end - pad; i < end; i++) {
                    if (decBytes[i] !== pad) {
                        validPad = false;
                        break;
                    }
                }
                if (validPad) end -= pad;
            }
        }
        const jsonStr = Convert.decodeUtf8(decBuf.slice(0, end));
        const parsed = JSON.parse(jsonStr);
        const list = Array.isArray(parsed) ? parsed : (parsed?.images || parsed?.data || []);
        return Array.isArray(list) ? list : [];
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => this.loadCategoryListing("", "hits", page),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.loadCategoryListing("", "addtime", page),
        },
    ];

    category = {
        title: "六漫画",
        parts: [
            {
                name: "漫画分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "冒险热血", "武侠格斗", "科幻魔幻",
                    "侦探推理", "耽美爱情", "生活漫画", "连载漫画", "完结漫画",
                ],
                categoryParams: [
                    "", "tags/6", "tags/9", "tags/10",
                    "tags/11", "tags/12", "tags/13", "finish/1", "finish/2",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const rawSort = (options && options[0]) || "hits";
            const sort = String(rawSort).split("-")[0] || "hits";
            const catParam = (param && category !== "全部") ? String(param).trim() : "";
            return this.loadCategoryListing(catParam, sort, p);
        },
        optionList: [
            {
                options: [
                    "hits-人气排序",
                    "addtime-更新排序",
                    "score-评分排序",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = page || 1;
            // MCCMS 搜索接口间隔低于 1.4s 会触发 429 搜索过于频繁
            const elapsed = Date.now() - this._lastSearchAt;
            if (this._lastSearchAt > 0 && elapsed < 1550) {
                await delay(1550 - elapsed);
            }
            this._lastSearchAt = Date.now();

            const path = `/search?key=${encodeURIComponent(kw)}${p > 1 ? `&page=${p}` : ""}`;
            const html = await this.getHtml(path, this.HOST + "/");
            if (html.indexOf('id="code-div"') !== -1) {
                throw new Error("触发源站搜索验证码，请稍后再试");
            }
            const doc = new HtmlDocument(html);
            try {
                const parsed = this.parseListingDoc(doc, p);
                if (parsed.comics.length > 0 || p > 1) return parsed;
            } finally {
                doc.dispose();
            }
            // 兼容旧版 /search/<kw>/<p> 路由回退
            try {
                const legacyHtml = await this.getHtml(`/search/${encodeURIComponent(kw)}/${p}`, this.HOST + "/");
                const legacyDoc = new HtmlDocument(legacyHtml);
                try {
                    return this.parseListingDoc(legacyDoc, p);
                } finally {
                    legacyDoc.dispose();
                }
            } catch (_) {
                return { comics: [], maxPage: 1 };
            }
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanComicId(id);
            const detailPath = `/${cid}.html`;
            const html = await this.getHtml(detailPath, this.HOST + "/");
            const doc = new HtmlDocument(html);
            try {
                const meta = (prop) => {
                    const el = doc.querySelector(`meta[property="${prop}"]`);
                    return String(el?.attributes?.content || "").trim();
                };

                let title = this.text(doc.querySelector("article.work-intro h1")) ||
                    this.text(doc.querySelector("h1.name_mh")) ||
                    this.text(doc.querySelector(".comicInfo .info .title")) ||
                    this.text(doc.querySelector("div.cy_info div.cy_title")) ||
                    meta("og:title").replace(/_漫画.*$/, "").replace(/\s*-\s*六漫画.*$/, "").trim();
                if (!title) throw new Error("未解析到漫画标题，该作品可能已被下架");

                const cover = this.fixUrl(
                    doc.querySelector(".work-cover img, .comicInfo .cover img, div.cy_info_cover img")?.attributes?.src ||
                    meta("og:image")
                );
                if (!cover) throw new Error("未解析到漫画封面");

                let author = meta("og:author");
                let statusStr = "";
                let updateTime = meta("og:date");
                const genres = [];

                const creditsEl = doc.querySelector("article.work-intro p.credits");
                if (creditsEl) {
                    const stSpan = creditsEl.querySelector("span");
                    const tmEl = creditsEl.querySelector("time");
                    if (stSpan) statusStr = this.text(stSpan);
                    if (tmEl) updateTime = this.text(tmEl);
                    let rawAuthor = this.text(creditsEl);
                    if (statusStr) rawAuthor = rawAuthor.replace(statusStr, "");
                    if (updateTime) rawAuthor = rawAuthor.replace(updateTime, "");
                    rawAuthor = rawAuthor.trim();
                    if (rawAuthor) author = rawAuthor;
                }

                for (const sp of doc.querySelectorAll(".comicInfo .info span, div.cy_xinxi span")) {
                    const line = this.text(sp);
                    if (!author && /^作\s*者[:：]/.test(line)) {
                        author = line.replace(/^作\s*者[:：]\s*/, "").trim();
                    } else if (!updateTime && /更新时间[:：]/.test(line)) {
                        const dm = line.match(/\d{4}-\d{2}-\d{2}/);
                        if (dm) updateTime = dm[0];
                    } else if (!statusStr && /^状\s*态[:：]/.test(line)) {
                        statusStr = line.replace(/^状\s*态[:：]\s*/, "").trim();
                    }
                }

                for (const a of doc.querySelectorAll("article.work-intro p.work-type a, .comicInfo .info p.gray a, div.cy_xinxi a[href*='/tags/']")) {
                    const g = this.text(a);
                    if (g && !genres.includes(g)) genres.push(g);
                }

                const description = this.text(doc.querySelector("article.work-intro div.synopsis")) ||
                    this.text(doc.querySelector(".comicInfo .info p.content")) ||
                    this.text(doc.querySelector("div.cy_desc #comic-description")) ||
                    meta("og:description");

                const tags = {};
                if (author) tags["作者"] = [author];
                if (genres.length > 0) tags["题材"] = genres;
                if (statusStr) tags["状态"] = [statusStr];

                const chapters = new Map();
                let apiChapters = [];
                for (const apiPath of [`/api/Comic/chapter?mid=${encodeURIComponent(cid)}`, `/index.php/api/Comic/chapter?mid=${encodeURIComponent(cid)}`]) {
                    try {
                        const chJson = await this.getJson(apiPath, `${this.HOST}${detailPath}`);
                        if (Array.isArray(chJson?.data) && chJson.data.length > 0) {
                            apiChapters = chJson.data;
                            break;
                        }
                    } catch (_) {}
                }

                for (const item of apiChapters) {
                    const rawId = item?.id != null ? String(item.id).trim() : "";
                    const linkStr = String(item?.link || "").trim();
                    let epId = rawId;
                    if (!epId && linkStr) {
                        try {
                            epId = this.cleanEpId(linkStr);
                        } catch (_) {}
                    }
                    const chName = String(item?.name || "").replace(/\s+/g, " ").trim();
                    if (epId && chName && !chapters.has(epId)) {
                        chapters.set(epId, chName);
                    }
                }

                if (chapters.size === 0) {
                    const domLinks = doc.querySelectorAll("#chapter-list1 a, ul#mh-chapter-list-ol-0 li a");
                    for (const a of domLinks) {
                        const href = String(a.attributes?.href || "").trim();
                        if (!href) continue;
                        let epId;
                        try {
                            epId = this.cleanEpId(href);
                        } catch (_) {
                            continue;
                        }
                        const chName = this.text(a);
                        if (epId && chName && !chapters.has(epId)) {
                            chapters.set(epId, chName);
                        }
                    }
                }

                if (chapters.size === 0) {
                    throw new Error("该作品暂无可用章节");
                }

                return new ComicDetails({
                    title,
                    subTitle: author,
                    cover,
                    description,
                    tags,
                    chapters,
                    updateTime,
                    url: `${this.HOST}${detailPath}`,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.cleanComicId(comicId);
            const eid = this.cleanEpId(epId);
            const chPath = `/${cid}/${eid}.html`;
            const html = await this.getHtml(chPath, `${this.HOST}/${cid}.html`);

            const images = [];
            const seen = new Set();
            const pushImg = (raw) => {
                const u = this.fixUrl(raw);
                if (u && /^https?:\/\//i.test(u) && !/\/images\/floatW_|loading\.gif/i.test(u) && !seen.has(u)) {
                    seen.add(u);
                    images.push(u);
                }
            };

            const doc = new HtmlDocument(html);
            try {
                const imgNodes = doc.querySelectorAll(".comic-page img, #comicContain img, .comic-list img");
                for (const img of imgNodes) {
                    pushImg(
                        img.attributes?.["data-original"] ||
                        img.attributes?.["data-src"] ||
                        img.attributes?.src ||
                        ""
                    );
                }
            } finally {
                doc.dispose();
            }

            if (images.length === 0) {
                const pm = html.match(/params\s*=\s*['"]([^'"]+)['"]/);
                if (pm && pm[1]) {
                    const list = this.decryptMccmsParams(pm[1]);
                    for (const it of list) {
                        pushImg(typeof it === "string" ? it : it?.url);
                    }
                }
            }

            if (images.length === 0) {
                throw new Error("未解析到章节图片列表，该章节可能已被下架");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
            onResponse: (data) => __liumhDescrambleBytes(data),
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
            onResponse: (data) => __liumhDescrambleBytes(data),
        }),
    };
}
