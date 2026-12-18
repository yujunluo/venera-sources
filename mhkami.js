/**
 * 漫神 (manshen.mikeno.xyz) Venera 漫画源
 * 版本: 1.0.0
 * 注意事项:
 *   1. 主站 https://manshen.mikeno.xyz 支持中国大陆网络免盾直连（海外代理节点 IP 会被主站 403 拒绝）。
 *   2. 自动反转义章节 HTML 内 <img src> 的 HTML 实体（&amp; -> &），并将 WAF 403 拦截的副图床
 *      mkimg.kakeno.xyz 自动切换为同签名主图床 https://pic.mikeno.xyz，直连秒出 S 级超清原稿。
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
        return "触发网站安全验证拦截（HTTP " + status + "）：漫神支持国内网络免盾直连，请关闭海外代理或将该域名设为直连分流后重试" + suffix;
    }
    if (status === 403) {
        return "访问被漫神源站拒绝（HTTP 403）：该站限制海外代理节点 IP 访问，请切换为中国大陆网络直连或将该域名加入代理直连分流规则" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁被源站临时限流（HTTP 429），请稍候再试" + suffix;
    }
    if (status >= 500) {
        return "漫神源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到漫神服务器，请检查本地网络连接（建议走国内直连）" + suffix;
    }
    return "请求漫神源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Mhkami extends ComicSource {
    name = "漫神";

    key = "mhkami";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "中文", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/mhkami.js";

    HOST = "https://manshen.mikeno.xyz";

    MAIN_IMG_HOST = "https://pic.mikeno.xyz";

    // 使用桌面 Windows UA，确保章节阅读页直接输出静态签名原图而非移动端动态防爬模式
    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

    TAGS_LIST = [
        "全部", "长条", "大女主", "百合", "耽美", "纯爱", "後宫", "韩漫", "奇幻", "轻小说",
        "生活", "悬疑", "格斗", "搞笑", "伪娘", "竞技", "职场", "萌系", "冒险", "治愈",
        "都市", "霸总", "神鬼", "侦探", "爱情", "古风", "欢乐向", "科幻", "穿越", "性转换",
        "校园", "美食", "剧情", "热血", "节操", "励志", "异世界", "历史", "战争", "恐怖",
    ];

    headers(referer, isFormPost) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isFormPost
                ? "application/json, text/javascript, */*; q=0.01"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
        if (isFormPost) {
            h["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8";
            h["X-Requested-With"] = "XMLHttpRequest";
            h["Origin"] = this.HOST;
        }
        return h;
    }

    unescapeHtml(str) {
        return String(str == null ? "" : str)
            .replace(/&amp;/gi, "&")
            .replace(/&#0*38;/g, "&")
            .replace(/&#x0*26;/gi, "&")
            .replace(/&quot;/gi, "\"")
            .replace(/&#0*39;/g, "'")
            .replace(/&apos;/gi, "'")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&nbsp;/gi, " ");
    }

    fixImageUrl(rawUrl) {
        let u = this.unescapeHtml(rawUrl).trim();
        if (!u) return "";
        if (u.startsWith("//")) u = "https:" + u;
        else if (u.startsWith("/")) u = this.HOST + u;
        if (!/^https?:\/\//i.test(u)) return "";
        // 将 403 WAF 拦截的副图床 mkimg.kakeno.xyz 自动切换为同源签名主图床 pic.mikeno.xyz
        if (/^https?:\/\/[^/]*kakeno\.xyz\//i.test(u) || (u.indexOf("/picbed/") !== -1 && u.indexOf("pic.mikeno.xyz") === -1)) {
            u = u.replace(/^https?:\/\/[^/]+\//i, this.MAIN_IMG_HOST + "/");
        }
        return u;
    }

    text(node) {
        if (!node) return "";
        return this.unescapeHtml(node.text || "").replace(/\s+/g, " ").trim();
    }

    extractBookId(raw) {
        const s = String(raw == null ? "" : raw).trim();
        const m = s.match(/\/book\/(\d+)/i) || s.match(/^(\d+)$/);
        if (!m) throw new Error("无效的漫神作品 ID: " + s);
        return m[1];
    }

    extractChapterPath(comicId, epValue) {
        const bid = this.extractBookId(comicId);
        const s = String(epValue == null ? "" : epValue).trim();
        const mFull = s.match(/\/chapter\/(\d+)\/(\d+)(?:\.html)?/i);
        if (mFull) return "/chapter/" + mFull[1] + "/" + mFull[2] + ".html";
        const mId = s.match(/^(\d+)(?:\.html)?$/i);
        if (mId) return "/chapter/" + bid + "/" + mId[1] + ".html";
        throw new Error("无效的漫神章节 ID: " + s);
    }

    async getHtml(path, referer) {
        const res = await Network.get(this.HOST + path, this.headers(referer, false));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("漫神源站返回空页面，请检查直连网络后重试");
        }
        return res.body;
    }

    async postJson(path, formBodyStr, referer) {
        const res = await Network.post(this.HOST + path, this.headers(referer, true), formBodyStr);
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let raw = String(res.body || "");
        const idx = raw.indexOf("{");
        if (idx > 0) raw = raw.slice(idx);
        let parsed;
        try {
            parsed = JSON.parse(raw);
        } catch (e) {
            throw new Error("漫神接口返回数据解析失败");
        }
        return parsed;
    }

    dtoToComic(item) {
        if (!item || item.id == null) return null;
        const id = String(item.id).trim();
        const title = this.unescapeHtml(item.name || "").trim();
        if (!id || !title) return null;
        const author = this.unescapeHtml(item.author || "").replace(/\\,/g, ", ").trim();
        const cover = this.fixImageUrl(item.cover || "");
        const desc = this.unescapeHtml(item.content || "").replace(/\s+/g, " ").trim();
        const tags = Array.isArray(item.tags)
            ? item.tags.map(t => String(t || "").trim()).filter(Boolean)
            : [];
        return new Comic({
            id: id,
            title: title,
            subtitle: author,
            cover: cover,
            description: desc,
            tags: tags,
        });
    }

    async fetchIndexList(page, area, tag, full) {
        const p = Number(page) > 0 ? Number(page) : 1;
        const form = [
            "area=" + encodeURIComponent(area || "9"),
            "tags=" + encodeURIComponent(tag || "全部"),
            "full=" + encodeURIComponent(full || "3"),
            "page=" + p,
        ].join("&");
        const dto = await this.postJson("/api/comic/index/lists", form, this.HOST + "/");
        const rows = Array.isArray(dto && dto.data) ? dto.data : [];
        const comics = [];
        const seen = new Set();
        for (const row of rows) {
            const c = this.dtoToComic(row);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const maxPage = Number(dto && dto.end) > 0 ? Math.trunc(Number(dto.end)) : (comics.length ? p : 1);
        return { comics: comics, maxPage: maxPage };
    }

    parseUpdateHtml(html) {
        const doc = new HtmlDocument(html);
        const comics = [];
        const seen = new Set();
        try {
            // 桌面端模板 (.J_comicUpdate li.acgn-item)
            for (const li of doc.querySelectorAll(".J_comicUpdate li.acgn-item, ul.acgn-comic-update li.acgn-item")) {
                const aNode = li.querySelector(".acgn-title a") || li.querySelector("a.acgn-thumbnail") || li.querySelector("a");
                const href = aNode?.attributes?.href || "";
                const m = href.match(/\/book\/(\d+)/i);
                if (!m || seen.has(m[1])) continue;
                const id = m[1];
                let title = this.text(li.querySelector(".acgn-title a"));
                if (!title) {
                    const rawTitle = aNode?.attributes?.title || "";
                    title = this.unescapeHtml(rawTitle.split(",")[0]).trim();
                }
                const img = li.querySelector("img.cover") || li.querySelector("img");
                const cover = this.fixImageUrl(img?.attributes?.src || img?.attributes?.["data-src"] || "");
                if (!title || !cover) continue;
                seen.add(id);
                comics.push(new Comic({
                    id: id,
                    title: title,
                    cover: cover,
                    tags: [],
                }));
            }
            // 兼容移动端模板 (.update-body li.comic-item)
            if (!comics.length) {
                for (const li of doc.querySelectorAll(".update-body li.comic-item")) {
                    const aNode = li.querySelector("a");
                    const href = aNode?.attributes?.href || "";
                    const m = href.match(/\/book\/(\d+)/i);
                    if (!m || seen.has(m[1])) continue;
                    const id = m[1];
                    const title = this.text(li.querySelector("p.title")) || this.text(aNode);
                    const img = li.querySelector("img");
                    const cover = this.fixImageUrl(img?.attributes?.src || img?.attributes?.["data-src"] || "");
                    if (!title || !cover) continue;
                    seen.add(id);
                    comics.push(new Comic({
                        id: id,
                        title: title,
                        cover: cover,
                        tags: [],
                    }));
                }
            }
        } finally {
            doc.dispose();
        }
        return comics;
    }

    async fetchRecentUpdates() {
        const jsDay = new Date().getDay();
        const today = jsDay === 0 ? 7 : jsDay;
        const days = [];
        for (let d = 0; d < 2; d++) {
            let v = today - d;
            if (v <= 0) v += 7;
            days.push(v);
        }
        const htmls = await Promise.all(days.map(day => this.getHtml("/update/" + day + ".html")));
        const comics = [];
        const seen = new Set();
        for (const html of htmls) {
            for (const c of this.parseUpdateHtml(html)) {
                if (!seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
        }
        return comics;
    }

    explore = [
        {
            title: "精选发现",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [indexRes, recent] = await Promise.all([
                    this.fetchIndexList(1, "9", "全部", "3"),
                    this.fetchRecentUpdates(),
                ]);
                const out = {};
                if (indexRes.comics.length) out["热门连载"] = indexRes.comics;
                if (recent.length) out["每日更新"] = recent.slice(0, 30);
                return out;
            },
        },
        {
            title: "全部漫画",
            type: "multiPageComicList",
            load: async (page) => this.fetchIndexList(page, "9", "全部", "3"),
        },
    ];

    category = {
        title: "漫画分类",
        parts: [
            {
                name: "剧情题材",
                type: "fixed",
                itemType: "category",
                categories: this.TAGS_LIST,
                categoryParams: this.TAGS_LIST,
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const tag = String(param || category || "全部").trim() || "全部";
            const area = (options && options[0]) ? options[0] : "9";
            const full = (options && options[1]) ? options[1] : "3";
            return this.fetchIndexList(page, area, tag, full);
        },
        optionList: [
            {
                label: "地区",
                options: [
                    "9-全部",
                    "1-日漫",
                    "2-港台",
                    "3-美漫",
                    "4-国漫",
                    "5-韩漫",
                    "6-未分类",
                ],
            },
            {
                label: "进度",
                options: [
                    "3-全部",
                    "4-连载中",
                    "1-已完结",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const key = String(keyword || "").trim();
            if (!key) return this.fetchIndexList(page, "9", "全部", "3");
            const dto = await this.postJson(
                "/api/front/index/search",
                "key=" + encodeURIComponent(key),
                this.HOST + "/"
            );
            const rows = Array.isArray(dto && dto.data) ? dto.data : [];
            const comics = [];
            const seen = new Set();
            for (const row of rows) {
                const c = this.dtoToComic(row);
                if (c && !seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
            return { comics: comics, maxPage: 1 };
        },
        optionList: [],
    };

    metaContent(doc, prop) {
        const node = doc.querySelector('meta[property="' + prop + '"]');
        return this.unescapeHtml(node?.attributes?.content || "").trim();
    }

    comic = {
        loadInfo: async (id) => {
            const bid = this.extractBookId(id);
            const html = await this.getHtml("/book/" + bid);
            const doc = new HtmlDocument(html);
            try {
                let title = this.metaContent(doc, "og:novel:book_name") ||
                    this.metaContent(doc, "og:title") ||
                    this.text(doc.querySelector(".acgn-model-detail-frontcover h1.title")) ||
                    this.text(doc.querySelector("#js_comic-title"));
                if (!title) throw new Error("未解析到漫画标题，页面结构可能已变化");

                let rawCover = this.metaContent(doc, "og:image") ||
                    doc.querySelector(".book-cover img")?.attributes?.src ||
                    "";
                if (!rawCover) {
                    const styleAttr = doc.querySelector(".detail-cover img.thumb")?.attributes?.style || "";
                    const mBg = styleAttr.match(/url\(([^)]+)\)/i);
                    if (mBg) rawCover = mBg[1].replace(/^['"\s]+|['"\s]+$/g, "");
                }
                const cover = this.fixImageUrl(rawCover);
                if (!cover) throw new Error("未解析到漫画封面");

                const rawAuthor = this.metaContent(doc, "og:novel:author") ||
                    this.text(doc.querySelector(".auth-profile .auth .name")) ||
                    this.text(doc.querySelector("span.author"));
                const author = rawAuthor.replace(/\\,/g, ", ").trim();

                const description = this.text(doc.querySelector("#js_comciDesc .desc-content")) ||
                    this.text(doc.querySelector("#js_desc_content")) ||
                    this.metaContent(doc, "og:description");

                const statusRaw = this.metaContent(doc, "og:novel:status") ||
                    this.text(doc.querySelector("span.origin"));
                let updateTime = this.metaContent(doc, "og:novel:update_time") ||
                    this.text(doc.querySelector(".update_time"));
                if (!updateTime) {
                    const hdText = this.text(doc.querySelector("#detail-chapter .hd"));
                    const mTime = hdText.match(/\d{4}-\d{2}-\d{2}/);
                    if (mTime) updateTime = mTime[0];
                } else {
                    updateTime = updateTime.slice(0, 19);
                }

                const genres = [];
                for (const a of doc.querySelectorAll(".acgn-model-detail-frontcover ul.tags li a, .types a.type")) {
                    const g = this.text(a);
                    if (g && genres.indexOf(g) === -1) genres.push(g);
                }
                if (!genres.length) {
                    const ogCat = this.metaContent(doc, "og:novel:category");
                    for (const part of ogCat.split(",")) {
                        const g = part.trim();
                        if (g && genres.indexOf(g) === -1) genres.push(g);
                    }
                }

                const tags = {};
                if (author) tags["作者"] = [author];
                if (genres.length) tags["题材"] = genres;
                if (statusRaw) tags["状态"] = [statusRaw];

                const chapters = {};
                // 桌面端目录 #j_chapter_list 已按最早 -> 最新正序排列
                const pcChapterLinks = doc.querySelectorAll("#j_chapter_list li a");
                if (pcChapterLinks.length > 0) {
                    for (const a of pcChapterLinks) {
                        const href = a.attributes?.href || "";
                        const mCh = href.match(/\/chapter\/\d+\/(\d+)(?:\.html)?/i);
                        if (!mCh) continue;
                        const cid = mCh[1];
                        const chName = this.text(a) || this.unescapeHtml(a.attributes?.title || "").trim();
                        if (cid && chName && !Object.prototype.hasOwnProperty.call(chapters, cid)) {
                            chapters[cid] = chName;
                        }
                    }
                } else {
                    // 兼容移动端 a.comic-chapter-link（最新在前，需反转）
                    const mobLinks = doc.querySelectorAll("a.comic-chapter-link");
                    for (let i = mobLinks.length - 1; i >= 0; i--) {
                        const a = mobLinks[i];
                        const href = a.attributes?.href || "";
                        const mCh = href.match(/\/chapter\/\d+\/(\d+)(?:\.html)?/i);
                        if (!mCh) continue;
                        const cid = mCh[1];
                        const chName = this.text(a);
                        if (cid && chName && !Object.prototype.hasOwnProperty.call(chapters, cid)) {
                            chapters[cid] = chName;
                        }
                    }
                }
                if (Object.keys(chapters).length === 0) {
                    throw new Error("暂无可用章节");
                }

                const recommend = [];
                const seenRec = new Set([bid]);
                for (const cell of doc.querySelectorAll("#recommend .comic-cell")) {
                    const aPic = cell.querySelector("a.pic") || cell.querySelector("a");
                    const href = aPic?.attributes?.href || "";
                    const mRec = href.match(/\/book\/(\d+)/i);
                    if (!mRec || seenRec.has(mRec[1])) continue;
                    const rid = mRec[1];
                    const rTitle = this.text(cell.querySelector(".info .name a")) ||
                        this.unescapeHtml(aPic?.attributes?.title || "").trim();
                    const rImg = cell.querySelector("img");
                    const rCover = this.fixImageUrl(rImg?.attributes?.["data-src"] || rImg?.attributes?.src || "");
                    const rSub = this.text(cell.querySelector(".new"));
                    if (!rTitle || !rCover) continue;
                    seenRec.add(rid);
                    recommend.push(new Comic({
                        id: rid,
                        title: rTitle,
                        subtitle: rSub,
                        cover: rCover,
                        tags: [],
                    }));
                    if (recommend.length >= 12) break;
                }

                return new ComicDetails({
                    title: title,
                    subtitle: author,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    recommend: recommend,
                    updateTime: updateTime,
                    url: this.HOST + "/book/" + bid,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const bid = this.extractBookId(comicId);
            const chPath = this.extractChapterPath(bid, epId);
            const html = await this.getHtml(chPath, this.HOST + "/book/" + bid);
            const doc = new HtmlDocument(html);
            const images = [];
            const seen = new Set();
            try {
                for (const img of doc.querySelectorAll("#img-box img, .img-box img")) {
                    const rawSrc = img.attributes?.src || img.attributes?.["data-src"] || "";
                    const fixed = this.fixImageUrl(rawSrc);
                    if (fixed && !seen.has(fixed)) {
                        seen.add(fixed);
                        images.push(fixed);
                    }
                }
            } finally {
                doc.dispose();
            }
            if (!images.length) {
                // 正则兜底提取 #img-box 内的静态签名图
                const mBox = html.match(/id=["']img-box["'][\s\S]*?<\/div>\s*<\/div>\s*<\/div>/i);
                const scope = mBox ? mBox[0] : html;
                const re = /<img[^>]+src=["']([^"']+\/picbed\/[^"']+)["']/gi;
                let m;
                while ((m = re.exec(scope)) !== null) {
                    const fixed = this.fixImageUrl(m[1]);
                    if (fixed && !seen.has(fixed)) {
                        seen.add(fixed);
                        images.push(fixed);
                    }
                }
            }
            if (!images.length) {
                throw new Error("未提取到章节图片，该章节可能需要原站特殊权限或暂未上传图片");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => ({
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.HOST + "/",
            },
        }),

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
            },
        }),

        link: {
            domains: ["manshen.mikeno.xyz", "m.mhkami.com", "www.mhkami.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/book\/(\d+)/i);
                return m ? m[1] : null;
            },
        },
    };
}
