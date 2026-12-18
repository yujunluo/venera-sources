/**
 * MangaBall (mangaball.net) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（中文热门 / 最近更新 / 高分精选）、题材分类筛选、关键词搜索、详情与超清 WebP 原图阅读。
 * 默认优先筛选中文汉化章节，若作品暂无中文章节则自动回退展示全部语种章节。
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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：请稍后刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 防护拦截（该站支持国内直连，部分海外代理 IP 会被 403 拦截）：建议对该域名配置直连分流或切换节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：该站国内直连免盾，部分代理节点 IP 会被拦截，建议切换为直连或更换节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前 IP 被源站临时限流，请稍后再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理分流设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class MangaBall extends ComicSource {
    name = "MangaBall";

    key = "mangaball";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "多语", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/mangaball.js";

    HOST = "https://mangaball.net";

    COVER_BASE = "https://bulbasaur.poke-black-and-white.net/covers/";

    ZH_LANGS = ["zh", "zh-cn", "zh-hk", "zh-mo", "zh-sg", "zh-tw", "cn"];

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    apiHeaders(extra) {
        return Object.assign({
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": this.HOST,
            "Referer": this.HOST + "/",
        }, extra || {});
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return this.COVER_BASE + s.replace(/\\/g, "/");
    }

    FALLBACK_COVER = "https://mangaball.net/storage/flags/cn.webp";

    resolveCover(img) {
        if (!img || typeof img !== "object") return this.FALLBACK_COVER;
        // bulbasaur.poke-black-and-white.net 镜像目前已 403 停用，优先使用国内直连可达的 file/MangaUpdates 图床，其次 MangaDex 封面
        const candidates = [img.file, img.cdn_mangaupdate, img.cdn_mangaupdates, img.cdn_mangadex];
        for (const c of candidates) {
            let fixed = this.fixUrl(c);
            if (!fixed) continue;
            // 对 MangaDex 原尺寸超大 PNG/JPG 封面（常达 5~8MB）取官方 .512.jpg 高清缩略图，大幅提升发现页首屏直连速度
            if (/^https:\/\/uploads\.mangadex\.org\/covers\/[^/]+\/[^/]+\.(?:png|jpg|jpeg)$/i.test(fixed) &&
                !/\.(?:256|512)\.jpg$/i.test(fixed)) {
                fixed = fixed + ".512.jpg";
            }
            return fixed;
        }
        const coverPath = String(img?.cover?.path || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
        if (coverPath) {
            return /^https?:\/\//i.test(coverPath) ? coverPath : (this.COVER_BASE + coverPath);
        }
        return this.FALLBACK_COVER;
    }

    pickTitle(item) {
        const mainName = String(item?.name || "").trim();
        const preferZh = this.loadSetting("preferZhTitle") !== false;
        if (preferZh && Array.isArray(item?.alternateName)) {
            const cjk = item.alternateName.find(n => typeof n === "string" && /[\u4e00-\u9fff]/.test(n));
            if (cjk && !/[\u3040-\u30ff]/.test(cjk)) {
                return String(cjk).trim();
            }
        }
        return mainName || "未命名漫画";
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 MangaBall 漫画 ID");
        const m = s.match(/title-detail\/([^/?#]+)/i);
        if (m) return m[1];
        const noQuery = s.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
        return noQuery.includes("/") ? noQuery.split("/").pop() : noQuery;
    }

    cleanEpId(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 MangaBall 章节 ID");
        const m = s.match(/chapter-detail\/([^/?#]+)/i);
        if (m) return m[1];
        const noQuery = s.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
        return noQuery.includes("/") ? noQuery.split("/").pop() : noQuery;
    }

    async getJson(path) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.apiHeaders());
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("MangaBall 接口返回非 JSON 数据，请检查网络或直连分流");
        }
    }

    async postRawJson(path, payloadObj) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        // MangaBall 后端严格校验裸 Content-Type: application/json，使用 UTF-8 字节数组避免被自动追加 charset
        const rawBytes = Convert.encodeUtf8(JSON.stringify(payloadObj));
        const res = await Network.post(
            full,
            this.apiHeaders({ "Content-Type": "application/json" }),
            rawBytes
        );
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("MangaBall 章节接口返回非 JSON 数据");
        }
    }

    parseComicItem(item) {
        if (!item) return null;
        const id = String(item.id || item._id || item.slug || "").trim();
        const title = this.pickTitle(item);
        const cover = this.resolveCover(item.image);
        if (!id || !title || !cover) return null;

        const authors = Array.isArray(item.author)
            ? [...new Set(item.author.map(a => String(a?.name || "").trim()).filter(Boolean))]
            : [];
        const tags = Array.isArray(item.tags)
            ? item.tags.slice(0, 6).map(t => String(t?.name || "").trim()).filter(Boolean)
            : [];
        const sub = authors.join(", ") || String(item.status || "").trim();
        return new Comic({
            id,
            title,
            subTitle: sub,
            cover,
            tags,
            description: String(item.name || ""),
        });
    }

    async searchAdvanced({ page = 1, keyword = "", sortBy = null, sortOrder = "desc", tagId = "", type = "", forceAllLang = false }) {
        const p = page || 1;
        const adultMode = this.loadSetting("hideNsfw") === true ? "no_18" : "all";
        const browseLang = this.loadSetting("browseLang") || "zh";

        const params = [
            `page=${encodeURIComponent(p)}`,
            "limit=24",
            "tag_mode=AND",
            `adult_mode=${encodeURIComponent(adultMode)}`,
        ];
        const effectiveSort = (sortBy && sortBy !== "relevance")
            ? sortBy
            : (!keyword ? "lastupdate" : null);
        if (effectiveSort) {
            params.push(`sort_by=${encodeURIComponent(effectiveSort)}`);
            params.push(`sort_order=${encodeURIComponent(sortOrder || "desc")}`);
        }
        if (keyword) {
            params.push(`keyword=${encodeURIComponent(keyword)}`);
        }
        if (!forceAllLang && browseLang === "zh") {
            params.push(`chapterLanguage=${encodeURIComponent(this.ZH_LANGS.join(","))}`);
        }
        if (type && type !== "all") {
            params.push(`type=${encodeURIComponent(type)}`);
        }
        if (tagId) {
            params.push(`included_tags=${encodeURIComponent(tagId)}`);
        }

        const json = await this.getJson(`/api/v1/title/search-advanced?${params.join("&")}`);
        const list = Array.isArray(json?.data) ? json.data : [];
        const comics = [];
        const seen = new Set();
        for (const item of list) {
            const c = this.parseComicItem(item);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const totalPages = Number(json?.pagination?.total_pages || 1);
        return {
            comics,
            maxPage: Number.isInteger(totalPages) && totalPages > 0 ? totalPages : (comics.length >= 24 ? p + 1 : p),
        };
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => this.searchAdvanced({ page, sortBy: "views", sortOrder: "desc" }),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.searchAdvanced({ page, sortBy: "lastupdate", sortOrder: "desc" }),
        },
        {
            title: "高分精选",
            type: "multiPageComicList",
            load: async (page) => this.searchAdvanced({ page, sortBy: "rating", sortOrder: "desc" }),
        },
    ];

    category = {
        title: "MangaBall",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "动作", "冒险", "搞笑", "剧情", "奇幻",
                    "恋爱", "异世界", "科幻", "悬疑", "恐怖", "日常",
                    "运动", "武侠", "格斗", "校园", "超自然", "转生", "全彩",
                ],
                categoryParams: [
                    "",
                    "685146c5f3ed681c80f257e3",
                    "685146c5f3ed681c80f257e6",
                    "685146c5f3ed681c80f257e5",
                    "685148cf15e8b86aae68e4dd",
                    "685146c5f3ed681c80f257ea",
                    "685148cf15e8b86aae68e4db",
                    "685146c5f3ed681c80f257e9",
                    "685148cf15e8b86aae68e4da",
                    "685148d215e8b86aae68e4f4",
                    "685148da15e8b86aae68e520",
                    "685148d015e8b86aae68e4e3",
                    "685148f515e8b86aae68e588",
                    "6851490715e8b86aae68e5c3",
                    "6851490615e8b86aae68e5c2",
                    "685148d015e8b86aae68e4e7",
                    "685148db15e8b86aae68e528",
                    "685146c5f3ed681c80f257e1",
                    "685148d615e8b86aae68e502",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const sortBy = (options && options[0]) || "views";
            const type = (options && options[1]) || "all";
            const tagId = param ? String(param).trim() : "";
            const res = await this.searchAdvanced({ page: page || 1, sortBy, type, tagId });
            if (res.comics.length === 0 && (page || 1) === 1 && (this.loadSetting("browseLang") || "zh") === "zh") {
                return this.searchAdvanced({ page: 1, sortBy, type, tagId, forceAllLang: true });
            }
            return res;
        },
        optionList: [
            {
                options: [
                    "views-最多阅读",
                    "lastupdate-最近更新",
                    "rating-最高评分",
                    "created_at-最新收录",
                ],
            },
            {
                options: [
                    "all-全部类型",
                    "manga-日漫",
                    "manhwa-韩漫",
                    "manhua-国漫",
                    "comics-欧美漫画",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const sortBy = (options && options[0]) || "relevance";
            const p = page || 1;
            const res = await this.searchAdvanced({ page: p, keyword: kw, sortBy });
            if (res.comics.length === 0 && p === 1 && (this.loadSetting("browseLang") || "zh") === "zh") {
                return this.searchAdvanced({ page: 1, keyword: kw, sortBy, forceAllLang: true });
            }
            return res;
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "relevance-相关度",
                    "views-最多阅读",
                    "lastupdate-最近更新",
                    "rating-最高评分",
                ],
            },
        ],
    };

    formatChapterTitle(ch, showLangTag) {
        const vol = Number(ch?.volume || 0);
        const numRaw = ch?.number != null ? ch.number : ch?.chapter_number;
        const numStr = numRaw != null ? String(numRaw).replace(/\.0$/, "") : "";
        const rawName = String(ch?.name || "").trim();
        let out = "";
        if (vol > 0) {
            out += `Vol.${String(vol).replace(/\.0$/, "")} `;
        }
        if (numStr && rawName.includes(numStr)) {
            out += rawName;
        } else if (numStr) {
            out += `Ch.${numStr}`;
            if (rawName) out += ` ${rawName}`;
        } else {
            out += rawName || "未命名章节";
        }
        const groupName = String(ch?.group?.name || "").trim();
        const lang = String(ch?.lang || "").trim();
        const badges = [];
        if (showLangTag && lang) badges.push(lang);
        if (groupName) badges.push(groupName);
        if (badges.length) {
            out += ` [${badges.join("·")}]`;
        }
        return out.trim();
    }

    comic = {
        loadInfo: async (id) => {
            const idOrSlug = this.cleanId(id);
            const detailJson = await this.getJson(`/api/v1/title/detail/${encodeURIComponent(idOrSlug)}`);
            const data = detailJson?.data;
            if (!data) {
                throw new Error("未获取到漫画详情数据");
            }
            const realId = String(data.id || data._id || idOrSlug).trim();
            const title = this.pickTitle(data);
            const cover = this.resolveCover(data.image);
            const authors = Array.isArray(data.author)
                ? [...new Set(data.author.map(a => String(a?.name || "").trim()).filter(Boolean))]
                : [];
            const genreTags = Array.isArray(data.tags)
                ? [...new Set(data.tags.map(t => String(t?.name || "").trim()).filter(Boolean))]
                : [];

            const descParts = [];
            if (Array.isArray(data.description)) {
                for (const d of data.description) {
                    const s = String(d || "").trim();
                    if (s) descParts.push(s);
                }
            } else if (typeof data.description === "string" && data.description.trim()) {
                descParts.push(data.description.trim());
            }
            if (Array.isArray(data.alternateName) && data.alternateName.length > 0) {
                const alts = data.alternateName
                    .map(s => String(s || "").trim())
                    .filter(s => s && s !== title)
                    .slice(0, 8);
                if (alts.length) {
                    descParts.push("别名：" + alts.join(" / "));
                }
            }

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (genreTags.length) tags["标签"] = genreTags;
            if (data.status) tags["状态"] = [String(data.status)];
            if (data.originalLanguage) tags["原语种"] = [String(data.originalLanguage)];

            const chJson = await this.postRawJson("/api/v1/chapter/chapter-listing-by-title-id", {
                title_id: realId,
            });
            const allChs = Array.isArray(chJson?.data) ? chJson.data : [];
            const pref = this.loadSetting("chapterLang") || "zh_priority";
            const zhSet = new Set(this.ZH_LANGS);

            let filtered = allChs;
            let showLangTag = false;
            if (pref === "zh_priority") {
                const zhOnly = allChs.filter(c => zhSet.has(String(c?.lang || "").toLowerCase()));
                if (zhOnly.length > 0) {
                    filtered = zhOnly;
                } else {
                    filtered = allChs;
                    showLangTag = true;
                }
            } else if (pref === "zh_only") {
                const zhOnly = allChs.filter(c => zhSet.has(String(c?.lang || "").toLowerCase()));
                filtered = zhOnly.length > 0 ? zhOnly : allChs;
                showLangTag = zhOnly.length === 0;
            } else if (pref === "en_priority") {
                const enOnly = allChs.filter(c => String(c?.lang || "").toLowerCase() === "en");
                filtered = enOnly.length > 0 ? enOnly : allChs;
                showLangTag = enOnly.length === 0;
            } else {
                filtered = allChs;
                showLangTag = true;
            }

            if (filtered.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            // 按卷号与话数正序排列（最早 → 最新）
            const sorted = filtered.slice().sort((a, b) => {
                const va = Number(a?.volume || 0);
                const vb = Number(b?.volume || 0);
                if (va !== vb) return va - vb;
                const na = Number(a?.number ?? a?.chapter_number ?? 0);
                const nb = Number(b?.number ?? b?.chapter_number ?? 0);
                if (na !== nb) return na - nb;
                return String(a?.created_at || "").localeCompare(String(b?.created_at || ""));
            });

            const chapters = new Map();
            for (const ch of sorted) {
                const cid = String(ch?.id || ch?._id || "").trim();
                if (!cid || chapters.has(cid)) continue;
                chapters.set(cid, this.formatChapterTitle(ch, showLangTag));
            }
            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const updateRaw = String(data.latest_chapter_at || data.updated_at || "").trim();
            const updateMatch = updateRaw.match(/^\d{4}-\d{2}-\d{2}/);
            const avgRating = Number(data?.ratings?.rating_average || 0);
            const stars = Number.isFinite(avgRating) && avgRating > 0
                ? Math.min(5, Math.round((avgRating / 2) * 10) / 10)
                : undefined;

            return new ComicDetails({
                title,
                subTitle: authors.join(", "),
                cover,
                description: descParts.join("\n\n"),
                tags,
                chapters,
                stars,
                updateTime: updateMatch ? updateMatch[0] : "",
                url: `${this.HOST}/title-detail/${realId}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const eid = this.cleanEpId(epId);
            const json = await this.getJson(`/api/v1/chapter-detail?chapter_id=${encodeURIComponent(eid)}`);
            const rawPages = json?.data?.chapter?.pages;
            const images = Array.isArray(rawPages)
                ? rawPages.map(u => this.fixUrl(u)).filter(u => /^https?:\/\//i.test(u))
                : [];
            if (images.length === 0) {
                throw new Error("未获取到章节正文图片");
            }
            return { images };
        },

        onImageLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Origin": this.HOST,
                "Referer": this.HOST + "/",
                "Accept": "image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => {
            const target = this.fixUrl(url) || this.FALLBACK_COVER;
            const hdrs = {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8",
            };
            return {
                url: target,
                headers: hdrs,
                onLoadFailed: target !== this.FALLBACK_COVER
                    ? () => ({ url: this.FALLBACK_COVER, headers: hdrs })
                    : undefined,
            };
        },

        link: {
            domains: ["mangaball.net", "mangaball.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/title-detail\/([^/?#]+)/i);
                return m ? m[1] : null;
            },
        },
    };

    settings = {
        chapterLang: {
            title: "章节语言偏好",
            type: "select",
            options: [
                { value: "zh_priority", text: "优先中文汉化（无中文回退全部）" },
                { value: "zh_only", text: "仅显示中文（无中文时兜底）" },
                { value: "en_priority", text: "优先英文（无英文回退全部）" },
                { value: "all", text: "显示全部语种章节" },
            ],
            default: "zh_priority",
        },
        browseLang: {
            title: "发现与列表语言范围",
            type: "select",
            options: [
                { value: "zh", text: "优先含中文汉化的作品" },
                { value: "all", text: "全部语种作品" },
            ],
            default: "zh",
        },
        preferZhTitle: {
            title: "优先展示中文译名",
            type: "switch",
            default: true,
        },
        hideNsfw: {
            title: "隐藏 18+ 成人内容",
            type: "switch",
            default: false,
        },
    };
}
