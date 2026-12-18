/**
 * GlobalComix (globalcomix.com / api.globalcomix.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（中文专区 / 全球热门 / 最新上架）、分类浏览、搜索与 1365×2048 桌面级超清原图阅读。
 * 默认自动过滤付费锁定章节，支持中文优先及全语种无缝回退。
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
    if (status === 401 || status === 402) {
        return "该章节为付费/会员专属内容，需购买或订阅后阅读（HTTP " + status + "）" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点受限，建议切换代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁（HTTP 429）：GlobalComix 接口触发限流，请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 GlobalComix 服务器，请检查代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class GlobalComix extends ComicSource {
    name = "GlobalComix";

    key = "globalcomix";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "英文"];

    url = "https://yujunluo.github.io/venera-sources/globalcomix.js";

    WEB_HOST = "https://globalcomix.com";

    API_HOST = "https://api.globalcomix.com/v1";

    CLIENT_ID = "gck_d0f170d5729446dcb3b55e6b3ebc7bf6";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    apiHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": this.WEB_HOST,
            "Referer": this.WEB_HOST + "/",
            "x-gc-client": this.CLIENT_ID,
            "x-gc-identmode": "cookie",
        };
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.WEB_HOST + s;
        return this.WEB_HOST + "/" + s;
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 GlobalComix 漫画 ID");
        const m = s.match(/\/c\/([^/?#]+)/i);
        if (m) return m[1];
        const noQuery = s.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
        return noQuery.includes("/") ? noQuery.split("/").pop() : noQuery;
    }

    cleanEpKey(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 GlobalComix 章节 Key");
        const m = s.match(/\/read\/([0-9a-f-]{20,})/i);
        if (m) return m[1];
        const noQuery = s.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
        return noQuery.includes("/") ? noQuery.split("/")[0] : noQuery;
    }

    async getJson(path) {
        const full = /^https?:\/\//i.test(path) ? path : (this.API_HOST + path);
        const res = await Network.get(full, this.apiHeaders());
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("GlobalComix 接口返回非 JSON 数据");
        }
    }

    isComicFreeReadable(item) {
        if (!item) return false;
        if (this.loadSetting("onlyFreeChapters") === false) return true;
        const freeCount = Number(item.free_release_count ?? 1);
        return freeCount > 0 || item.is_free === true;
    }

    parseComic(item) {
        if (!item || item.id == null) return null;
        if (!this.isComicFreeReadable(item)) return null;
        const id = String(item.id).trim();
        const title = String(item.name || "").trim();
        const cover = this.fixUrl(item.image_url || item.image_medium_url || item.image_small_url);
        if (!id || !title || !cover) return null;

        const artist = String(item?.artist?.roman_name || item?.artist?.name || "").trim();
        const tags = [];
        if (item.category_name) tags.push(String(item.category_name).trim());
        if (item.type_display) tags.push(String(item.type_display).trim());
        if (item.lang_display) tags.push(String(item.lang_display).trim());

        return new Comic({
            id,
            title,
            subTitle: artist || String(item.status_name || ""),
            cover,
            tags,
            description: String(item.description || ""),
        });
    }

    async queryComics({ page = 1, sort = "", query = "", lang = "", extraParam = "" }) {
        const p = page || 1;
        const qs = [`p=${encodeURIComponent(p)}`];
        if (lang && lang !== "all") {
            qs.push(`lang_id[]=${encodeURIComponent(lang)}`);
        }
        if (sort && sort !== "popular") {
            qs.push(`sort=${encodeURIComponent(sort)}`);
        }
        if (query) {
            qs.push(`q=${encodeURIComponent(query)}`);
        }
        if (extraParam) {
            qs.push(extraParam);
        }

        const json = await this.getJson(`/comics?${qs.join("&")}`);
        const payload = json?.payload || {};
        const results = Array.isArray(payload.results) ? payload.results : [];
        const comics = [];
        const seen = new Set();
        for (const item of results) {
            const c = this.parseComic(item);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const totalPages = Number(payload?.pagination?.total_pages || 1);
        return {
            comics,
            maxPage: Number.isInteger(totalPages) && totalPages > 0 ? totalPages : (comics.length >= 15 ? p + 1 : p),
        };
    }

    getFilterLang() {
        const pref = this.loadSetting("language") || "cn_priority";
        if (pref === "cn_priority" || pref === "all") return "all";
        return pref;
    }

    explore = [
        {
            title: "中文与精选",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [cnRes, popRes, recRes] = await Promise.all([
                    this.queryComics({ page: 1, lang: "cn" }),
                    this.queryComics({ page: 1, lang: "all" }),
                    this.queryComics({ page: 1, sort: "recent", lang: "all" }),
                ]);
                const sections = {};
                if (cnRes.comics.length > 0) {
                    sections["中文漫画专区"] = cnRes.comics;
                }
                if (popRes.comics.length > 0) {
                    sections["全球热门漫画"] = popRes.comics;
                }
                if (recRes.comics.length > 0) {
                    sections["最新上架连载"] = recRes.comics;
                }
                return sections;
            },
        },
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => {
                const lg = this.getFilterLang();
                const res = await this.queryComics({ page, lang: lg });
                if (res.comics.length === 0 && (page || 1) === 1 && lg !== "all") {
                    return this.queryComics({ page: 1, lang: "all" });
                }
                return res;
            },
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const lg = this.getFilterLang();
                const res = await this.queryComics({ page, sort: "recent", lang: lg });
                if (res.comics.length === 0 && (page || 1) === 1 && lg !== "all") {
                    return this.queryComics({ page: 1, sort: "recent", lang: "all" });
                }
                return res;
            },
        },
    ];

    category = {
        title: "GlobalComix",
        parts: [
            {
                name: "语种与分区",
                type: "fixed",
                itemType: "category",
                categories: ["全部", "中文专区", "英文原版", "日文漫画", "韩文条漫", "法语漫画", "西语漫画"],
                categoryParams: ["all", "cn", "en", "jp", "kr", "fr", "es"],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const sort = (options && options[0]) || "popular";
            const lang = param || "all";
            return this.queryComics({ page: page || 1, sort, lang });
        },
        optionList: [
            {
                options: [
                    "popular-人气热门",
                    "recent-最近更新",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const sort = (options && options[0]) || "relevance";
            const pref = this.loadSetting("language") || "cn_priority";
            const p = page || 1;

            if (pref !== "all" && pref !== "cn_priority") {
                const res = await this.queryComics({ page: p, sort, query: kw, lang: pref });
                if (res.comics.length > 0 || p > 1) return res;
            }
            return this.queryComics({ page: p, sort, query: kw, lang: "all" });
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "relevance-相关度",
                    "popular-人气热门",
                    "recent-最近更新",
                ],
            },
        ],
    };

    isReleaseFree(rel) {
        if (!rel) return false;
        if (this.loadSetting("onlyFreeChapters") === false) return true;
        if (Number(rel.premium_only || 0) === 1 || rel.is_premium === true || rel.isPremium === true) {
            return false;
        }
        if (rel.is_free === false) {
            return false;
        }
        return true;
    }

    formatReleaseTitle(rel, showLang) {
        const locked = Number(rel?.premium_only || 0) === 1 || rel?.is_free === false;
        const parts = [];
        if (locked) parts.push("🔒");
        const chNum = String(rel?.chapter ?? "").trim();
        const chTitle = String(rel?.title ?? "").trim();
        if (chNum) parts.push(`Ch.${chNum}`);
        if (chTitle) {
            if (chNum) parts.push("-");
            parts.push(chTitle);
        }
        let out = parts.join(" ").trim() || "第1话";
        const lg = String(rel?.lang_id || "").trim();
        if (showLang && lg) {
            out += ` [${lg}]`;
        }
        return out;
    }

    comic = {
        loadInfo: async (id) => {
            const raw = this.cleanId(id);
            const isNumeric = /^\d+$/.test(raw);
            const detailPath = isNumeric
                ? `/comics/${encodeURIComponent(raw)}`
                : `/read/${encodeURIComponent(raw)}`;
            const detailJson = await this.getJson(detailPath);
            const data = detailJson?.payload?.results;
            if (!data || data.id == null) {
                throw new Error("未找到该 GlobalComix 漫画详情");
            }

            const realId = String(data.id).trim();
            const title = String(data.name || "").trim() || realId;
            const cover = this.fixUrl(data.image_url || data.image_medium_url || data.image_small_url);
            const artist = String(data?.artist?.roman_name || data?.artist?.name || "").trim();

            const tags = {};
            if (artist) tags["创作者"] = [artist];
            if (data.category_name) tags["题材"] = [String(data.category_name)];
            if (data.type_display) tags["类型"] = [String(data.type_display)];
            if (data.status_name) tags["状态"] = [String(data.status_name)];
            if (data.lang_display) tags["语种"] = [String(data.lang_display)];

            const relJson = await this.getJson(`/comics/${encodeURIComponent(realId)}/releases?all=true`);
            const allRels = Array.isArray(relJson?.payload?.results) ? relJson.payload.results : [];
            const freeRels = allRels.filter(r => this.isReleaseFree(r));

            if (freeRels.length === 0) {
                throw new Error("该作品全章付费或暂无可用章节");
            }

            const pref = this.loadSetting("language") || "cn_priority";
            let chosen = freeRels;
            let showLang = false;

            if (pref === "cn_priority") {
                const cnOnly = freeRels.filter(r => String(r?.lang_id || "").toLowerCase() === "cn");
                if (cnOnly.length > 0) {
                    chosen = cnOnly;
                } else {
                    const enOnly = freeRels.filter(r => String(r?.lang_id || "").toLowerCase() === "en");
                    chosen = enOnly.length > 0 ? enOnly : freeRels;
                    showLang = chosen.some(r => r?.lang_id !== chosen[0]?.lang_id);
                }
            } else if (pref !== "all") {
                const exact = freeRels.filter(r => String(r?.lang_id || "").toLowerCase() === pref.toLowerCase());
                chosen = exact.length > 0 ? exact : freeRels;
                showLang = exact.length === 0;
            } else {
                showLang = true;
            }

            const sorted = chosen.slice().sort((a, b) => {
                const oa = Number(a?.order ?? a?.chapter ?? 0);
                const ob = Number(b?.order ?? b?.chapter ?? 0);
                if (oa !== ob) return oa - ob;
                return String(a?.published_time || "").localeCompare(String(b?.published_time || ""));
            });

            const chapters = new Map();
            let latestTime = "";
            for (const rel of sorted) {
                const key = String(rel?.key || rel?.url_key || "").trim();
                if (!key || chapters.has(key)) continue;
                chapters.set(key, this.formatReleaseTitle(rel, showLang));
                const pub = String(rel?.published_time || "").slice(0, 10);
                if (pub && pub > latestTime) latestTime = pub;
            }

            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const slug = String(data.slug || realId).trim();
            return new ComicDetails({
                title,
                subTitle: artist,
                cover,
                description: String(data.description || ""),
                tags,
                chapters,
                updateTime: latestTime || String(data.last_published_release_time || "").slice(0, 10),
                url: `${this.WEB_HOST}/c/${slug}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const ckey = this.cleanEpKey(epId);
            const json = await this.getJson(`/readV2/${encodeURIComponent(ckey)}`);
            const pageObjs = json?.payload?.results?.page_objects;
            if (!Array.isArray(pageObjs) || pageObjs.length === 0) {
                throw new Error("未获取到章节正文图片（该章节可能需要付费解锁）");
            }
            const useSaver = this.loadSetting("dataSaver") === true;
            const images = pageObjs
                .map(p => useSaver
                    ? (p?.mobile_image_url || p?.desktop_image_url)
                    : (p?.desktop_image_url || p?.mobile_image_url))
                .map(u => String(u || "").trim())
                .filter(u => /^https?:\/\//i.test(u));

            if (images.length === 0) {
                throw new Error("章节图片列表为空");
            }
            return { images };
        },

        onImageLoad: (url) => ({
            url: String(url || "").trim(),
            headers: {
                "User-Agent": this.UA,
                "Origin": this.WEB_HOST,
                "Referer": this.WEB_HOST + "/",
                "Accept": "image/webp,image/jpeg,image/png,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Origin": this.WEB_HOST,
                "Referer": this.WEB_HOST + "/",
                "Accept": "image/webp,image/jpeg,image/png,image/*,*/*;q=0.8",
            },
        }),

        link: {
            domains: ["globalcomix.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/c\/([^/?#]+)/i);
                return m ? m[1] : null;
            },
        },
    };

    settings = {
        language: {
            title: "语言筛选偏好",
            type: "select",
            options: [
                { value: "cn_priority", text: "中文优先（无中文回退全语种）" },
                { value: "cn", text: "仅中文 (Chinese)" },
                { value: "en", text: "English" },
                { value: "jp", text: "日本語" },
                { value: "kr", text: "한국어" },
                { value: "all", text: "全语种" },
            ],
            default: "cn_priority",
        },
        onlyFreeChapters: {
            title: "仅显示免费可读章节",
            type: "switch",
            default: true,
        },
        dataSaver: {
            title: "省流模式（使用移动端尺寸图片）",
            type: "switch",
            default: false,
        },
    };
}
