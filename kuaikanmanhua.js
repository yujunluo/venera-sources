/**
 * 快看漫画 (www.kuaikanmanhua.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（免费热门 / 人气总榜 / 最新上架）、题材与区域/属性/进度/排序多维分类、
 * 官方接口关键词分页检索 (api.kkmh.com)、详情免费可读章节提取与 1280P 高清原图阅读。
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
        return "源站接口鉴权异常（HTTP 401）：该内容可能需要登录或临时凭证已过期，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站安全验证拦截：建议切换至国内直连网络后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被快看漫画拒绝（HTTP 403）：可能是当前节点受限或触发防爬拦截，建议切换国内直连后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在快看漫画不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发快看漫画限流（HTTP 429），请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "快看漫画服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到快看漫画服务器，请检查网络连接" + suffix;
    }
    return "请求快看漫画失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Kuaikanmanhua extends ComicSource {
    name = "快看漫画";

    key = "kuaikanmanhua";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "国漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/kuaikanmanhua.js";

    HOST = "https://www.kuaikanmanhua.com";

    API_HOST = "https://api.kkmh.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer, isJson) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isJson
                ? "application/json, text/plain, */*"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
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

    cleanTopicId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const m = noQuery.match(/(?:^|\/)(?:topic|mobile)\/(\d+)$/i) || noQuery.match(/(?:^|\/)(\d+)$/);
        if (m) return m[1];
        const m2 = noQuery.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的快看漫画作品 ID: " + s);
    }

    cleanEpId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const m = noQuery.match(/(?:^|\/)(?:comic-next|comic)\/(\d+)$/i) || noQuery.match(/(?:^|\/)(\d+)$/);
        if (m) return m[1];
        const m2 = noQuery.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的快看漫画章节 ID: " + s);
    }

    async getHtml(pathOrUrl, referer) {
        const full = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        const res = await Network.get(full, this.headers(referer, false));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("快看漫画返回空页面，请稍后重试");
        }
        return res.body;
    }

    async getJson(url, referer) {
        const res = await Network.get(url, this.headers(referer, true));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("快看漫画接口返回非 JSON 数据，请稍后重试");
        }
    }

    parseNuxt(html) {
        const src = String(html || "");
        let scriptBody = "";
        // 只截取「真正包含 window.__NUXT__ 的那一个 <script>」，
        // 不能用跨脚本的懒匹配（会把前面的 polyfill 脚本和 </script> 一起吞进来，导致语法错误）
        const nuxtIdx = src.indexOf("window.__NUXT__");
        if (nuxtIdx !== -1) {
            const openIdx = src.lastIndexOf("<script", nuxtIdx);
            const closeIdx = src.indexOf("</script>", nuxtIdx);
            const bodyStart = openIdx === -1 ? 0 : src.indexOf(">", openIdx) + 1;
            if (closeIdx > bodyStart) {
                scriptBody = src.slice(bodyStart, closeIdx);
            }
        }
        if (!scriptBody) {
            const doc = new HtmlDocument(src);
            try {
                for (const sc of doc.querySelectorAll("script")) {
                    const txt = String(sc.text || sc.innerHTML || "");
                    if (txt.indexOf("__NUXT__") !== -1) {
                        scriptBody = txt;
                        break;
                    }
                }
            } finally {
                doc.dispose();
            }
        }
        if (!scriptBody) return null;
        try {
            const fn = new Function("var window = {}; " + scriptBody + "; return window.__NUXT__ || null;");
            return fn();
        } catch (_) {
            return null;
        }
    }

    toComicItem(item) {
        if (!item || item.id == null) return null;
        const id = String(item.id).trim();
        const title = String(item.title || "").trim();
        const cover = this.fixUrl(
            item.vertical_image_url ||
            item.cover_image_url ||
            item.image_url ||
            ""
        );
        if (!id || !title || !cover) return null;
        const author = String(item.user?.nickname || item.author_name || "").trim();
        const latest = String(item.latest_comic_title || "").trim();
        const rawCats = Array.isArray(item.category) ? item.category : [];
        const tags = rawCats
            .map((t) => (typeof t === "string" ? t.trim() : String(t?.title || "").trim()))
            .filter(Boolean);
        return new Comic({
            id,
            title,
            subTitle: author || (latest ? "更新至 " + latest : ""),
            cover,
            tags,
            description: String(item.description || latest || "").trim(),
        });
    }

    async loadWebTagList(genre, region, pays, state, sort, page) {
        const p = Number(page) > 0 ? Math.trunc(Number(page)) : 1;
        const g = String(genre || "0");
        const r = String(region || "1");
        const py = String(pays || "0");
        const st = String(state || "0");
        const so = String(sort || "2");
        const path = `/tag/${encodeURIComponent(g)}?region=${encodeURIComponent(r)}&pays=${encodeURIComponent(py)}&state=${encodeURIComponent(st)}&sort=${encodeURIComponent(so)}&page=${p}`;
        const html = await this.getHtml(path, this.HOST + "/");
        const nuxt = this.parseNuxt(html);
        const root = Array.isArray(nuxt?.data) ? nuxt.data[0] : null;
        const dataList = Array.isArray(root?.dataList) ? root.dataList : [];

        const comics = [];
        const seen = new Set();
        for (const item of dataList) {
            const c = this.toComicItem(item);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }

        let maxPage = p;
        const total = Number(root?.total || 0);
        const count = Number(root?.count || 0);
        if (total > 0 && count > 0) {
            maxPage = Math.max(p, Math.ceil(total / count));
        } else if (comics.length >= 24) {
            maxPage = p + 1;
        }
        return { comics, maxPage };
    }

    explore = [
        {
            title: "免费热门",
            type: "multiPageComicList",
            load: async (page) => this.loadWebTagList("0", "1", "1", "0", "2", page),
        },
        {
            title: "人气总榜",
            type: "multiPageComicList",
            load: async (page) => this.loadWebTagList("0", "1", "0", "0", "2", page),
        },
        {
            title: "最新上架",
            type: "multiPageComicList",
            load: async (page) => this.loadWebTagList("0", "1", "0", "0", "3", page),
        },
    ];

    category = {
        title: "快看漫画",
        parts: [
            {
                name: "漫画题材",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "恋爱", "古风", "穿越", "大女主", "青春",
                    "非人类", "奇幻", "都市", "总裁", "强剧情", "玄幻",
                    "系统", "悬疑", "末世", "热血", "萌系", "搞笑",
                    "重生", "异能", "冒险", "武侠", "竞技", "正能量",
                ],
                categoryParams: [
                    "0", "20", "46", "80", "77", "47",
                    "92", "22", "48", "52", "82", "63",
                    "86", "65", "91", "67", "62", "71",
                    "89", "68", "93", "85", "72", "54",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = Number(page) > 0 ? Math.trunc(Number(page)) : 1;
            const genre = (param && category !== "全部") ? String(param).trim() : "0";
            const region = (options && options[0]) || "1";
            const pays = (options && options[1]) || "1";
            const state = (options && options[2]) || "0";
            const sort = (options && options[3]) || "2";
            return this.loadWebTagList(genre, region, pays, state, sort, p);
        },
        optionList: [
            {
                options: [
                    "1-全部区域",
                    "2-国漫",
                    "3-韩漫",
                    "4-日漫",
                ],
            },
            {
                options: [
                    "1-免费属性",
                    "0-全部属性",
                    "2-付费",
                    "3-VIP抢先看",
                ],
            },
            {
                options: [
                    "0-全部进度",
                    "1-连载中",
                    "2-已完结",
                ],
            },
            {
                options: [
                    "2-最火热",
                    "1-推荐",
                    "3-新上架",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Number(page) > 0 ? Math.trunc(Number(page)) : 1;
            const size = 20;
            const since = (p - 1) * size;
            const url = `${this.API_HOST}/v1/search/topic?q=${encodeURIComponent(kw)}&since=${since}&size=${size}`;
            const json = await this.getJson(url, this.HOST + "/");
            const data = json?.data || {};
            const hits = Array.isArray(data.hit) ? data.hit : [];

            const comics = [];
            const seen = new Set();
            for (const item of hits) {
                const c = this.toComicItem(item);
                if (c && !seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
            const nextSince = typeof data.since === "number" ? data.since : -1;
            const maxPage = (nextSince >= 0 && comics.length > 0) ? (p + 1) : p;
            return { comics, maxPage };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const tid = this.cleanTopicId(id);
            const path = `/web/topic/${tid}`;
            const html = await this.getHtml(path, this.HOST + "/");
            const nuxt = this.parseNuxt(html);
            const root = Array.isArray(nuxt?.data) ? nuxt.data[0] : null;
            const topicInfo = root?.topicInfo;
            if (!topicInfo || !topicInfo.title) {
                throw new Error("未解析到快看漫画详情，该作品可能已被下架");
            }

            const title = String(topicInfo.title).trim();
            const cover = this.fixUrl(topicInfo.vertical_image_url || topicInfo.cover_image_url || "");
            if (!cover) throw new Error("未解析到漫画封面");

            const author = String(topicInfo.user?.nickname || "").trim();
            const description = String(topicInfo.description || "").trim();
            const statusStr = String(topicInfo.update_status || "").trim();

            const tags = {};
            if (author) tags["作者"] = [author];
            const topicTags = Array.isArray(topicInfo.tags)
                ? topicInfo.tags.map((t) => String(t || "").trim()).filter(Boolean)
                : [];
            if (topicTags.length > 0) tags["题材"] = topicTags;
            if (statusStr) tags["状态"] = [statusStr];

            const rawComics = Array.isArray(root?.comics)
                ? root.comics
                : (Array.isArray(root?.comicList) ? [...root.comicList].reverse() : []);

            const chapters = new Map();
            let lockedCount = 0;
            let updateTime = "";

            for (const ch of rawComics) {
                if (!ch || ch.id == null) continue;
                const epId = String(ch.id).trim();
                const chTitle = String(ch.title || "").replace(/\s+/g, " ").trim();
                if (!epId || !chTitle) continue;
                if (ch.created_at) {
                    updateTime = String(ch.created_at).trim();
                }
                const isLocked = ch.locked === true ||
                    (ch.is_free === false && ch.has_bought !== true) ||
                    (typeof ch.locked_code === "number" && ch.locked_code !== 200);
                if (isLocked) {
                    lockedCount++;
                    continue;
                }
                if (!chapters.has(epId)) {
                    chapters.set(epId, chTitle);
                }
            }

            if (chapters.size === 0) {
                if (lockedCount > 0) {
                    throw new Error("该作品在快看漫画均为付费章节，暂无可用章节");
                }
                throw new Error("该作品暂无可用章节");
            }

            let finalDesc = description;
            if (lockedCount > 0) {
                const tip = `【提示：共开放 ${chapters.size} 话免费章节，其余 ${lockedCount} 话为快看付费未解锁章节已自动过滤】`;
                finalDesc = finalDesc ? `${tip}\n${finalDesc}` : tip;
            }

            const recommend = [];
            const simList = Array.isArray(root?.similarComicsData?.list) ? root.similarComicsData.list : [];
            const seenRec = new Set([tid]);
            for (const sim of simList) {
                const rc = this.toComicItem(sim);
                if (rc && !seenRec.has(rc.id)) {
                    seenRec.add(rc.id);
                    recommend.push(rc);
                }
            }

            return new ComicDetails({
                title,
                subTitle: author,
                cover,
                description: finalDesc,
                tags,
                chapters,
                recommend,
                updateTime,
                url: `${this.HOST}${path}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const eid = this.cleanEpId(epId);
            const tid = comicId ? this.cleanTopicId(comicId) : "";
            const referer = tid ? `${this.HOST}/web/topic/${tid}` : `${this.HOST}/`;
            const html = await this.getHtml(`/webs/comic-next/${eid}`, referer);
            const nuxt = this.parseNuxt(html);
            const root = Array.isArray(nuxt?.data) ? nuxt.data[0] : null;
            const resObj = root?.res || {};
            const comicInfo = resObj?.data?.comic_info || {};
            const comicImages = Array.isArray(comicInfo.comic_images) ? comicInfo.comic_images : [];

            const images = [];
            const seen = new Set();
            for (const imgObj of comicImages) {
                const u = this.fixUrl(imgObj?.url1280 || imgObj?.url || "");
                if (u && /^https?:\/\//i.test(u) && !seen.has(u)) {
                    seen.add(u);
                    images.push(u);
                }
            }

            if (images.length === 0) {
                if (comicInfo.locked === true || (typeof comicInfo.locked_code === "number" && comicInfo.locked_code !== 200)) {
                    throw new Error("该章节在快看漫画为付费章节，仅可阅读免费开放话次");
                }
                const matches = html.match(/https?:\\?\/\\?\/[^"'\s<>]+(?:kkmh|v3mh)\.com\/image\/c\d+\/[^"'\s<>]+/gi) || [];
                for (const raw of matches) {
                    let clean = raw.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
                    try {
                        clean = JSON.parse('"' + raw.replace(/"/g, '\\"') + '"');
                    } catch (_) {}
                    const u = this.fixUrl(clean);
                    if (u && /^https?:\/\//i.test(u) && !seen.has(u)) {
                        seen.add(u);
                        images.push(u);
                    }
                }
            }

            if (images.length === 0) {
                throw new Error("该章节在快看漫画为付费章节，仅可阅读免费开放话次");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({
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
