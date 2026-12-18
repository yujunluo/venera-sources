/**
 * NamiComi (namicomi.com / api.namicomi.com) Venera 漫画源
 * 版本: 1.0.0
 * 官方 REST API 直连，支持发现（中文精选 / 全球人气榜 / 最新发布）、类型筛选、搜索与无损 PNG 超清阅读。
 * 默认优先展示中文标题与中文章节，若无中文章节自动回退展示其他可用免费章节。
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
        return "该章节需要创作者订阅或登录解锁后阅读（HTTP " + status + "）" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换网络或代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：请检查网络或切换代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁（HTTP 429）：NamiComi 官方接口触发限流，请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 NamiComi 服务器，请检查网络设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class NamiComi extends ComicSource {
    name = "NamiComi";

    key = "namicomi";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/namicomi.js";

    WEB_HOST = "https://namicomi.com";

    API_HOST = "https://api.namicomi.com";

    CDN_HOST = "https://uploads.namicomi.com";

    LIMIT = 20;

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    apiHeaders(extra) {
        return Object.assign({
            "User-Agent": this.UA,
            "Accept": "application/json",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": this.WEB_HOST,
            "Referer": this.WEB_HOST + "/",
        }, extra || {});
    }

    commonIncludesQuery() {
        return [
            "includes[]=cover_art",
            "includes[]=organization",
            "includes[]=tag",
            "includes[]=primary_tag",
            "includes[]=secondary_tag",
        ].join("&");
    }

    commonTypesQuery(selectedType) {
        if (selectedType && selectedType !== "all") {
            return `types[]=${encodeURIComponent(selectedType)}`;
        }
        return ["types[]=manhua", "types[]=manwha", "types[]=manga", "types[]=comic"].join("&");
    }

    pickLocalizedText(mapObj, fallback = "") {
        if (!mapObj || typeof mapObj !== "object") return fallback;
        const pref = this.loadSetting("language") || "zh_priority";
        const order = pref === "zh-hant"
            ? ["zh-hant", "zh-hans", "zh", "en", "ja"]
            : pref === "en"
                ? ["en", "zh-hans", "zh-hant", "ja"]
                : pref === "ja"
                    ? ["ja", "zh-hans", "zh-hant", "en"]
                    : ["zh-hans", "zh-hant", "zh", "en", "ja"];
        for (const k of order) {
            if (typeof mapObj[k] === "string" && mapObj[k].trim()) {
                return mapObj[k].trim();
            }
        }
        for (const v of Object.values(mapObj)) {
            if (typeof v === "string" && v.trim()) return v.trim();
        }
        return fallback;
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 NamiComi 漫画 ID");
        const m = s.match(/\/title\/([^/?#]+)/i);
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
            throw new Error("NamiComi 接口返回非 JSON 数据");
        }
    }

    parseManga(entity) {
        if (!entity || !entity.id || !entity.attributes) return null;
        const id = String(entity.id).trim();
        const attr = entity.attributes;
        const title = this.pickLocalizedText(attr.title, "");
        if (!title) return null;

        const rels = Array.isArray(entity.relationships) ? entity.relationships : [];
        let coverFile = "";
        const orgs = [];
        const tags = [];

        for (const rel of rels) {
            if (!rel || !rel.type) continue;
            if (rel.type === "cover_art" && rel.attributes?.fileName && !coverFile) {
                coverFile = String(rel.attributes.fileName).trim();
            } else if (rel.type === "organization" && rel.attributes?.name) {
                const n = String(rel.attributes.name).trim();
                if (n && !orgs.includes(n)) orgs.push(n);
            } else if ((rel.type === "tag" || rel.type === "primary_tag" || rel.type === "secondary_tag") && rel.attributes?.name) {
                const tn = this.pickLocalizedText(rel.attributes.name, "");
                if (tn && !tags.includes(tn)) tags.push(tn);
            }
        }

        const qualitySetting = this.loadSetting("coverQuality") || "512";
        const suffix = qualitySetting === "orig" ? "" : (qualitySetting === "256" ? ".256.jpg" : ".512.jpg");
        const cover = coverFile
            ? `${this.CDN_HOST}/covers/${id}/${coverFile}${suffix}`
            : `${this.WEB_HOST}/favicon.ico`;

        const description = this.pickLocalizedText(attr.description, "");
        return new Comic({
            id,
            title,
            subTitle: orgs.join(", ") || String(attr.publicationStatus || ""),
            cover,
            tags: tags.slice(0, 6),
            description,
        });
    }

    async fetchTitleList({ page = 1, query = "", sortField = "views", sortDir = "desc", type = "all", langs = null, rating = "" }) {
        const p = page || 1;
        const offset = (p - 1) * this.LIMIT;
        const parts = [
            `limit=${this.LIMIT}`,
            `offset=${offset}`,
            `order[${encodeURIComponent(sortField)}]=${encodeURIComponent(sortDir)}`,
            this.commonIncludesQuery(),
            this.commonTypesQuery(type),
        ];
        if (query) {
            parts.push(`title=${encodeURIComponent(query)}`);
        }
        if (Array.isArray(langs) && langs.length > 0) {
            for (const lg of langs) {
                parts.push(`availableTranslatedLanguages[]=${encodeURIComponent(lg)}`);
            }
        }
        if (rating && rating !== "all") {
            parts.push(`contentRatings[]=${encodeURIComponent(rating)}`);
        }

        const json = await this.getJson(`/title/search?${parts.join("&")}`);
        const data = Array.isArray(json?.data) ? json.data : [];
        const comics = [];
        const seen = new Set();
        for (const it of data) {
            const c = this.parseManga(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const total = Number(json?.meta?.total || 0);
        const maxPage = total > 0 ? Math.max(1, Math.ceil(total / this.LIMIT)) : (comics.length >= this.LIMIT ? p + 1 : p);
        return { comics, maxPage };
    }

    getPreferredFilterLangs() {
        const pref = this.loadSetting("language") || "zh_priority";
        if (pref === "zh-hans") return ["zh-hans"];
        if (pref === "zh-hant") return ["zh-hant"];
        if (pref === "en") return ["en"];
        if (pref === "ja") return ["ja"];
        return null;
    }

    explore = [
        {
            title: "中文与精选",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [zhRes, popRes, newRes] = await Promise.all([
                    this.fetchTitleList({ page: 1, sortField: "views", langs: ["zh-hans", "zh-hant"] }),
                    this.fetchTitleList({ page: 1, sortField: "views" }),
                    this.fetchTitleList({ page: 1, sortField: "publishedAt" }),
                ]);
                const sections = {};
                if (zhRes.comics.length > 0) {
                    sections["中文汉化精选"] = zhRes.comics;
                }
                if (popRes.comics.length > 0) {
                    sections["全球高画质人气榜"] = popRes.comics;
                }
                if (newRes.comics.length > 0) {
                    sections["最新上架作品"] = newRes.comics;
                }
                return sections;
            },
        },
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => {
                const filterLangs = this.getPreferredFilterLangs();
                const res = await this.fetchTitleList({ page, sortField: "views", langs: filterLangs });
                if (res.comics.length === 0 && (page || 1) === 1 && filterLangs) {
                    return this.fetchTitleList({ page: 1, sortField: "views", langs: null });
                }
                return res;
            },
        },
        {
            title: "最新发布",
            type: "multiPageComicList",
            load: async (page) => {
                const filterLangs = this.getPreferredFilterLangs();
                const res = await this.fetchTitleList({ page, sortField: "publishedAt", langs: filterLangs });
                if (res.comics.length === 0 && (page || 1) === 1 && filterLangs) {
                    return this.fetchTitleList({ page: 1, sortField: "publishedAt", langs: null });
                }
                return res;
            },
        },
    ];

    category = {
        title: "NamiComi",
        parts: [
            {
                name: "漫画类型",
                type: "fixed",
                itemType: "category",
                categories: ["全部", "日漫", "国漫", "韩漫", "欧美漫画"],
                categoryParams: ["all", "manga", "manhua", "manwha", "comic"],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const sortField = (options && options[0]) || "views";
            const rating = (options && options[1]) || "all";
            const type = param || "all";
            const filterLangs = this.getPreferredFilterLangs();
            const res = await this.fetchTitleList({ page: page || 1, sortField, type, rating, langs: filterLangs });
            if (res.comics.length === 0 && (page || 1) === 1 && filterLangs) {
                return this.fetchTitleList({ page: 1, sortField, type, rating, langs: null });
            }
            return res;
        },
        optionList: [
            {
                options: [
                    "views-最多阅读",
                    "followCount-最多追更",
                    "publishedAt-最新发布",
                    "rating-最高评分",
                    "reactions-最多点赞",
                ],
            },
            {
                options: [
                    "all-全年龄与分级",
                    "safe-全年龄 (Safe)",
                    "restricted-限制级 (Restricted)",
                    "mature-成人向 (Mature)",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const sortField = (options && options[0]) || "views";
            const filterLangs = this.getPreferredFilterLangs();
            const p = page || 1;
            const res = await this.fetchTitleList({ page: p, query: kw, sortField, langs: filterLangs });
            if (res.comics.length === 0 && p === 1 && filterLangs) {
                return this.fetchTitleList({ page: 1, query: kw, sortField, langs: null });
            }
            return res;
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "views-最多阅读",
                    "followCount-最多追更",
                    "publishedAt-最新发布",
                    "rating-最高评分",
                ],
            },
        ],
    };

    async checkAccessibleChapters(chapterIds) {
        const accessMap = {};
        if (!Array.isArray(chapterIds) || chapterIds.length === 0) return accessMap;
        for (let i = 0; i < chapterIds.length; i += 200) {
            const chunk = chapterIds.slice(i, i + 200);
            try {
                const payload = Convert.encodeUtf8(JSON.stringify({
                    entities: chunk.map(id => ({ entityId: id, entityType: "chapter" })),
                }));
                const res = await Network.post(
                    `${this.API_HOST}/gating/check`,
                    this.apiHeaders({ "Content-Type": "application/json" }),
                    payload
                );
                if (res.status === 200) {
                    const parsed = JSON.parse(res.body);
                    const map = parsed?.data?.attributes?.map;
                    if (map && typeof map === "object") {
                        Object.assign(accessMap, map);
                    }
                }
            } catch (_) {
                // 鉴权检查接口波动时不阻塞免费章节正常展示
            }
        }
        return accessMap;
    }

    formatChapterTitle(ch, showLangTag) {
        const attr = ch?.attributes || {};
        const parts = [];
        if (attr.volume != null && String(attr.volume).trim()) {
            parts.push(`Vol.${String(attr.volume).trim()}`);
        }
        if (attr.chapter != null && String(attr.chapter).trim()) {
            parts.push(`Ch.${String(attr.chapter).trim()}`);
        }
        if (attr.name != null && String(attr.name).trim()) {
            if (parts.length > 0) parts.push("-");
            parts.push(String(attr.name).trim());
        }
        let title = parts.join(" ").trim() || "第1话";
        const lang = String(attr.translatedLanguage || "").trim();
        if (showLangTag && lang) {
            title += ` [${lang}]`;
        }
        return title;
    }

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanId(id);
            const detailJson = await this.getJson(`/title/${encodeURIComponent(cid)}?${this.commonIncludesQuery()}`);
            const entity = detailJson?.data;
            if (!entity || !entity.attributes) {
                throw new Error("未找到该漫画详情");
            }
            const parsedCard = this.parseManga(entity);
            const attr = entity.attributes;
            const rels = Array.isArray(entity.relationships) ? entity.relationships : [];
            const orgs = [];
            const genreTags = [];
            let rawCoverFile = "";

            for (const rel of rels) {
                if (!rel || !rel.type) continue;
                if (rel.type === "cover_art" && rel.attributes?.fileName && !rawCoverFile) {
                    rawCoverFile = String(rel.attributes.fileName).trim();
                } else if (rel.type === "organization" && rel.attributes?.name) {
                    const n = String(rel.attributes.name).trim();
                    if (n && !orgs.includes(n)) orgs.push(n);
                } else if ((rel.type === "tag" || rel.type === "primary_tag" || rel.type === "secondary_tag") && rel.attributes?.name) {
                    const tn = this.pickLocalizedText(rel.attributes.name, "");
                    if (tn && !genreTags.includes(tn)) genreTags.push(tn);
                }
            }

            const tags = {};
            if (orgs.length) tags["创作者"] = orgs;
            if (genreTags.length) tags["标签"] = genreTags;
            if (attr.publicationStatus) tags["状态"] = [String(attr.publicationStatus)];
            if (attr.originalLanguage) tags["原语种"] = [String(attr.originalLanguage)];

            // 拉取全部章节（正序排列），随后按语言偏好筛选中文或回退可用语种
            const allChapters = [];
            let offset = 0;
            const pageLimit = 200;
            while (true) {
                const chJson = await this.getJson(
                    `/chapter?titleId=${encodeURIComponent(cid)}&includes[]=organization&limit=${pageLimit}&offset=${offset}&order[volume]=asc&order[chapter]=asc`
                );
                const chunk = Array.isArray(chJson?.data) ? chJson.data : [];
                allChapters.push(...chunk);
                const total = Number(chJson?.meta?.total || 0);
                offset += pageLimit;
                if (chunk.length === 0 || offset >= total || offset >= 1000) break;
            }

            if (allChapters.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const accessMap = await this.checkAccessibleChapters(allChapters.map(c => String(c.id)));
            const unlockedChapters = allChapters.filter(c => accessMap[String(c.id)] !== false);
            if (unlockedChapters.length === 0) {
                throw new Error("该作品全章需付费订阅，暂无可用章节");
            }

            const pref = this.loadSetting("language") || "zh_priority";
            let chosen = unlockedChapters;
            let showLangTag = false;

            if (pref === "zh_priority") {
                const zhList = unlockedChapters.filter(c => {
                    const lg = String(c?.attributes?.translatedLanguage || "").toLowerCase();
                    return lg === "zh-hans" || lg === "zh-hant" || lg === "zh";
                });
                if (zhList.length > 0) {
                    chosen = zhList;
                    showLangTag = zhList.some(c => c?.attributes?.translatedLanguage !== zhList[0]?.attributes?.translatedLanguage);
                } else {
                    const enList = unlockedChapters.filter(c => String(c?.attributes?.translatedLanguage || "").toLowerCase() === "en");
                    chosen = enList.length > 0 ? enList : unlockedChapters;
                    showLangTag = true;
                }
            } else if (pref !== "all") {
                const exact = unlockedChapters.filter(c => String(c?.attributes?.translatedLanguage || "").toLowerCase() === pref.toLowerCase());
                chosen = exact.length > 0 ? exact : unlockedChapters;
                showLangTag = exact.length === 0;
            } else {
                showLangTag = true;
            }

            const chapters = new Map();
            let latestPublish = "";
            for (const ch of chosen) {
                const chId = String(ch?.id || "").trim();
                if (!chId || chapters.has(chId)) continue;
                chapters.set(chId, this.formatChapterTitle(ch, showLangTag));
                const pub = String(ch?.attributes?.publishAt || "").slice(0, 10);
                if (pub && pub > latestPublish) latestPublish = pub;
            }

            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const detailCover = rawCoverFile
                ? `${this.CDN_HOST}/covers/${cid}/${rawCoverFile}`
                : (parsedCard?.cover || `${this.WEB_HOST}/favicon.ico`);

            return new ComicDetails({
                title: parsedCard?.title || this.pickLocalizedText(attr.title, cid),
                subTitle: orgs.join(", "),
                cover: detailCover,
                description: this.pickLocalizedText(attr.description, ""),
                tags,
                chapters,
                updateTime: latestPublish,
                url: `${this.WEB_HOST}/en/title/${cid}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const eid = String(epId == null ? "" : epId).trim();
            if (!eid) throw new Error("无效的章节 ID");
            const json = await this.getJson(`/images/chapter/${encodeURIComponent(eid)}?newQualities=true`);
            const data = json?.data;
            const baseUrl = String(data?.baseUrl || "").replace(/\/+$/, "");
            const hash = String(data?.hash || "").trim();
            const useLow = this.loadSetting("dataSaver") === true;
            const list = useLow
                ? (Array.isArray(data?.low) && data.low.length ? data.low : data?.source)
                : (Array.isArray(data?.source) && data.source.length ? data.source : data?.low);
            const qualityDir = (useLow && Array.isArray(data?.low) && data.low.length) ? "low" : "source";

            if (!baseUrl || !hash || !Array.isArray(list) || list.length === 0) {
                throw new Error("未获取到 NamiComi 章节图片数据");
            }

            const prefix = `${baseUrl}/chapter/${eid}/${hash}/${qualityDir}`;
            const images = list
                .map(it => it?.filename ? `${prefix}/${it.filename}` : "")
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
                "Accept": "image/png,image/webp,image/jpeg,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: String(url || "").trim(),
            headers: {
                "User-Agent": this.UA,
                "Origin": this.WEB_HOST,
                "Referer": this.WEB_HOST + "/",
                "Accept": "image/png,image/webp,image/jpeg,image/*,*/*;q=0.8",
            },
        }),

        link: {
            domains: ["namicomi.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/title\/([^/?#]+)/i);
                return m ? m[1] : null;
            },
        },
    };

    settings = {
        language: {
            title: "内容与章节语言偏好",
            type: "select",
            options: [
                { value: "zh_priority", text: "中文优先（无中文自动回退英文/全语种）" },
                { value: "zh-hans", text: "简体中文 (zh-Hans)" },
                { value: "zh-hant", text: "繁體中文 (zh-Hant)" },
                { value: "en", text: "English" },
                { value: "ja", text: "日本語" },
                { value: "all", text: "显示全部语种" },
            ],
            default: "zh_priority",
        },
        coverQuality: {
            title: "列表封面画质",
            type: "select",
            options: [
                { value: "512", text: "高清缩略图 (512px)" },
                { value: "orig", text: "无损原图封面" },
                { value: "256", text: "省流缩略图 (256px)" },
            ],
            default: "512",
        },
        dataSaver: {
            title: "省流模式（使用压缩图代替无损 PNG 原图）",
            type: "switch",
            default: false,
        },
    };
}
