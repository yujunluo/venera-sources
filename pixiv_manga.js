/**
 * Pixiv漫画 (www.pixiv.net) Venera 漫画源
 * 版本: 1.0.0
 * 支持免登录浏览漫画日榜/周榜/最新漫画、热门标签分类、关键词与 ID/链接直达搜索、漫画连载系列详情及 3000px+ 顶级原稿阅读。
 * 所有 i.pximg.net 缩略图与正文原图自动携带 Referer: https://www.pixiv.net/ 防盗链头；
 * 同时提供可选 WebView 账号登录，登录后可解锁 R-18 分级与完整画师检索。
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
        return "需要登录账号：该内容（如 R-18 或仅登录可见作品）需在源账号页登录 Pixiv 后访问（HTTP 401）" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是防盗链校验或当前代理节点受限，建议切换代理节点" + suffix;
    }
    if (status === 404) {
        return "目标作品或系列在 Pixiv 不存在或已被作者删除（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁（HTTP 429）：当前代理共享 IP 触发 Pixiv 限流，请切换代理节点或稍后重试" + suffix;
    }
    if (status >= 500) {
        return "Pixiv 服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 Pixiv 服务器，请检查代理网络设置" + suffix;
    }
    return "请求 Pixiv 失败（HTTP " + status + "），请稍后重试" + suffix;
}

class PixivManga extends ComicSource {
    name = "Pixiv漫画";

    key = "pixiv_manga";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "日文"];

    url = "https://yujunluo.github.io/venera-sources/pixiv_manga.js";

    HOST = "https://www.pixiv.net";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    account = {
        loginWithWebview: {
            url: "https://accounts.pixiv.net/login?return_to=https%3A%2F%2Fwww.pixiv.net%2F&lang=zh&source=pc&view_type=page",
            checkStatus: (url) => {
                const u = String(url || "");
                return /^https?:\/\/(www\.)?pixiv\.net(\/|$)/i.test(u) && !u.includes("accounts.pixiv.net");
            },
        },
        logout: () => {
            Network.deleteCookies("https://www.pixiv.net");
            Network.deleteCookies("https://pixiv.net");
            Network.deleteCookies("https://accounts.pixiv.net");
        },
        registerWebsite: "https://accounts.pixiv.net/signup?lang=zh",
    };

    apiHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json",
            "Accept-Language": "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7",
            "Referer": referer || (this.HOST + "/"),
        };
    }

    imgHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Referer": referer || (this.HOST + "/"),
            "Accept": "image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
        };
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return s;
    }

    async getApiBody(path, referer) {
        const sep = path.includes("?") ? "&" : "?";
        const full = /^https?:\/\//i.test(path)
            ? path
            : `${this.HOST}${path}${ path.includes("lang=") ? "" : `${sep}lang=zh` }`;
        const res = await Network.get(full, this.apiHeaders(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let parsed;
        try {
            parsed = JSON.parse(res.body);
        } catch (e) {
            throw new Error("Pixiv 接口返回非 JSON 数据，请检查代理节点");
        }
        if (parsed?.error) {
            throw new Error("Pixiv 接口错误：" + String(parsed.message || "未知错误"));
        }
        return parsed?.body;
    }

    formatDate(tsSec) {
        const n = Number(tsSec || 0);
        if (!Number.isFinite(n) || n <= 0) return "";
        const d = new Date(n * 1000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    }

    parseTarget(rawInput) {
        const s = String(rawInput == null ? "" : rawInput).trim();
        if (!s) throw new Error("无效的 Pixiv 作品 ID");

        let m = s.match(/^series:(\d+)$/i) || s.match(/^sid:(\d+)$/i) || s.match(/\/series\/(\d+)/i);
        if (m) return { kind: "series", id: m[1] };

        m = s.match(/^user:(\d+)$/i) || s.match(/^uid:(\d+)$/i) || s.match(/\/users\/(\d+)/i);
        if (m) return { kind: "user", id: m[1] };

        m = s.match(/^illust:(\d+)$/i) || s.match(/^aid:(\d+)$/i) || s.match(/\/artworks\/(\d+)/i) || s.match(/illust_id=(\d+)/i);
        if (m) return { kind: "illust", id: m[1] };

        if (/^\d+$/.test(s)) return { kind: "illust", id: s };

        throw new Error("无法识别的 Pixiv 标识: " + s);
    }

    illustToComic(illust) {
        if (!illust || illust.is_ad_container === 1 || String(illust.type) === "2") return null;
        const illustId = String(illust.id || "").trim();
        if (!illustId) return null;

        const fallbackCover = this.fixUrl(illust.url || illust.url_s || illust.url_big);
        const author = String(illust?.author_details?.user_name || illust?.userName || "").trim();
        const rawTags = Array.isArray(illust.tags)
            ? illust.tags.map(t => typeof t === "string" ? t.trim() : String(t?.tag || "").trim()).filter(Boolean)
            : [];

        const useSeriesMode = this.loadSetting("groupSeries") !== false;
        if (useSeriesMode && illust.series && illust.series.id) {
            const sid = String(illust.series.id).trim();
            const sTitle = String(illust.series.title || illust.title || "").trim();
            const sCoverRaw = typeof illust.series.coverImage === "string" ? this.fixUrl(illust.series.coverImage) : "";
            const cover = sCoverRaw || fallbackCover;
            if (!sTitle || !cover || !/^https?:\/\//i.test(cover)) return null;
            return new Comic({
                id: `series:${sid}`,
                title: sTitle,
                subTitle: author ? `${author} · 连载系列` : "连载系列",
                cover,
                tags: rawTags.slice(0, 6),
                description: String(illust.title || ""),
            });
        }

        const title = String(illust.title || "").trim();
        if (!title || !fallbackCover || !/^https?:\/\//i.test(fallbackCover)) return null;
        const pageCount = Number(illust.page_count || illust.pageCount || 1);
        const sub = pageCount > 1
            ? (author ? `${author} · ${pageCount}P` : `${pageCount}P`)
            : author;

        return new Comic({
            id: `illust:${illustId}`,
            title,
            subTitle: sub,
            cover: fallbackCover,
            tags: rawTags.slice(0, 6),
            description: String(illust.comment || ""),
        });
    }

    dedupComics(illustList) {
        const comics = [];
        const seen = new Set();
        for (const it of (illustList || [])) {
            const c = this.illustToComic(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        return comics;
    }

    async fetchRanking(mode, page) {
        const p = page || 1;
        const rankBody = await this.getApiBody(`/touch/ajax/ranking/illust?mode=${encodeURIComponent(mode)}&type=manga&page=${p}`);
        const entries = Array.isArray(rankBody?.ranking) ? rankBody.ranking : [];
        const ids = entries
            .map(e => String(e?.illustId || e?.illust_id || "").trim())
            .filter(id => /^\d+$/.test(id))
            .slice(0, 36);

        if (ids.length === 0) {
            return { comics: [], maxPage: p };
        }

        const qs = ids.map(id => `illust_ids[]=${encodeURIComponent(id)}`).join("&");
        const detailsBody = await this.getApiBody(`/touch/ajax/illust/details/many?${qs}`);
        const details = Array.isArray(detailsBody?.illust_details) ? detailsBody.illust_details : [];
        const comics = this.dedupComics(details);
        return {
            comics,
            maxPage: entries.length >= 20 ? p + 1 : p,
        };
    }

    async fetchLatestManga(page) {
        const p = page || 1;
        const body = await this.getApiBody(`/touch/ajax/latest?type=manga&p=${p}`);
        const illusts = Array.isArray(body?.illusts) ? body.illusts : [];
        const comics = this.dedupComics(illusts);
        return {
            comics,
            maxPage: illusts.length >= 15 ? p + 1 : p,
        };
    }

    async fetchSearchIllusts({ keyword, sMode = "s_tc", type = "manga", mode = "all", page = 1 }) {
        const p = page || 1;
        const qs = [
            `word=${encodeURIComponent(keyword)}`,
            `s_mode=${encodeURIComponent(sMode)}`,
            `p=${encodeURIComponent(p)}`,
        ];
        if (type && type !== "all") {
            qs.push(`type=${encodeURIComponent(type)}`);
        }
        if (mode === "safe") {
            qs.push("mode=safe");
        } else if (mode === "r18") {
            qs.push("mode=r18");
        }
        const body = await this.getApiBody(`/touch/ajax/search/illusts?${qs.join("&")}`);
        const illusts = Array.isArray(body?.illusts) ? body.illusts : [];
        const comics = this.dedupComics(illusts);
        return {
            comics,
            maxPage: illusts.length >= 15 ? p + 1 : p,
        };
    }

    explore = [
        {
            title: "漫画日榜",
            type: "multiPageComicList",
            load: async (page) => this.fetchRanking("daily", page),
        },
        {
            title: "漫画周榜",
            type: "multiPageComicList",
            load: async (page) => this.fetchRanking("weekly", page),
        },
        {
            title: "最新漫画",
            type: "multiPageComicList",
            load: async (page) => this.fetchLatestManga(page),
        },
    ];

    category = {
        title: "Pixiv漫画",
        parts: [
            {
                name: "热门漫画标签",
                type: "fixed",
                itemType: "category",
                categories: [
                    "热门漫画", "原创漫画", "四格漫画", "百合", "恋爱",
                    "搞笑", "奇幻", "日常", "少年漫画", "少女漫画",
                ],
                categoryParams: [
                    "漫画", "オリジナル", "4コマ", "百合", "恋愛",
                    "ギャグ", "ファンタジー", "日常", "少年漫画", "少女漫画",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const word = param || category || "漫画";
            const sMode = (options && options[0]) || "s_tag";
            const mode = (options && options[1]) || "all";
            return this.fetchSearchIllusts({
                keyword: word,
                sMode,
                type: "manga",
                mode,
                page: page || 1,
            });
        },
        optionList: [
            {
                options: [
                    "s_tag-标签部分匹配",
                    "s_tag_full-标签完全匹配",
                    "s_tc-标题与简介",
                ],
            },
            {
                options: [
                    "all-全部年龄",
                    "safe-全年龄",
                    "r18-R18(需登录)",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };

            // 支持输入 Pixiv 作品链接、aid:123、sid:123、纯数字作品 ID 直达
            if (/^(?:aid:|sid:|illust:|series:|https?:\/\/(?:www\.)?pixiv\.net\/)/i.test(kw) || /^\d{6,}$/.test(kw)) {
                try {
                    const target = this.parseTarget(kw);
                    if (target.kind === "illust") {
                        const dBody = await this.getApiBody(`/touch/ajax/illust/details?illust_id=${target.id}`);
                        const c = this.illustToComic(dBody?.illust_details);
                        if (c) return { comics: [c], maxPage: 1 };
                    } else if (target.kind === "series") {
                        const sBody = await this.getApiBody(`/touch/ajax/illust/series/${target.id}`);
                        const s = sBody?.series;
                        if (s && s.id) {
                            const cBody = await this.getApiBody(`/touch/ajax/illust/series_content/${target.id}?last_order=0`);
                            const firstIllust = (cBody?.series_contents || [])[0];
                            const cover = (typeof s.coverImage === "string" && this.fixUrl(s.coverImage)) ||
                                this.fixUrl(firstIllust?.url);
                            if (cover) {
                                return {
                                    comics: [new Comic({
                                        id: `series:${s.id}`,
                                        title: String(s.title || s.id),
                                        subTitle: String(firstIllust?.author_details?.user_name || "连载系列"),
                                        cover,
                                        tags: [],
                                        description: String(s.caption || ""),
                                    })],
                                    maxPage: 1,
                                };
                            }
                        }
                    }
                } catch (_) {
                    // 回退常规关键词搜索
                }
            }

            const type = (options && options[0]) || "manga";
            const sMode = (options && options[1]) || "s_tc";
            const mode = (options && options[2]) || "all";
            return this.fetchSearchIllusts({
                keyword: kw,
                sMode,
                type,
                mode,
                page: page || 1,
            });
        },
        optionList: [
            {
                label: "类型",
                options: [
                    "manga-仅漫画",
                    "all-漫画与插画",
                    "illust-仅插画",
                ],
            },
            {
                label: "匹配",
                options: [
                    "s_tc-标题与简介",
                    "s_tag-标签部分匹配",
                    "s_tag_full-标签完全匹配",
                ],
            },
            {
                label: "分级",
                options: [
                    "all-全部",
                    "safe-全年龄",
                    "r18-R18(需登录)",
                ],
            },
        ],
    };

    comic = {
        loadInfo: async (id) => {
            const target = this.parseTarget(id);

            if (target.kind === "series") {
                const sBody = await this.getApiBody(`/touch/ajax/illust/series/${encodeURIComponent(target.id)}`);
                const series = sBody?.series;
                if (!series) throw new Error("未找到该 Pixiv 漫画系列");

                const allIllusts = [];
                let lastOrder = 0;
                for (let round = 0; round < 4; round++) {
                    const cBody = await this.getApiBody(
                        `/touch/ajax/illust/series_content/${encodeURIComponent(target.id)}?last_order=${lastOrder}`
                    );
                    const chunk = Array.isArray(cBody?.series_contents) ? cBody.series_contents : [];
                    if (chunk.length === 0) break;
                    allIllusts.push(...chunk);
                    lastOrder += chunk.length;
                    if (chunk.length < 10) break;
                }

                if (allIllusts.length === 0) {
                    throw new Error("该系列暂无可用章节");
                }

                const first = allIllusts[0];
                const author = String(first?.author_details?.user_name || "").trim();
                const cover = (typeof series.coverImage === "string" && /^https?:\/\//i.test(series.coverImage))
                    ? series.coverImage
                    : this.fixUrl(first?.url);

                const tagSet = new Set();
                for (const it of allIllusts.slice(0, 15)) {
                    for (const t of (it?.tags || [])) {
                        const ts = typeof t === "string" ? t.trim() : "";
                        if (ts && tagSet.size < 20) tagSet.add(ts);
                    }
                }
                const tags = {};
                if (author) tags["画师"] = [author];
                if (tagSet.size) tags["标签"] = [...tagSet];

                // Pixiv series_contents 默认最新话在前，反转为正序（第1话 → 最新话）
                const ordered = allIllusts.slice().reverse();
                const chapters = new Map();
                ordered.forEach((it, idx) => {
                    const iid = String(it?.id || "").trim();
                    if (!iid || chapters.has(iid)) return;
                    const chTitle = String(it?.title || "").trim() || `第${idx + 1}话`;
                    chapters.set(iid, chTitle);
                });

                if (chapters.size === 0) {
                    throw new Error("该系列暂无可用章节");
                }

                return new ComicDetails({
                    title: String(series.title || first?.title || target.id),
                    subTitle: author,
                    cover,
                    description: String(series.caption || ""),
                    tags,
                    chapters,
                    updateTime: this.formatDate(first?.upload_timestamp),
                    url: `${this.HOST}/user/${first?.author_details?.user_id || series.userId || "0"}/series/${target.id}`,
                });
            }

            if (target.kind === "user") {
                const [uBody, iBody] = await Promise.all([
                    this.getApiBody(`/ajax/user/${encodeURIComponent(target.id)}?full=1`),
                    this.getApiBody(`/touch/ajax/user/illusts?id=${encodeURIComponent(target.id)}&type=manga&p=1`),
                ]);
                const name = String(uBody?.name || `画师 ${target.id}`).trim();
                const illusts = Array.isArray(iBody?.illusts) ? iBody.illusts : [];
                if (illusts.length === 0) {
                    throw new Error("该画师暂无可用章节");
                }
                const cover = this.fixUrl(uBody?.imageBig || uBody?.image || illusts[0]?.url);
                const chapters = new Map();
                for (const it of illusts.slice().reverse()) {
                    const iid = String(it?.id || "").trim();
                    if (!iid || chapters.has(iid)) continue;
                    chapters.set(iid, String(it?.title || iid).trim());
                }
                return new ComicDetails({
                    title: name,
                    subTitle: name,
                    cover,
                    description: String(uBody?.comment || ""),
                    tags: { "画师": [name] },
                    chapters,
                    url: `${this.HOST}/users/${target.id}`,
                });
            }

            // 单篇漫画/插画详情
            const dBody = await this.getApiBody(`/touch/ajax/illust/details?illust_id=${encodeURIComponent(target.id)}`);
            const illust = dBody?.illust_details;
            if (!illust || !illust.id) {
                throw new Error("未找到该 Pixiv 作品详情");
            }
            const iid = String(illust.id).trim();
            const title = String(illust.title || iid).trim();
            const author = String(illust?.author_details?.user_name || "").trim();
            const cover = this.fixUrl(illust.url || illust.url_big || illust.url_s);
            if (!cover) {
                throw new Error("该作品需要登录 Pixiv 账号并开启 R-18 浏览权限后查看");
            }

            const rawTags = Array.isArray(illust.tags)
                ? illust.tags.map(t => typeof t === "string" ? t.trim() : "").filter(Boolean)
                : [];
            const tags = {};
            if (author) tags["画师"] = [author];
            if (rawTags.length) tags["标签"] = rawTags;

            const pageCount = Number(illust.page_count || 1);
            const chapters = new Map();
            chapters.set(iid, pageCount > 1 ? `${title} (${pageCount}P)` : title);

            return new ComicDetails({
                title,
                subTitle: author,
                cover,
                description: String(illust.comment || ""),
                tags,
                chapters,
                likesCount: Number.isInteger(Number(illust.bookmark_user_total))
                    ? Number(illust.bookmark_user_total)
                    : undefined,
                updateTime: this.formatDate(illust.upload_timestamp),
                url: `${this.HOST}/artworks/${iid}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const rawEp = (epId && epId !== "0") ? epId : comicId;
            const target = this.parseTarget(rawEp);
            const iid = target.id;
            const artReferer = `${this.HOST}/artworks/${iid}`;

            const pagesBody = await this.getApiBody(`/ajax/illust/${encodeURIComponent(iid)}/pages`, artReferer);
            const quality = this.loadSetting("imageQuality") || "original";
            const images = [];

            if (Array.isArray(pagesBody)) {
                for (const p of pagesBody) {
                    const uObj = p?.urls || {};
                    const picked = quality === "regular"
                        ? (uObj.regular || uObj.original || uObj.small)
                        : quality === "small"
                            ? (uObj.small || uObj.regular || uObj.original)
                            : (uObj.original || uObj.regular || uObj.small);
                    const fixed = this.fixUrl(picked);
                    if (/^https?:\/\//i.test(fixed)) {
                        images.push(fixed);
                    }
                }
            }

            if (images.length === 0) {
                const dBody = await this.getApiBody(`/touch/ajax/illust/details?illust_id=${encodeURIComponent(iid)}`, artReferer);
                const singleUrl = this.fixUrl(dBody?.illust_details?.url_big || dBody?.illust_details?.url);
                if (/^https?:\/\//i.test(singleUrl)) {
                    images.push(singleUrl);
                }
            }

            if (images.length === 0) {
                throw new Error("未获取到 Pixiv 原图地址（若为 R-18 作品请先在源账号页登录）");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = this.HOST + "/";
            const m = String(epId || comicId || "").match(/(\d{5,})/);
            if (m) {
                referer = `${this.HOST}/artworks/${m[1]}`;
            }
            return {
                url: this.fixUrl(url),
                headers: this.imgHeaders(referer),
            };
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: this.imgHeaders(this.HOST + "/"),
        }),

        onClickTag: (namespace, tag) => ({
            action: "search",
            keyword: tag,
        }),

        idMatch: "^(?:illust:\\d+|series:\\d+|aid:\\d+|sid:\\d+|\\d{6,})$",

        link: {
            domains: ["www.pixiv.net", "pixiv.net"],
            linkToId: (url) => {
                const u = String(url || "");
                const ms = u.match(/\/series\/(\d+)/i);
                if (ms) return `series:${ms[1]}`;
                const ma = u.match(/\/artworks\/(\d+)/i) || u.match(/illust_id=(\d+)/i);
                if (ma) return `illust:${ma[1]}`;
                const mu = u.match(/\/users\/(\d+)/i);
                if (mu) return `user:${mu[1]}`;
                return null;
            },
        },
    };

    settings = {
        imageQuality: {
            title: "正文图片画质",
            type: "select",
            options: [
                { value: "original", text: "无损原稿 (Original · 最高 3000px+)" },
                { value: "regular", text: "标准高清 (Regular · 1200px)" },
                { value: "small", text: "省流预览 (Small · 540px)" },
            ],
            default: "original",
        },
        groupSeries: {
            title: "自动聚合连载漫画系列",
            type: "switch",
            default: true,
        },
    };
}
