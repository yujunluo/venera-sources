/**
 * 奇漫屋 (www.mqzjw.com) Venera 漫画源
 * 版本: 1.0.0
 * 适配奇漫屋正式新主站 https://www.mqzjw.com（国内直连免盾秒开）：
 * 支持发现（人气热门 / 最近更新 / 最新上架）、题材与连载状态/排序分类筛选、
 * 关键词搜索、详情完整章节提取，以及 /index.php/api/data/pic AES-256-CBC 解密原图阅读。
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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站安全验证拦截：奇漫屋仅限国内直连访问，请关闭海外全局代理后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被奇漫屋拒绝（HTTP 403）：奇漫屋新主站阻断海外代理节点，请切换为国内直连后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在奇漫屋不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发奇漫屋限流（HTTP 429），请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "奇漫屋服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：奇漫屋新主站 (www.mqzjw.com) 阻断海外代理连接，请关闭全局代理使用国内直连访问" + suffix;
    }
    return "请求奇漫屋失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Qimanwu extends ComicSource {
    name = "奇漫屋";

    key = "qimanwu";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["A级", "国漫", "中文", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/qimanwu.js";

    HOST = "https://www.mqzjw.com";

    DEFAULT_PIC_KEY = "TRHvYbpGlNFoOdLaXrKRYgvdGwGfjnJj";

    DEFAULT_PIC_IV = "kBKXQIpFYTDOHGLQ";

    LEGACY_PARAMS_KEY = "9S8$vJnU2ANeSRoF";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0";

    headers(referer, isAjax) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isAjax
                ? "application/json, text/javascript, */*; q=0.01"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
        if (isAjax) {
            h["X-Requested-With"] = "XMLHttpRequest";
        }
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
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const m = noQuery.match(/(?:^|\/)(?:book|comic)\/(\d+)(?:\.html)?$/i) ||
            noQuery.match(/(?:^|\/)(\d+)(?:\.html)?$/i);
        if (m) return m[1];
        const m2 = noQuery.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的奇漫屋作品 ID: " + s);
    }

    cleanEpId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const m = noQuery.match(/(?:^|\/)(?:bookstt|chapter)\/(\d+)(?:\.html)?$/i) ||
            noQuery.match(/(?:^|\/)(\d+)(?:\.html)?$/i);
        if (m) return m[1];
        const m2 = noQuery.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的奇漫屋章节 ID: " + s);
    }

    async getHtml(pathOrUrl, referer) {
        const full = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        let res;
        try {
            res = await Network.get(full, this.headers(referer, false));
        } catch (err) {
            throw new Error(__wbHttpErr(0, String(err || "")));
        }
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("奇漫屋返回空页面，请稍后重试");
        }
        if (res.body.indexOf("漫画已下架") !== -1 || res.body.indexOf("该漫画不存在") !== -1) {
            throw new Error("该作品已被原站屏蔽或下架，暂无可用章节");
        }
        return res.body;
    }

    async getAjaxText(pathOrUrl, referer) {
        const full = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        let res;
        try {
            res = await Network.get(full, this.headers(referer, true));
        } catch (err) {
            throw new Error(__wbHttpErr(0, String(err || "")));
        }
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        return String(res.body || "").trim();
    }

    stripPkcs7AndDecodeUtf8(decBuf) {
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
        return Convert.decodeUtf8(decBuf.slice(0, end));
    }

    decryptPicList(b64Str, keyStr, ivStr) {
        const cleanB64 = String(b64Str || "").replace(/\s+/g, "");
        const cipherBuf = Convert.decodeBase64(cleanB64);
        const cipherLen = new Uint8Array(cipherBuf).length;
        if (cipherLen === 0 || cipherLen % 16 !== 0) {
            throw new Error("章节加密图片数据长度异常");
        }
        let kStr = String(keyStr || this.DEFAULT_PIC_KEY);
        if (kStr.length > 32) kStr = kStr.slice(0, 32);
        else if (kStr.length !== 16 && kStr.length !== 24 && kStr.length !== 32) {
            kStr = this.DEFAULT_PIC_KEY;
        }
        const iStr = String(ivStr || this.DEFAULT_PIC_IV).slice(0, 16);
        const keyBuf = Convert.encodeUtf8(kStr);
        const ivBuf = Convert.encodeUtf8(iStr.length === 16 ? iStr : this.DEFAULT_PIC_IV);
        const decBuf = Convert.decryptAesCbc(cipherBuf, keyBuf, ivBuf);
        const plainText = this.stripPkcs7AndDecodeUtf8(decBuf);
        const arr = JSON.parse(plainText);
        if (!Array.isArray(arr)) return [];
        const urls = [];
        for (const item of arr) {
            const raw = typeof item === "string" ? item : (item?.img || item?.url || "");
            const u = this.fixUrl(raw);
            if (u && /^https?:\/\//i.test(u)) urls.push(u);
        }
        return urls;
    }

    decryptLegacyParams(literal) {
        let b64 = String(literal || "");
        try {
            b64 = JSON.parse('"' + b64.replace(/"/g, '\\"') + '"');
        } catch (_) {
            b64 = b64.replace(/\\\//g, "/");
        }
        const rawBuf = Convert.decodeBase64(b64.replace(/\s+/g, ""));
        const rawLen = new Uint8Array(rawBuf).length;
        if (rawLen <= 16 || (rawLen - 16) % 16 !== 0) return [];
        const ivBuf = rawBuf.slice(0, 16);
        const cipherBuf = rawBuf.slice(16);
        const keyBuf = Convert.encodeUtf8(this.LEGACY_PARAMS_KEY);
        const decBuf = Convert.decryptAesCbc(cipherBuf, keyBuf, ivBuf);
        const plainText = this.stripPkcs7AndDecodeUtf8(decBuf);
        const parsed = JSON.parse(plainText);
        const list = Array.isArray(parsed) ? parsed : (parsed?.images || parsed?.data || []);
        if (!Array.isArray(list)) return [];
        return list
            .map((x) => this.fixUrl(typeof x === "string" ? x : (x?.img || x?.url || "")))
            .filter((u) => u && /^https?:\/\//i.test(u));
    }

    parseComicCard(node) {
        const posterLink = node.querySelector("a.comics-card__poster") ||
            node.querySelector(".title a") ||
            node.querySelector("a[href*='/book/']") ||
            node.querySelector("a[href*='/comic/']");
        if (!posterLink) return null;

        const href = String(posterLink.attributes?.href || "").trim();
        let id;
        try {
            id = this.cleanComicId(href);
        } catch (_) {
            return null;
        }

        const title = this.text(node.querySelector(".comics-card__title")) ||
            String(posterLink.attributes?.title || "").trim() ||
            this.text(posterLink);
        if (!title) return null;

        const imgEl = node.querySelector("amp-img") || node.querySelector("img");
        const cover = this.fixUrl(
            imgEl?.attributes?.src ||
            imgEl?.attributes?.["data-original"] ||
            imgEl?.attributes?.["data-src"] ||
            ""
        );
        if (!cover || cover.indexOf("default_cover") !== -1) return null;

        const tags = node
            .querySelectorAll(".tabs .tab, .line a[href*='/tags/']")
            .map((el) => this.text(el))
            .filter(Boolean);
        const subTitle = this.text(node.querySelector("small.tags")) ||
            this.text(node.querySelector(".msg"));

        return new Comic({
            id,
            title,
            subTitle,
            cover,
            tags,
            description: subTitle,
        });
    }

    parseListingHtml(html) {
        const doc = new HtmlDocument(html);
        try {
            let cards = doc.querySelectorAll("div.comics-card");
            if (!cards || cards.length === 0) {
                cards = doc.querySelectorAll(".bookList_2 .item, .searchResult .list .item");
            }
            const comics = [];
            const seen = new Set();
            for (const card of cards) {
                const c = this.parseComicCard(card);
                if (c && !seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
            return { comics, maxPage: 1 };
        } finally {
            doc.dispose();
        }
    }

    async loadCategoryListing(tagParam, finishParam, sortParam) {
        const segs = ["/category"];
        if (tagParam && String(tagParam).trim()) {
            segs.push(String(tagParam).trim().replace(/^\/+|\/+$/g, ""));
        }
        if (finishParam && finishParam !== "all") {
            segs.push(String(finishParam).trim().replace(/^\/+|\/+$/g, ""));
        }
        const order = sortParam || "hits";
        segs.push("order/" + order);
        const path = segs.join("/");
        const html = await this.getHtml(path, this.HOST + "/category/");
        return this.parseListingHtml(html);
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async () => this.loadCategoryListing("", "all", "hits"),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async () => this.loadCategoryListing("", "all", "addtime"),
        },
        {
            title: "最新上架",
            type: "multiPageComicList",
            load: async () => {
                const html = await this.getHtml("/custom/news", this.HOST + "/");
                return this.parseListingHtml(html);
            },
        },
    ];

    category = {
        title: "奇漫屋",
        parts: [
            {
                name: "漫画题材",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "恋爱", "古风", "玄幻", "奇幻", "热血",
                    "穿越", "重生", "都市", "搞笑", "剧情", "科幻",
                    "悬疑", "灵异", "校园", "甜宠", "纯爱", "总裁",
                    "霸总", "虐恋", "架空", "异能", "复仇", "游戏竞技",
                    "青春", "言情", "恐怖", "短篇",
                ],
                categoryParams: [
                    "", "tags/882", "tags/874", "tags/876", "tags/887", "tags/879",
                    "tags/880", "tags/877", "tags/868", "tags/867", "tags/866", "tags/865",
                    "tags/878", "tags/881", "tags/872", "tags/875", "tags/886", "tags/889",
                    "tags/890", "tags/873", "tags/871", "tags/900", "tags/901", "tags/905",
                    "tags/895", "tags/898", "tags/892", "tags/888",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options) => {
            const tagParam = (param && category !== "全部") ? String(param).trim() : "";
            const finishParam = (options && options[0]) || "all";
            const sortParam = (options && options[1]) || "hits";
            return this.loadCategoryListing(tagParam, finishParam, sortParam);
        },
        optionList: [
            {
                options: [
                    "all-全部进度",
                    "finish/1-连载中",
                    "finish/2-已完结",
                ],
            },
            {
                options: [
                    "hits-人气排序",
                    "addtime-更新排序",
                ],
            },
        ],
    };

    search = {
        load: async (keyword) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const html = await this.getHtml(`/search?key=${encodeURIComponent(kw)}`, this.HOST + "/");
            return this.parseListingHtml(html);
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanComicId(id);
            const path = `/book/${cid}.html`;
            const html = await this.getHtml(path, this.HOST + "/");
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("h1.comics-detail__title")) ||
                    this.text(doc.querySelector(".comicInfo p.title")) ||
                    this.text(doc.querySelector("h1"));
                if (!title) throw new Error("未解析到奇漫屋漫画标题，作品可能已下架");

                const coverEl = doc.querySelector(".de-info__box img") ||
                    doc.querySelector(".de-info__box amp-img") ||
                    doc.querySelector(".comicInfo .cover img") ||
                    doc.querySelector(".comics-detail img");
                const cover = this.fixUrl(coverEl?.attributes?.src || coverEl?.attributes?.["data-src"] || "");
                if (!cover) throw new Error("未解析到漫画封面");

                let author = this.text(doc.querySelector("h2.comics-detail__author"));
                if (author === "☪") author = "";

                const genres = [];
                let statusStr = "";
                for (const sp of doc.querySelectorAll("div.tag-list span.tag")) {
                    const t = this.text(sp);
                    if (!t || /人气/.test(t)) continue;
                    if (t === "连载" || t === "连载中" || t === "完结" || t === "已完结") {
                        statusStr = t;
                    } else if (!genres.includes(t)) {
                        genres.push(t);
                    }
                }

                const tags = {};
                if (author) tags["作者"] = [author];
                if (genres.length > 0) tags["题材"] = genres;
                if (statusStr) tags["状态"] = [statusStr];

                const supportTxt = this.text(doc.querySelector(".supporting-text"));
                const dateMatch = supportTxt.match(/\d{4}-\d{2}-\d{2}/);
                const updateTime = dateMatch ? dateMatch[0] : "";

                const description = this.text(doc.querySelector("p.comics-detail__desc")) ||
                    this.text(doc.querySelector(".comicInfo p.content"));

                const chapters = new Map();
                const fullListAnchors = doc.querySelectorAll("div.switch-books.list a[href*='/bookstt/']");
                if (fullListAnchors && fullListAnchors.length > 0) {
                    for (const a of fullListAnchors) {
                        const href = String(a.attributes?.href || "").trim();
                        const chTitle = this.text(a);
                        if (!href || !chTitle) continue;
                        try {
                            const epId = this.cleanEpId(href);
                            if (epId && !chapters.has(epId)) chapters.set(epId, chTitle);
                        } catch (_) {}
                    }
                } else {
                    const fallbackAnchors = doc.querySelectorAll(
                        "div.switch-books a[href*='/bookstt/'], #chapterList a[href*='/chapter/']"
                    );
                    const items = [];
                    for (const a of fallbackAnchors) {
                        const href = String(a.attributes?.href || "").trim();
                        const chTitle = this.text(a);
                        if (!href || !chTitle) continue;
                        try {
                            const epId = this.cleanEpId(href);
                            if (epId) items.push([epId, chTitle]);
                        } catch (_) {}
                    }
                    for (let i = items.length - 1; i >= 0; i--) {
                        if (!chapters.has(items[i][0])) {
                            chapters.set(items[i][0], items[i][1]);
                        }
                    }
                }

                if (chapters.size === 0) {
                    throw new Error("该作品暂无可用章节");
                }

                const recommend = [];
                const seenRec = new Set([cid]);
                for (const card of doc.querySelectorAll("div.comics-card")) {
                    const rc = this.parseComicCard(card);
                    if (rc && !seenRec.has(rc.id)) {
                        seenRec.add(rc.id);
                        recommend.push(rc);
                    }
                }

                return new ComicDetails({
                    title,
                    subTitle: author,
                    cover,
                    description,
                    tags,
                    chapters,
                    recommend,
                    updateTime,
                    url: `${this.HOST}${path}`,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const eid = this.cleanEpId(epId);
            const cid = comicId ? this.cleanComicId(comicId) : "";
            const detailUrl = cid ? `${this.HOST}/book/${cid}.html` : `${this.HOST}/`;
            const readerUrl = `${this.HOST}/bookstt/${eid}`;
            const html = await this.getHtml(`/bookstt/${eid}`, detailUrl);

            const images = [];
            const seen = new Set();
            const pushImgs = (arr) => {
                for (const raw of arr) {
                    const u = this.fixUrl(raw);
                    if (u && /^https?:\/\//i.test(u) && u.indexOf("default_cover") === -1 && !seen.has(u)) {
                        seen.add(u);
                        images.push(u);
                    }
                }
            };

            const paramsMatch = html.match(/params\s*=\s*'([^']+)'/);
            if (paramsMatch && paramsMatch[1]) {
                pushImgs(this.decryptLegacyParams(paramsMatch[1]));
            }

            if (images.length === 0) {
                const cidMatch = html.match(/\bvar\s+cid\s*=\s*(\d+)/);
                const realCid = cidMatch ? cidMatch[1] : eid;
                const utf8Keys = [];
                const keyRe = /CryptoJS\.enc\.Utf8\.parse\(\s*['"]([^'"]{16,64})['"]\s*\)/g;
                let km;
                while ((km = keyRe.exec(html)) !== null) {
                    utf8Keys.push(km[1]);
                }
                const aesKey = utf8Keys[0] || this.DEFAULT_PIC_KEY;
                const aesIv = (utf8Keys[1] || this.DEFAULT_PIC_IV).slice(0, 16);

                let rawText = await this.getAjaxText(
                    `/index.php/api/data/pic?cid=${encodeURIComponent(realCid)}&page=1`,
                    readerUrl
                );
                const braceStart = rawText.indexOf("{");
                const braceEnd = rawText.lastIndexOf("}");
                if (braceStart !== -1 && braceEnd > braceStart) {
                    rawText = rawText.slice(braceStart, braceEnd + 1);
                }
                let picJson;
                try {
                    picJson = JSON.parse(rawText);
                } catch (_) {
                    throw new Error("奇漫屋章节图片接口返回格式异常，请稍后重试");
                }
                if (picJson?.code === 1 && typeof picJson.piclist === "string" && picJson.piclist) {
                    pushImgs(this.decryptPicList(picJson.piclist, aesKey, aesIv));
                }
            }

            if (images.length === 0) {
                throw new Error("未解析到奇漫屋章节图片列表，该章节可能已被下架");
            }
            return { images };
        },

        onImageLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
