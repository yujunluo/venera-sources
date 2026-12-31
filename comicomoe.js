/**
 * Comico.moe (https://comico.moe) Venera 漫画源
 * 版本: 1.0.0
 * 聚合多图源高清漫画站，直连+代理双通，支持中文优先章节检索及 CuuTruyen 分条混淆图自动无损还原。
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
        return "阅读会话临时凭证已过期（HTTP 401，无需注册登录）：请重新打开章节刷新会话" + suffix;
    }
    if (status === 410) {
        return "章节阅读临时会话已过期（HTTP 410）：请退出重进章节以重新获取阅读令牌" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换网络节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：请检查网络或代理设置后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发源站限流（HTTP 429），请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 Comico.moe 服务器，请检查网络设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Comicomoe extends ComicSource {
    name = "Comico.moe";

    key = "comicomoe";

    version = "1.0.3";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/comicomoe.js";

    HOST = "https://comico.moe";

    PAGE_SIZE = 24;

    CHAPTER_PAGE_SIZE = 100;

    MAX_RESULTS = 10000;

    CUU_KEY = "3141592653589793";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    settings = {
        prefLang: {
            title: "优先章节语言",
            type: "select",
            options: [
                { value: "zh_first", text: "中文优先（无中文时显示原版/英译）" },
                { value: "zh_only", text: "仅显示简繁中文" },
                { value: "all", text: "显示全部语言" }
            ],
            default: "zh_first"
        },
        contentRating: {
            title: "内容分级过滤",
            type: "select",
            options: [
                { value: "safe_suggestive", text: "全年龄 + 轻度暗示 (默认)" },
                { value: "safe", text: "仅全年龄 (Safe)" },
                { value: "all", text: "全部内容 (含成人分级)" }
            ],
            default: "safe_suggestive"
        }
    };

    getRatings() {
        const mode = this.loadSetting("contentRating") || "safe_suggestive";
        if (mode === "safe") return ["safe"];
        if (mode === "all") return ["safe", "suggestive", "erotica", "pornographic"];
        return ["safe", "suggestive"];
    }

    ratingQuery() {
        return this.getRatings().map(r => "contentRating=" + encodeURIComponent(r)).join("&");
    }

    apiHeaders(referer, extra) {
        return Object.assign({
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8,en;q=0.7",
            "Referer": referer || (this.HOST + "/")
        }, extra || {});
    }

    async getJson(pathOrUrl, referer, extraHeaders) {
        const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        const res = await Network.get(target, this.apiHeaders(referer, extraHeaders));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("Comico.moe 接口返回了无效的 JSON 响应");
        }
    }

    async postJson(pathOrUrl, payload, referer) {
        const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        const res = await Network.post(
            target,
            this.apiHeaders(referer, {
                "Content-Type": "application/json",
                "Origin": this.HOST
            }),
            JSON.stringify(payload)
        );
        if (res.status < 200 || res.status >= 300) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("Comico.moe 会话接口返回了无效的 JSON 响应");
        }
    }

    resolveCover(coverPath) {
        const raw = String(coverPath || "").trim();
        if (!raw) return this.HOST + "/favicon.ico";
        let full = raw;
        if (raw.indexOf("//") === 0) {
            full = "https:" + raw;
        } else if (raw.indexOf("/") === 0) {
            full = this.HOST + raw;
        } else if (!/^https?:\/\//i.test(raw)) {
            full = this.HOST + "/" + raw;
        }
        // 主站自有缩放代理默认 256px，提升为 512px
        if (/^https?:\/\/comico\.moe\//i.test(full) && full.indexOf("size=") === -1) {
            full += (full.indexOf("?") === -1 ? "?" : "&") + "size=512";
        }
        return full;
    }

    dtoToComic(m) {
        if (!m || !m.id || !m.title || !m.coverUrl) return null;
        const tagList = [];
        if (m.format) tagList.push(String(m.format));
        if (Array.isArray(m.tags)) {
            for (const t of m.tags.slice(0, 4)) {
                if (t && t.name) tagList.push(String(t.name));
            }
        }
        const authors = Array.isArray(m.authors)
            ? m.authors.filter(a => a && a.name).map(a => String(a.name))
            : [];
        return new Comic({
            id: String(m.id),
            title: String(m.title),
            subtitle: authors.join(", "),
            cover: this.resolveCover(m.coverUrl),
            tags: tagList,
            description: m.description ? String(m.description).slice(0, 120) : ""
        });
    }

    decodeCuuTruyenDrm(drmStr) {
        const clean = String(drmStr || "").replace(/\s+/g, "");
        if (!clean) return "";
        const rawBuf = Convert.decodeBase64(clean);
        const bytes = new Uint8Array(rawBuf);
        const out = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) {
            out[i] = bytes[i] ^ this.CUU_KEY.charCodeAt(i % this.CUU_KEY.length);
        }
        const decoded = Convert.decodeUtf8(out.buffer);
        if (typeof decoded !== "string" || decoded.indexOf("#v4|") !== 0) {
            return "";
        }
        return decoded;
    }

    buildCuuModifyScript(mapping) {
        const parts = String(mapping).split("|").slice(1);
        const strips = [];
        for (const p of parts) {
            const seg = p.split("-");
            if (seg.length === 2) {
                const dy = parseInt(seg[0], 10);
                const h = parseInt(seg[1], 10);
                if (!isNaN(dy) && !isNaN(h) && h > 0) {
                    strips.push([dy, h]);
                }
            }
        }
        if (!strips.length) return null;
        return `function modifyImage(image) {
            const strips = ${JSON.stringify(strips)};
            const w = image.width;
            const totalH = image.height;
            const out = Image.empty(w, totalH);
            let srcY = 0;
            for (let i = 0; i < strips.length; i++) {
                const dy = strips[i][0];
                let h = strips[i][1];
                if (srcY + h > totalH) h = totalH - srcY;
                if (dy + h > totalH) h = totalH - dy;
                if (h > 0) {
                    out.fillImageRangeAt(0, dy, image, 0, srcY, w, h);
                }
                srcY += strips[i][1];
            }
            return out;
        }`;
    }

    explore = [
        {
            title: "中文最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const offset = (p - 1) * this.PAGE_SIZE;
                const rq = this.ratingQuery();
                const list = await this.getJson(
                    `/api/stats/titles?sort=latest&language=zh&languages=zh&${rq}&limit=${this.PAGE_SIZE}&offset=${offset}`
                );
                let comics = Array.isArray(list) ? list.map(m => this.dtoToComic(m)).filter(Boolean) : [];
                if (p === 1 && comics.length < 4) {
                    // 合并繁体中文最新更新以充实列表
                    try {
                        const hkList = await this.getJson(
                            `/api/stats/titles?sort=latest&language=zh-hk&languages=zh-hk&${rq}&limit=${this.PAGE_SIZE}&offset=0`
                        );
                        const seen = new Set(comics.map(c => c.id));
                        for (const item of (Array.isArray(hkList) ? hkList : [])) {
                            const c = this.dtoToComic(item);
                            if (c && !seen.has(c.id)) {
                                seen.add(c.id);
                                comics.push(c);
                            }
                        }
                    } catch (_) {}
                }
                if (p === 1 && comics.length === 0) {
                    const fallback = await this.getJson(
                        `/api/manga?source=all&sort=popular&${rq}&limit=${this.PAGE_SIZE}&offset=0`
                    );
                    comics = (fallback.items || []).map(m => this.dtoToComic(m)).filter(Boolean);
                }
                return {
                    comics: comics,
                    maxPage: comics.length >= this.PAGE_SIZE ? (p + 1) : p
                };
            }
        },
        {
            title: "全站熱門排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const offset = (p - 1) * this.PAGE_SIZE;
                const res = await this.getJson(
                    `/api/manga?source=all&sort=popular&${this.ratingQuery()}&limit=${this.PAGE_SIZE}&offset=${offset}`
                );
                const comics = (res.items || []).map(m => this.dtoToComic(m)).filter(Boolean);
                const total = Number(res.total || 0);
                const hasNext = (offset + this.PAGE_SIZE < total) && (offset + 2 * this.PAGE_SIZE <= this.MAX_RESULTS);
                return {
                    comics: comics,
                    maxPage: hasNext ? Math.min(Math.ceil(total / this.PAGE_SIZE), Math.floor(this.MAX_RESULTS / this.PAGE_SIZE)) : p
                };
            }
        }
    ];

    category = {
        title: "Comico.moe",
        parts: [
            {
                name: "漫畫形式",
                type: "fixed",
                itemType: "category",
                categories: ["全部漫畫", "日漫 (Manga)", "韓漫 (Manhwa)", "國漫 (Manhua)", "條漫 (Webtoon)"],
                categoryParams: ["", "format:manga", "format:manhwa", "format:manhua", "format:webtoon"]
            },
            {
                name: "受眾與題材",
                type: "fixed",
                itemType: "category",
                categories: [
                    "少年 (Shounen)", "少女 (Shoujo)", "青年 (Seinen)", "女性 (Josei)",
                    "戀愛 (Romance)", "奇幻 (Fantasy)", "動作 (Action)", "喜劇 (Comedy)",
                    "劇情 (Drama)", "冒險 (Adventure)", "科幻 (Sci-Fi)", "懸疑 (Mystery)",
                    "日常 (Slice of Life)", "驚悚 (Thriller)", "百合 (Girls' Love)", "耽美 (Boys' Love)"
                ],
                categoryParams: [
                    "demographic:shounen", "demographic:shoujo", "demographic:seinen", "demographic:josei",
                    "tag:423e2eae-a7a2-4a8b-ac03-a8351462d71d", "tag:cdc58593-87dd-415e-bbc0-2ec27bf404cc",
                    "tag:391b0423-d847-456f-aff0-8b0cfc03066b", "tag:4d32cc48-9f00-4cca-9b5a-a839f0764984",
                    "tag:b9af3a63-f058-46de-a9a0-e0c13906197a", "tag:87cc87cd-a395-47af-b27a-93258283bbc6",
                    "tag:256c8bd9-4904-4360-bf4f-508a76d67183", "tag:ee968100-4191-4968-93d3-f82d72be7e46",
                    "tag:e5301a23-ebd9-49dd-a0cb-2add944c7fe9", "tag:07251805-a27e-4d59-b488-f0bfbec15168",
                    "tag:a3c67850-4684-404e-9b7f-c69850ee5da6", "tag:5920b825-4181-4a17-beeb-9918b0ff7a30"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const offset = (p - 1) * this.PAGE_SIZE;
            const optVal = (v, fallback) => String(v == null ? "" : v).split("-")[0] || fallback;
            const sort = optVal(options && options[0], "popular");
            const status = optVal(options && options[1], "");
            const queryParts = [
                "source=all",
                "sort=" + encodeURIComponent(sort),
                this.ratingQuery(),
                "limit=" + this.PAGE_SIZE,
                "offset=" + offset
            ];
            if (status && status !== "all") {
                queryParts.push("status=" + encodeURIComponent(status));
            }
            const prm = String(param || "");
            if (prm.indexOf("format:") === 0) {
                queryParts.push("format=" + encodeURIComponent(prm.slice(7)));
            } else if (prm.indexOf("demographic:") === 0) {
                queryParts.push("demographic=" + encodeURIComponent(prm.slice(12)));
            } else if (prm.indexOf("tag:") === 0) {
                queryParts.push("tags=" + encodeURIComponent(prm.slice(4)));
            }
            const res = await this.getJson("/api/manga?" + queryParts.join("&"));
            const comics = (res.items || []).map(m => this.dtoToComic(m)).filter(Boolean);
            const total = Number(res.total || 0);
            const hasNext = (offset + this.PAGE_SIZE < total) && (offset + 2 * this.PAGE_SIZE <= this.MAX_RESULTS);
            return {
                comics: comics,
                maxPage: hasNext ? (p + 1) : p
            };
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "popular-熱門人氣",
                    "latest-最新更新",
                    "title-標題排序"
                ]
            },
            {
                label: "連載狀態",
                options: [
                    "all-全部",
                    "ongoing-連載中",
                    "completed-已完結",
                    "hiatus-休刊中"
                ]
            }
        ]
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) throw new Error("请输入搜索关键词");
            const p = page || 1;
            const offset = (p - 1) * this.PAGE_SIZE;
            const sort = String((options && options[0]) || "popular").split("-")[0] || "popular";
            const url = `/api/manga?source=all&q=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}&${this.ratingQuery()}&limit=${this.PAGE_SIZE}&offset=${offset}`;
            const res = await this.getJson(url);
            const comics = (res.items || []).map(m => this.dtoToComic(m)).filter(Boolean);
            const total = Number(res.total || 0);
            const hasNext = (offset + this.PAGE_SIZE < total) && (offset + 2 * this.PAGE_SIZE <= this.MAX_RESULTS);
            return {
                comics: comics,
                maxPage: hasNext ? (p + 1) : p
            };
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "popular-熱門人氣",
                    "relevance-相關度",
                    "latest-最新更新"
                ]
            }
        ]
    };

    async fetchProviderChapters(mangaId, sourceId, language) {
        const langParam = language ? ("&language=" + encodeURIComponent(language)) : "";
        const base = `/api/manga/${encodeURIComponent(mangaId)}/chapters?source=${encodeURIComponent(sourceId)}${langParam}&limit=${this.CHAPTER_PAGE_SIZE}`;
        const referer = `${this.HOST}/manga/${mangaId}`;
        const first = await this.getJson(`${base}&offset=0`, referer);
        const allItems = Array.isArray(first.items) ? [...first.items] : [];
        const total = Math.min(Number(first.total || 0), 300);
        for (let offset = this.CHAPTER_PAGE_SIZE; offset < total; offset += this.CHAPTER_PAGE_SIZE) {
            const next = await this.getJson(`${base}&offset=${offset}`, referer);
            if (Array.isArray(next.items)) {
                allItems.push(...next.items);
            }
        }
        return allItems;
    }

    formatChapterTitle(ch) {
        const parts = [];
        if (ch.volume != null && String(ch.volume).trim() !== "") {
            parts.push("Vol." + String(ch.volume).trim());
        }
        if (ch.number != null && String(ch.number).trim() !== "") {
            parts.push("Ch." + String(ch.number).trim());
        }
        const t = ch.title ? String(ch.title).trim() : "";
        if (t) {
            parts.push(parts.length ? ("- " + t) : t);
        }
        if (!parts.length) return "單話";
        return parts.join(" ");
    }

    buildOrderedChapterMap(items) {
        const enriched = [];
        const seen = new Set();
        for (let idx = 0; idx < items.length; idx++) {
            const ch = items[idx];
            if (!ch || !ch.id || seen.has(ch.id)) continue;
            seen.add(ch.id);
            const num = ch.number != null ? parseFloat(String(ch.number)) : NaN;
            enriched.push({
                id: String(ch.id),
                title: this.formatChapterTitle(ch),
                num: isNaN(num) ? null : num,
                origIdx: idx
            });
        }
        // 按话数升序排列（从第 1 话到最新话）
        enriched.sort((a, b) => {
            if (a.num !== null && b.num !== null && a.num !== b.num) {
                return a.num - b.num;
            }
            return b.origIdx - a.origIdx;
        });
        const map = {};
        for (const item of enriched) {
            map[item.id] = item.title;
        }
        return map;
    }

    async resolveDirectBrowserSources(browserSources) {
        if (!Array.isArray(browserSources) || !browserSources.length) return [];
        for (const src of browserSources) {
            if (!src || !src.readerSourceId || !src.externalChapterId) continue;
            const sid = String(src.readerSourceId);
            const ext = String(src.externalChapterId);
            try {
                if (sid === "atsu") {
                    const [mId, cId] = ext.split(":");
                    if (!mId || !cId) continue;
                    const j = await this.getJson(`https://atsu.moe/api/read/chapter?mangaId=${encodeURIComponent(mId)}&chapterId=${encodeURIComponent(cId)}`, "https://atsu.moe/");
                    const pages = Array.isArray(j?.readChapter?.pages) ? j.readChapter.pages : [];
                    const urls = pages
                        .slice()
                        .sort((a, b) => (Number(a?.number) || 0) - (Number(b?.number) || 0))
                        .map(p => {
                            const im = String(p?.image || "").trim();
                            if (!im) return "";
                            if (/^https?:\/\//i.test(im)) return im;
                            const clean = im.replace(/^\/+/, "");
                            return `https://cdn.atsu.moe/${clean.startsWith("static/") ? clean : ("static/" + clean)}`;
                        })
                        .filter(Boolean);
                    if (urls.length) return urls;
                } else if (sid === "nato") {
                    const [mSlug, chSlug] = ext.split(":");
                    if (!mSlug || !chSlug) continue;
                    const res = await Network.get(`https://www.manganato.art/manga/${mSlug}/${chSlug}`, this.apiHeaders("https://www.manganato.art/"));
                    if (res.status !== 200) continue;
                    const imgM = String(res.body || "").match(/var\s+chapterImages\s*=\s*(\[[\s\S]*?\])\s*;/);
                    if (!imgM) continue;
                    const arr = JSON.parse(imgM[1]);
                    const cdnM = String(res.body || "").match(/var\s+cdns\s*=\s*(\[[\s\S]*?\])\s*;/);
                    let cdn = "";
                    try { cdn = cdnM ? (JSON.parse(cdnM[1])[0] || "") : ""; } catch (_) {}
                    const urls = (Array.isArray(arr) ? arr : []).filter(Boolean).map(u =>
                        cdn ? `${String(cdn).replace(/\/+$/, "")}/${String(u).replace(/^\/+/, "")}` : String(u)
                    );
                    if (urls.length) return urls;
                } else if (sid === "mangaball") {
                    const cleanId = ext.replace(/-[a-z]+$/, "");
                    const res = await Network.get(`https://mangaball.net/chapter-detail/${cleanId}/`, this.apiHeaders("https://mangaball.net/"));
                    if (res.status !== 200) continue;
                    const m = String(res.body || "").match(/const\s+chapterImages\s*=\s*JSON\.parse\(`([^`]+)`\)/);
                    if (!m) continue;
                    const urls = JSON.parse(m[1]).filter(Boolean);
                    if (urls.length) return urls;
                } else if (sid === "comicklive") {
                    const res = await Network.get(`https://comick.live${ext}`, this.apiHeaders("https://comick.live/"));
                    if (res.status !== 200) continue;
                    const m = String(res.body || "").match(/<script[^>]*id="sv-data"[^>]*>([\s\S]*?)<\/script>/);
                    if (!m) continue;
                    const parsed = JSON.parse(m[1]);
                    const urls = (parsed?.chapter?.images || []).map(x => x?.url).filter(Boolean);
                    if (urls.length) return urls;
                } else if (sid === "xcomic") {
                    const j = await this.postJson("https://xcomic.me/query/", {
                        query: "query($id: ID!) { get_chapterNode(id: $id) { id data { imageUrls } } }",
                        variables: { id: ext }
                    }, "https://xcomic.me/");
                    const urls = (j?.data?.get_chapterNode?.data?.imageUrls || [])
                        .map(u => /^https?:\/\//i.test(u) ? u : `https://xcomic.me/${String(u).replace(/^\/+/, "")}`)
                        .filter(Boolean);
                    if (urls.length) return urls;
                }
            } catch (_) {}
        }
        return [];
    }

    comic = {
        loadInfo: async (id) => {
            const mangaId = String(id || "").trim().replace(/^.*\/manga\//, "").split(/[/?#]/)[0];
            if (!mangaId) throw new Error("无效的漫画 ID");
            const referer = `${this.HOST}/manga/${mangaId}`;

            const detailsPromise = this.getJson(`/api/manga/${encodeURIComponent(mangaId)}`, referer);
            const metaPromise = this.getJson(`/api/manga/${encodeURIComponent(mangaId)}/metadata`, referer).catch(() => null);
            const providersPromise = this.getJson(`/api/manga/${encodeURIComponent(mangaId)}/sources`, referer);
            const recPromise = this.getJson(`/api/manga/${encodeURIComponent(mangaId)}/recommendations`, referer).catch(() => []);

            const [details, metadata, providers, recRaw] = await Promise.all([
                detailsPromise,
                metaPromise,
                providersPromise,
                recPromise
            ]);

            const readableProviders = (Array.isArray(providers) ? providers : [])
                .filter(p => Number(p?.readableChapterCount || 0) > 0);
            if (!readableProviders.length) {
                throw new Error("该漫画在源站暂无可阅读章节");
            }

            // 仅 MangaDex / Comick / Bato 等多语源含中文译本，优先排序并限制探测源数避免触发源站限流超时
            const multiLangIds = { mangadex: 1, comick: 1, bato: 1 };
            readableProviders.sort((a, b) => (multiLangIds[b.sourceId] || 0) - (multiLangIds[a.sourceId] || 0));

            const prefLang = this.loadSetting("prefLang") || "zh_first";
            const groupedChapters = {};
            let totalChapters = 0;

            const tryRounds = prefLang === "all"
                ? [{ langs: [""], list: readableProviders.slice(0, 2) }]
                : (prefLang === "zh_only"
                    ? [{ langs: ["zh", "zh-hk"], list: readableProviders.filter(p => multiLangIds[p.sourceId]).concat(readableProviders.slice(0, 1)).slice(0, 2) }]
                    : [
                        { langs: ["zh", "zh-hk"], list: readableProviders.filter(p => multiLangIds[p.sourceId]).slice(0, 2) },
                        { langs: [""], list: readableProviders.slice(0, 1) }
                    ]);

            for (const round of tryRounds) {
                for (const prov of round.list) {
                    for (const lg of round.langs) {
                        try {
                            const items = await this.fetchProviderChapters(mangaId, prov.sourceId, lg);
                            if (items.length > 0) {
                                const chMap = this.buildOrderedChapterMap(items);
                                const count = Object.keys(chMap).length;
                                if (count > 0) {
                                    const langTag = lg === "zh" ? "簡中" : (lg === "zh-hk" ? "繁中" : "原版/多語");
                                    const groupKey = `${prov.name || prov.sourceId} (${langTag})`;
                                    groupedChapters[groupKey] = chMap;
                                    totalChapters += count;
                                    if (lg === "zh" && prefLang === "zh_first") break;
                                }
                            }
                        } catch (_) {}
                    }
                }
                if (totalChapters > 0) break;
            }

            if (totalChapters === 0) {
                throw new Error("未找到符合当前语言设置的可用章节");
            }

            const groupNames = Object.keys(groupedChapters);
            const finalChapters = groupNames.length === 1 ? groupedChapters[groupNames[0]] : groupedChapters;

            const authors = (details.authors || []).filter(a => a?.role === "author" && a.name).map(a => String(a.name));
            const artists = (details.authors || []).filter(a => a?.role === "artist" && a.name).map(a => String(a.name));
            const allCreators = [...new Set([...authors, ...artists])];

            const statusMap = {
                ongoing: "連載中",
                completed: "已完結",
                hiatus: "休刊中",
                cancelled: "已腰斬"
            };
            const statusLabel = statusMap[details.status] || "";

            const tagNames = (details.tags || []).map(t => t?.name).filter(Boolean);
            const metaGenres = (metadata?.genres || []).map(g => g?.name).filter(Boolean);
            const comickTags = Array.isArray(details.comickTags) ? details.comickTags.filter(Boolean) : [];
            const mergedGenres = [...new Set([...tagNames, ...metaGenres, ...comickTags])].slice(0, 25);

            const tags = {};
            if (allCreators.length) tags["作者"] = allCreators;
            if (statusLabel) tags["狀態"] = [statusLabel];
            if (details.format) tags["形式"] = [String(details.format)];
            if (mergedGenres.length) tags["標籤"] = mergedGenres;

            const descText = (metadata?.description && String(metadata.description).trim()) ||
                (details.description && String(details.description).trim()) || "";

            const recommend = Array.isArray(recRaw)
                ? recRaw.slice(0, 12).map(m => this.dtoToComic(m)).filter(Boolean)
                : [];

            return new ComicDetails({
                title: String(details.title || mangaId),
                subtitle: allCreators.join(", "),
                cover: this.resolveCover(details.coverUrl),
                description: descText,
                tags: tags,
                chapters: finalChapters,
                recommend: recommend,
                stars: typeof metadata?.rating === "number" ? Math.min(5, Math.max(0, metadata.rating / 2)) : undefined,
                url: referer
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(epId || "").trim().split("|")[0];
            if (!cid) throw new Error("无效的章节 ID");
            const readerReferer = `${this.HOST}/reader/${cid}`;

            const fetchToken = async () => {
                const access = await this.getJson(`/api/reader/access/${encodeURIComponent(cid)}`, readerReferer, {
                    "Cache-Control": "no-cache"
                });
                if (!access || !access.token) {
                    throw new Error("未能获取章节阅读访问令牌");
                }
                return access.token;
            };

            let session = null;
            let primaryOpenErr = null;
            // 对齐官网 ChXqe3E2.js 依次尝试 all -> api -> direct 三种阅读会话模式
            for (const pm of ["all", "api", "direct"]) {
                try {
                    const tok = await fetchToken();
                    const s = await this.postJson(
                        `/api/reader/chapters/${encodeURIComponent(cid)}/open?d=${encodeURIComponent(tok)}`,
                        { proxyMethod: pm },
                        readerReferer
                    );
                    if (Array.isArray(s?.pages) && s.pages.length > 0) {
                        session = s;
                        break;
                    }
                    if (Array.isArray(s?.browserSources) && s.browserSources.length > 0) {
                        const directUrls = await this.resolveDirectBrowserSources(s.browserSources);
                        if (directUrls.length > 0) {
                            return { images: directUrls };
                        }
                    }
                } catch (e) {
                    if (!primaryOpenErr || pm !== "direct") {
                        primaryOpenErr = e;
                    }
                }
            }
            if (!session) {
                throw primaryOpenErr || new Error("Comico.moe 章节阅读后端服务暂时故障（HTTP 502 Bad Gateway），且直连上游受 Cloudflare 盾拦截，请稍后重试");
            }
            const rawPages = Array.isArray(session?.pages) ? session.pages : [];
            const drmList = Array.isArray(session?.drmData) ? session.drmData : [];
            if (!rawPages.length) {
                throw new Error("阅读会话未返回任何正文图片");
            }

            const images = [];
            for (let i = 0; i < rawPages.length; i++) {
                const rel = String(rawPages[i] || "").trim();
                if (!rel) continue;
                let pageUrl = /^https?:\/\//i.test(rel) ? rel : (this.HOST + (rel.indexOf("/") === 0 ? rel : ("/" + rel)));
                const drmRaw = drmList[i];
                if (drmRaw && String(drmRaw).trim()) {
                    const mapping = this.decodeCuuTruyenDrm(drmRaw);
                    if (mapping) {
                        pageUrl += "#cuudrm=" + encodeURIComponent(mapping);
                    }
                }
                images.push(pageUrl);
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            const cid = String(epId || "").trim().split("|")[0];
            const referer = cid ? `${this.HOST}/reader/${cid}` : `${this.HOST}/`;
            const rawStr = String(url || "");
            const hashIdx = rawStr.indexOf("#cuudrm=");
            let cleanUrl = rawStr;
            let modifyScript = undefined;
            if (hashIdx !== -1) {
                cleanUrl = rawStr.slice(0, hashIdx);
                const mapping = decodeURIComponent(rawStr.slice(hashIdx + 8));
                modifyScript = this.buildCuuModifyScript(mapping) || undefined;
            }
            const cfg = {
                url: cleanUrl,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
                }
            };
            if (modifyScript) {
                cfg.modifyImage = modifyScript;
            }
            return cfg;
        },

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        link: {
            domains: ["comico.moe"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/manga\/([A-Za-z0-9-]+)/);
                return m ? m[1] : null;
            }
        }
    };
}
